import {
  CONTACT_EPS,
  boxFromPose,
  boxesCollide,
  castRay,
  clipConvex,
  contactInterval,
  convexHull,
  cosDeg,
  extentAlong,
  footprint,
  insideConvex,
  normalizeDeg,
  polygonArea,
  sinDeg,
  translateBox,
  type Box,
  type Ray,
  type Vec2,
} from './geometry';
import type { PlankPose, Vec3 } from './kaplaConstants';

export const GRID_SIZES = [0.5, 1, 1.5] as const;
export const WORLD_LIMIT = 150;

const UP: Vec3 = [0, 1, 0];
/** Rastermaß für den Vergleich vieler Steine, knapp über einer Steinlänge */
const CELL = 16;

/** Ein oder mehrere Steine in der Hand. Leitstein bei x = z = 0, tiefster Punkt bei y = 0. */
export interface Rig {
  boxes: Box[];
  straight: boolean;
}

export interface SnapSettings {
  grid: number;
  magnet: boolean;
  /** Alt gedrückt: weder Raster noch Magnet */
  free: boolean;
}

export interface Placement {
  /** Verschiebung des Rigs: x/z des Leitsteins und Höhe der Auflage */
  offset: Vec3;
  collides: boolean;
}

/** Nach dem Setzen bleibt der nächste Stein über dem letzten, bis die Maus sich wirklich bewegt. */
export interface Anchor {
  x: number;
  z: number;
  from: number;
}

export interface PlacementQuery {
  ray: Ray;
  world: readonly Box[];
  rig: Rig;
  snap: SnapSettings;
  /** Abstand des Leitsteins vom Zeiger, z. B. weil ein Stein am Ende gegriffen wurde */
  grab?: Vec2;
  previous?: Placement | null;
  anchor?: Anchor | null;
  /** So weit von der Mitte entfernt darf ein Stein liegen. */
  limit?: number;
}

export function makeRig(poses: readonly PlankPose[]): Rig {
  const lead = poses[0];
  if (!lead) return { boxes: [], straight: true };
  const [px, py, pz] = lead.position;
  const boxes = poses.map((p) =>
    boxFromPose({ ...p, position: [p.position[0] - px, p.position[1] - py, p.position[2] - pz] }),
  );
  const bottom = Math.min(...boxes.map((b) => b.min[1]));
  return {
    boxes: boxes.map((b) => {
      const box = translateBox(b, [0, -bottom, 0]);
      // Der tiefste Punkt ist per Definition 0, auch wenn die Projektion geneigter Steine leicht rauscht.
      if (Math.abs(box.min[1]) < 1e-9) box.min[1] = 0;
      return box;
    }),
    straight: boxes.every((b) => b.straight),
  };
}

/** Entfernt Rechenrauschen, ohne Vielfache von 0,5 zu verändern. */
export function cleanCoord(v: number): number {
  return Math.round(v * 1e6) / 1e6 + 0;
}

export function placedPosition(box: Box, offset: Vec3): Vec3 {
  return [cleanCoord(box.c[0] + offset[0]), cleanCoord(box.c[1] + offset[1]), cleanCoord(box.c[2] + offset[2])];
}

export function collidesWithAny(box: Box, world: readonly Box[]): boolean {
  return world.some((other) => boxesCollide(other, box));
}

