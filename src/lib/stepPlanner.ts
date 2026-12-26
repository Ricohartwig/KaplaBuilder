import { boxesCollide, cachedBox, contactInterval, type Box } from './geometry';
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

function link(planks: readonly KaplaPlank[], boxes: readonly Box[]): Links {
  const below: number[][] = planks.map(() => []);
  const holds: number[][] = planks.map(() => []);
  const mutual: [number, number][] = [];
  const colliding = new Set<number>();
  for (let i = 0; i < boxes.length; i++) {
    const a = boxes[i]!;
    for (let j = i + 1; j < boxes.length; j++) {
      const b = boxes[j]!;
      if (a.max[0] < b.min[0] - TOUCH || b.max[0] < a.min[0] - TOUCH) continue;
      if (a.max[2] < b.min[2] - TOUCH || b.max[2] < a.min[2] - TOUCH) continue;
      if (boxesCollide(a, b) && boxesCollide(grow(a, -OVERLAP), b)) {
        colliding.add(i).add(j);
        continue;
      }
      const interval = contactInterval(a, b, UP);
      const bothStraight = a.straight && b.straight;
      if (interval) {
        const bAbove = interval[1] < -interval[0];
        const [top, bottom] = bAbove ? [j, i] : [i, j];
        below[top]!.push(bottom);
        if ((bAbove ? -interval[1] : interval[0]) <= TOUCH) holds[top]!.push(bottom);
      }
      if (bothStraight || !boxesCollide(grow(a, 2 * TOUCH), b)) continue;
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
    }
  }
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
  const waiting = new Map<number, Set<number>>();
  const bottom = new Map<number, number>();
  for (const [r, list] of members) {
    waiting.set(r, new Set(list.flatMap((i) => below[i]!.map(root)).filter((q) => q !== r)));
    bottom.set(r, Math.min(...list.map((i) => boxes[i]!.min[1])));
  }

  const steps = new Array<number>(planks.length).fill(1);
  let step = 0;
  while (waiting.size > 0) {
    let ready = [...waiting.keys()].filter((r) => [...waiting.get(r)!].every((q) => !waiting.has(q)));
    // Verflochtene Steine, die sich im Kreis bedingen: von unten nach oben weiter.
    if (ready.length === 0) ready = [...waiting.keys()];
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
      waiting.delete(r);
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
