import { boundsOf, cachedBox } from './geometry';
import { UNIT_CM, type KaplaPlank } from './kaplaConstants';

/** Welten und Bauplätze. Dieselben Stellen gelten fürs Bild und fürs Laufen. */

export type WorldId = 'wald' | 'inseln' | 'riff';
export type PlotSize = 'klein' | 'mittel' | 'gross';

export const WORLDS: { id: WorldId; label: string; hint: string }[] = [
  { id: 'wald', label: 'Pilzwald', hint: 'Lichtung zwischen Riesenpilzen' },
  { id: 'inseln', label: 'Wolkeninseln', hint: 'Hoch über dem Wolkenmeer' },
  { id: 'riff', label: 'Korallenriff', hint: 'Auf dem Grund des Meeres' },
];

/** `half` ist der Abstand von der Mitte bis zum Rand, bis zu dem sich Steine setzen lassen. */
export const PLOTS: { id: PlotSize; label: string; half: number }[] = [
  { id: 'klein', label: 'Klein', half: 45 },
  { id: 'mittel', label: 'Mittel', half: 90 },
  { id: 'gross', label: 'Groß', half: 150 },
];

export const isWorld = (v: unknown): v is WorldId => WORLDS.some((w) => w.id === v);
export const isPlotSize = (v: unknown): v is PlotSize => PLOTS.some((p) => p.id === v);
export const plotHalf = (size: PlotSize): number => PLOTS.find((p) => p.id === size)!.half;
/** Runder Platz, der das quadratische Baufeld samt überstehender Steine fasst. */
export const plotRadius = (size: PlotSize): number => plotHalf(size) * Math.SQRT2 + 12;

export function plotText(size: PlotSize): string {
  const side = Math.round(plotHalf(size) * 2 * UNIT_CM);
  return `${side} × ${side} cm`;
}

const fitting = new WeakMap<readonly KaplaPlank[], PlotSize>();

/** Kleinster Platz, auf den alle Steine passen. */
function smallestPlot(planks: readonly KaplaPlank[]): PlotSize {
  const hit = fitting.get(planks);
  if (hit) return hit;
  const bounds = boundsOf(planks.map(cachedBox));
  const reach = bounds ? Math.max(...[0, 2].flatMap((i) => [Math.abs(bounds.min[i]!), Math.abs(bounds.max[i]!)])) : 0;
  // Ein Stein darf bis zur Hälfte über den Rand ragen, gemessen wird an seiner Mitte.
  const size = (PLOTS.find((p) => reach <= p.half + 8) ?? PLOTS[PLOTS.length - 1]!).id;
  fitting.set(planks, size);
  return size;
}

/** Der gewählte Platz, oder ein größerer, wenn das Bauwerk schon über ihn hinausgeht. */
export function plotFor(chosen: PlotSize, planks: readonly KaplaPlank[]): PlotSize {
  const needed = smallestPlot(planks);
  return plotHalf(needed) > plotHalf(chosen) ? needed : chosen;
}

export function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Spot {
  x: number;
  z: number;
  scale: number;
  turn: number;
  tint: number;
}

interface Disc {
  x: number;
  z: number;
  r: number;
}

/** Streut Dinge in einen Ring, ohne dass sie einander oder schon belegten Stellen zu nahe kommen. */
function strew(rand: () => number, taken: Disc[], count: number, from: number, to: number, size: number, scale: [number, number]): Spot[] {
  const spots: Spot[] = [];
  for (let tries = 0; spots.length < count && tries < count * 30; tries++) {
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(from * from + rand() * (to * to - from * from));
    const s = scale[0] + rand() * (scale[1] - scale[0]);
    const spot = { x: Math.cos(a) * r, z: Math.sin(a) * r, scale: s, turn: rand() * Math.PI * 2, tint: rand() };
    if (size > 0) {
      if (taken.some((t) => Math.hypot(t.x - spot.x, t.z - spot.z) < t.r + size * s)) continue;
      taken.push({ x: spot.x, z: spot.z, r: size * s });
    } else if (taken.some((t) => Math.hypot(t.x - spot.x, t.z - spot.z) < t.r * 0.7)) continue;
    spots.push(spot);
  }
  return spots;
}

/** Ein einzelnes Ding auf einem festen Winkel, direkt am Platz. */
function setPiece(taken: Disc[], degrees: number, distance: number, r: number, turn = 0): Spot & { r: number } {
  const a = (degrees * Math.PI) / 180;
  const spot = { x: Math.cos(a) * distance, z: Math.sin(a) * distance, scale: 1, turn, tint: 0.5, r };
  taken.push({ x: spot.x, z: spot.z, r });
  return spot;
}

