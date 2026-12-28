import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NATURAL_COLOR, type KaplaPlank } from '@/lib/kaplaConstants';

let disk = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (key: string) => disk.get(key) ?? null,
  setItem: (key: string, value: string) => void disk.set(key, value),
  removeItem: (key: string) => void disk.delete(key),
  key: (i: number) => [...disk.keys()][i] ?? null,
  get length() {
    return disk.size;
  },
});

const projects = await import('@/lib/projects');
const { hasUnsynced, syncProjects } = await import('@/lib/cloud/sync');
type Remote = import('@/lib/cloud/sync').Remote;
type RemoteProject = import('@/lib/cloud/sync').RemoteProject;

const stone = (id: string): KaplaPlank => ({
  id,
  position: [0, 0.5, 0],
  rotationY: 0,
  tilt: [0, 0],
  orientation: 'flat',
  color: NATURAL_COLOR,
  step: 1,
  layer: 1,
});

const OWNER = 'konto-1';
let table: Map<string, RemoteProject>;
const remote: Remote = {
  list: async () => [...table.values()].map(({ id, changedAt, deleted }) => ({ id, changedAt, deleted })),
  load: async (id) => structuredClone(table.get(id) ?? null),
  insert: async (p) => {
    if (table.has(p.id)) return false;
    table.set(p.id, structuredClone(p));
    return true;
  },
  update: async (p, base) => {
    if (table.get(p.id)?.changedAt !== base) return false;
    table.set(p.id, structuredClone(p));
    return true;
  },
};
const hooks = { flush: vi.fn(), replaced: vi.fn(), copied: vi.fn(), removed: vi.fn() };

const devices = { pc: new Map<string, string>(), tablet: new Map<string, string>() };
/** Wechselt das Gerät. Das Vergessen eines unbekannten Projekts leert nur den Zwischenspeicher der Liste. */
function on(device: keyof typeof devices) {
  disk = devices[device];
  projects.setCurrentAccount(OWNER);
  projects.forgetProject('nichts');
}
const sync = () => syncProjects(remote, OWNER, hooks);
const names = () => projects.listProjects().map((p) => p.name).sort();
const edit = (id: string, plank: string) => {
  const p = projects.readProject(id)!;
  projects.writeProject({ ...p, planks: [...p.planks, stone(plank)], updatedAt: projects.nextVersion(p.updatedAt) });
};
const planks = (id: string) => projects.readProject(id)!.planks.map((p) => p.id);

/** Ein Bauwerk, das auf beiden Geräten liegt */
async function shared(): Promise<string> {
  on('pc');
  const { id } = projects.createProject('Burg', [stone('a')]);
  await sync();
  on('tablet');
  await sync();
  return id;
}

let clock = Date.now();
vi.spyOn(Date, 'now').mockImplementation(() => ++clock);

beforeEach(() => {
  table = new Map();
  devices.pc.clear();
  devices.tablet.clear();
  vi.clearAllMocks();
});

