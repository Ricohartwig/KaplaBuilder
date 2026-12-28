import {
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  Color,
  Euler,
  Matrix4,
  Quaternion,
  Vector3,
  type ColorRepresentation,
} from 'three';

const v = new Vector3();
const a = new Color();
const b = new Color();
const euler = new Euler();
const quaternion = new Quaternion();

/** Fester Zufallswert für einen Ort. Gleiche Ecken benachbarter Flächen bleiben so zusammen. */
function jitterAt(x: number, y: number, z: number, seed: number): number {
  const n = Math.sin(Math.round(x * 50) * 12.9898 + Math.round(y * 50) * 78.233 + Math.round(z * 50) * 37.719 + seed * 7.13) * 43758.5453;
  return n - Math.floor(n);
}

export interface Placing {
  at?: [number, number, number];
  turn?: [number, number, number];
  scale?: number | [number, number, number];
}

export interface Paint {
  color: ColorRepresentation;
  /** Farbe am oberen Ende. Dazwischen läuft es weich über. */
  top?: ColorRepresentation;
  /** Helligkeitsunterschied von Fläche zu Fläche */
  vary?: number;
  /** Verschiebt die Ecken, damit nichts nach Drehbank aussieht */
  rough?: number;
  seed?: number;
}

export function placing({ at = [0, 0, 0], turn = [0, 0, 0], scale = 1 }: Placing, parent?: Matrix4): Matrix4 {
  const s = typeof scale === 'number' ? [scale, scale, scale] : scale;
  const m = new Matrix4().compose(v.set(...at).clone(), quaternion.setFromEuler(euler.set(...turn)), new Vector3(s[0], s[1], s[2]));
  return parent ? m.premultiply(parent) : m;
}

/** Sammelt viele kleine Körper zu einer einzigen Form mit Farben je Fläche. Das kostet nur einen Zeichenaufruf. */
export class Sculpture {
  private readonly positions: number[] = [];
  private readonly colors: number[] = [];

  add(source: BufferGeometry, where: Placing, paint: Paint, parent?: Matrix4): this {
    const geometry = source.index ? source.toNonIndexed() : source;
    const points = geometry.getAttribute('position');
    const matrix = placing(where, parent);
    source.computeBoundingBox();
    const { min, max } = source.boundingBox!;
    const height = Math.max(1e-6, max.y - min.y);
    const { rough = 0, vary = 0.08, seed = 0 } = paint;
    const from = a.set(paint.color).clone();
    const to = b.set(paint.top ?? paint.color).clone();
    for (let i = 0; i < points.count; i += 3) {
      let shade = 0;
      for (let k = 0; k < 3; k++) {
        const x = points.getX(i + k);
        const y = points.getY(i + k);
        const z = points.getZ(i + k);
        const n = jitterAt(x, y, z, seed);
        shade += n / 3;
        v.set(x, y, z);
        if (rough > 0) v.multiplyScalar(1 + (n - 0.5) * rough);
        v.applyMatrix4(matrix);
        this.positions.push(v.x, v.y, v.z);
      }
      for (let k = 0; k < 3; k++) {
        const t = (points.getY(i + k) - min.y) / height;
        a.copy(from).lerp(to, t).multiplyScalar(1 + (shade - 0.5) * 2 * vary);
        this.colors.push(a.r, a.g, a.b);
      }
    }
    if (geometry !== source) geometry.dispose();
    return this;
  }

  get empty(): boolean {
    return this.positions.length === 0;
  }

  build(): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(this.positions), 3));
    geometry.setAttribute('color', new BufferAttribute(new Float32Array(this.colors), 3));
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    return geometry;
  }
}

/** Flacher Strahl eines Bodensterns: Spitze bei -z, Fuß bei z = 0. */
export function spike(width: number, length: number): BufferGeometry {
  return new CircleGeometry(1, 3, Math.PI / 2)
    .translate(0, 0.5, 0)
    .scale(width / Math.sqrt(3), length / 1.5, 1)
    .rotateX(-Math.PI / 2);
}

/** Glattes Rauschen zwischen -1 und 1, für Hügel und Ufer. */
export function noise2(x: number, z: number): number {
  return (Math.sin(x * 1.3 + Math.sin(z * 0.9) * 1.7) + Math.sin(z * 1.7 + Math.sin(x * 1.1) * 1.3) + Math.sin((x + z) * 0.7)) / 3;
}

/** Runde Bodenfläche aus Ringen, mit eigener Höhe und Farbe an jedem Punkt. */
export function terrain(
  radius: number,
  rings: number,
  sectors: number,
  height: (x: number, z: number, r: number) => number,
  color: (x: number, z: number, r: number, out: Color) => void,
): BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const index: number[] = [];
  const c = new Color();
  for (let i = 0; i <= rings; i++) {
    const r = radius * (i / rings) ** 1.35;
    for (let k = 0; k <= sectors; k++) {
      const angle = (k / sectors) * Math.PI * 2;
      const x = Math.cos(angle) * r;
      const z = Math.sin(angle) * r;
      positions.push(x, height(x, z, r), z);
      color(x, z, r, c);
      colors.push(c.r, c.g, c.b);
      if (i === rings || k === sectors) continue;
      const p = i * (sectors + 1) + k;
      index.push(p, p + 1, p + sectors + 1, p + 1, p + sectors + 2, p + sectors + 1);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}
