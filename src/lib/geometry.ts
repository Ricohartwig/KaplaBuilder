import { ORIENTATION_SIZE, type PlankPose, type Vec3 } from './kaplaConstants';

export type Vec2 = [number, number];

/** Orientierte Box. `ax` sind die orthonormalen Achsen, `h` die halben Kantenlängen dazu. */
export interface Box {
  c: Vec3;
  h: Vec3;
  ax: [Vec3, Vec3, Vec3];
  yaw: number;
  /** true, wenn die Box nur um Y gedreht ist. Dann ist die Höhe exakt. */
  straight: boolean;
  min: Vec3;
  max: Vec3;
}

export interface Ray {
  origin: Vec3;
  dir: Vec3;
}

/** Durchdringung bis zu diesem Wert (in Units, ca. 0,008 mm) gilt als Berührung. */
export const CONTACT_EPS = 1e-3;

export function normalizeDeg(deg: number): number {
  const r = deg % 360;
  return r < 0 ? r + 360 : r + 0;
}

/** Winkel im Bereich (-180, 180]. */
export function signedDeg(deg: number): number {
  const r = normalizeDeg(deg);
  return r > 180 ? r - 360 : r;
}

/** Kosinus in Grad mit exakten Werten an den Vielfachen von 60° und 90°. */
export function cosDeg(deg: number): number {
  const d = normalizeDeg(deg);
  switch (d) {
    case 0:
      return 1;
    case 60:
    case 300:
      return 0.5;
    case 90:
    case 270:
      return 0;
    case 120:
    case 240:
      return -0.5;
    case 180:
      return -1;
    default:
      return Math.cos((d * Math.PI) / 180);
  }
}

export function sinDeg(deg: number): number {
  return cosDeg(deg - 90);
}

export function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

/** Spalten der Drehmatrix Ry(yaw) · Rx(pitch) · Rz(roll). */
export function rotationAxes(yaw: number, pitch: number, roll: number): [Vec3, Vec3, Vec3] {
  const cy = cosDeg(yaw);
  const sy = sinDeg(yaw);
  if (pitch === 0 && roll === 0) {
    return [
      [cy, 0, -sy],
      [0, 1, 0],
      [sy, 0, cy],
    ];
  }
  const cp = cosDeg(pitch);
  const sp = sinDeg(pitch);
  const cr = cosDeg(roll);
  const sr = sinDeg(roll);
  return [
    [cy * cr + sy * sp * sr, cp * sr, -sy * cr + cy * sp * sr],
    [-cy * sr + sy * sp * cr, cp * cr, sy * sr + cy * sp * cr],
    [sy * cp, -sp, cy * cp],
  ];
}

export function extentAlong(box: Box, dir: Vec3): number {
  return (
    Math.abs(dot(box.ax[0], dir)) * box.h[0] +
    Math.abs(dot(box.ax[1], dir)) * box.h[1] +
    Math.abs(dot(box.ax[2], dir)) * box.h[2]
  );
}

export function boxFromPose(pose: PlankPose): Box {
  const size = ORIENTATION_SIZE[pose.orientation];
  const h: Vec3 = [size[0] / 2, size[1] / 2, size[2] / 2];
  const ax = rotationAxes(pose.rotationY, pose.tilt[0], pose.tilt[1]);
  const straight = pose.tilt[0] === 0 && pose.tilt[1] === 0;
  const c: Vec3 = [...pose.position];
  const e: Vec3 = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    e[i] = Math.abs(ax[0][i]!) * h[0] + Math.abs(ax[1][i]!) * h[1] + Math.abs(ax[2][i]!) * h[2];
  }
  return {
    c,
    h,
    ax,
    yaw: pose.rotationY,
    straight,
    min: [c[0] - e[0], c[1] - e[1], c[2] - e[2]],
    max: [c[0] + e[0], c[1] + e[1], c[2] + e[2]],
  };
}

