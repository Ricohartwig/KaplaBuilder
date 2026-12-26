import { boxCorners, cachedBox, type Box } from './geometry';
import type { KaplaPlank, Vec3 } from './kaplaConstants';

export interface PreviewFace {
  points: string;
  fill: string;
  depth: number;
}

const LIGHT: Vec3 = [0.35, 0.82, 0.45];

function shade(hex: string, amount: number): string {
  const n = hex.replace('#', '');
  const rgb = [0, 2, 4].map((i) => {
    const c = Number.parseInt(n.slice(i, i + 2), 16);
    return Math.max(0, Math.min(255, Math.round(c * amount)));
  });
  return `rgb(${rgb[0]} ${rgb[1]} ${rgb[2]})`;
}

function project(p: Vec3, scale: number, cx: number, cy: number): [number, number] {
  const x = (p[0] - p[2]) * 0.866 * scale + cx;
  const y = (p[0] + p[2]) * 0.5 * scale - p[1] * scale + cy;
  return [x, y];
}

function face(corners: Vec3[], idx: number[], fill: string, depth: number, scale: number, cx: number, cy: number): PreviewFace {
  const round = (n: number) => Math.round(n * 100) / 100;
  return {
    points: idx
      .map((i) => {
        const [x, y] = project(corners[i]!, scale, cx, cy);
        return `${round(x)},${round(y)}`;
      })
      .join(' '),
    fill,
    depth,
  };
}

/**
 * Ecken aus `boxCorners`: Index = sx, sy, sz mit -1 vor +1, also
 * 0:--- 1:--+ 2:-+- 3:-++ 4:+-- 5:+-+ 6:++- 7:+++.
 */
const SIDES: { axis: 0 | 1 | 2; sign: 1 | -1; idx: number[] }[] = [
  { axis: 0, sign: 1, idx: [4, 5, 7, 6] },
  { axis: 0, sign: -1, idx: [0, 1, 3, 2] },
  { axis: 1, sign: 1, idx: [2, 3, 7, 6] },
  { axis: 1, sign: -1, idx: [0, 1, 5, 4] },
  { axis: 2, sign: 1, idx: [1, 3, 7, 5] },
  { axis: 2, sign: -1, idx: [0, 2, 6, 4] },
];

function sideNormal(box: Box, axis: 0 | 1 | 2, sign: 1 | -1): Vec3 {
  const n = box.ax[axis];
  return [n[0] * sign, n[1] * sign, n[2] * sign];
}

/** Sichtbare Flächen eines Steins für eine schräge Draufsicht. */
function facesOf(box: Box, color: string, scale: number, cx: number, cy: number): PreviewFace[] {
  const corners = boxCorners(box);
  const faces = SIDES.map((side) => ({ idx: side.idx, normal: sideNormal(box, side.axis, side.sign) }));
  return faces.flatMap(({ idx, normal }) => {
    const view = normal[0] - normal[2] + normal[1] * 0.85;
    if (view <= 0.05) return [];
    const light = Math.max(0.42, Math.min(1.08, 0.55 + 0.5 * (normal[0] * LIGHT[0] + normal[1] * LIGHT[1] + normal[2] * LIGHT[2])));
    const depth = idx.reduce((s, i) => s + corners[i]![0] + corners[i]![2] + corners[i]![1] * 0.2, 0) / idx.length;
    return [face(corners, idx, shade(color, light), depth, scale, cx, cy)];
  });
}

/** Isometrische Vorschau eines Bauwerks, passend in `width` × `height`. */
export function previewFaces(planks: readonly KaplaPlank[], width: number, height: number): PreviewFace[] {
  if (planks.length === 0) return [];
  const boxes = planks.map(cachedBox);
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const box of boxes) {
    for (const corner of boxCorners(box)) {
      const [x, y] = project(corner, 1, 0, 0);
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
  }
  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);
  const scale = Math.min((width - 16) / spanX, (height - 16) / spanY);
  const cx = width / 2 - ((minX + maxX) / 2) * scale;
  const cy = height / 2 - ((minY + maxY) / 2) * scale;
  return planks
    .flatMap((plank, i) => facesOf(boxes[i]!, plank.color, scale, cx, cy))
    .sort((a, b) => a.depth - b.depth);
}
