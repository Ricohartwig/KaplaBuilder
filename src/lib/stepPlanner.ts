import { CONTACT_EPS, boxesCollide, cachedBox, contactInterval, dot, extentAlong, type Box } from './geometry';
import type { KaplaPlank, Vec3 } from './kaplaConstants';

const UP: Vec3 = [0, 1, 0];
/** Bis zu diesem Abstand (ca. 0,1 mm) gilt ein Stein als aufliegend oder angelehnt. */
const TOUCH = 0.015;
/** Übernommene Physik-Ergebnisse dürfen minimal ineinanderstecken. */
const OVERLAP = 0.03;

export interface Problems {
  /** Steine ohne Verbindung zum Boden */
  floating: string[];
  /** Steine, die in anderen stecken */
  colliding: string[];
}

interface Links {
  /** Steine, die weiter unten liegen und deshalb zuerst gebaut werden */
  below: number[][];
  /** Steine, auf denen dieser aufliegt oder an denen er lehnt */
  holds: number[][];
  /** Paare schräger Steine, die sich gegenseitig stützen */
  mutual: [number, number][];
  colliding: Set<number>;
}

function grow(box: Box, by: number): Box {
  return {
    ...box,
    h: [box.h[0] + by, box.h[1] + by, box.h[2] + by],
    min: [box.min[0] - by, box.min[1] - by, box.min[2] - by],
    max: [box.max[0] + by, box.max[1] + by, box.max[2] + by],
  };
}

const CELL = 16;

function cellRange(min: number, max: number): [number, number] {
  return [Math.floor(min / CELL), Math.floor(max / CELL)];
}

/** Nahe Paare für Kollision und Auflage. Ein hoher Turm darf dafür nicht jedes Steinpaar prüfen. */
function nearPairs(boxes: readonly Box[], visit: (i: number, j: number) => void) {
  const buckets = new Map<string, number[]>();
  const pad = 2 * TOUCH;
  boxes.forEach((box, i) => {
    const [x0, x1] = cellRange(box.min[0] - pad, box.max[0] + pad);
    const [y0, y1] = cellRange(box.min[1] - pad, box.max[1] + pad);
    const [z0, z1] = cellRange(box.min[2] - pad, box.max[2] + pad);
    for (let x = x0; x <= x1; x++) {
      for (let y = y0; y <= y1; y++) {
        for (let z = z0; z <= z1; z++) {
          const key = `${x},${y},${z}`;
          const list = buckets.get(key);
          if (list) list.push(i);
          else buckets.set(key, [i]);
        }
      }
    }
  });
  const seen = new Set<number>();
  const n = boxes.length;
  for (const list of buckets.values()) {
    for (let a = 0; a < list.length; a++) {
      for (let b = a + 1; b < list.length; b++) {
        const i = Math.min(list[a]!, list[b]!);
        const j = Math.max(list[a]!, list[b]!);
        const key = i * n + j;
        if (seen.has(key)) continue;
        seen.add(key);
        visit(i, j);
      }
    }
  }
}

function axisAligned(box: Box): boolean {
  if (!box.straight) return false;
  const turn = ((box.yaw % 90) + 90) % 90;
  return turn < 1e-6 || turn > 90 - 1e-6;
}

/** Senkrechter Kontakt zweier gerader Steine, gleiche Bedeutung wie `contactInterval` entlang Y. */
function straightInterval(a: Box, b: Box): [number, number] | null {
  if (axisAligned(a) && axisAligned(b)) {
    if (a.max[0] - b.min[0] <= CONTACT_EPS || b.max[0] - a.min[0] <= CONTACT_EPS) return null;
    if (a.max[2] - b.min[2] <= CONTACT_EPS || b.max[2] - a.min[2] <= CONTACT_EPS) return null;
  } else {
    const d: Vec3 = [b.c[0] - a.c[0], b.c[1] - a.c[1], b.c[2] - a.c[2]];
    for (const axis of [a.ax[0], a.ax[2], b.ax[0], b.ax[2]]) {
      const reach = extentAlong(a, axis) + extentAlong(b, axis);
      if (reach - Math.abs(dot(d, axis)) <= CONTACT_EPS) return null;
    }
  }
  const reach = a.h[1] + b.h[1];
  const s = b.c[1] - a.c[1];
  const lo = Math.min(-reach - s, reach - s);
  const hi = Math.max(-reach - s, reach - s);
  if (hi - lo <= CONTACT_EPS) return null;
  return [lo, hi];
}

function link(planks: readonly KaplaPlank[], boxes: readonly Box[]): Links {
  const below: number[][] = planks.map(() => []);
  const holds: number[][] = planks.map(() => []);
  const mutual: [number, number][] = [];
  const colliding = new Set<number>();
  const consider = (i: number, j: number) => {
    const a = boxes[i]!;
    const b = boxes[j]!;
    const apart = a.straight && b.straight && (a.max[1] < b.min[1] - CONTACT_EPS || b.max[1] < a.min[1] - CONTACT_EPS);
    if (!apart && boxesCollide(a, b) && boxesCollide(grow(a, -OVERLAP), b)) {
      colliding.add(i).add(j);
      return;
    }
    const interval = a.straight && b.straight ? straightInterval(a, b) : contactInterval(a, b, UP);
    const bothStraight = a.straight && b.straight;
    if (interval && (interval[1] < -interval[0] ? -interval[1] : interval[0]) <= TOUCH) {
      const bAbove = interval[1] < -interval[0];
      const [top, bottom] = bAbove ? [j, i] : [i, j];
      below[top]!.push(bottom);
      holds[top]!.push(bottom);
    }
    if (bothStraight || apart || !boxesCollide(grow(a, 2 * TOUCH), b)) return;
    if (a.straight !== b.straight) {
      const [leaning, wall] = a.straight ? [j, i] : [i, j];
      holds[leaning]!.push(wall);
      if (!interval) below[leaning]!.push(wall);
    } else {
      holds[i]!.push(j);
      holds[j]!.push(i);
      const p = planks[i]!;
      const q = planks[j]!;
      const parallel = p.rotationY === q.rotationY && p.tilt[0] === q.tilt[0] && p.tilt[1] === q.tilt[1];
      if (!parallel) mutual.push([i, j]);
    }
  };

  nearPairs(boxes, consider);
  return { below, holds, mutual, colliding };
}

