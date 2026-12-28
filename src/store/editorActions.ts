import { formatNumber, stones, t } from '@/lib/i18n';
import { boundsOf, cachedBox, normalizeDeg, signedDeg } from '@/lib/geometry';
import { formatCm, type KaplaPlank, type PlankOrientation, type PlankPose, type Tilt } from '@/lib/kaplaConstants';
import { describeHeight, describePlace, describePlank, describePose, readingOrder } from '@/lib/describe';
import { speak } from './speech';
import { colorLabel, stockNotice } from '@/lib/stock';
import { WORLD_LIMIT, cleanCoord, posesCollide } from '@/lib/snapping';
import { plotFor, plotHalf } from '@/lib/worlds';
import { groundAxes } from '@/lib/viewAxes';
import { SYMMETRY_MODES, rotatePoseAround } from '@/lib/symmetry';
import { createId, useKaplaStore, type Carry, type HeldPose, type KaplaState, type Tool } from './useKaplaStore';

const state = useKaplaStore.getState;

/** Rand des Bauplatzes. In den Welten bestimmt ihn die gewählte Größe. */
export function buildLimit(s: Pick<KaplaState, 'backdrop' | 'plotSize' | 'planks'>): number {
  return s.backdrop === 'world' ? plotHalf(plotFor(s.plotSize, s.planks)) : WORLD_LIMIT;
}

export function selectedPlanks(): KaplaPlank[] {
  const { planks, selection } = state();
  if (selection.length === 0) return [];
  const ids = new Set(selection);
  return planks.filter((p) => ids.has(p.id));
}

/** Nächster Winkel in Drehrichtung. Krumme Werte rasten dabei auf das gewählte Raster ein. */
export function stepAngle(current: number, delta: number, step: number): number {
  if (Math.abs(delta) !== step) return current + delta;
  const ratio = current / step;
  const nearest = Math.round(ratio);
  if (Math.abs(ratio - nearest) < 1e-6) return (nearest + Math.sign(delta)) * step;
  return (delta > 0 ? Math.ceil(ratio) : Math.floor(ratio)) * step;
}

/** Ändert Lage oder Neigung und hält dabei die Unterkante auf ihrer Höhe. */
function reposed(plank: KaplaPlank, patch: Partial<PlankPose>): KaplaPlank {
  const next = { ...plank, ...patch };
  const lift = cachedBox(plank).min[1] - cachedBox(next).min[1];
  return { ...next, position: [next.position[0], cleanCoord(next.position[1] + lift), next.position[2]] };
}

/**
 * Wendet eine Änderung auf das an, was gerade "in der Hand" ist: getragene Steine,
 * die Auswahl oder den nächsten Stein.
 */
function transform(held: (h: HeldPose) => HeldPose, group: (planks: KaplaPlank[]) => KaplaPlank[]) {
  const s = state();
  if (s.carry) {
    const planks = group(s.carry.planks);
    const tangled = (list: KaplaPlank[]) => posesCollide(list.map(cachedBox), []);
    // Steckte die Gruppe schon vorher ineinander, bleibt sie beweglich.
    if (s.collisionMode === 'block' && tangled(planks) && !tangled(s.carry.planks)) {
      s.notify(t('So passen die Steine nicht zusammen'), true);
      return;
    }
    s.set({ carry: { ...s.carry, planks } });
    return;
  }
  const selected = s.tool === 'select' ? selectedPlanks() : [];
  if (selected.length === 0) {
    s.set({ held: held(s.held) });
    return;
  }
  const next = group(selected);
  if (s.collisionMode === 'block') {
    const ids = new Set(s.selection);
    const others = s.planks.filter((p) => !ids.has(p.id)).map(cachedBox);
    if (posesCollide(next.map(cachedBox), others)) {
      s.notify(t('Dafür ist hier kein Platz'), true);
      return;
    }
  }
  s.putPlanks(next);
  speak(describePose(next[0]!));
}