/** Prüft neue Steine gegen den Bestand und gegeneinander (wichtig bei Symmetrie nahe der Achse). */
export function posesCollide(boxes: readonly Box[], world: readonly Box[]): boolean {
  if (boxes.length * (boxes.length + world.length) < 40_000) {
    return boxes.some((box, i) => collidesWithAny(box, world) || boxes.slice(0, i).some((b) => boxesCollide(b, box)));
  }
  // Ganze Bauwerke lassen sich nicht mehr paarweise vergleichen. Verglichen wird nur, was in derselben Rasterzelle liegt.
  const cells = new Map<string, Box[]>();
  const eachCell = (box: Box, visit: (key: string) => boolean | void): boolean => {
    const [x0, y0, z0, x1, y1, z1] = [...box.min, ...box.max].map((v) => Math.floor(v / CELL)) as [number, number, number, number, number, number];
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) if (visit(`${x},${y},${z}`)) return true;
    return false;
  };
  const insert = (box: Box) =>
    eachCell(box, (key) => {
      const cell = cells.get(key);
      if (cell) cell.push(box);
      else cells.set(key, [box]);
    });
  world.forEach(insert);
  return boxes.some((box) => {
    if (eachCell(box, (key) => cells.get(key)?.some((other) => boxesCollide(other, box)))) return true;
    insert(box);
    return false;
  });
}

/**
 * Lässt das Rig ab Höhe `from` senkrecht fallen und liefert die Auflagehöhe.
 * Bei geraden Steinen ist das exakt die Oberkante des Steins darunter.
 */
export function dropLevel(rig: Rig, x: number, z: number, from: number, world: readonly Box[]): number {
  let level = 0;
  for (const base of rig.boxes) {
    const box = translateBox(base, [x, 0, z]);
    for (const other of world) {
      if (
        other.max[0] - box.min[0] <= CONTACT_EPS ||
        box.max[0] - other.min[0] <= CONTACT_EPS ||
        other.max[2] - box.min[2] <= CONTACT_EPS ||
        box.max[2] - other.min[2] <= CONTACT_EPS
      ) {
        continue;
      }
      let rest: number;
      if (box.straight && other.straight) {
        if (other.max[1] - box.min[1] <= level) continue;
        if (!contactInterval({ ...other, c: [other.c[0], box.c[1], other.c[2]] }, box, UP)) continue;
        rest = other.max[1] - box.min[1];
      } else {
        const interval = contactInterval(other, box, UP);
        if (!interval) continue;
        rest = interval[1];
        // Der tiefste Punkt liegt auf einer ebenen Fläche: exakten Wert statt gerundeter Projektion nehmen.
        if (other.straight && Math.abs(rest - (other.max[1] - box.min[1])) < 1e-6) rest = other.max[1] - box.min[1];
      }
      if (rest > level + 1e-9 && rest <= from + CONTACT_EPS) level = rest;
    }
  }
  return level;
}

/** Liegt der Schwerpunkt des Rigs über seiner tatsächlichen Auflagefläche? Nur für gerade Steine. */
export function isBalanced(rig: Rig, offset: Vec3, world: readonly Box[]): boolean {
  const contact: Vec2[] = [];
  const centre: Vec2 = [0, 0];
  for (const base of rig.boxes) {
    const box = translateBox(base, offset);
    centre[0] += box.c[0] / rig.boxes.length;
    centre[1] += box.c[2] / rig.boxes.length;
    if (Math.abs(base.min[1]) > CONTACT_EPS) continue;
    const outline = footprint(box);
    if (offset[1] <= CONTACT_EPS) {
      contact.push(...outline);
      continue;
    }
    for (const other of world) {
      if (!other.straight || Math.abs(other.max[1] - box.min[1]) > CONTACT_EPS) continue;
      const patch = clipConvex(outline, footprint(other));
      if (polygonArea(patch) > CONTACT_EPS) contact.push(...patch);
    }
  }
  return insideConvex(centre, convexHull(contact));
}

interface Frame {
  x: number;
  z: number;
  yaw: number;
  u: Vec3;
  v: Vec3;
}

function makeFrame(x: number, z: number, yaw: number): Frame {
  const c = cosDeg(yaw);
  const s = sinDeg(yaw);
  return { x, z, yaw, u: [c, 0, -s], v: [s, 0, c] };
}

const WORLD_FRAME = makeFrame(0, 0, 0);

function isAligned(a: number, b: number): boolean {
  const r = normalizeDeg(a - b) % 90;
  return r < 1e-6 || r > 90 - 1e-6;
}