/** Winkel, unter dem ein Ding auf dem Platz „nach vorn“ schaut */
const facing = (degrees: number) => -((degrees * Math.PI) / 180) - Math.PI / 2;

export interface Collider {
  x: number;
  z: number;
  r: number;
  h: number;
}

function forest(size: PlotSize) {
  const rand = random(11);
  const inner = plotRadius(size);
  const taken: Disc[] = [];
  const pond = setPiece(taken, 205, inner + 78, 50);
  const houses = [
    setPiece(taken, -62, inner + 62, 26, facing(-62)),
    setPiece(taken, -98, inner + 118, 26, facing(-98)),
    setPiece(taken, 152, inner + 150, 26, facing(152)),
  ];
  // Der Weg vom Startpunkt der Figur zum Platz bleibt frei.
  setPiece(taken, 90, inner + 30, 34);
  const log = setPiece(taken, 18, inner + 42, 24, 0.5);
  const mushrooms = strew(rand, taken, 34, inner + 22, inner + 330, 13, [0.55, 1.5]);
  const trees = strew(rand, taken, 46, inner + 110, 590, 22, [0.75, 1.45]);
  const rocks = strew(rand, taken, 30, inner + 14, 560, 6, [0.8, 2.6]);
  const giants = strew(rand, [], 62, 640, 1050, 44, [0.7, 1.35]);
  const ferns = strew(rand, taken, 130, inner + 10, 560, 0, [0.7, 1.7]);
  const grass = strew(rand, taken, 1100, inner + 3, 520, 0, [0.6, 1.6]);
  const flowers = strew(rand, taken, 260, inner + 5, 420, 0, [0.7, 1.5]);
  const small = strew(rand, taken, 120, inner + 4, 420, 0, [0.5, 1.4]);
  const colliders: Collider[] = [
    { x: pond.x, z: pond.z, r: 44, h: 4 },
    ...houses.map((h) => ({ x: h.x, z: h.z, r: 13, h: 60 })),
    { x: log.x, z: log.z, r: 14, h: 11 },
    ...mushrooms.map((m) => ({ x: m.x, z: m.z, r: 3.4 * m.scale, h: 30 * m.scale })),
    ...trees.map((t) => ({ x: t.x, z: t.z, r: 5.6 * t.scale, h: 90 * t.scale })),
    ...rocks.map((r) => ({ x: r.x, z: r.z, r: 3.6 * r.scale, h: 4 * r.scale })),
  ];
  return { pond, houses, log, mushrooms, trees, rocks, giants, ferns, grass, flowers, small, colliders };
}

function islands(size: PlotSize) {
  const rand = random(23);
  const inner = plotRadius(size);
  const edge = ISLAND_WALK;
  const taken: Disc[] = [];
  const windmill = setPiece(taken, -58, inner + 58, 30, facing(-58));
  const arch = setPiece(taken, 196, inner + 40, 26, facing(196));
  const spring = setPiece(taken, -118, inner + 66, 26);
  setPiece(taken, 90, inner + 24, 26);
  const trees = strew(rand, taken, 26, inner + 26, edge - 14, 15, [0.7, 1.35]);
  const cypresses = strew(rand, taken, 18, inner + 20, edge - 10, 9, [0.75, 1.4]);
  const rocks = strew(rand, taken, 20, inner + 12, edge - 6, 6, [0.7, 2]);
  const lanterns = Array.from({ length: 8 }, (_, i) => {
    const a = ((i * 45 + 22.5) * Math.PI) / 180;
    return { x: Math.cos(a) * (inner + 7), z: Math.sin(a) * (inner + 7), scale: 1, turn: -a, tint: 0 };
  });
  const grass = strew(rand, taken, 700, inner + 3, edge, 0, [0.6, 1.5]);
  const flowers = strew(rand, taken, 320, inner + 4, edge - 6, 0, [0.7, 1.5]);
  const far = Array.from({ length: 15 }, (_, i) => {
    const a = (i / 15) * Math.PI * 2 + rand() * 0.35;
    const r = 620 + rand() * 900;
    return { x: Math.cos(a) * r, z: Math.sin(a) * r, y: -90 + rand() * 250, scale: 0.35 + rand() * 0.75, turn: rand() * 6, tint: rand() };
  });
  const colliders: Collider[] = [
    { x: windmill.x, z: windmill.z, r: 15, h: 90 },
    { x: spring.x, z: spring.z, r: 20, h: 5 },
    ...[-1, 1].map((side) => ({
      x: arch.x + Math.cos(arch.turn) * side * 15,
      z: arch.z - Math.sin(arch.turn) * side * 15,
      r: 5,
      h: 44,
    })),
    ...trees.map((t) => ({ x: t.x, z: t.z, r: 3 * t.scale, h: 40 * t.scale })),
    ...cypresses.map((t) => ({ x: t.x, z: t.z, r: 4.6 * t.scale, h: 50 * t.scale })),
    ...rocks.map((r) => ({ x: r.x, z: r.z, r: 3.6 * r.scale, h: 4 * r.scale })),
    ...lanterns.map((l) => ({ x: l.x, z: l.z, r: 1, h: 20 })),
  ];
  return { windmill, arch, spring, trees, cypresses, rocks, lanterns, grass, flowers, far, colliders };
}

