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

/** Geschätzter Aufwand in Mikrosekunden je Steinpaar, im schlechtesten Fall. Schräge Steine brauchen die genaue Rechnung. */
const COST = { near: 0.2, stacked: 0.05, tilted: 1.5 };
/** Rund fünf Sekunden. Wirkliche Bauwerke bleiben weit darunter, weil in einen Raum nur begrenzt viele Steine passen. */
const MAX_EFFORT = 5_000_000;

/**
 * Liegen so viele Steine ineinander, dass die Prüfung den Browser blockieren würde? Das kommt nur in
 * manipulierten Dateien vor. Zählt nur je Rasterzelle, vergleicht also selbst keine Paare.
 * `share` verschärft die Grenze, wenn nicht einmal, sondern laufend gerechnet wird.
 */
export function isOvercrowded(planks: readonly KaplaPlank[], share = 1): boolean {
  const near = new Map<string, [all: number, tilted: number]>();
  const stacked = new Map<string, [all: number, tilted: number]>();
  const count = (cells: typeof near, key: string, box: Box) => {
    const cell = cells.get(key) ?? [0, 0];
    cell[0]++;
    if (!box.straight) cell[1]++;
    cells.set(key, cell);
  };
  for (const box of planks.map(cachedBox)) {
    const [x0, x1] = cellRange(box.min[0], box.max[0]);
    const [y0, y1] = cellRange(box.min[1], box.max[1]);
    const [z0, z1] = cellRange(box.min[2], box.max[2]);
    for (let x = x0; x <= x1; x++) {
      for (let z = z0; z <= z1; z++) {
        count(stacked, `${x},${z}`, box);
        for (let y = y0; y <= y1; y++) count(near, `${x},${y},${z}`, box);
      }
    }
  }
  const effort = (cells: typeof near, straight: number) =>
    [...cells.values()].reduce((sum, [all, tilted]) => {
      const withTilted = tilted * all - (tilted * tilted) / 2;
      return sum + withTilted * COST.tilted + ((all * all) / 2 - withTilted) * straight;
    }, 0);
  return effort(near, COST.near) + effort(stacked, COST.stacked) > MAX_EFFORT * share;
}

/**
 * Paare, die sich in den angegebenen Achsen nahekommen, jedes genau einmal. Steine liegen oft in mehreren
 * Rasterzellen, deshalb zählt nur die erste gemeinsame. So braucht es keine Liste der schon besuchten Paare.
 */