function planeGap(a: Box, b: Box): number {
  const gx = Math.max(a.min[0] - b.max[0], b.min[0] - a.max[0], 0);
  const gz = Math.max(a.min[2] - b.max[2], b.min[2] - a.max[2], 0);
  return Math.hypot(gx, gz);
}

/** Reichweite, in der Nachbarn überhaupt als Magnet wirken. */
const NEIGHBOUR_REACH = 1.5;
/** So weit darf ein Stein in den Nachbarn ragen, um noch bündig herausgeschoben zu werden. */
const PUSH_OUT = 1.25;
/** Schräge Steine suchen aus größerer Entfernung Kontakt, denn sie sollen sich anlehnen. */
const LEAN_REACH = 3;
const LEAN_PULL = 1.2;

function nearestValue(value: number, candidates: { at: number; reach: number }[]): number | null {
  let best: number | null = null;
  let bestDistance = Infinity;
  for (const c of candidates) {
    const d = Math.abs(value - c.at);
    if (d <= c.reach && d < bestDistance) {
      best = c.at;
      bestDistance = d;
    }
  }
  return best;
}

function snapPosition(
  x: number,
  z: number,
  level: number,
  rig: Rig,
  world: readonly Box[],
  hit: Box | null,
  snap: SnapSettings,
  previous: Placement | null,
): Vec2 {
  const lead = rig.boxes[0];
  if (snap.free || !lead) return [x, z];
  const box = translateBox(lead, [x, level, z]);
  const top = level + (lead.max[1] - lead.min[1]);

  const support: Box[] = [];
  const beside: Box[] = [];
  for (const other of world) {
    if (planeGap(box, other) > NEIGHBOUR_REACH) continue;
    if (Math.abs(other.max[1] - level) <= CONTACT_EPS) support.push(other);
    else if (other.max[1] > level + CONTACT_EPS && other.min[1] < top - CONTACT_EPS) beside.push(other);
  }

  if (snap.magnet && hit && !isAligned(hit.yaw, lead.yaw)) {
    const locked =
      previous !== null &&
      Math.abs(previous.offset[0] - hit.c[0]) < 1e-6 &&
      Math.abs(previous.offset[2] - hit.c[2]) < 1e-6;
    if (Math.hypot(x - hit.c[0], z - hit.c[2]) < (locked ? 1.6 : 1.2)) return [hit.c[0], hit.c[2]];
  }

  // Auf und neben gedrehten Steinen gilt deren Achsenkreuz, sonst das der Welt.
  let frame = WORLD_FRAME;
  if (snap.magnet) {
    const guide =
      hit && isAligned(hit.yaw, lead.yaw)
        ? hit
        : [...support, ...beside]
            .filter((other) => isAligned(other.yaw, lead.yaw))
            .sort((a, b) => Math.hypot(x - a.c[0], z - a.c[2]) - Math.hypot(x - b.c[0], z - b.c[2]))[0];
    if (guide && !isAligned(guide.yaw, 0)) frame = makeFrame(guide.c[0], guide.c[2], guide.yaw);
  }

  const toLocal = (px: number, pz: number): Vec2 => [
    (px - frame.x) * frame.u[0] + (pz - frame.z) * frame.u[2],
    (px - frame.x) * frame.v[0] + (pz - frame.z) * frame.v[2],
  ];
  const raw = toLocal(x, z);
  const last = previous ? toLocal(previous.offset[0], previous.offset[2]) : null;
  const pull = snap.grid * 0.5 + 0.2;

  const result: Vec2 = [0, 0];
  for (const i of [0, 1] as const) {
    const dir = i === 0 ? frame.u : frame.v;
    let candidates: { at: number; reach: number }[] = [];
    const occupied: Vec2[] = [];
    if (snap.magnet) {
      const own = extentAlong(lead, dir);
      for (const other of support) {
        if (!isAligned(other.yaw, frame.yaw)) continue;
        const centre = toLocal(other.c[0], other.c[2])[i];
        const flush = Math.abs(extentAlong(other, dir) - own);
        candidates.push({ at: centre, reach: pull }, { at: centre - flush, reach: pull }, { at: centre + flush, reach: pull });
      }
      for (const other of beside) {
        if (isAligned(other.yaw, frame.yaw)) {
          const centre = toLocal(other.c[0], other.c[2])[i];
          const flush = Math.abs(extentAlong(other, dir) - own);
          candidates.push({ at: centre - flush, reach: pull }, { at: centre + flush, reach: pull });
        }
        const touch = contactInterval(other, box, dir);
        if (!touch) continue;
        const inside = touch[0] < 0 && touch[1] > 0;
        const reach = lead.straight ? (inside ? PUSH_OUT : pull) : inside ? LEAN_REACH : LEAN_PULL;
        for (const t of touch) candidates.push({ at: raw[i] + t, reach });
        occupied.push([raw[i] + touch[0], raw[i] + touch[1]]);
      }
    }

    // Plätze im Inneren eines Nachbarn scheiden aus, solange es einen freien Rastpunkt in Reichweite gibt.
    const isFree = (at: number) => !occupied.some(([lo, hi]) => at > lo + CONTACT_EPS && at < hi - CONTACT_EPS);
    candidates = candidates.filter((c) => isFree(c.at));
    const value = nearestValue(raw[i], candidates) ?? Math.round(raw[i] / snap.grid) * snap.grid;

    // Hysterese: Der letzte Rastpunkt hält etwas länger, damit nichts zwischen zwei Punkten flackert.
    let settled = value;
    if (last !== null) {
      const kept = last[i];
      const onGrid = Math.abs(kept / snap.grid - Math.round(kept / snap.grid)) < 1e-4;
      const onMagnet = candidates.some((c) => Math.abs(c.at - kept) < 1e-4);
      if ((onMagnet || (onGrid && isFree(kept))) && Math.abs(raw[i] - kept) < Math.abs(raw[i] - value) + snap.grid * 0.2) {
        settled = kept;
      }
    }
    result[i] = settled;
  }
  return [
    frame.x + result[0] * frame.u[0] + result[1] * frame.v[0],
    frame.z + result[0] * frame.u[2] + result[1] * frame.v[2],
  ];
}