export function rotate(delta: number) {
  const { angleStep } = state();
  transform(
    (h) => ({ ...h, rotationY: normalizeDeg(stepAngle(h.rotationY, delta, angleStep)) }),
    (planks) => {
      const lead = planks[0]!;
      const bounds = boundsOf(planks.map(cachedBox))!;
      const single = planks.length === 1 || state().carry !== null;
      const cx = single ? lead.position[0] : (bounds.min[0] + bounds.max[0]) / 2;
      const cz = single ? lead.position[2] : (bounds.min[2] + bounds.max[2]) / 2;
      const turn = planks.length === 1 ? stepAngle(lead.rotationY, delta, angleStep) - lead.rotationY : delta;
      return planks.map((p) => {
        const pose = rotatePoseAround(p, turn, cx, cz);
        return { ...p, ...pose, position: [cleanCoord(pose.position[0]), p.position[1], cleanCoord(pose.position[2])] };
      });
    },
  );
}

export function tilt(direction: 1 | -1) {
  const { angleStep, tiltAxis } = state();
  const turned = (t: Tilt): Tilt => {
    const next: Tilt = [...t];
    const i = tiltAxis === 'pitch' ? 0 : 1;
    next[i] = signedDeg(stepAngle(next[i], direction * angleStep, angleStep));
    return next;
  };
  transform(
    (h) => ({ ...h, tilt: turned(h.tilt) }),
    (planks) => planks.map((p) => reposed(p, { tilt: turned(p.tilt) })),
  );
}

export function resetTilt() {
  transform(
    (h) => ({ ...h, tilt: [0, 0] }),
    (planks) => planks.map((p) => reposed(p, { tilt: [0, 0] })),
  );
}

export function setOrientation(orientation: PlankOrientation) {
  transform(
    (h) => ({ ...h, orientation }),
    (planks) => planks.map((p) => reposed(p, { orientation })),
  );
}

export function setColor(color: string) {
  const s = state();
  if (s.carry) {
    s.set({ carry: { ...s.carry, planks: s.carry.planks.map((p) => ({ ...p, color })) } });
    return;
  }
  const selected = s.tool === 'select' ? selectedPlanks() : [];
  if (selected.length === 0) s.set({ color });
  else {
    const changed = selected.filter((p) => p.color !== color).map((p) => ({ ...p, color }));
    const ids = new Set(changed.map((p) => p.id));
    const notice = stockNotice(s.planks, [...s.planks.filter((p) => !ids.has(p.id)), ...changed], s.stock);
    if (notice) {
      s.notify(notice, true);
      return;
    }
    s.putPlanks(changed);
    speak(colorLabel(color));
  }
}

const ARROWS = {
  ArrowUp: 'forward',
  ArrowDown: 'back',
  ArrowLeft: 'left',
  ArrowRight: 'right',
} as const;

/** Schiebt die Auswahl um ein Rastermaß. Die Richtung folgt der Kamera und bleibt auf dem Raster. */
export function nudgeSelection(key: string, far = false): boolean {
  const dir = ARROWS[key as keyof typeof ARROWS];
  if (!dir) return false;
  const s = state();
  if (s.carry || s.tool !== 'select') return false;
  const selected = selectedPlanks();
  if (selected.length === 0) return false;

  const { forward, right } = groundAxes();
  const axis = dir === 'forward' || dir === 'back' ? forward : right;
  const sign = dir === 'back' || dir === 'left' ? -1 : 1;
  const reach = far ? 5 : s.grid;
  const dx = axis[0] * sign * reach;
  const dz = axis[1] * sign * reach;
  const next = selected.map((p) => ({
    ...p,
    position: [cleanCoord(p.position[0] + dx), p.position[1], cleanCoord(p.position[2] + dz)] as KaplaPlank['position'],
  }));
  const limit = buildLimit(s);
  if (next.some((p) => Math.abs(p.position[0]) > limit || Math.abs(p.position[2]) > limit)) {
    s.notify(t('Hier endet der Bauplatz'), true);
    return true;
  }
  if (s.collisionMode === 'block') {
    const ids = new Set(s.selection);
    const others = s.planks.filter((p) => !ids.has(p.id)).map(cachedBox);
    if (posesCollide(next.map(cachedBox), others)) {
      s.notify(t('Dafür ist hier kein Platz'), true);
      return true;
    }
  }
  s.putPlanks(next);
  speak(`${describePlace(next[0]!.position)}, ${describeHeight(next[0]!)}`);
  return true;
}

