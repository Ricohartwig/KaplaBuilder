import { castRay, type Box, type Ray } from './geometry';
import type { Vec3 } from './kaplaConstants';

export interface MeasureSpan {
  /** Abstand im Raum, in Einheiten. */
  straight: number;
  /** Waagerechter Abstand, die Spanne für einen Balken. */
  flat: number;
  /** Höhenunterschied von a nach b. */
  rise: number;
}

export function measureSpan(a: Vec3, b: Vec3): MeasureSpan {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const dz = b[2] - a[2];
  return { straight: Math.hypot(dx, dy, dz), flat: Math.hypot(dx, dz), rise: dy };
}

function snap(value: number, grid: number): number {
  return Math.round(value / grid) * grid;
}

/** Punkt unter dem Zeiger: auf einem Stein die getroffene Stelle, sonst der Boden. */
export function measurePoint(ray: Ray, boxes: readonly Box[], grid: number, free: boolean): Vec3 | null {
  const hit = castRay(ray, boxes);
  if (hit) {
    return [
      ray.origin[0] + ray.dir[0] * hit.distance,
      ray.origin[1] + ray.dir[1] * hit.distance,
      ray.origin[2] + ray.dir[2] * hit.distance,
    ];
  }
  if (ray.dir[1] >= -1e-6) return null;
  const t = -ray.origin[1] / ray.dir[1];
  if (t < 0) return null;
  const x = ray.origin[0] + ray.dir[0] * t;
  const z = ray.origin[2] + ray.dir[2] * t;
  return [free ? x : snap(x, grid), 0, free ? z : snap(z, grid)];
}