function pairsWithin(boxes: readonly Box[], axes: readonly number[], pad: number, visit: (i: number, j: number) => void) {
  const first = boxes.map((box) => axes.map((k) => Math.floor((box.min[k]! - pad) / CELL)));
  const cells = new Map<string, { at: number[]; list: number[] }>();
  boxes.forEach((box, i) => {
    let spots: number[][] = [[]];
    axes.forEach((k, n) => {
      const last = Math.floor((box.max[k]! + pad) / CELL);
      const steps = Array.from({ length: last - first[i]![n]! + 1 }, (_, d) => first[i]![n]! + d);
      spots = spots.flatMap((spot) => steps.map((v) => [...spot, v]));
    });
    for (const at of spots) {
      const key = at.join();
      const cell = cells.get(key);
      if (cell) cell.list.push(i);
      else cells.set(key, { at, list: [i] });
    }
  });
  for (const { at, list } of cells.values()) {
    for (let a = 0; a < list.length; a++) {
      const i = list[a]!;
      const left = boxes[i]!;
      for (let b = a + 1; b < list.length; b++) {
        const j = list[b]!;
        const right = boxes[j]!;
        let meet = true;
        for (let n = 0; n < axes.length && meet; n++) {
          const k = axes[n]!;
          meet =
            Math.max(first[i]![n]!, first[j]![n]!) === at[n] &&
            left.max[k]! + pad >= right.min[k]! &&
            right.max[k]! + pad >= left.min[k]!;
        }
        if (meet) visit(i, j);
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
    if (interval) {
      const bAbove = interval[1] < -interval[0];
      const gap = bAbove ? -interval[1] : interval[0];
      if (gap <= TOUCH) {
        const [top, bottom] = bAbove ? [j, i] : [i, j];
        below[top]!.push(bottom);
        holds[top]!.push(bottom);
      }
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

  pairsWithin(boxes, [0, 1, 2], 2 * TOUCH, consider);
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
/** Höchste Steine unter jedem Stein. Reicht für die Baureihenfolge und bleibt auch bei großen Türmen klein. */
function ceilingBelow(boxes: readonly Box[]): number[][] {
  const best = boxes.map(() => -Infinity);
  const below = boxes.map(() => [] as number[]);
  const stack = (i: number, j: number, record: boolean) => {
    const a = boxes[i]!;
    const b = boxes[j]!;
    let top = -1;
    let bottom = -1;
    if (axisAligned(a) && axisAligned(b)) {
      if (b.min[1] >= a.max[1] - TOUCH) {
        top = j;
        bottom = i;
      } else if (a.min[1] >= b.max[1] - TOUCH) {
        top = i;
        bottom = j;
      }
    } else {
      // Liegt der eine sicher unter dem anderen, aber tiefer als der bisher höchste, zählt er nicht.
      if (a.max[1] < b.min[1] && a.max[1] < best[j]! - TOUCH) return;
      if (b.max[1] < a.min[1] && b.max[1] < best[i]! - TOUCH) return;
      const interval = a.straight && b.straight ? straightInterval(a, b) : contactInterval(a, b, UP);
      if (!interval) return;
      const bAbove = interval[1] < -interval[0];
      top = bAbove ? j : i;
      bottom = bAbove ? i : j;
    }
    if (top < 0) return;
    if (!record) best[top] = Math.max(best[top]!, boxes[bottom]!.max[1]);
    else if (boxes[bottom]!.max[1] >= best[top]! - TOUCH) below[top]!.push(bottom);
  };
  // Nur waagerecht nah: Ein Stein hoch über einem anderen kommt trotzdem später.
  for (const record of [false, true]) pairsWithin(boxes, [0, 2], TOUCH / 2, (i, j) => stack(i, j, record));
  return below;
}

/** Liefert immer die kleinste Zahl zuerst. */
class MinHeap {
  private readonly items: number[] = [];

  peek(): number | undefined {
    return this.items[0];
  }

  push(value: number) {
    const { items } = this;
    let i = items.length;
    for (; i > 0; ) {
      const parent = (i - 1) >> 1;
      if (items[parent]! <= value) break;
      items[i] = items[parent]!;
      i = parent;
    }
    items[i] = value;
  }

  pop() {
    const { items } = this;
    const last = items.pop();
    if (last === undefined || items.length === 0) return;
    let i = 0;
    for (;;) {
      let child = 2 * i + 1;
      if (child >= items.length) break;
      if (child + 1 < items.length && items[child + 1]! < items[child]!) child++;
      if (items[child]! >= last) break;
      items[i] = items[child]!;
      i = child;
    }
    items[i] = last;
  }
}

export function planSteps(planks: readonly KaplaPlank[], maxPerStep: number): KaplaPlank[] {
  const boxes = planks.map(cachedBox);
  const { below: beside, mutual } = link(planks, boxes);
  const below = ceilingBelow(boxes);
  // Ein geneigter Stein, der seitlich an einem aufrechten lehnt, hat oft keinen senkrechten Kontakt und kommt trotzdem erst nach seiner Stütze.
  beside.forEach((list, i) => {
    if (list.length > 0) below[i] = [...new Set([...below[i]!, ...list])];
  });

  const parent = planks.map((_, i) => i);
  const root = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]!]!;
    return i;
  };
  for (const [a, b] of mutual) parent[root(a)] = root(b);

  const members = new Map<number, number[]>();
  planks.forEach((_, i) => {
    const r = root(i);
    const list = members.get(r);
    if (list) list.push(i);
    else members.set(r, [i]);
  });
  const order = new Map([...members.keys()].map((r, i) => [r, i]));
  /** Wie viele Stützen noch fehlen */
  const blockers = new Map<number, number>();
  const dependents = new Map<number, number[]>();
  const bottom = new Map<number, number>();
  const depth = new Map<number, number>();
  for (const [r, list] of members) {
    const needs = new Set(list.flatMap((i) => below[i]!.map(root)).filter((q) => q !== r));
    blockers.set(r, needs.size);
    bottom.set(r, list.reduce((low, i) => Math.min(low, boxes[i]!.min[1]), Infinity));
    depth.set(r, list.reduce((sum, i) => sum + boxes[i]!.c[0] + boxes[i]!.c[2], 0) / list.length);
    for (const q of needs) {
      const listOf = dependents.get(q);
      if (listOf) listOf.push(r);
      else dependents.set(q, [r]);
    }
  }

  // Alle Gruppen von unten nach oben. Der Platz in dieser Reihe entscheidet, wer als Nächstes drankommt.
  const rising = [...members.keys()].sort((a, b) => bottom.get(a)! - bottom.get(b)!);
  const rank = new Map(rising.map((r, i) => [r, i]));
  const ready = new MinHeap();
  for (const r of rising) if (blockers.get(r) === 0) ready.push(rank.get(r)!);
  const done = new Set<number>();
  let lowest = 0;

  const steps = new Array<number>(planks.length).fill(1);
  let step = 0;
  while (done.size < rising.length) {
    const batch: number[] = [];
    while (done.has(ready.peek() ?? -1)) ready.pop();
    const first = ready.peek();
    if (first !== undefined) {
      const level = bottom.get(rising[first]!)! + TOUCH;
      for (let i = ready.peek(); i !== undefined && bottom.get(rising[i]!)! <= level; i = ready.peek()) {
        ready.pop();
        if (!done.has(i)) batch.push(rising[i]!);
      }
    } else {
      // Verflochtene Steine, die sich im Kreis bedingen: von unten nach oben weiter.
      while (done.has(lowest)) lowest++;
      const level = bottom.get(rising[lowest]!)! + TOUCH;
      for (let i = lowest; i < rising.length && bottom.get(rising[i]!)! <= level; i++) if (!done.has(i)) batch.push(rising[i]!);
    }
    // Von hinten nach vorn (aus der isometrischen Ansicht), damit neue Steine selten verdeckt sind.
    batch.sort((a, b) => depth.get(a)! - depth.get(b)! || order.get(a)! - order.get(b)!);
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
      done.add(rank.get(r)!);
      for (const next of dependents.get(r) ?? []) {
        const left = blockers.get(next)! - 1;
        blockers.set(next, left);
        if (left === 0) ready.push(rank.get(next)!);
      }
    }
  }
  return compact(planks, steps);
}

/** Schließt Lücken in der Zählung und behält die Identität unveränderter Steine. */
function compact(planks: readonly KaplaPlank[], steps: readonly number[]): KaplaPlank[] {
  const order = [...new Set(steps)].sort((a, b) => a - b);
  const rank = new Map(order.map((s, i) => [s, i + 1]));
  return planks.flatMap((p, i) => {
    const step = rank.get(steps[i]!)!;
    return p.step === step ? [] : [{ ...p, step }];
  });
}

/** Zählt die Bauschritte ohne Lücken neu. Fremde Dateien könnten sonst Milliarden leerer Schritte behaupten. */
export function withoutStepGaps(planks: readonly KaplaPlank[]): KaplaPlank[] {
  const changed = new Map(compact(planks, planks.map((p) => p.step)).map((p) => [p.id, p]));
  return planks.map((p) => changed.get(p.id) ?? p);
}

export function lastStep(planks: readonly KaplaPlank[]): number {
  return planks.reduce((n, p) => Math.max(n, p.step), 1);
}