let lastVisited: KaplaPlank | null = null;

/** Geht Stein für Stein durch das Bauwerk, von unten nach oben. */
export function selectNext(direction: 1 | -1) {
  const s = state();
  if (s.carry) return;
  if (s.planks.length === 0) {
    speak(t('Noch kein Stein im Bauwerk'));
    return;
  }
  // Wurde der letzte Stein gelöscht, geht es an seiner Stelle weiter.
  const from = selectedPlanks()[0] ?? lastVisited;
  const gone = from !== null && !s.planks.some((p) => p.id === from.id);
  const order = readingOrder(gone ? [...s.planks, from] : s.planks);
  const at = from ? order.findIndex((p) => p.id === from.id) : direction > 0 ? -1 : 0;
  const rest = order.filter((p) => !gone || p.id !== from.id);
  const target = gone && direction > 0 ? at : at + direction;
  const next = rest[(target + rest.length) % rest.length]!;
  lastVisited = next;
  if (s.tool !== 'select') setTool('select');
  s.set({ selection: [next.id] });
  speak(`${t('Stein {n} von {alle}', { n: rest.indexOf(next) + 1, alle: rest.length })}. ${describePlank(next)}`);
}

export function describeBuild() {
  const { planks, projectName, stability } = state();
  if (planks.length === 0) {
    speak(`${projectName}: ${t('Noch kein Stein im Bauwerk')}`);
    return;
  }
  const bounds = boundsOf(planks.map(cachedBox))!;
  const size = (axis: 0 | 1 | 2) => formatCm(bounds.max[axis] - bounds.min[axis]);
  const loose = stability?.planks === planks ? (stability.moved.length > 0 ? t('{steine} wackeln', { steine: stones(stability.moved.length) }) : t('Steht fest')) : '';
  speak(`${projectName}: ${t('{steine}, {ebenen} Ebenen. {breite} Zentimeter breit, {tiefe} tief, {hoehe} hoch.', { steine: stones(planks.length), ebenen: Math.max(...planks.map((p) => p.layer)), breite: size(0), tiefe: size(2), hoehe: size(1) })} ${loose}`);
}

export function setStep(step: number) {
  const next = Math.max(1, Math.round(step));
  state().putPlanks(selectedPlanks().filter((p) => p.step !== next).map((p) => ({ ...p, step: next })));
}

export function setTool(tool: Tool) {
  cancelCarry();
  state().set({ tool, selection: tool === 'select' ? state().selection : [], measure: { a: null, b: null } });
}

export function cycleSymmetry() {
  const s = state();
  const i = SYMMETRY_MODES.findIndex((m) => m.id === s.symmetry);
  const next = SYMMETRY_MODES[(i + 1) % SYMMETRY_MODES.length]!;
  s.set({ symmetry: next.id });
  s.notify(next.id === 'none' ? t('Symmetrie aus') : `${t('Symmetrie')}: ${t(next.hint)}`);
}

/** Mehr Steine in der Hand würden bei jeder Bewegung ruckeln. */
const MAX_CARRIED = 1000;

export function tooManyToCarry(count: number): boolean {
  if (count <= MAX_CARRIED) return false;
  state().notify(t('Höchstens {n} Steine passen auf einmal in die Hand', { n: formatNumber(MAX_CARRIED) }), true);
  return true;
}

