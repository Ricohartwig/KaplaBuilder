import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NATURAL_COLOR, type KaplaPlank } from '@/lib/kaplaConstants';

const disk = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (key: string) => disk.get(key) ?? null,
  setItem: (key: string, value: string) => void disk.set(key, value),
  removeItem: (key: string) => void disk.delete(key),
  key: (i: number) => [...disk.keys()][i] ?? null,
  get length() {
    return disk.size;
  },
});

const { loadSettings, useKaplaStore } = await import('@/store/useKaplaStore');
const { STORAGE_KEY, listProjects, removeProject } = await import('@/lib/projects');
const { closeProject, openDraft, openProject } = await import('@/store/projectSession');
const actions = await import('@/store/editorActions');
const { setViewTheta } = await import('@/lib/viewAxes');

const stone = (id: string, y: number): KaplaPlank => ({
  id,
  position: [0, y, 0],
  rotationY: 0,
  tilt: [0, 0],
  orientation: 'flat',
  color: NATURAL_COLOR,
  step: 1,
  layer: 1,
});

const saved = () => {
  vi.runAllTimers();
  return listProjects()[0]!.planks.map((p) => p.id);
};

beforeEach(() => {
  vi.useFakeTimers();
  useKaplaStore.setState({ planks: [], selection: [], carry: null, tool: 'build', collisionMode: 'block', toast: null });
  useKaplaStore.temporal.getState().clear();
});
afterEach(() => void vi.useRealTimers());

describe('Speichern', () => {
  beforeEach(() => {
    for (const p of listProjects()) removeProject(p.id);
    openDraft();
  });
  afterEach(() => closeProject());

  it('sichert auch Rückgängig und Wiederholen', () => {
    useKaplaStore.getState().putPlanks([stone('a', 0.5)]);
    useKaplaStore.getState().putPlanks([stone('b', 1.5)]);
    expect(saved()).toEqual(['a', 'b']);
    actions.undo();
    expect(saved()).toEqual(['a']);
    actions.redo();
    expect(saved()).toEqual(['a', 'b']);
  });

  it('lädt ein Projekt, ohne dass sich das Laden rückgängig machen lässt', () => {
    useKaplaStore.getState().putPlanks([stone('a', 0.5)]);
    saved();
    openProject(listProjects()[0]!);
    expect(useKaplaStore.getState().planks.map((p) => p.id)).toEqual(['a']);
    expect(useKaplaStore.temporal.getState().pastStates).toHaveLength(0);
  });
});

describe('Nachrücken', () => {
  it('schiebt die Auswahl um ein Rastermaß und lässt sich rückgängig machen', () => {
    setViewTheta(0);
    useKaplaStore.setState({ tool: 'select', grid: 1, selection: ['a'], planks: [stone('a', 0.5)] });
    expect(actions.nudgeSelection('ArrowRight')).toBe(true);
    expect(useKaplaStore.getState().planks[0]!.position).toEqual([1, 0.5, 0]);
    actions.undo();
    expect(useKaplaStore.getState().planks[0]!.position).toEqual([0, 0.5, 0]);
  });

  it('nimmt das eingestellte Raster und bewegt mehrere Steine gemeinsam', () => {
    setViewTheta(0);
    useKaplaStore.setState({
      tool: 'select',
      grid: 0.5,
      selection: ['a', 'b'],
      planks: [stone('a', 0.5), { ...stone('b', 0.5), position: [4, 0.5, 2] }],
    });
    actions.nudgeSelection('ArrowUp');
    const [a, b] = useKaplaStore.getState().planks;
    expect(a!.position).toEqual([0, 0.5, -0.5]);
    expect(b!.position).toEqual([4, 0.5, 1.5]);
  });

  it('bleibt stehen, wenn der Platz belegt ist', () => {
    setViewTheta(0);
    useKaplaStore.setState({
      tool: 'select',
      grid: 1,
      collisionMode: 'block',
      selection: ['a'],
      planks: [stone('a', 0.5), { ...stone('b', 0.5), position: [3, 0.5, 0] }],
    });
    actions.nudgeSelection('ArrowRight');
    expect(useKaplaStore.getState().planks[0]!.position).toEqual([0, 0.5, 0]);
    expect(useKaplaStore.getState().toast?.text).toBe('Dafür ist hier kein Platz');
  });

  it('tut nichts ohne Auswahl', () => {
    useKaplaStore.setState({ tool: 'select', selection: [], planks: [stone('a', 0.5)] });
    expect(actions.nudgeSelection('ArrowLeft')).toBe(false);
    expect(useKaplaStore.getState().planks[0]!.position).toEqual([0, 0.5, 0]);
  });
});