export function translateBox(box: Box, d: Vec3): Box {
  return {
    ...box,
    c: [box.c[0] + d[0], box.c[1] + d[1], box.c[2] + d[2]],
    min: [box.min[0] + d[0], box.min[1] + d[1], box.min[2] + d[2]],
    max: [box.max[0] + d[0], box.max[1] + d[1], box.max[2] + d[2]],
  };
}

const boxCache = new WeakMap<PlankPose, Box>();

/** Steine sind unveränderlich, deshalb darf ihre Box pro Objekt zwischengespeichert werden. */
export function cachedBox(pose: PlankPose): Box {
  let box = boxCache.get(pose);
  if (!box) {
    box = boxFromPose(pose);
    boxCache.set(pose, box);
  }
  return box;
}

const UP: Vec3 = [0, 1, 0];

/** Alle Achsen, die zwei Boxen trennen können (Flächennormalen und Kantenkreuzprodukte). */
function separatingAxes(a: Box, b: Box): Vec3[] {
  if (a.straight && b.straight) return [UP, a.ax[0], a.ax[2], b.ax[0], b.ax[2]];
  const axes: Vec3[] = [...a.ax, ...b.ax];
  for (const u of a.ax) {
    for (const v of b.ax) {
      const n = cross(u, v);
      const len = Math.hypot(n[0], n[1], n[2]);
      if (len > 1e-6) axes.push([n[0] / len, n[1] / len, n[2] / len]);
    }
  }
  return axes;
}

/** Vollständiger 3D-OBB-Test. Reine Berührung zählt nicht als Kollision. */
export function boxesCollide(a: Box, b: Box): boolean {
  for (let i = 0; i < 3; i++) {
    if (a.max[i]! - b.min[i]! <= CONTACT_EPS || b.max[i]! - a.min[i]! <= CONTACT_EPS) return false;
  }
  const d: Vec3 = [b.c[0] - a.c[0], b.c[1] - a.c[1], b.c[2] - a.c[2]];
  for (const axis of separatingAxes(a, b)) {
    const reach = extentAlong(a, axis) + extentAlong(b, axis);
    if (reach - Math.abs(dot(d, axis)) <= CONTACT_EPS) return false;
  }
  return true;
}

/**
 * Verschiebt man `moving` um t·dir, überlappt es `fixed` genau für t im offenen Intervall [lo, hi].
 * Die Grenzen sind die exakten Berührpositionen. Ohne Überlappung ist das Ergebnis null.
 */
export function contactInterval(fixed: Box, moving: Box, dir: Vec3): [number, number] | null {
  const d: Vec3 = [moving.c[0] - fixed.c[0], moving.c[1] - fixed.c[1], moving.c[2] - fixed.c[2]];
  let lo = -Infinity;
  let hi = Infinity;
  for (const axis of separatingAxes(fixed, moving)) {
    const reach = extentAlong(fixed, axis) + extentAlong(moving, axis);
    const s = dot(d, axis);
    const k = dot(dir, axis);
    if (Math.abs(k) < 1e-9) {
      if (reach - Math.abs(s) <= CONTACT_EPS) return null;
      continue;
    }
    const t1 = (-reach - s) / k;
    const t2 = (reach - s) / k;
    lo = Math.max(lo, Math.min(t1, t2));
    hi = Math.min(hi, Math.max(t1, t2));
    if (hi - lo <= CONTACT_EPS) return null;
  }
  return [lo, hi];
}

/** Abstand entlang des Strahls bis zur Box oder null. Startpunkte innerhalb der Box treffen nicht. */
export function rayBox(ray: Ray, box: Box): number | null {
  const d: Vec3 = [box.c[0] - ray.origin[0], box.c[1] - ray.origin[1], box.c[2] - ray.origin[2]];
  let near = -Infinity;
  let far = Infinity;
  for (let i = 0; i < 3; i++) {
    const axis = box.ax[i]!;
    const h = box.h[i]!;
    const e = dot(axis, d);
    const f = dot(axis, ray.dir);
    if (Math.abs(f) < 1e-12) {
      if (Math.abs(e) > h) return null;
      continue;
    }
    const t1 = (e - h) / f;
    const t2 = (e + h) / f;
    near = Math.max(near, Math.min(t1, t2));
    far = Math.min(far, Math.max(t1, t2));
    if (near > far) return null;
  }
  return near >= 0 ? near : null;
}

