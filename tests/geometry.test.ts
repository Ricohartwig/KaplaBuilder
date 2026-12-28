import { describe, expect, it } from 'vitest';
import { boxFromPose, boxesCollide, castRay, contactInterval, cosDeg, dot, rotationAxes, sinDeg } from '@/lib/geometry';
import type { PlankOrientation } from '@/lib/kaplaConstants';
import { box, pose, rayTo } from './helpers';

const ORIENTATIONS: PlankOrientation[] = ['flat', 'edge', 'upright'];

describe('Winkel', () => {
  it('rechnet Vielfache von 90° exakt', () => {
    for (const deg of [-270, -90, 0, 90, 180, 270, 360, 450]) {
      expect(Number.isInteger(cosDeg(deg))).toBe(true);
      expect(Number.isInteger(sinDeg(deg))).toBe(true);
    }
    expect(sinDeg(30)).toBe(0.5);
    expect(cosDeg(60)).toBe(0.5);
  });

  it('liefert für jede Lage orthonormale, rechtshändige Achsen', () => {
    for (const [yaw, pitch, roll] of [[17, 33, -48], [90, 90, 5], [200, -75, 170]] as const) {
      const [x, y, z] = rotationAxes(yaw, pitch, roll);
      expect(dot(x, y)).toBeCloseTo(0, 12);
      expect(dot(y, z)).toBeCloseTo(0, 12);
      expect(dot(x, x)).toBeCloseTo(1, 12);
      expect(x[1] * y[2] - x[2] * y[1]).toBeCloseTo(z[0], 12);
    }
  });
});

describe('OBB-Kollision', () => {
  it('zählt Berührung nicht als Kollision, in allen Ausrichtungen', () => {
    const height = { flat: 1, edge: 3, upright: 15 };
    for (const lower of ORIENTATIONS) {
      for (const upper of ORIENTATIONS) {
        const a = box([0, height[lower] / 2, 0], lower);
        const y = height[lower] + height[upper] / 2;
        for (const yaw of [0, 1, 15, 45, 90, 137]) {
          expect(boxesCollide(a, box([0, y, 0], upper, yaw))).toBe(false);
          expect(boxesCollide(a, box([0, y - 0.01, 0], upper, yaw))).toBe(true);
        }
      }
    }
  });

  it('erkennt bündige Nachbarn auch bei gedrehten Steinen als frei', () => {
    for (let yaw = 0; yaw < 360; yaw += 15) {
      const at = (d: number) => box([d * cosDeg(yaw), 0.5, -d * sinDeg(yaw)], 'flat', yaw);
      expect(boxesCollide(at(0), at(3))).toBe(false);
      expect(boxesCollide(at(0), at(2.99))).toBe(true);
    }
  });

  it('meldet keine Kollision, wenn sich nur die umschließenden Quader überschneiden', () => {
    const a = box([0, 0.5, 0], 'flat', 45);
    const b = box([5, 0.5, -5], 'flat', 45);
    expect(a.max[0]).toBeGreaterThan(b.min[0]);
    expect(b.max[2]).toBeGreaterThan(a.min[2]);
    expect(boxesCollide(a, b)).toBe(false);
  });

  it('prüft geneigte Steine vollständig in 3D', () => {
    const ramp = box([0, 6, 0], 'flat', 0, [45, 0]);
    // Unter der hohen Seite ist Platz, obwohl der umschließende Quader den Stein enthält.
    expect(boxesCollide(ramp, box([0, 1.5, -5], 'edge', 90))).toBe(false);
    expect(boxesCollide(ramp, box([0, 6, 0], 'edge', 90))).toBe(true);
  });

  it('findet reine Kante-gegen-Kante-Trennung (Kreuzprodukt-Achsen)', () => {
    const a = box([0, 0, 0], 'flat', 0, [0, 45]);
    const reach = Math.SQRT2 * 2;
    // Zwei gekreuzte, auf der Längskante stehende Steine berühren sich nur mit den Kanten.
    expect(boxesCollide(a, box([0, reach + 0.01, 0], 'flat', 90, [0, 45]))).toBe(false);
    expect(boxesCollide(a, box([0, reach - 0.01, 0], 'flat', 90, [0, 45]))).toBe(true);
  });

  it('ist symmetrisch und stimmt mit den Berührpunkten überein', () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
    for (let i = 0; i < 400; i++) {
      const make = (spread: number) =>
        box(
          [rnd() * spread, rnd() * spread, rnd() * spread],
          ORIENTATIONS[i % 3],
          rnd() * 180,
          i % 2 ? [rnd() * 90, rnd() * 90] : [0, 0],
        );
      const a = make(1);
      const b = make(9);
      expect(boxesCollide(a, b)).toBe(boxesCollide(b, a));
      const touch = contactInterval(a, b, [1, 0, 0]);
      if (!touch) continue;
      const shifted = (t: number) => ({
        ...b,
        c: [b.c[0] + t, b.c[1], b.c[2]] as [number, number, number],
        min: [b.min[0] + t, b.min[1], b.min[2]] as [number, number, number],
        max: [b.max[0] + t, b.max[1], b.max[2]] as [number, number, number],
      });
      expect(boxesCollide(a, shifted(touch[0]))).toBe(false);
      expect(boxesCollide(a, shifted(touch[1]))).toBe(false);
      if (touch[1] - touch[0] > 0.2) expect(boxesCollide(a, shifted((touch[0] + touch[1]) / 2))).toBe(true);
    }
  });
});

describe('Strahl', () => {
  it('trifft den vordersten Stein', () => {
    const boxes = [box([0, 0.5, 0]), box([0, 1.5, 0]), box([0, 2.5, 0], 'flat', 90)];
    const hit = castRay(rayTo([0, 3, 0]), boxes);
    expect(hit?.index).toBe(2);
    expect(hit?.distance).toBeCloseTo(80, 9);
  });

  it('trifft geneigte Steine an ihrer echten Oberfläche', () => {
    const ramp = boxFromPose(pose([0, 5, 0], 'flat', 0, [90, 0]));
    const hit = castRay({ origin: [0, 5, 20], dir: [0, 0, -1] }, [ramp]);
    expect(hit?.distance).toBeCloseTo(19.5, 9);
  });
});