function reef(size: PlotSize) {
  const rand = random(37);
  const inner = plotRadius(size);
  const taken: Disc[] = [];
  const wreck = setPiece(taken, -66, inner + 190, 95, 0.5);
  const clam = setPiece(taken, 208, inner + 36, 20, facing(208));
  setPiece(taken, 90, inner + 26, 28);
  const columns = Array.from({ length: 10 }, (_, i) => {
    const a = ((i * 36 + 18) * Math.PI) / 180;
    const spot = { x: Math.cos(a) * (inner + 12), z: Math.sin(a) * (inner + 12), scale: [1, 0.35, 0.8, 1, 0.2, 0.6, 1, 0.45, 0.9, 0.3][i]!, turn: a, tint: rand() };
    taken.push({ x: spot.x, z: spot.z, r: 8 });
    return spot;
  });
  const branches = strew(rand, taken, 42, inner + 26, 540, 11, [0.6, 1.7]);
  const brains = strew(rand, taken, 30, inner + 22, 560, 10, [0.5, 1.8]);
  const tubes = strew(rand, taken, 30, inner + 22, 540, 8, [0.6, 1.6]);
  const fans = strew(rand, taken, 30, inner + 24, 540, 9, [0.6, 1.7]);
  const kelp = strew(rand, taken, 120, inner + 70, 620, 5, [0.7, 1.6]);
  const cliffs = strew(rand, [], 54, 640, 980, 52, [0.7, 1.7]);
  const grass = strew(rand, taken, 520, inner + 4, 480, 0, [0.6, 1.7]);
  const shells = strew(rand, taken, 110, inner + 4, 420, 0, [0.6, 1.6]);
  const colliders: Collider[] = [
    ...[-52, -26, 0, 26, 52].map((along) => ({
      x: wreck.x + Math.sin(wreck.turn) * along,
      z: wreck.z + Math.cos(wreck.turn) * along,
      r: 24,
      h: 60,
    })),
    { x: clam.x, z: clam.z, r: 13, h: 14 },
    ...columns.map((c) => ({ x: c.x, z: c.z, r: 4.6, h: 52 * c.scale })),
    ...branches.map((c) => ({ x: c.x, z: c.z, r: 4 * c.scale, h: 24 * c.scale })),
    ...brains.map((c) => ({ x: c.x, z: c.z, r: 7.4 * c.scale, h: 9 * c.scale })),
    ...tubes.map((c) => ({ x: c.x, z: c.z, r: 5 * c.scale, h: 18 * c.scale })),
    ...fans.map((c) => ({ x: c.x, z: c.z, r: 2.4 * c.scale, h: 22 * c.scale })),
  ];
  return { wreck, clam, columns, branches, brains, tubes, fans, kelp, cliffs, grass, shells, colliders };
}

/** Bis hierhin kann man auf der Insel laufen, dahinter kommt die Kante. */
export const ISLAND_WALK = 360;
/** Sonst 40 flache Steine vom Zentrum. */
const OPEN_WALK = 600;
export const walkRadius = (world: WorldId): number => (world === 'inseln' ? ISLAND_WALK : OPEN_WALK);

const LAYOUTS = { wald: forest, inseln: islands, riff: reef };
export type Layout<W extends WorldId> = ReturnType<(typeof LAYOUTS)[W]>;
const layouts = new Map<string, unknown>();

export function layoutOf<W extends WorldId>(world: W, size: PlotSize): Layout<W> {
  const key = `${world}-${size}`;
  let layout = layouts.get(key);
  if (!layout) {
    layout = LAYOUTS[world](size);
    layouts.set(key, layout);
  }
  return layout as Layout<W>;
}
