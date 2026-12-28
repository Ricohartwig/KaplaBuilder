import { cachedBox, dot, footprint, normalizeDeg, type Bounds, type Vec2, boundsOf } from '../geometry';
import { ORIENTATIONS, UNIT_MM, type KaplaPlank, type PlankOrientation } from '../kaplaConstants';
import { missingStones } from '../stock';
import { rotatePoseAround } from '../symmetry';
import { lastStep } from '../stepPlanner';

export { missingStones };

/** Ein Bild der Anleitung. Fasst bei Wiederholungen mehrere Bauschritte zusammen. */
export interface PlanStep {
  from: number;
  to: number;
  fresh: KaplaPlank[];
  /** Was vorher schon steht. Erst beim Lesen zusammengestellt, sonst läge jeder Zwischenstand einzeln im Speicher. */
  readonly earlier: KaplaPlank[];
  /** Drehung von Lage zu Lage in Grad, wenn der vorherige Schritt wiederholt wird */
  repeat: { times: number; turn: number } | null;
}

export interface PartCount {
  orientation: PlankOrientation;
  color: string;
  count: number;
}

/** Mehr Bilder ergeben kein brauchbares Heft und passen nicht in den Speicher. */
export const MAX_PICTURES = 1000;
/** Größere Lagen fasst niemand als „n× wiederholen“ zusammen, der Vergleich würde aber lange dauern. */
const MAX_REPEATED = 64;
/** So viele Blätter hat ein Legebogen höchstens, gut drei mal vier Meter. */
const MAX_SHEETS = 300;

const near = (a: number, b: number) => Math.abs(a - b) < 0.01;
/** Ein Stein sieht nach einer halben Drehung gleich aus. */
const halfTurn = (deg: number) => {
  const r = normalizeDeg(deg) % 180;
  return r > 179.99 ? 0 : r;
};
/** Kürzester Weg, mit Vorzeichen */
const signedHalf = (deg: number) => {
  const r = halfTurn(deg);
  return r > 90.005 ? r - 180 : r;
};

/** Drehung, die Schritt `a` um seine Mitte in Schritt `b` überführt, oder null. */
function turnBetween(a: readonly KaplaPlank[], b: readonly KaplaPlank[]): number | null {
  if (a.length !== b.length || a.length === 0 || a.length > MAX_REPEATED) return null;
  if (![...a, ...b].every((p) => p.tilt[0] === 0 && p.tilt[1] === 0)) return null;
  const middle = (list: readonly KaplaPlank[], i: 0 | 1 | 2) => list.reduce((s, p) => s + p.position[i], 0) / list.length;
  const [cx, cy, cz] = [middle(a, 0), middle(a, 1), middle(a, 2)];
  if (!near(cx, middle(b, 0)) || !near(cz, middle(b, 2))) return null;
  const rise = middle(b, 1) - cy;
  if (rise < 0.5) return null;
  const turns = [...new Set(b.map((p) => Math.round(signedHalf(p.rotationY - a[0]!.rotationY) * 100) / 100))];
  turns.sort((x, y) => Math.abs(x) - Math.abs(y));
  const matches = (turn: number) => {
    const open = [...b];
    return a.every((p) => {
      const moved = rotatePoseAround(p, turn, cx, cz);
      const i = open.findIndex(
        (q) =>
          q.orientation === p.orientation &&
          q.color === p.color &&
          near(q.position[0], moved.position[0]) &&
          near(q.position[1], p.position[1] + rise) &&
          near(q.position[2], moved.position[2]) &&
          Math.abs(signedHalf(q.rotationY - moved.rotationY)) < 0.02,
      );
      if (i >= 0) open.splice(i, 1);
      return i >= 0;
    });
  };
  return turns.find(matches) ?? null;
}

/** Baut die Bilderfolge. Ab zwei gleichen Folgeschritten entsteht ein Bild „n× wiederholen“. */
export function planPictures(planks: readonly KaplaPlank[]): PlanStep[] {
  const total = lastStep(planks);
  const groups = Array.from({ length: total }, (): KaplaPlank[] => []);
  for (const p of planks) groups[p.step - 1]!.push(p);
  const result: PlanStep[] = [];
  const picture = (from: number, to: number, fresh: KaplaPlank[], repeat: PlanStep['repeat']): PlanStep => ({
    from,
    to,
    fresh,
    repeat,
    get earlier() {
      return planks.filter((p) => p.step < from);
    },
  });
  let i = 0;
  while (i < total) {
    const fresh = groups[i]!;
    if (fresh.length === 0) {
      i++;
      continue;
    }
    result.push(picture(i + 1, i + 1, fresh, null));
    const turn = i + 1 < total ? turnBetween(fresh, groups[i + 1]!) : null;
    let end = i;
    while (turn !== null && end + 1 < total) {
      const next = turnBetween(groups[end]!, groups[end + 1]!);
      if (next === null || !near(next, turn)) break;
      end++;
    }
    if (end - i >= 2) {
      result.push(picture(i + 2, end + 1, groups.slice(i + 1, end + 1).flat(), { times: end - i, turn: turn! }));
      i = end + 1;
    } else i++;
  }
  return result;
}

