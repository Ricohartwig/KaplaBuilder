import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NATURAL_COLOR, type KaplaPlank } from '@/lib/kaplaConstants';

const disk = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (key: string) => disk.get(key) ?? null,
  setItem: (key: string, value: string) => void disk.set(key, value),
  removeItem: (key: string) => void disk.delete(key),
});

const { STORAGE_KEY, loadProject, useKaplaStore } = await import('@/store/useKaplaStore');
const actions = await import('@/store/editorActions');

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
  return (JSON.parse(disk.get(STORAGE_KEY)!) as { state: { planks: KaplaPlank[] } }).state.planks.map((p) => p.id);
};

beforeEach(() => {
  vi.useFakeTimers();
  useKaplaStore.setState({ planks: [], selection: [], carry: null, tool: 'build', collisionMode: 'block', toast: null });
  useKaplaStore.temporal.getState().clear();
});
afterEach(() => void vi.useRealTimers());

describe('Speichern', () => {
  it('sichert auch Rückgängig und Wiederholen', () => {
    useKaplaStore.getState().putPlanks([stone('a', 0.5)]);
    useKaplaStore.getState().putPlanks([stone('b', 1.5)]);
    expect(saved()).toEqual(['a', 'b']);
    actions.undo();
    expect(saved()).toEqual(['a']);
    actions.redo();
    expect(saved()).toEqual(['a', 'b']);
  });

  it('lädt ein Projekt, ohne dass sich das Laden rückgängig machen lässt', async () => {
    useKaplaStore.getState().putPlanks([stone('a', 0.5)]);
    saved();
    await loadProject();
    expect(useKaplaStore.getState().planks.map((p) => p.id)).toEqual(['a']);
    expect(useKaplaStore.temporal.getState().pastStates).toHaveLength(0);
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
