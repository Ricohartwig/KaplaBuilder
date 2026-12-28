import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { KaplaPlank } from '@/lib/kaplaConstants';
import type { Wire } from '@/lib/together/wire';

const sent: { t: string; list?: unknown[][]; stones?: number }[] = [];
let connect: (() => void)[] = [];
let closed = 0;

vi.stubGlobal('window', { addEventListener() {}, removeEventListener() {}, location: { hash: '', pathname: '/bauen', search: '' }, history: { replaceState() {} } });
vi.stubGlobal('document', { addEventListener() {}, visibilityState: 'visible' });
vi.mock('@/lib/together/wire', async (original) => ({
  ...(await original<object>()),
  openWire: () =>
    new Promise<Wire>((done) =>
      connect.push(() => done({ send: (m) => void sent.push(m as (typeof sent)[number]), listen: () => {}, connected: (h) => h(), close: () => void closed++ })),
    ),
}));

const { leaveRoom, startRoom, useTogether } = await import('@/store/together');
const { openDraft } = await import('@/store/projectSession');
const { useKaplaStore } = await import('@/store/useKaplaStore');

const stone = (id: string): KaplaPlank => ({ id, position: [0, 0.5, 0], rotationY: 0, tilt: [0, 0], orientation: 'flat', color: '#E3C396', step: 1, layer: 1 });
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

describe('Raum öffnen', () => {
  beforeEach(() => {
    leaveRoom();
    sent.length = 0;
    connect = [];
    closed = 0;
  });

  it('teilt das Bauwerk, das beim Einladen offen war', async () => {
    openDraft('Geteilt', [stone('a')]);
    const started = startRoom();
    connect[0]!();
    await started;
    expect(useTogether.getState().code).not.toBeNull();
    expect(sent.find((m) => m.t === 'here')?.stones).toBe(1);
  });

  it('teilt nichts, wenn beim Verbinden ein anderes Bauwerk aufgeht', async () => {
    openDraft('Geteilt', [stone('a')]);
    const started = startRoom();
    openDraft('Privat', [stone('geheim-1'), stone('geheim-2')]);
    connect[0]!();
    await started;
    await settle();
    expect(sent).toEqual([]);
    expect(closed).toBe(1);
    expect(useTogether.getState()).toMatchObject({ state: 'off', code: null });
    useKaplaStore.getState().addPlanks([stone('geheim-3')]);
    expect(sent).toEqual([]);
  });

  it('beendet einen überholten Versuch, wenn gleich noch einmal eingeladen wird', async () => {
    openDraft('Geteilt', [stone('a')]);
    const first = startRoom();
    const second = startRoom();
    connect[1]!();
    await second;
    const { code } = useTogether.getState();
    connect[0]!();
    await first;
    expect(closed).toBe(1);
    expect(useTogether.getState().code).toBe(code);
  });
});
