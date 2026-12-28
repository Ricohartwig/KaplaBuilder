import { boundsOf, cachedBox } from './geometry';
import { UNIT_CM, type KaplaPlank } from './kaplaConstants';

/** Welten und Bauplätze. Dieselben Stellen gelten fürs Bild und fürs Laufen. */

export type WorldId = 'wald' | 'inseln' | 'riff' | 'burg' | 'winter' | 'weltraum' | 'zimmer';
export type PlotSize = 'klein' | 'mittel' | 'gross';

export const WORLDS: { id: WorldId; label: string; hint: string }[] = [
  { id: 'wald', label: 'Pilzwald', hint: 'Lichtung zwischen Riesenpilzen' },
  { id: 'inseln', label: 'Wolkeninseln', hint: 'Hoch über dem Wolkenmeer' },
  { id: 'riff', label: 'Korallenriff', hint: 'Auf dem Grund des Meeres' },
  { id: 'burg', label: 'Burghof', hint: 'Zwischen Mauern, Türmen und Marktständen' },
  { id: 'winter', label: 'Winterdorf', hint: 'Auf dem zugefrorenen See im Schnee' },
  { id: 'weltraum', label: 'Mondstation', hint: 'Auf dem Landeplatz unter dem Ringplaneten' },
  { id: 'zimmer', label: 'Kinderzimmer', hint: 'Auf dem Teppich, alles in echter Größe' },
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

/** Gleichmäßig um den Platz verteilt, etwa Laternen. */
function around(count: number, distance: number, offset = 0.5): Spot[] {
  return Array.from({ length: count }, (_, i) => {
    const a = ((i + offset) / count) * Math.PI * 2;
    return { x: Math.cos(a) * distance, z: Math.sin(a) * distance, scale: 1, turn: -a, tint: i / count };
  });
}

const posts = (spots: readonly Spot[], r: number, h: number): Collider[] => spots.map((s) => ({ x: s.x, z: s.z, r: r * s.scale, h: h * s.scale }));

function castle(size: PlotSize) {
  const rand = random(53);
  const inner = plotRadius(size);
  const taken: Disc[] = [];
  setPiece(taken, 90, inner + 30, 34);
  const well = setPiece(taken, -38, inner + 48, 18);
  const stalls = [148, 180, 212].map((deg) => setPiece(taken, deg, inner + 56, 25, facing(deg)));
  const wagon = setPiece(taken, 22, inner + 58, 27, 0.7);
  const catapult = setPiece(taken, -138, inner + 92, 34, facing(-138) + 0.4);
  const banners = around(8, inner + 9);
  const barrels = strew(rand, taken, 30, inner + 22, WALL - 60, 5.5, [0.8, 1.3]);
  const hay = strew(rand, taken, 14, inner + 26, WALL - 60, 9, [0.8, 1.3]);
  const trees = strew(rand, taken, 14, inner + 90, WALL - 40, 18, [0.7, 1.15]);
  const rocks = strew(rand, taken, 16, inner + 20, WALL - 40, 6, [0.6, 1.5]);
  const grass = strew(rand, taken, 620, inner + 14, WALL - 14, 0, [0.5, 1.3]);
  const flowers = strew(rand, taken, 150, inner + 30, WALL - 20, 0, [0.6, 1.2]);
  const colliders: Collider[] = [
    { x: well.x, z: well.z, r: 11, h: 9 },
    ...posts(stalls, 15, 30),
    { x: wagon.x, z: wagon.z, r: 17, h: 18 },
    { x: catapult.x, z: catapult.z, r: 20, h: 26 },
    ...posts(banners, 1.1, 50),
    ...posts(barrels, 3.6, 9),
    ...posts(hay, 6.5, 9),
    ...posts(trees, 4, 60),
    ...posts(rocks, 3.6, 4),
  ];
  return { well, stalls, wagon, catapult, banners, barrels, hay, trees, rocks, grass, flowers, colliders };
}

function winter(size: PlotSize) {
  const rand = random(67);
  const inner = plotRadius(size);
  const taken: Disc[] = [];
  setPiece(taken, 90, inner + 30, 34);
  const cabins = [
    setPiece(taken, -70, inner + 92, 42, facing(-70)),
    setPiece(taken, -118, inner + 128, 42, facing(-118)),
    setPiece(taken, 168, inner + 104, 42, facing(168)),
  ];
  const igloo = setPiece(taken, 14, inner + 62, 26, facing(14));
  const sled = setPiece(taken, 136, inner + 40, 18, 0.9);
  const lanterns = around(8, inner + 9);
  const snowmen = strew(rand, taken, 9, inner + 26, inner + 210, 10, [0.8, 1.35]);
  const firs = strew(rand, taken, 86, inner + 46, 590, 14, [0.65, 1.6]);
  const rocks = strew(rand, taken, 26, inner + 20, 560, 7, [0.7, 2.1]);
  const drifts = strew(rand, taken, 90, inner + 22, 580, 0, [0.6, 2.2]);
  const twigs = strew(rand, taken, 110, inner + 18, 560, 0, [0.6, 1.4]);
  const far = strew(rand, [], 90, 640, 1000, 30, [1.1, 2.2]);
  const colliders: Collider[] = [
    ...cabins.map((c) => ({ x: c.x, z: c.z, r: 27, h: 60 })),
    { x: igloo.x, z: igloo.z, r: 19, h: 19 },
    { x: sled.x, z: sled.z, r: 9, h: 7 },
    ...posts(lanterns, 1, 22),
    ...posts(snowmen, 6, 21),
    ...posts(firs, 5, 60),
    ...posts(rocks, 3.8, 4),
  ];
  return { cabins, igloo, sled, lanterns, snowmen, firs, rocks, drifts, twigs, far, colliders };
}

function space(size: PlotSize) {
  const rand = random(79);
  const inner = plotRadius(size);
  const taken: Disc[] = [];
  setPiece(taken, 90, inner + 30, 34);
  const rocket = setPiece(taken, -112, inner + 104, 46);
  const domes = [
    setPiece(taken, -164, inner + 112, 44, facing(-164)),
    setPiece(taken, 166, inner + 78, 30, facing(166)),
    setPiece(taken, -62, inner + 118, 40, facing(-62)),
  ];
  const rover = setPiece(taken, 20, inner + 52, 24, 0.6);
  const dish = setPiece(taken, -18, inner + 118, 30, facing(-18));
  const panels = [118, 130, 142].map((deg) => setPiece(taken, deg, inner + 62, 15, facing(deg)));
  const lamps = around(16, inner + 5);
  const crystals = strew(rand, taken, 44, inner + 30, 580, 9, [0.6, 1.9]);
  const rocks = strew(rand, taken, 60, inner + 18, 590, 7, [0.6, 2.6]);
  const craters = strew(rand, taken, 26, inner + 40, 600, 16, [0.6, 1.7]);
  const pebbles = strew(rand, taken, 420, inner + 8, 560, 0, [0.4, 1.6]);
  const asteroids = Array.from({ length: 34 }, () => {
    const a = rand() * Math.PI * 2;
    const r = 700 + rand() * 1100;
    return { x: Math.cos(a) * r, z: Math.sin(a) * r, y: 170 + rand() * 520, scale: 8 + rand() * 34, turn: rand() * 6, tint: rand() };
  });
  const colliders: Collider[] = [
    { x: rocket.x, z: rocket.z, r: 26, h: 200 },
    ...domes.map((d, i) => ({ x: d.x, z: d.z, r: [31, 21, 27][i]!, h: 30 })),
    { x: rover.x, z: rover.z, r: 14, h: 15 },
    { x: dish.x, z: dish.z, r: 10, h: 50 },
    ...posts(panels, 9, 16),
    ...posts(crystals, 5, 22),
    ...posts(rocks, 3.8, 4.4),
  ];
  return { rocket, domes, rover, dish, panels, lamps, crystals, rocks, craters, pebbles, asteroids, colliders };
}

/** Die Gleise liegen als Ring um den Teppich. */
export const trackRadius = (size: PlotSize): number => plotRadius(size) + 32;

function playroom(size: PlotSize) {
  const rand = random(97);
  const inner = plotRadius(size);
  const taken: Disc[] = [];
  setPiece(taken, 90, inner + 60, 34);
  const teddy = setPiece(taken, -112, inner + 100, 44, facing(-112));
  const ball = setPiece(taken, 24, inner + 78, 24);
  const castleBlocks = setPiece(taken, 158, inner + 84, 32, facing(158));
  const books = setPiece(taken, -58, inner + 92, 32, 0.5);
  const robot = setPiece(taken, -14, inner + 96, 26, facing(-14));
  const rings = setPiece(taken, 198, inner + 92, 22);
  const cubes = strew(rand, taken, 22, inner + 56, 500, 11, [0.8, 1.25]);
  const crayons = strew(rand, taken, 24, inner + 54, 500, 9, [0.9, 1.2]);
  const marbles = strew(rand, taken, 34, inner + 52, 500, 3, [0.7, 1.5]);
  const colliders: Collider[] = [
    { x: teddy.x, z: teddy.z, r: 31, h: 74 },
    { x: ball.x, z: ball.z, r: 15, h: 40 },
    { x: castleBlocks.x, z: castleBlocks.z, r: 24, h: 44 },
    { x: books.x, z: books.z, r: 23, h: 20 },
    { x: robot.x, z: robot.z, r: 15, h: 56 },
    { x: rings.x, z: rings.z, r: 14, h: 40 },
    ...posts(cubes, 7, 9.6),
    ...posts(marbles, 1.6, 3.4),
  ];
  return { teddy, ball, castleBlocks, books, robot, rings, cubes, crayons, marbles, colliders };
}

/** Halbmesser der Burgmauer */
export const WALL = 570;
/** Halbe Seitenlänge des Kinderzimmers */
export const ROOM = 640;

/** Bis hierhin kann man auf der Insel laufen, dahinter kommt die Kante. */
export const ISLAND_WALK = 360;
/** Sonst 40 flache Steine vom Zentrum. */
const OPEN_WALK = 600;
const WALK: Partial<Record<WorldId, number>> = { inseln: ISLAND_WALK, burg: WALL - 32, zimmer: 545 };
export const walkRadius = (world: WorldId): number => WALK[world] ?? OPEN_WALK;

const LAYOUTS = { wald: forest, inseln: islands, riff: reef, burg: castle, winter, weltraum: space, zimmer: playroom };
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
