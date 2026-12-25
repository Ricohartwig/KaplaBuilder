import { BufferAttribute, BufferGeometry } from 'three';
import { PLANK_LENGTH, PLANK_THICKNESS, PLANK_WIDTH } from '../kaplaConstants';

const HALF = [PLANK_WIDTH / 2, PLANK_THICKNESS / 2, PLANK_LENGTH / 2] as const;
const BEVEL = 0.045;

/**
 * Ein liegender Stein (3 × 1 × 15) mit feiner Fase. Hochkant und stehend entstehen durch Drehung,
 * deshalb genügt eine Geometrie und damit ein Draw Call für alle Steine.
 * `aEnd` markiert Hirnholz, uv.y läuft um den Umfang des Steins.
 */
export function createPlankGeometry(): BufferGeometry {
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const end: number[] = [];
  const index: number[] = [];

  const push = (p: number[], n: number[], face: number, side: number) => {
    position.push(...p);
    normal.push(...n);
    const [x, y, z] = p as [number, number, number];
    if (face === 2) {
      uv.push(x / PLANK_WIDTH + 0.5, y / PLANK_THICKNESS + 0.5);
      end.push(1);
      return;
    }
    const around =
      face === 1
        ? side > 0
          ? x + 1.5
          : 4 + (1.5 - x)
        : side > 0
          ? 3 + (0.5 - y)
          : 7 + (y + 0.5);
    uv.push(z / PLANK_LENGTH + 0.5, around / 8);
    end.push(0);
  };

  const corner = (axis: number, side: number, a: number, b: number): number[] => {
    const p = [0, 0, 0];
    const u = (axis + 1) % 3;
    const v = (axis + 2) % 3;
    p[axis] = side * HALF[axis]!;
    p[u] = a * (HALF[u]! - BEVEL);
    p[v] = b * (HALF[v]! - BEVEL);
    return p;
  };
  const unit = (axis: number, side: number) => {
    const n = [0, 0, 0];
    n[axis] = side;
    return n;
  };
  const triangle = (a: number, b: number, c: number) => {
    const p = (i: number) => position.slice(i * 3, i * 3 + 3) as [number, number, number];
    const [pa, pb, pc] = [p(a), p(b), p(c)];
    const e1 = pb.map((v, i) => v - pa[i]!) as [number, number, number];
    const e2 = pc.map((v, i) => v - pa[i]!) as [number, number, number];
    const facing =
      (e1[1] * e2[2] - e1[2] * e2[1]) * pa[0] +
      (e1[2] * e2[0] - e1[0] * e2[2]) * pa[1] +
      (e1[0] * e2[1] - e1[1] * e2[0]) * pa[2];
    index.push(...(facing > 0 ? [a, b, c] : [a, c, b]));
  };
  const quad = (points: { p: number[]; n: number[] }[], face: number, side: number) => {
    const start = position.length / 3;
    for (const { p, n } of points) push(p, n, face, side);
    triangle(start, start + 1, start + 2);
    triangle(start, start + 2, start + 3);
  };

  for (let axis = 0; axis < 3; axis++) {
    const u = (axis + 1) % 3;
    for (const side of [-1, 1]) {
      const n = unit(axis, side);
      quad([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => ({ p: corner(axis, side, a!, b!), n })), axis, side);
      // Fase zur Nachbarfläche in Richtung u. Weiche Normalen lassen die Kante rund glänzen.
      for (const s of [-1, 1]) {
        const m = unit(u, s);
        // Auf der Nachbarfläche (Achse u) ist die eigene Achse deren zweite Tangente.
        quad(
          [
            { p: corner(axis, side, s, -1), n },
            { p: corner(axis, side, s, 1), n },
            { p: corner(u, s, 1, side), n: m },
            { p: corner(u, s, -1, side), n: m },
          ],
          axis === 2 ? u : axis,
          axis === 2 ? s : side,
        );
      }
    }
  }
  for (const x of [-1, 1]) {
    for (const y of [-1, 1]) {
      for (const z of [-1, 1]) {
        const start = position.length / 3;
        push(corner(0, x, y, z), unit(0, x), 0, x);
        push(corner(1, y, z, x), unit(1, y), 0, x);
        push(corner(2, z, x, y), unit(2, z), 0, x);
        triangle(start, start + 1, start + 2);
      }
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  geometry.setAttribute('aEnd', new BufferAttribute(new Float32Array(end), 1));
  geometry.setIndex(index);
  return geometry;
}

/**
 * Die 12 Kanten als Vierecke, die der Vertex-Shader auf konstante Pixelbreite aufzieht.
 * Beide Punkte einer Linienseite liegen in `position` aufeinander, in fremden Materialien
 * (z. B. dem Schattenpass) ist die Fläche daher null und bleibt unsichtbar.
 */
export function createEdgeGeometry(): BufferGeometry {
  const position: number[] = [];
  const other: number[] = [];
  const corner: number[] = [];
  const index: number[] = [];
  for (let axis = 0; axis < 3; axis++) {
    const u = (axis + 1) % 3;
    const v = (axis + 2) % 3;
    for (const a of [-1, 1]) {
      for (const b of [-1, 1]) {
        const from = [0, 0, 0];
        from[axis] = -HALF[axis]!;
        from[u] = a * HALF[u]!;
        from[v] = b * HALF[v]!;
        const to = [...from];
        to[axis] = HALF[axis]!;
        const start = position.length / 3;
        for (const [self, far, end] of [[from, to, 0], [to, from, 1]] as const) {
          for (const side of [-1, 1]) {
            position.push(...self);
            other.push(...far);
            corner.push(side, end);
          }
        }
        index.push(start, start + 1, start + 2, start + 1, start + 3, start + 2);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  geometry.setAttribute('aOther', new BufferAttribute(new Float32Array(other), 3));
  geometry.setAttribute('aCorner', new BufferAttribute(new Float32Array(corner), 2));
  geometry.setIndex(index);
  return geometry;
}