function clampWorld(v: number, limit: number): number {
  return Math.min(limit, Math.max(-limit, v));
}

/** Schnittpunkt mit dem Boden. Zeigt der Strahl ins Leere, zählt die senkrechte Ebene durch den letzten Ort. */
function groundPoint(ray: Ray, previous: Placement | null, limit: number): Vec2 {
  if (ray.dir[1] < -1e-6) {
    const t = -ray.origin[1] / ray.dir[1];
    const x = ray.origin[0] + t * ray.dir[0];
    const z = ray.origin[2] + t * ray.dir[2];
    if (t > 0 && Math.abs(x) <= limit && Math.abs(z) <= limit) return [x, z];
  }
  const len = Math.hypot(ray.dir[0], ray.dir[2]);
  if (len < 1e-6) return [clampWorld(ray.origin[0], limit), clampWorld(ray.origin[2], limit)];
  const nx = ray.dir[0] / len;
  const nz = ray.dir[2] / len;
  const px = previous?.offset[0] ?? 0;
  const pz = previous?.offset[2] ?? 0;
  const t = ((px - ray.origin[0]) * nx + (pz - ray.origin[2]) * nz) / len;
  return [clampWorld(ray.origin[0] + t * ray.dir[0], limit), clampWorld(ray.origin[2] + t * ray.dir[2], limit)];
}

/**
 * Sucht entlang des Strahls eine Höhe, auf der das Rig genau unter dem Zeiger frei und im Gleichgewicht
 * auf mindestens `supports` Steinen liegt. Mit einer Lücke unter dem Zeiger (`supports: 2`) zählt die
 * Ebene, die der Strahl zuerst erreicht, sonst die niedrigste.
 */