describe('Abgleich mit der Cloud', () => {
  it('bringt ein Bauwerk samt späteren Änderungen auf das andere Gerät', async () => {
    const id = await shared();
    expect(planks(id)).toEqual(['a']);
    edit(id, 'b');
    await sync();
    on('pc');
    await sync();
    expect(planks(id)).toEqual(['a', 'b']);
    expect(hasUnsynced(OWNER)).toBe(false);
  });

  it('nimmt Bauwerke mit, die vor der Anmeldung entstanden sind', async () => {
    disk = devices.pc;
    projects.setCurrentAccount(null);
    const { id } = projects.createProject('Vorher', [stone('a')]);
    on('pc');
    await sync();
    expect(table.get(id)?.name).toBe('Vorher');
    expect(projects.readProject(id)?.owner).toBe(OWNER);
  });

  it('behält beide Fassungen, wenn zwei Geräte dasselbe Bauwerk ändern', async () => {
    const id = await shared();
    edit(id, 'tablet');
    await sync();
    on('pc');
    edit(id, 'pc');
    await sync();
    expect(names()).toEqual(['Burg', 'Burg (dieses Gerät)']);
    expect(planks(id)).toEqual(['a', 'tablet']);
    expect(planks(projects.listProjects().find((p) => p.id !== id)!.id)).toEqual(['a', 'pc']);
    on('tablet');
    await sync();
    expect(names()).toEqual(['Burg', 'Burg (dieses Gerät)']);
  });

  it('löscht auf beiden Geräten', async () => {
    const id = await shared();
    projects.removeProject(id);
    await sync();
    on('pc');
    await sync();
    expect(names()).toEqual([]);
    expect(hooks.removed).toHaveBeenCalledWith(id);
    expect(table.get(id)).toMatchObject({ deleted: true, planks: [] });
  });

  it('verliert nichts, wenn ein Gerät löscht und das andere weiterbaut', async () => {
    const id = await shared();
    projects.removeProject(id);
    on('pc');
    edit(id, 'b');
    await sync();
    on('tablet');
    await sync();
    expect(planks(id)).toEqual(['a', 'b']);
  });

  it('holt ein während des Abgleichs gelöschtes Bauwerk nicht zurück', async () => {
    const id = await shared();
    const slow: Remote = {
      ...remote,
      list: async () => {
        const infos = await remote.list();
        projects.removeProject(id);
        return infos;
      },
    };
    await syncProjects(slow, OWNER, hooks);
    await sync();
    expect(names()).toEqual([]);
    expect(table.get(id)?.deleted).toBe(true);
  });

  it('löscht auch, was während des Hochladens gelöscht wird', async () => {
    const id = await shared();
    const { id: fresh } = projects.createProject('Neu', [stone('x')]);
    edit(id, 'b');
    const slow: Remote = {
      ...remote,
      insert: async (p) => {
        projects.removeProject(p.id);
        return remote.insert(p);
      },
      update: async (p, base) => {
        if (!p.deleted) projects.removeProject(p.id);
        return remote.update(p, base);
      },
    };
    await syncProjects(slow, OWNER, hooks);
    await sync();
    expect(names()).toEqual([]);
    expect([id, fresh].map((key) => table.get(key)?.deleted)).toEqual([true, true]);
  });

  it('überschreibt nichts, was während des Ladens gebaut wurde', async () => {
    const id = await shared();
    edit(id, 'tablet');
    await sync();
    on('pc');
    const slow: Remote = {
      ...remote,
      load: async (wanted) => {
        const found = await remote.load(wanted);
        edit(id, 'pc');
        return found;
      },
    };
    await syncProjects(slow, OWNER, hooks);
    expect(planks(id)).toEqual(['a', 'pc']);
    await sync();
    expect(names()).toEqual(['Burg', 'Burg (dieses Gerät)']);
  });

  it('erkennt den Konflikt auch, wenn die Uhren beider Geräte nachgehen', async () => {
    const id = await shared();
    vi.mocked(Date.now).mockReturnValue(1000);
    edit(id, 'tablet');
    await sync();
    on('pc');
    edit(id, 'pc');
    await sync();
    vi.mocked(Date.now).mockImplementation(() => ++clock);
    expect(names()).toEqual(['Burg', 'Burg (dieses Gerät)']);
  });

  it('verbirgt nach dem Abmelden die Bauwerke des Kontos und behält nicht übertragene', async () => {
    const id = await shared();
    const { id: open } = projects.createProject('Noch offen', [stone('x')]);
    projects.forgetSyncedProjects(OWNER);
    projects.setCurrentAccount(null);
    expect(names()).toEqual([]);
    expect(projects.readStoredProject(id)).toBeNull();
    expect(projects.readStoredProject(open)).not.toBeNull();
    expect(projects.countHiddenProjects()).toBe(1);
    projects.setCurrentAccount('konto-2');
    expect(names()).toEqual([]);
  });

  it('schreibt nichts mehr in den Browser, wenn währenddessen abgemeldet wird', async () => {
    await shared();
    devices.tablet.clear();
    on('tablet');
    const slow: Remote = {
      ...remote,
      load: async (id) => {
        projects.setCurrentAccount(null);
        return remote.load(id);
      },
    };
    await syncProjects(slow, OWNER, hooks);
    expect([...devices.tablet.keys()]).toEqual([]);
  });
});