function groundedStones(boxes: readonly Box[], holds: number[][]): boolean[] {
  const grounded = boxes.map((b) => b.min[1] <= TOUCH);
  const carries: number[][] = boxes.map(() => []);
  holds.forEach((list, i) => list.forEach((j) => carries[j]!.push(i)));
  const queue = grounded.flatMap((g, i) => (g ? [i] : []));
  for (let i = queue.pop(); i !== undefined; i = queue.pop()) {
    for (const k of carries[i]!) {
      if (grounded[k]) continue;
      grounded[k] = true;
      queue.push(k);
    }
  }
  return grounded;
}

export function findProblems(planks: readonly KaplaPlank[]): Problems {
  const boxes = planks.map(cachedBox);
  const { holds, colliding } = link(planks, boxes);
  const grounded = groundedStones(boxes, holds);
  return {
    floating: planks.filter((_, i) => !grounded[i] && !colliding.has(i)).map((p) => p.id),
    colliding: planks.filter((_, i) => colliding.has(i)).map((p) => p.id),
  };
}

/**
 * Teilt das Bauwerk in baubare Schritte: Alles, was unter einem Stein liegt, kommt vorher dran, und
 * Steine, die sich nur gegenseitig halten, landen im selben Schritt. Je Schritt höchstens
 * `maxPerStep` Steine einer Höhe. Liefert nur die Steine, deren Schritt sich ändert.
 */
export function planSteps(planks: readonly KaplaPlank[], maxPerStep: number): KaplaPlank[] {
  const boxes = planks.map(cachedBox);
  const { below, mutual } = link(planks, boxes);

  const parent = planks.map((_, i) => i);
  const root = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]!]!;
    return i;
  };
  for (const [a, b] of mutual) parent[root(a)] = root(b);

  const members = new Map<number, number[]>();
  planks.forEach((_, i) => {
    const r = root(i);
    members.set(r, [...(members.get(r) ?? []), i]);
  });
  const blockers = new Map<number, Set<number>>();
  const dependents = new Map<number, number[]>();
  const bottom = new Map<number, number>();
  for (const [r, list] of members) {
    const needs = new Set(list.flatMap((i) => below[i]!.map(root)).filter((q) => q !== r));
    blockers.set(r, needs);
    bottom.set(r, Math.min(...list.map((i) => boxes[i]!.min[1])));
    for (const q of needs) {
      const listOf = dependents.get(q);
      if (listOf) listOf.push(r);
      else dependents.set(q, [r]);
    }
  }

  const steps = new Array<number>(planks.length).fill(1);
  let step = 0;
  const pending = new Set(members.keys());
  while (pending.size > 0) {
    let ready = [...pending].filter((r) => blockers.get(r)!.size === 0);
    // Verflochtene Steine, die sich im Kreis bedingen: von unten nach oben weiter.
    if (ready.length === 0) ready = [...pending];
    const level = Math.min(...ready.map((r) => bottom.get(r)!));
    // Von hinten nach vorn (aus der isometrischen Ansicht), damit neue Steine selten verdeckt sind.
    const depth = (r: number) => members.get(r)!.reduce((s, i) => s + boxes[i]!.c[0] + boxes[i]!.c[2], 0) / members.get(r)!.length;
    const batch = ready.filter((r) => bottom.get(r)! <= level + TOUCH).sort((a, b) => depth(a) - depth(b));
    const total = batch.reduce((n, r) => n + members.get(r)!.length, 0);
    const size = total / Math.ceil(total / Math.max(1, maxPerStep));
    let placed = 0;
    let part = 0;
    let filled = 0;
    step++;
    for (const r of batch) {
      const count = members.get(r)!.length;
      const due = Math.floor((placed + 1e-9) / size);
      if (filled > 0 && (due > part || filled + count > maxPerStep)) {
        step++;
        part = Math.max(due, part);
        filled = 0;
      }
      for (const i of members.get(r)!) steps[i] = step;
      filled += count;
      placed += count;
      pending.delete(r);
      for (const next of dependents.get(r) ?? []) blockers.get(next)?.delete(r);
    }
  }
  return compact(planks, steps);
}

/** Schließt Lücken in der Zählung und behält die Identität unveränderter Steine. */
function compact(planks: readonly KaplaPlank[], steps: number[]): KaplaPlank[] {
  const order = [...new Set(steps)].sort((a, b) => a - b);
  const rank = new Map(order.map((s, i) => [s, i + 1]));
  return planks.flatMap((p, i) => {
    const step = rank.get(steps[i]!)!;
    return p.step === step ? [] : [{ ...p, step }];
  });
}

export function lastStep(planks: readonly KaplaPlank[]): number {
  return planks.reduce((n, p) => Math.max(n, p.step), 1);
}
