import { t } from '@/lib/i18n';
import { boundsOf, cachedBox } from '@/lib/geometry';
import type { KaplaPlank } from '@/lib/kaplaConstants';
import { lastStep, planSteps } from '@/lib/stepPlanner';
import { cancelCarry } from './editorActions';
import { useKaplaStore, type KaplaState } from './useKaplaStore';

const state = useKaplaStore.getState;
const REST = { explosion: 0, spread: 0, selection: [], simStatus: { moved: [], resting: false, quaking: false } };

export function enterSteps() {
  const s = state();
  if (s.planks.length === 0) return;
  cancelCarry();
  // Wer einfach drauflosgebaut hat, bekommt gleich eine brauchbare Anleitung statt eines einzigen Schritts.
  if (lastStep(s.planks) === 1 && s.planks.length > s.maxPerStep) replanSteps();
  state().set({ ...REST, walkMode: false, stage: 'steps', shownStep: lastStep(state().planks) });
}

/** Öffnet den Bauplan. Ein ungeordnetes Bauwerk wird vorher in Schritte geteilt. */
export function openPlan() {
  const s = state();
  if (s.planks.length === 0) return;
  cancelCarry();
  if (lastStep(s.planks) === 1 && s.planks.length > s.maxPerStep) replanSteps();
  s.set({ planOpen: true });
}

export function enterSimulation() {
  if (state().planks.length === 0) return;
  cancelCarry();
  const { sim } = state();
  state().set({ ...REST, walkMode: false, stage: 'sim', sim: { ...sim, running: true, slow: false, tool: 'push', run: sim.run + 1, wind: false, quakes: 0 } });
}

export function leaveStage() {
  state().set({ ...REST, stage: 'edit' });
}

export function showStep(step: number) {
  const last = lastStep(state().planks);
  state().set({ shownStep: Math.min(last, Math.max(1, step)) });
}

export function replanSteps() {
  const s = state();
  const changed = planSteps(s.planks, s.maxPerStep);
  s.putPlanks(changed);
  const total = lastStep(state().planks);
  s.set({ shownStep: total, activeStep: total });
  s.notify(changed.length > 0 ? t('In {n} Schritte eingeteilt', { n: total }) : t('Die Schritte passen schon'));
}

/** Zieht Ebenen nach oben und Steine nach außen auseinander. */
export function explode(planks: readonly KaplaPlank[], explosion: number, spread: number): KaplaPlank[] {
  if (explosion === 0 && spread === 0) return planks as KaplaPlank[];
  const bounds = boundsOf(planks.map(cachedBox));
  if (!bounds) return [];
  const gap = explosionGap(planks, explosion);
  const cx = (bounds.min[0] + bounds.max[0]) / 2;
  const cz = (bounds.min[2] + bounds.max[2]) / 2;
  return planks.map((p) => {
    const [x, y, z] = p.position;
    return { ...p, position: [x + (x - cx) * spread, y + (p.layer - 1) * gap, z + (z - cz) * spread] };
  });
}

/** Abstand je Ebene. Bei sehr vielen Ebenen kleiner, damit das Bild nicht endlos hoch wird. */
export function explosionGap(planks: readonly KaplaPlank[], explosion: number): number {
  const layers = planks.reduce((n, p) => Math.max(n, p.layer), 1);
  return explosion * Math.min(8, 160 / layers);
}

let cache: { key: unknown[]; result: KaplaPlank[] } | null = null;

/** Die Steine, wie sie gerade gezeigt werden: beim Bauen alle, sonst bis zum gewählten Schritt und auseinandergezogen. */
export function presentedPlanks(s: KaplaState): KaplaPlank[] {
  if (s.stage !== 'steps') return s.planks;
  const key = [s.planks, s.shownStep, s.explosion, s.spread];
  if (cache?.key.every((k, i) => k === key[i])) return cache.result;
  const result = explode(s.planks, s.explosion, s.spread).filter((p) => p.step <= s.shownStep);
  cache = { key, result };
  return result;
}