export function castRay(ray: Ray, boxes: readonly Box[]): { index: number; distance: number } | null {
  let best: { index: number; distance: number } | null = null;
  for (let i = 0; i < boxes.length; i++) {
    const t = rayBox(ray, boxes[i]!);
    if (t !== null && (best === null || t < best.distance)) best = { index: i, distance: t };
  }
  return best;
}

export function boxCorners(box: Box): Vec3[] {
  const corners: Vec3[] = [];
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const p: Vec3 = [...box.c];
        for (let i = 0; i < 3; i++) {
          p[i]! +=
            sx * box.h[0] * box.ax[0][i]! + sy * box.h[1] * box.ax[1][i]! + sz * box.h[2] * box.ax[2][i]!;
        }
        corners.push(p);
      }
    }
  }
  return corners;
}

/** Konvexe Hülle in der XZ-Ebene, gegen den Uhrzeigersinn. */
export function convexHull(points: Vec2[]): Vec2[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (sorted.length < 3) return sorted;
  const turn = (o: Vec2, a: Vec2, b: Vec2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: Vec2[]) => {
    const out: Vec2[] = [];
    for (const p of list) {
      while (out.length >= 2 && turn(out[out.length - 2]!, out[out.length - 1]!, p) <= 1e-9) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...half(sorted), ...half(sorted.reverse())];
}

/** Grundriss der Box (senkrechte Projektion auf den Boden). */
export function footprint(box: Box): Vec2[] {
  return convexHull(boxCorners(box).map((p): Vec2 => [p[0], p[2]]));
}

/** Schnittfläche zweier konvexer Polygone (beide gegen den Uhrzeigersinn). */
export function clipConvex(subject: Vec2[], clip: Vec2[]): Vec2[] {
  let out = subject;
  for (let i = 0; i < clip.length && out.length > 0; i++) {
    const a = clip[i]!;
    const b = clip[(i + 1) % clip.length]!;
    const side = (p: Vec2) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
    const input = out;
    out = [];
    for (let j = 0; j < input.length; j++) {
      const p = input[j]!;
      const q = input[(j + 1) % input.length]!;
      const sp = side(p);
      const sq = side(q);
      if (sp >= 0) out.push(p);
      if ((sp > 0 && sq < 0) || (sp < 0 && sq > 0)) {
        const t = sp / (sp - sq);
        out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]);
      }
    }
  }
  return out;
}

export function polygonArea(polygon: Vec2[]): number {
  let sum = 0;
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i]!;
    const b = polygon[(i + 1) % polygon.length]!;
    sum += a[0] * b[1] - a[1] * b[0];
  }
  return Math.abs(sum) / 2;
}

export function insideConvex(point: Vec2, polygon: Vec2[]): boolean {
  if (polygon.length < 3) return false;
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i]!;
    const b = polygon[(i + 1) % polygon.length]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const s = ((b[0] - a[0]) * (point[1] - a[1]) - (b[1] - a[1]) * (point[0] - a[0])) / len;
    if (s < -1e-6) return false;
  }
  return true;
}

export interface Bounds {
  min: Vec3;
  max: Vec3;
}

export function boundsOf(boxes: readonly Box[]): Bounds | null {
  if (boxes.length === 0) return null;
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const box of boxes) {
    for (let i = 0; i < 3; i++) {
      min[i] = Math.min(min[i]!, box.min[i]!);
      max[i] = Math.max(max[i]!, box.max[i]!);
    }
  }
  return { min, max };
}
