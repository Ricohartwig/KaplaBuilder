import type { KaplaPlank } from '@/lib/kaplaConstants';
import { t } from '@/lib/i18n';
import { withLayers } from '@/lib/layers';
import type { Simulation } from '@/lib/physics';
import { stockNotice } from '@/lib/stock';
import { leaveStage } from './stageActions';
import { useKaplaStore, type SimControls } from './useKaplaStore';

/** Die laufende Simulation. Sie gehört der 3D-Szene, die Leiste liest nur das Ergebnis. */
export const liveSimulation: { current: Simulation | null } = { current: null };

export function setSim(patch: Partial<SimControls>) {
  const { sim, set } = useKaplaStore.getState();
  set({ sim: { ...sim, ...patch } });
}

export function restartSimulation() {
  setSim({ run: useKaplaStore.getState().sim.run + 1, running: true, wind: false, quakes: 0 });
}

/** Löst ein Beben aus. Die Szene hört auf die Zahl und startet es. */
export function startQuake() {
  setSim({ quakes: useKaplaStore.getState().sim.quakes + 1, running: true });
}

/**
 * Trägt das Ergebnis in den jetzigen Stand ein. Mitbauer können inzwischen weitergebaut haben: Was sie gesetzt
 * oder gelöscht haben, bleibt so.
 */
export function mergeResult(now: readonly KaplaPlank[], start: readonly KaplaPlank[], result: readonly KaplaPlank[]): KaplaPlank[] {
  const before = new Map(start.map((p) => [p.id, p]));
  const after = new Map(result.map((p) => [p.id, p]));
  const kept = now.flatMap((p) => {
    const was = before.get(p.id);
    if (!was) return [p];
    const next = after.get(p.id);
    if (!next) return [];
    return [next === was ? p : { ...p, position: next.position, rotationY: next.rotationY, tilt: next.tilt, orientation: next.orientation }];
  });
  return [...kept, ...result.filter((p) => !before.has(p.id))];
}

/** Übernimmt den Zustand aus der Simulation als einen Schritt, den man rückgängig machen kann. */
export function adoptSimulation() {
  const simulation = liveSimulation.current;
  if (!simulation) return;
  const s = useKaplaStore.getState();
  const next = mergeResult(s.planks, simulation.start, simulation.toPlanks());
  const notice = stockNotice(s.planks, next, s.stock);
  if (notice) {
    s.notify(notice, true);
    return;
  }
  useKaplaStore.setState({ planks: withLayers(next) });
  leaveStage();
  s.notify(t('Übernommen. Mit Strg+Z kommt der alte Stand zurück'));
}