/** Nimmt Kopien der Auswahl in die Hand. Gesetzt wird mit dem nächsten Klick. */
export function duplicateSelection() {
  const s = state();
  if (s.carry) return;
  const selected = selectedPlanks();
  if (selected.length === 0) {
    s.notify(t('Erst Steine auswählen, dann duplizieren'), true);
    return;
  }
  if (tooManyToCarry(selected.length)) return;
  const lowest = Math.min(...selected.map((p) => p.layer));
  const bounds = boundsOf(selected.map(cachedBox))!;
  const cx = (bounds.min[0] + bounds.max[0]) / 2;
  const cz = (bounds.min[2] + bounds.max[2]) / 2;
  const distance = (p: KaplaPlank) => Math.hypot(p.position[0] - cx, p.position[2] - cz);
  const lead = selected.filter((p) => p.layer === lowest).sort((a, b) => distance(a) - distance(b))[0]!;
  const copies = [lead, ...selected.filter((p) => p !== lead)].map((p) => ({ ...p, id: createId() }));
  s.set({ tool: 'select', carry: { kind: 'copy', planks: copies, grab: [0, 0] } });
}

/**
 * Spiegelt die Auswahl an ihrer eigenen Mitte.
 * `x` tauscht links und rechts, `z` tauscht vorn und hinten.
 */
export function mirrorSelection(axis: 'x' | 'z') {
  const s = state();
  if (s.carry || s.tool !== 'select') return;
  const selected = selectedPlanks();
  if (selected.length === 0) return;
  const bounds = boundsOf(selected.map(cachedBox))!;
  const cx = (bounds.min[0] + bounds.max[0]) / 2;
  const cz = (bounds.min[2] + bounds.max[2]) / 2;
  const next = selected.map((p) => {
    const mirrored =
      axis === 'x'
        ? {
            ...p,
            position: [cleanCoord(2 * cx - p.position[0]), p.position[1], p.position[2]] as KaplaPlank['position'],
            rotationY: normalizeDeg(-p.rotationY),
            tilt: [p.tilt[0], signedDeg(-p.tilt[1])] as KaplaPlank['tilt'],
          }
        : {
            ...p,
            position: [p.position[0], p.position[1], cleanCoord(2 * cz - p.position[2])] as KaplaPlank['position'],
            rotationY: normalizeDeg(-p.rotationY),
            tilt: [signedDeg(-p.tilt[0]), p.tilt[1]] as KaplaPlank['tilt'],
          };
    return mirrored;
  });
  if (s.collisionMode === 'block') {
    const ids = new Set(s.selection);
    const others = s.planks.filter((p) => !ids.has(p.id)).map(cachedBox);
    if (posesCollide(next.map(cachedBox), others)) {
      s.notify(t('Dafür ist hier kein Platz'), true);
      return;
    }
  }
  s.putPlanks(next);
}

export function cancelCarry() {
  if (state().carry) state().set({ carry: null });
}

export function deleteSelection() {
  cancelCarry();
  state().removePlanks(state().selection);
}

export function pickFrom(plank: KaplaPlank) {
  const s = state();
  s.set({
    held: { orientation: plank.orientation, rotationY: plank.rotationY, tilt: [...plank.tilt] },
    color: plank.color,
    tool: 'build',
    selection: [],
  });
  s.notify(t('Stein übernommen'));
}

function keepValidSelection() {
  const { planks, selection } = state();
  if (selection.length === 0) return;
  const ids = new Set(planks.map((p) => p.id));
  state().set({ selection: selection.filter((id) => ids.has(id)) });
}

export function undo() {
  cancelCarry();
  useKaplaStore.temporal.getState().undo();
  keepValidSelection();
}

export function redo() {
  cancelCarry();
  useKaplaStore.temporal.getState().redo();
  keepValidSelection();
}

let visibleCache: { planks: KaplaPlank[]; carry: Carry | null; result: KaplaPlank[] } | null = null;

/** Steine, die im Modell stehen. Gerade getragene Steine sind herausgenommen. */
export function standingPlanks({ planks, carry }: Pick<KaplaState, 'planks' | 'carry'>): KaplaPlank[] {
  if (!carry || carry.kind === 'copy') return planks;
  if (visibleCache?.planks === planks && visibleCache.carry === carry) return visibleCache.result;
  const ids = new Set(carry.planks.map((p) => p.id));
  const result = planks.filter((p) => !ids.has(p.id));
  visibleCache = { planks, carry, result };
  return result;
}
