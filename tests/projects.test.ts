import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NATURAL_COLOR, type KaplaPlank } from '@/lib/kaplaConstants';

const disk = new Map<string, string>();
let full = false;
vi.stubGlobal('localStorage', {
  getItem: (key: string) => disk.get(key) ?? null,
  setItem: (key: string, value: string) => {
    if (full) throw new DOMException('voll', 'QuotaExceededError');
    disk.set(key, value);
  },
  removeItem: (key: string) => void disk.delete(key),
  key: (i: number) => [...disk.keys()][i] ?? null,
  get length() {
    return disk.size;
  },
});

const projects = await import('@/lib/projects');
const { useKaplaStore } = await import('@/store/useKaplaStore');
const session = await import('@/store/projectSession');
const { parseBuildFile } = await import('@/lib/buildFile');
const { undo } = await import('@/store/editorActions');

const stone = (id: string, y = 0.5): KaplaPlank => ({
  id,
  position: [0, y, 0],
  rotationY: 0,
  tilt: [0, 0],
  orientation: 'flat',
  color: NATURAL_COLOR,
  step: 1,
  layer: 1,
});
const names = () => projects.listProjects().map((p) => p.name).sort();
const status = () => useKaplaStore.getState().saveStatus;

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  full = false;
  for (const p of projects.listProjects()) projects.removeProject(p.id);
  disk.clear();
});
afterEach(() => {
  session.closeProject();
  vi.useRealTimers();
});

describe('Mehrere Projekte', () => {
  it('lässt das eigene Bauwerk stehen, wenn eine Vorlage geöffnet und geändert wird', () => {
    session.openDraft();
    useKaplaStore.getState().putPlanks([stone('eigen')]);
    vi.runAllTimers();
    const own = projects.listProjects()[0]!.id;

    session.openDraft('Kleiner Turm', [stone('vorlage')]);
    vi.runAllTimers();
    expect(names()).toEqual(['Mein Bauwerk']);

    useKaplaStore.getState().putPlanks([stone('neu', 1.5)]);
    vi.runAllTimers();
    expect(names()).toEqual(['Kleiner Turm', 'Mein Bauwerk']);
    expect(projects.readProject(own)!.planks.map((p) => p.id)).toEqual(['eigen']);
  });

  it('sichert eine wartende Änderung, bevor ein anderes Projekt aufgeht', () => {
    session.openDraft();
    useKaplaStore.getState().putPlanks([stone('a')]);
    session.openProject(projects.createProject('Anderes', [stone('b')]));
    expect(names()).toEqual(['Anderes', 'Mein Bauwerk']);
    expect(useKaplaStore.getState().planks.map((p) => p.id)).toEqual(['b']);
  });

  it('legt für eine zurückgenommene Änderung an einer Vorlage nichts an', () => {
    session.openDraft('Turm', [stone('a')]);
    useKaplaStore.getState().putPlanks([stone('b', 1.5)]);
    undo();
    vi.runAllTimers();
    expect(names()).toEqual([]);
    expect(status()).toBe('new');
  });

  it('benennt um, kopiert und löscht', () => {
    const { id } = projects.createProject('Burg', [stone('a')]);
    projects.renameProject(id, '  Schloss ');
    projects.duplicateProject(id);
    expect(names()).toEqual(['Schloss', 'Schloss (Kopie)']);
    projects.removeProject(id);
    expect(names()).toEqual(['Schloss (Kopie)']);
  });

  it('macht aus dem früheren Einzelprojekt ein eigenes und behält die Einstellungen', () => {
    disk.set(
      projects.STORAGE_KEY,
      JSON.stringify({ state: { planks: [stone('alt')], projectName: 'Altbau', activeStep: 3, theme: 'light' }, version: 2 }),
    );
    projects.adoptLegacyProject();
    projects.adoptLegacyProject();
    expect(projects.listProjects()).toHaveLength(1);
    expect(projects.listProjects()[0]).toMatchObject({ name: 'Altbau', activeStep: 3 });
    expect(JSON.parse(disk.get(projects.STORAGE_KEY)!)).toEqual({ state: { theme: 'light' }, version: 2 });
  });
});

