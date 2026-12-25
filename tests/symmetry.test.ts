import { describe, expect, it } from 'vitest';
import { boxCorners, boxFromPose } from '@/lib/geometry';
import type { PlankPose, Vec3 } from '@/lib/kaplaConstants';
import { posesCollide } from '@/lib/snapping';
import { symmetricPoses } from '@/lib/symmetry';
import { pose } from './helpers';

const key = (points: Vec3[]) =>
  points
    .map((p) => p.map((v) => (Math.round(v * 1e6) / 1e6 + 0).toFixed(5)).join('|'))
    .sort();

function expectImage(p: PlankPose, copy: PlankPose, map: (v: Vec3) => Vec3) {
  expect(key(boxCorners(boxFromPose(copy)))).toEqual(key(boxCorners(boxFromPose(p)).map(map)));
}

const samples: PlankPose[] = [
  pose([9, 0.5, 5], 'flat', 25),
  pose([9, 1.5, 5], 'edge', 340),
  pose([12, 7.5, 6], 'upright', 45),
  pose([12, 6, 9], 'flat', 25, [35, 0]),
  pose([12, 6, 9], 'edge', 110, [-20, 65]),
];

describe('Symmetrie', () => {
  it('spiegelt jede Lage samt Neigung an X- und Z-Achse', () => {
    for (const p of samples) {
      expectImage(p, symmetricPoses(p, 'x')[1]!, ([x, y, z]) => [x, y, -z]);
      expectImage(p, symmetricPoses(p, 'z')[1]!, ([x, y, z]) => [-x, y, z]);
    }
  });

  it('dreht radial 4-, 6- und 8-fach', () => {
    for (const [mode, n] of [['radial4', 4], ['radial6', 6], ['radial8', 8]] as const) {
      for (const p of samples) {
        const all = symmetricPoses(p, mode);
        expect(all).toHaveLength(n);
        all.forEach((copy, k) => {
          const a = (2 * Math.PI * k) / n;
          expectImage(p, copy, ([x, y, z]) => [
            x * Math.cos(a) + z * Math.sin(a),
            y,
            -x * Math.sin(a) + z * Math.cos(a),
          ]);
          expect(copy.position[1]).toBe(p.position[1]);
        });
      }
    }
  });

  it('hält 90°-Kopien exakt auf dem Raster', () => {
    const all = symmetricPoses(pose([6, 0.5, 2], 'flat', 0), 'radial4').map((p) => p.position.map((v) => v + 0));
    expect(all).toEqual([[6, 0.5, 2], [2, 0.5, -6], [-6, 0.5, -2], [-2, 0.5, 6]]);
  });

  it('setzt einen Stein auf der Achse nur einmal', () => {
    expect(symmetricPoses(pose([0, 0.5, 4], 'flat', 0), 'z')).toHaveLength(1);
    expect(symmetricPoses(pose([0, 0.5, 0], 'flat', 0), 'radial4')).toHaveLength(2);
    expect(symmetricPoses(pose([0, 7.5, 0], 'upright', 90), 'x')).toHaveLength(1);
    // Schräge Steine sind auf der Achse nicht automatisch deckungsgleich.
    expect(symmetricPoses(pose([0, 6, 0], 'flat', 90, [40, 0]), 'z')).toHaveLength(2);
  });

  it('erkennt Kopien, die sich gegenseitig durchdringen', () => {
    const boxes = symmetricPoses(pose([1, 0.5, 4], 'flat', 0), 'z').map(boxFromPose);
    expect(posesCollide(boxes, [])).toBe(true);
  });
});
