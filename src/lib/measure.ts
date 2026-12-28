import { castRay, dot, type Box, type Ray } from './geometry';
import type { Vec3 } from './kaplaConstants';

export interface MeasureSpan {
  /** Abstand im Raum, in Einheiten. */
  straight: number;
  /** Waagerechter Abstand, die Spanne für einen Balken. */
  flat: number;
  /** Höhenunterschied von a nach b. */
  rise: number;
}

/** Abstand, in dem das Maßband an Ecke, Kantenmitte, Flächenmitte oder Kante einrastet. */
export const MEASURE_SNAP = 0.7;

export function measureSpan(a: Vec3, b: Vec3): MeasureSpan {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const dz = b[2] - a[2];
  return { straight: Math.hypot(dx, dy, dz), flat: Math.hypot(dx, dz), rise: dy };
}

function snap(value: number, grid: number): number {
  return Math.round(value / grid) * grid;
}

function dist(a: Vec3, b: Vec3): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function toLocal(box: Box, point: Vec3): Vec3 {
  const d: Vec3 = [point[0] - box.c[0], point[1] - box.c[1], point[2] - box.c[2]];
  return [dot(d, box.ax[0]), dot(d, box.ax[1]), dot(d, box.ax[2])];
}

function toWorld(box: Box, local: Vec3): Vec3 {
  return [
    box.c[0] + local[0] * box.ax[0][0] + local[1] * box.ax[1][0] + local[2] * box.ax[2][0],
    box.c[1] + local[0] * box.ax[0][1] + local[1] * box.ax[1][1] + local[2] * box.ax[2][1],
    box.c[2] + local[0] * box.ax[0][2] + local[1] * box.ax[1][2] + local[2] * box.ax[2][2],
  ];
}

function nearest(hit: Vec3, points: readonly Vec3[]): Vec3 | null {
  let best: Vec3 | null = null;
  let bestDist = MEASURE_SNAP;
  for (const point of points) {
    const d = dist(hit, point);
    if (d <= bestDist) {
      best = point;
      bestDist = d;
    }
  }
  return best;
}

function cornersOf(box: Box): Vec3[] {
  const points: Vec3[] = [];
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      for (const sz of [-1, 1]) {
        points.push(toWorld(box, [sx * box.h[0], sy * box.h[1], sz * box.h[2]]));
      }
    }
  }
  return points;
}

function edgeMidsOf(box: Box): Vec3[] {
  const points: Vec3[] = [];
  for (let axis = 0; axis < 3; axis++) {
    const a = (axis + 1) % 3;
    const b = (axis + 2) % 3;
    for (const sa of [-1, 1]) {
      for (const sb of [-1, 1]) {
        const local: Vec3 = [0, 0, 0];
        local[a] = sa * box.h[a]!;
        local[b] = sb * box.h[b]!;
        points.push(toWorld(box, local));
      }
    }
  }
  return points;
}

function faceCentersOf(box: Box): Vec3[] {
  const points: Vec3[] = [];
  for (let axis = 0; axis < 3; axis++) {
    for (const sign of [-1, 1]) {
      const local: Vec3 = [0, 0, 0];
      local[axis] = sign * box.h[axis]!;
      points.push(toWorld(box, local));
    }
  }
  return points;
}

function nearestOnEdges(box: Box, hit: Vec3): Vec3 | null {
  const local = toLocal(box, hit);
  let best: Vec3 | null = null;
  let bestDist = MEASURE_SNAP;
  for (let axis = 0; axis < 3; axis++) {
    const a = (axis + 1) % 3;
    const b = (axis + 2) % 3;
    for (const sa of [-1, 1]) {
      for (const sb of [-1, 1]) {
        const onEdge: Vec3 = [0, 0, 0];
        onEdge[axis] = Math.max(-box.h[axis]!, Math.min(box.h[axis]!, local[axis]!));
        onEdge[a] = sa * box.h[a]!;
        onEdge[b] = sb * box.h[b]!;
        const world = toWorld(box, onEdge);
        const d = dist(hit, world);
        if (d <= bestDist) {
          best = world;
          bestDist = d;
        }
      }
    }
  }
  return best;
}

/** Rastet einen Treffer auf dem Stein an der nächsten Ecke oder Mitte ein, sonst an der Kante. */
export function snapMeasurePoint(box: Box, hit: Vec3): Vec3 {
  return nearest(hit, [...cornersOf(box), ...edgeMidsOf(box), ...faceCentersOf(box)]) ?? nearestOnEdges(box, hit) ?? hit;
}

/** Punkt unter dem Zeiger: auf einem Stein die getroffene Stelle, sonst der Boden. */
export function measurePoint(ray: Ray, boxes: readonly Box[], grid: number, free: boolean): Vec3 | null {
  const hit = castRay(ray, boxes);
  if (hit) {
    const point: Vec3 = [
      ray.origin[0] + ray.dir[0] * hit.distance,
      ray.origin[1] + ray.dir[1] * hit.distance,
      ray.origin[2] + ray.dir[2] * hit.distance,
    ];
    return free ? point : snapMeasurePoint(boxes[hit.index]!, point);
  }
  if (ray.dir[1] >= -1e-6) return null;
  const t = -ray.origin[1] / ray.dir[1];
  if (t < 0) return null;
  const x = ray.origin[0] + ray.dir[0] * t;
  const z = ray.origin[2] + ray.dir[2] * t;
  return [free ? x : snap(x, grid), 0, free ? z : snap(z, grid)];
}
