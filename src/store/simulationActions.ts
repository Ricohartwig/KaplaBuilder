import { withLayers } from '@/lib/layers';
import type { Simulation } from '@/lib/physics';
import { leaveStage } from './stageActions';
import { useKaplaStore, type SimControls } from './useKaplaStore';

/** Die laufende Simulation. Sie gehört der 3D-Szene, die Leiste liest nur das Ergebnis. */
export const liveSimulation: { current: Simulation | null } = { current: null };

export function setSim(patch: Partial<SimControls>) {
  const { sim, set } = useKaplaStore.getState();
  set({ sim: { ...sim, ...patch } });
}

export function restartSimulation() {
  setSim({ run: useKaplaStore.getState().sim.run + 1, running: true });
}

/** Übernimmt den Zustand aus der Simulation als einen Schritt, den man rückgängig machen kann. */
export function adoptSimulation() {
  const simulation = liveSimulation.current;
  if (!simulation) return;
  const s = useKaplaStore.getState();
  useKaplaStore.setState({ planks: withLayers(simulation.toPlanks()) });
  leaveStage();
  s.notify('Übernommen. Mit Strg+Z kommt der alte Stand zurück');
}