export function countParts(planks: readonly KaplaPlank[]): PartCount[] {
  const counts = new Map<string, PartCount>();
  for (const { orientation, color } of planks) {
    const key = orientation + color;
    const entry = counts.get(key) ?? { orientation, color, count: 0 };
    entry.count++;
    counts.set(key, entry);
  }
  const order = (o: PlankOrientation) => ORIENTATIONS.findIndex((x) => x.id === o);
  return [...counts.values()].sort((a, b) => order(a.orientation) - order(b.orientation) || b.count - a.count);
}

/** Winkel der langen Steinachse zum Boden in Grad. */
export function slopeOf(plank: KaplaPlank): number {
  const box = cachedBox(plank);
  const long = box.ax[plank.orientation === 'upright' ? 1 : 2];
  return Math.round((Math.asin(Math.min(1, Math.abs(dot(long, [0, 1, 0])))) * 180) / Math.PI);
}

export const isTilted = (p: KaplaPlank) => p.tilt[0] !== 0 || p.tilt[1] !== 0;

export function estimate(planks: readonly KaplaPlank[]): { minutes: number; level: 'Anfänger' | 'Fortgeschritten' | 'Meister' } {
  const tilted = planks.filter(isTilted).length;
  const height = boundsOf(planks.map(cachedBox))?.max[1] ?? 0;
  const minutes = Math.max(5, Math.ceil((planks.length * 15 + tilted * 30) / 300) * 5);
  const points = (planks.length > 60 ? 1 : 0) + (planks.length > 200 ? 1 : 0) + (tilted > 0 ? 1 : 0) + (height > 60 ? 1 : 0);
  return { minutes, level: points === 0 ? 'Anfänger' : points <= 2 ? 'Fortgeschritten' : 'Meister' };
}

export interface Sheet {
  column: number;
  row: number;
  /** Linke obere Ecke im Modell, in mm */
  x: number;
  z: number;
}

export interface GroundPlan {
  outlines: { points: Vec2[]; color: string }[];
  sheets: Sheet[];
  columns: number;
  rows: number;
  bounds: { x: number; z: number; width: number; depth: number };
}

/** Teilt die Bodensteine in Originalgröße auf Blätter mit nutzbarer Fläche `width` × `height` (mm) auf. null, wenn es zu viele würden. */
export function groundPlan(planks: readonly KaplaPlank[], width: number, height: number, overlap: number): GroundPlan | null {
  const ground = planks.filter((p) => cachedBox(p).min[1] < 0.02);
  const bounds: Bounds | null = boundsOf(ground.map(cachedBox));
  if (!bounds) return null;
  const outlines = ground.map((p) => ({
    points: footprint(cachedBox(p)).map(([x, z]): Vec2 => [x * UNIT_MM, z * UNIT_MM]),
    color: p.color,
  }));
  const w = (bounds.max[0] - bounds.min[0]) * UNIT_MM;
  const d = (bounds.max[2] - bounds.min[2]) * UNIT_MM;
  const fit = (size: number, page: number) => Math.max(1, Math.ceil((size + 4 - overlap) / (page - overlap)));
  const columns = fit(w, width);
  const rows = fit(d, height);
  if (columns * rows > MAX_SHEETS) return null;
  const spanX = width + (columns - 1) * (width - overlap);
  const spanZ = height + (rows - 1) * (height - overlap);
  const x0 = ((bounds.min[0] + bounds.max[0]) / 2) * UNIT_MM - spanX / 2;
  const z0 = ((bounds.min[2] + bounds.max[2]) / 2) * UNIT_MM - spanZ / 2;
  const sheets: Sheet[] = [];
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const x = x0 + column * (width - overlap);
      const z = z0 + row * (height - overlap);
      const used = outlines.some(({ points }) => {
        const xs = points.map((p) => p[0]);
        const zs = points.map((p) => p[1]);
        return Math.max(...xs) > x && Math.min(...xs) < x + width && Math.max(...zs) > z && Math.min(...zs) < z + height;
      });
      if (used) sheets.push({ column, row, x, z });
    }
  }
  return { outlines, sheets, columns, rows, bounds: { x: x0, z: z0, width: spanX, depth: spanZ } };
}