describe('Speicherstatus', () => {
  it('zeigt Speichern und Gespeichert', () => {
    session.openDraft();
    expect(status()).toBe('new');
    useKaplaStore.getState().putPlanks([stone('a')]);
    expect(status()).toBe('saving');
    vi.runAllTimers();
    expect(status()).toBe('saved');
  });

  it('warnt, wenn der Speicher voll ist, und holt das Speichern nach', () => {
    session.openDraft();
    full = true;
    useKaplaStore.getState().putPlanks([stone('a')]);
    vi.runAllTimers();
    expect(status()).toBe('error');
    expect(names()).toEqual([]);
    full = false;
    session.retrySave();
    expect(status()).toBe('saved');
    expect(projects.listProjects()[0]!.planks.map((p) => p.id)).toEqual(['a']);
  });
});

describe('Fremde Dateien', () => {
  it('lässt Steine weit außerhalb des Bauplatzes weg', () => {
    const far = { ...stone('fern'), position: [1e20, 0.5, 0] };
    const read = parseBuildFile(JSON.stringify({ planks: [stone('nah'), far] }));
    expect(read.ok && read.build.planks.map((p) => p.id)).toEqual(['nah']);
  });

  it('lehnt übergroße Bauwerke ab', () => {
    const planks = Array.from({ length: 20_001 }, (_, i) => stone(`s${i}`));
    expect(parseBuildFile(JSON.stringify({ planks }))).toEqual({ ok: false, error: 'Das Bauwerk hat zu viele Steine.' });
  });
});

describe('Abmelden', () => {
  const openPrivate = () => {
    projects.setCurrentAccount('konto-1');
    const own = projects.createProject('Geheime Burg', [stone('a')]);
    projects.markSynced(own.id, own.updatedAt, 'konto-1');
    session.openProject(projects.readProject(own.id)!);
    return own.id;
  };

  it('räumt das Bauwerk des Kontos aus einem offenen Editor', () => {
    openPrivate();
    projects.setCurrentAccount(null);
    projects.forgetSyncedProjects('konto-1');
    session.hidePrivateProject();
    const { planks, projectId, projectName } = useKaplaStore.getState();
    expect({ planks, projectId, projectName }).toEqual({ planks: [], projectId: null, projectName: 'Mein Bauwerk' });
    undo();
    expect(useKaplaStore.getState().planks).toEqual([]);
    vi.runAllTimers();
    expect(projects.listProjects()).toEqual([]);
  });

  it('sichert eine offene Änderung beim Konto statt für alle sichtbar', () => {
    const id = openPrivate();
    useKaplaStore.getState().putPlanks([stone('b', 1.5)]);
    projects.setCurrentAccount(null);
    projects.forgetSyncedProjects('konto-1');
    session.hidePrivateProject();
    vi.runAllTimers();
    expect(projects.listProjects()).toEqual([]);
    expect(projects.readStoredProject(id)).toMatchObject({ owner: 'konto-1' });
    projects.setCurrentAccount('konto-1');
    expect(projects.readProject(id)!.planks).toHaveLength(2);
  });

  it('räumt auch ein Bauwerk weg, das auf einem anderen Gerät gelöscht wurde', () => {
    const id = openPrivate();
    projects.forgetProject(id);
    session.detachProject(id);
    projects.setCurrentAccount(null);
    session.hidePrivateProject();
    expect(useKaplaStore.getState().planks).toEqual([]);
  });

  it('lässt Bauwerke ohne Konto offen', () => {
    projects.setCurrentAccount(null);
    const own = projects.createProject('Turm', [stone('a')]);
    session.openProject(own);
    session.hidePrivateProject();
    expect(useKaplaStore.getState().projectId).toBe(own.id);
  });
});