function restInAir(
  { ray, world, rig, snap, grab = [0, 0] }: PlacementQuery,
  previous: Placement | null,
  { above, until, supports }: { above: number; until: number; supports: 1 | 2 },
): Placement | null {
  if (!rig.straight || ray.dir[1] > -1e-6) return null;
  const pointAt = (level: number): Vec2 => {
    const t = (level - ray.origin[1]) / ray.dir[1];
    return [ray.origin[0] + t * ray.dir[0] + grab[0], ray.origin[2] + t * ray.dir[2] + grab[1]];
  };
  const reach = NEIGHBOUR_REACH + CONTACT_EPS;
  const counts = new Map<number, number>();
  for (const other of world) {
    const level = other.max[1];
    if (!other.straight || level <= above + CONTACT_EPS) continue;
    const t = (level - ray.origin[1]) / ray.dir[1];
    if (t <= 0 || t >= until - CONTACT_EPS) continue;
    const [x, z] = pointAt(level);
    const near = rig.boxes.some(
      (b) =>
        other.max[0] > x + b.min[0] - reach &&
        other.min[0] < x + b.max[0] + reach &&
        other.max[2] > z + b.min[2] - reach &&
        other.min[2] < z + b.max[2] + reach,
    );
    if (near) counts.set(level, (counts.get(level) ?? 0) + 1);
  }
  const levels = [...counts].filter(([, n]) => n >= supports).map(([level]) => level);
  levels.sort((a, b) => (supports === 2 ? b - a : a - b));
  for (const level of levels) {
    const [x, z] = snapPosition(...pointAt(level), level, rig, world, null, snap, previous);
    const offset: Vec3 = [x, level, z];
    if (!isBalanced(rig, offset, world)) continue;
    if (rig.boxes.some((b) => collidesWithAny(translateBox(b, offset), world))) continue;
    return { offset, collides: false };
  }
  return null;
}

/** Bestimmt, wo das Rig für diesen Mausstrahl landet. Reine Funktion, arbeitet immer mit Zielwerten. */
export function resolvePlacement(query: PlacementQuery): Placement {
  const { ray, world, rig, snap, anchor } = query;
  const previous = query.previous ?? null;
  const grab = query.grab ?? [0, 0];

  const blocked = (offset: Vec3) => rig.boxes.some((b) => collidesWithAny(translateBox(b, offset), world));

  if (anchor) {
    const offset: Vec3 = [anchor.x, dropLevel(rig, anchor.x, anchor.z, anchor.from, world), anchor.z];
    return { offset, collides: blocked(offset) };
  }

  const hit = castRay(ray, world);
  const hitBox = hit ? world[hit.index]! : null;
  const point: Vec2 = hit
    ? [ray.origin[0] + hit.distance * ray.dir[0], ray.origin[2] + hit.distance * ray.dir[2]]
    : groundPoint(ray, previous, query.limit ?? WORLD_LIMIT);
  // Zeigt man in die Lücke zwischen zwei Pfeilern, ist die Brücke darüber gemeint und nicht der Boden dahinter.
  if (rig.boxes.length === 1 && !snap.free) {
    const bridge = restInAir(query, previous, { above: 0, until: hit?.distance ?? Infinity, supports: 2 });
    if (bridge) return bridge;
  }

  const from = hitBox ? hitBox.max[1] : 0;
  const x = point[0] + grab[0];
  const z = point[1] + grab[1];

  const firstLevel = dropLevel(rig, x, z, from, world);
  const [sx, sz] = snapPosition(x, z, firstLevel, rig, world, hitBox, snap, previous);
  const offset: Vec3 = [sx, dropLevel(rig, sx, sz, from, world), sz];
  if (!blocked(offset)) return { offset, collides: false };

  // Kein Platz auf dieser Höhe: nächste Ebene darüber suchen, auf der der Stein unter dem Zeiger
  // frei und im Gleichgewicht aufliegt.
  return restInAir(query, previous, { above: offset[1], until: Infinity, supports: 1 }) ?? { offset, collides: true };
}