describe('Studiofarbe', () => {
  it('startet im dunklen Studio', () => {
    expect(useKaplaStore.getState().theme).toBe('dark');
  });

  it('zeigt ohne Wahl nur die normale Ansicht', () => {
    expect(useKaplaStore.getState().splitView).toBe(false);
  });

  it('blendet den Schwerpunkt erst nach dem Einschalten ein', () => {
    expect(useKaplaStore.getState().showCenter).toBe(false);
  });

  it('stellt ein altes helles Studio einmal auf dunkel', async () => {
    disk.set(
      STORAGE_KEY,
      JSON.stringify({ state: { planks: [stone('a', 0.5)], theme: 'light', projectName: 'Mein Bauwerk' }, version: 1 }),
    );
    await loadSettings();
    expect(useKaplaStore.getState().theme).toBe('dark');
  });

  it('behält ein später gewähltes helles Studio', async () => {
    disk.set(
      STORAGE_KEY,
      JSON.stringify({ state: { planks: [stone('a', 0.5)], theme: 'light', projectName: 'Mein Bauwerk' }, version: 2 }),
    );
    await loadSettings();
    expect(useKaplaStore.getState().theme).toBe('light');
  });
});

describe('Spiegeln', () => {
  it('tauscht zwei Steine links und rechts um die Mitte der Auswahl', () => {
    useKaplaStore.setState({
      tool: 'select',
      collisionMode: 'block',
      selection: ['a', 'b'],
      planks: [
        { ...stone('a', 0.5), position: [-4, 0.5, 0], rotationY: 0 },
        { ...stone('b', 0.5), position: [4, 0.5, 0], rotationY: 0 },
      ],
    });
    actions.mirrorSelection('x');
    const [a, b] = useKaplaStore.getState().planks;
    expect(a!.position[0]).toBeCloseTo(4);
    expect(b!.position[0]).toBeCloseTo(-4);
    expect(a!.rotationY).toBeCloseTo(0);

    useKaplaStore.setState({
      planks: [
        { ...stone('a', 0.5), position: [-4, 0.5, 0], rotationY: 30 },
        { ...stone('b', 0.5), position: [4, 0.5, 0], rotationY: 30 },
      ],
    });
    actions.mirrorSelection('x');
    expect(useKaplaStore.getState().planks[0]!.rotationY).toBeCloseTo(330);
  });

  it('lässt die Auswahl stehen, wenn das Spiegeln in einen anderen Stein läuft', () => {
    useKaplaStore.setState({
      tool: 'select',
      collisionMode: 'block',
      selection: ['a', 'b'],
      planks: [
        { ...stone('a', 0.5), position: [-4, 0.5, 0] },
        { ...stone('b', 0.5), position: [0, 0.5, 0] },
        { ...stone('c', 0.5), position: [0, 0.5, 0] },
      ],
    });
    actions.mirrorSelection('x');
    expect(useKaplaStore.getState().planks[0]!.position[0]).toBeCloseTo(-4);
    expect(useKaplaStore.getState().toast?.text).toBe('Dafür ist hier kein Platz');
  });
});

describe('Getragene Gruppe', () => {
  const carried = () => useKaplaStore.getState().carry!.planks.map((p) => p.orientation);

  it('lässt sich nicht so umlegen, dass ihre Steine ineinanderstecken', () => {
    useKaplaStore.setState({ tool: 'select', carry: { kind: 'copy', planks: [stone('a', 0.5), stone('b', 1.5)], grab: [0, 0] } });
    actions.setOrientation('edge');
    expect(carried()).toEqual(['flat', 'flat']);
    expect(useKaplaStore.getState().toast).not.toBeNull();
    useKaplaStore.setState({ collisionMode: 'warn' });
    actions.setOrientation('edge');
    expect(carried()).toEqual(['edge', 'edge']);
  });
});
