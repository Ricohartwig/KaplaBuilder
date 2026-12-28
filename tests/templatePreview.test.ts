import { describe, expect, it } from 'vitest';
import { boxCorners, boxFromPose } from '@/lib/geometry';
import { NATURAL_COLOR, type KaplaPlank, type Vec3 } from '@/lib/kaplaConstants';
import { previewFaces } from '@/lib/templatePreview';

const plank: KaplaPlank = {
  id: 'a',
  position: [0, 0.5, 0],
  rotationY: 0,
  tilt: [0, 0],
  orientation: 'flat',
  color: NATURAL_COLOR,
  step: 1,
  layer: 1,
};

function project(p: Vec3, scale: number, cx: number, cy: number) {
  const x = (p[0] - p[2]) * 0.866 * scale + cx;
  const y = (p[0] + p[2]) * 0.5 * scale - p[1] * scale + cy;
  return `${Math.round(x * 100) / 100},${Math.round(y * 100) / 100}`;
}

describe('Vorlagenvorschau', () => {
  it('zeichnet bei einem liegenden Stein die Oberseite und die sichtbaren Seiten, nicht die Unterseite', () => {
    const width = 220;
    const height = 132;
    const faces = previewFaces([plank], width, height);
    expect(faces).toHaveLength(3);

    const box = boxFromPose(plank);
    const corners = boxCorners(box);
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const corner of corners) {
      const x = (corner[0] - corner[2]) * 0.866;
      const y = (corner[0] + corner[2]) * 0.5 - corner[1];
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
    const scale = Math.min((width - 16) / (maxX - minX), (height - 16) / (maxY - minY));
    const cx = width / 2 - ((minX + maxX) / 2) * scale;
    const cy = height / 2 - ((minY + maxY) / 2) * scale;
    const key = (list: Vec3[]) =>
      list
        .map((p) => project(p, scale, cx, cy))
        .sort()
        .join(' ');
    const drawn = faces.map((face) => face.points.split(' ').sort().join(' '));
    const top = corners.filter((c) => Math.abs(c[1] - box.max[1]) < 1e-6);
    const bottom = corners.filter((c) => Math.abs(c[1] - box.min[1]) < 1e-6);
    expect(drawn).toContain(key(top));
    expect(drawn).not.toContain(key(bottom));
  });
});
