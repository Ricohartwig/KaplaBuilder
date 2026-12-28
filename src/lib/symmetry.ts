import { boxFromPose, cosDeg, normalizeDeg, signedDeg, sinDeg, type Box } from './geometry';
import type { PlankPose } from './kaplaConstants';

export type SymmetryMode = 'none' | 'x' | 'z' | 'radial4' | 'radial6' | 'radial8';

export const SYMMETRY_MODES: { id: SymmetryMode; label: string; hint: string }[] = [
  { id: 'none', label: 'Aus', hint: 'Keine Symmetrie' },
  { id: 'x', label: 'X', hint: 'An der X-Achse spiegeln' },
  { id: 'z', label: 'Z', hint: 'An der Z-Achse spiegeln' },
  { id: 'radial4', label: '4×', hint: 'Vierfach um die Mitte' },
  { id: 'radial6', label: '6×', hint: 'Sechsfach um die Mitte' },
  { id: 'radial8', label: '8×', hint: 'Achtfach um die Mitte' },
];

/** Spiegelung an der X-Achse kehrt z um: Drehungen um X und Y wechseln das Vorzeichen, um Z nicht. */
function mirrorAcrossX(p: PlankPose): PlankPose {
  return {
    orientation: p.orientation,
    position: [p.position[0], p.position[1], 0 - p.position[2]],
    rotationY: normalizeDeg(-p.rotationY),
    tilt: [signedDeg(-p.tilt[0]), p.tilt[1]],
  };
}

function mirrorAcrossZ(p: PlankPose): PlankPose {
  return {
    orientation: p.orientation,
    position: [0 - p.position[0], p.position[1], p.position[2]],
    rotationY: normalizeDeg(-p.rotationY),
    tilt: [p.tilt[0], signedDeg(-p.tilt[1])],
  };
}

export function rotatePoseAround(p: PlankPose, deg: number, cx = 0, cz = 0): PlankPose {
  const c = cosDeg(deg);
  const s = sinDeg(deg);
  const x = p.position[0] - cx;
  const z = p.position[2] - cz;
  return {
    orientation: p.orientation,
    position: [cx + c * x + s * z, p.position[1], cz - s * x + c * z],
    rotationY: normalizeDeg(p.rotationY + deg),
    tilt: [...p.tilt],
  };
}

/** Zwei Lagen sind gleich, wenn sie denselben Raum füllen (180°-Drehungen sieht man nicht). */
export function sameBox(a: Box, b: Box): boolean {
  const eps = 1e-4;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(a.c[i]! - b.c[i]!) > eps || Math.abs(a.h[i]! - b.h[i]!) > eps) return false;
    const u = a.ax[i]!;
    const v = b.ax[i]!;
    if (Math.abs(u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) < 1 - 1e-8) return false;
  }
  return true;
}

/** Ausgangslage plus alle Kopien. Deckungsgleiche Kopien (Stein auf der Achse) entfallen. */
export function symmetricPoses(pose: PlankPose, mode: SymmetryMode): PlankPose[] {
  let all: PlankPose[];
  switch (mode) {
    case 'none':
      return [pose];
    case 'x':
      all = [pose, mirrorAcrossX(pose)];
      break;
    case 'z':
      all = [pose, mirrorAcrossZ(pose)];
      break;
    default: {
      const n = mode === 'radial4' ? 4 : mode === 'radial6' ? 6 : 8;
      all = Array.from({ length: n }, (_, k) => (k === 0 ? pose : rotatePoseAround(pose, (360 / n) * k)));
    }
  }
  const boxes: Box[] = [];
  return all.filter((p) => {
    const box = boxFromPose(p);
    if (boxes.some((other) => sameBox(other, box))) return false;
    boxes.push(box);
    return true;
  });
}
