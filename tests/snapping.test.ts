import { describe, expect, it } from 'vitest';
import { boxesCollide, cosDeg, extentAlong, sinDeg, translateBox, type Box } from '@/lib/geometry';
import type { PlankOrientation, Tilt } from '@/lib/kaplaConstants';
import { isBalanced, makeRig, posesCollide, resolvePlacement, type Rig } from '@/lib/snapping';
import { SNAP, box, held, landed, pose, rayTo } from './helpers';

const ORIENTATIONS: PlankOrientation[] = ['flat', 'edge', 'upright'];
const HEIGHT = { flat: 1, edge: 3, upright: 15 };

const resolve = (rig: Rig, world: Box[], target: [number, number, number], extra = {}) =>
  resolvePlacement({ ray: rayTo(target), world, rig, snap: SNAP, ...extra });

describe('Höhe', () => {
  it('sitzt exakt auf dem Boden', () => {
    for (const o of ORIENTATIONS) {
      const rig = held(o, 15);
      expect(landed(rig, resolve(rig, [], [3.2, 0, -4.4]))).toEqual([3, HEIGHT[o] / 2, -4]);
    }
  });

  it('sitzt exakt auf der Oberkante, für jede Kombination und jede Drehung', () => {
    for (const lower of ORIENTATIONS) {
      for (const upper of ORIENTATIONS) {
        for (let yaw = 0; yaw < 180; yaw += 1) {
          const base = box([0, HEIGHT[lower] / 2, 0], lower, 30);
          const rig = held(upper, yaw);
          const p = resolve(rig, [base], [0, HEIGHT[lower], 0]);
          expect(p.offset[1]).toBe(HEIGHT[lower]);
          expect(landed(rig, p)[1]).toBe(HEIGHT[lower] + HEIGHT[upper] / 2);
          expect(p.collides).toBe(false);
        }
      }
    }
  });

  it('bleibt über 300 gedrehte Lagen ohne Rundungsfehler', () => {
    const world: Box[] = [];
    for (let i = 0; i < 300; i++) {
      const rig = held('flat', (i * 5) % 360);
      const p = resolve(rig, world, [0, i, 0]);
      expect(p.collides).toBe(false);
      expect(landed(rig, p)).toEqual([0, i + 0.5, 0]);
      world.push(translateBox(rig.boxes[0]!, p.offset));
    }
  });

  it('nimmt die Oberkante auch bei einem Treffer auf der Seitenfläche', () => {
    const base = box([0, 1.5, 0], 'edge');
    const p = resolvePlacement({
      ray: { origin: [50, 1.2, 0.2], dir: [-1, 0, 0] },
      world: [base],
      rig: held('flat', 90),
      snap: SNAP,
    });
    expect(p.offset[1]).toBe(3);
    expect(p.collides).toBe(false);
  });
});

describe('Raster und Magnet', () => {
  it('rastet auf dem gewählten Raster und mit Alt gar nicht', () => {
    const at = (grid: number, free = false) =>
      resolve(held(), [], [2.3, 0, 1.6], { snap: { grid, magnet: true, free } }).offset;
    expect(at(0.5)).toEqual([2.5, 0, 1.5]);
    expect(at(1)).toEqual([2, 0, 2]);
    expect(at(1.5)).toEqual([3, 0, 1.5]);
    const free = at(1, true);
    expect(free[0]).toBeCloseTo(2.3, 9);
    expect(free[2]).toBeCloseTo(1.6, 9);
  });

  it('zieht auf die Mitte eines anders gedrehten Steins', () => {
    const base = box([4.25, 0.5, -2.75], 'flat', 20);
    const p = resolve(held('flat', 25), [base], [4.9, 1, -2.2]);
    expect(p.offset).toEqual([4.25, 1, -2.75]);
  });

  it('legt gedrehte Steine bündig nebeneinander, auch abseits des Rasters', () => {
    const yaw = 30;
    const base = box([0.37, 0.5, 1.21], 'flat', yaw);
    const side: [number, number, number] = [cosDeg(yaw), 0, -sinDeg(yaw)];
    const p = resolve(held('flat', yaw), [base], [0.37 + 3.3 * side[0], 0, 1.21 + 3.3 * side[2]]);
    expect(p.collides).toBe(false);
    expect(p.offset[0]).toBeCloseTo(0.37 + 3 * side[0], 9);
    expect(p.offset[2]).toBeCloseTo(1.21 + 3 * side[2], 9);
  });

  it('schiebt einen Stein, der in den Nachbarn ragt, bündig heraus', () => {
    const base = box([0, 0.5, 0]);
    const p = resolve(held(), [base], [2.05, 0, 0], { ray: rayTo([2.05, 0, 0], [0, -1, 0]) });
    expect(p.offset).toEqual([3, 0, 0]);
    expect(p.collides).toBe(false);
  });

  it('flackert an der Grenze zwischen zwei Rastpunkten nicht', () => {
    let previous = resolve(held(), [], [2.4, 0, 0]);
    const seen = new Set<number>();
    for (let i = 0; i < 40; i++) {
      previous = resolve(held(), [], [2.5 + (i % 2 ? 0.05 : -0.05), 0, 0], { previous });
      seen.add(previous.offset[0]);
    }
    expect(seen.size).toBe(1);
    expect(resolve(held(), [], [2.8, 0, 0], { previous }).offset[0]).toBe(3);
  });
});

describe('Hand', () => {
  it('legt einen Querstein auf zwei Steine, wenn der Zeiger in der Lücke steht', () => {
    const world = [box([-6, 0.5, 0]), box([6, 0.5, 0])];
    const p = resolve(held('flat', 90), world, [0, 0, 0]);
    expect(p.offset[1]).toBe(1);
    expect(p.collides).toBe(false);
  });

  it('legt einen Balken auf zwei Pfeiler, wenn der Zeiger dazwischen in die Luft zeigt', () => {
    const pillars = [box([-6, 7.5, 0], 'upright'), box([6, 7.5, 0], 'upright')];
    const beam = held('flat', 90);
    expect(landed(beam, resolve(beam, pillars, [0.3, 15, 0.2]))).toEqual([0, 15.5, 0]);
    // Längs passt der Stein nicht über die Lücke, dann gilt der Boden.
    expect(resolve(held('flat', 0), pillars, [0, 15, 0]).offset[1]).toBe(0);
    // Mit Alt lässt sich weiterhin der Boden hinter der Lücke treffen.
    expect(resolve(beam, pillars, [0, 15, 0], { snap: { ...SNAP, free: true } }).offset[1]).toBe(0);
  });

  it('nimmt für eine Brücke die Ebene, die der Zeiger zuerst trifft', () => {
    const tower = [0, 1, 2, 3].flatMap((l) =>
      [-6, 6].map((s) => box(l % 2 ? [0, l + 0.5, s] : [s, l + 0.5, 0], 'flat', l % 2 ? 90 : 0)),
    );
    const rig = held('flat', 0);
    expect(landed(rig, resolve(rig, tower, [-6, 4, 0]))).toEqual([-6, 4.5, 0]);
  });

  it('meldet Kollision, wenn der Stein nur einseitig hineinragt', () => {
    const world = [box([0, 7.5, 0], 'upright')];
    const p = resolve(held('flat', 0), world, [0, 0, 5], { ray: rayTo([0, 0, 5], [0, -1, 0]) });
    expect(p.offset[1]).toBe(0);
    expect(p.collides).toBe(true);
  });

  it('bleibt nach dem Setzen über dem letzten Stein, egal wohin der Strahl zeigt', () => {
    const world = [box([7, 0.5, 3], 'flat', 15)];
    const p = resolve(held('flat', 20), world, [-20, 0, 9], { anchor: { x: 7, z: 3, from: 1 } });
    expect(p.offset).toEqual([7, 1, 3]);
    expect(p.collides).toBe(false);
  });

  it('findet auch bei waagerechtem Blick eine Stelle auf dem Boden', () => {
    const p = resolvePlacement({
      ray: { origin: [4.2, 6, 90], dir: [0, 0, -1] },
      world: [],
      rig: held(),
      snap: SNAP,
      previous: { offset: [0, 0, 5], collides: false },
    });
    expect(p.offset).toEqual([4, 0, 5]);
  });

  it('trägt mehrere Steine als starre Gruppe', () => {
    const rig = makeRig([pose([0, 1.5, 0], 'flat', 90), pose([-6, 0.5, 0]), pose([6, 0.5, 0])]);
    const p = resolve(rig, [], [20, 0, 0]);
    expect(p.offset).toEqual([20, 0, 0]);
    expect(rig.boxes.map((b) => b.c[1])).toEqual([1.5, 0.5, 0.5]);
  });
});

describe('Neigung', () => {
  const tilts: Tilt[] = [[15, 0], [60, 0], [-37, 0], [0, 25], [12, -71]];

  it('setzt den tiefsten Punkt exakt auf die Auflagefläche', () => {
    const platform = box([0, 7.5, 0], 'upright', 0);
    for (const tilt of tilts) {
      const ground = resolve(held('flat', 40, tilt), [], [3, 0, 3]);
      expect(ground.offset[1]).toBe(0);
      const rig = held('upright', 0, [tilt[0] / 10, tilt[1] / 10]);
      expect(Math.min(...rig.boxes.map((b) => b.min[1]))).toBeCloseTo(0, 12);
      const p = resolve(rig, [platform], [0, 15, 0]);
      expect(p.collides).toBe(false);
      expect(p.offset[1]).toBeGreaterThan(14.5);
      expect(p.offset[1]).toBeLessThanOrEqual(15);
    }
  });

  it('liegt auf einer großen Fläche mit genau topY auf', () => {
    const floor = [-6, -3, 0, 3, 6].map((x) => box([x, 0.5, 0]));
    for (const tilt of tilts.slice(0, 4)) {
      const rig = held('edge', 90, tilt);
      const p = resolve(rig, floor, [0, 1, 0]);
      expect(p.offset[1]).toBe(1);
      expect(p.collides).toBe(false);
    }
  });

  it('lehnt einen schrägen Stein berührend an einen Stapel an', () => {
    const ridge = [0, 1, 2].map((i) => box([0, 1.5 + 3 * i, 0], 'edge', 90));
    const rig = held('flat', 0, [60, 0]);
    const p = resolvePlacement({ ray: rayTo([0, 0, 2.9], [0, -1, 0]), world: ridge, rig, snap: SNAP });
    expect(p.collides).toBe(false);
    expect(p.offset[1]).toBe(0);
    const placed = translateBox(rig.boxes[0]!, p.offset);
    const nudged = translateBox(placed, [0, 0, -0.01]);
    expect(ridge.some((b) => boxesCollide(b, placed))).toBe(false);
    expect(ridge.some((b) => boxesCollide(b, nudged))).toBe(true);
  });

  it('lehnt auch dann an, wenn ein näherer Rastpunkt im Nachbarn läge', () => {
    const world = [-6, -3, 0, 3, 6].map((x) => box([x, 0.5, 0]));
    for (let i = 0; i < 4; i++) world.push(box([0, 2.5 + 3 * i, 0], 'edge', 90));
    for (const [yaw, side] of [[0, 1], [180, -1]] as const) {
      const rig = held('flat', yaw, [60, 0]);
      const p = resolve(rig, world, [0, 1, 0], { ray: rayTo([-3, 1, 3 * side], [0, -1, 0]) });
      expect(p.collides).toBe(false);
      expect(p.offset[0]).toBeCloseTo(-3, 9);
      expect(p.offset[1]).toBe(1);
      const placed = translateBox(rig.boxes[0]!, p.offset);
      expect(world.some((b) => boxesCollide(b, translateBox(placed, [0, 0, -0.01 * side])))).toBe(true);
    }
  });

  it('stapelt parallele schräge Steine ohne Spalt', () => {
    const lower = box([0, 6, 0], 'flat', 0, [30, 0]);
    const rig = held('flat', 0, [30, 0]);
    const p = resolve(rig, [lower], [0, 7, 0], { anchor: { x: 0, z: 0, from: lower.max[1] } });
    const placed = translateBox(rig.boxes[0]!, p.offset);
    const normal = placed.ax[1];
    const distance = (placed.c[1] - lower.c[1]) * normal[1];
    expect(distance).toBeCloseTo(1, 9);
    expect(extentAlong(placed, normal)).toBeCloseTo(0.5, 12);
    expect(p.collides).toBe(false);
  });
});

describe('Gleichgewicht', () => {
  it('verlangt den Schwerpunkt über der Auflage', () => {
    const base = [box([0, 0.5, 0])];
    expect(isBalanced(held(), [0, 1, 7], base)).toBe(true);
    expect(isBalanced(held(), [0, 1, 8], base)).toBe(false);
  });
});

describe('posesCollide', () => {
  it('urteilt bei vielen Steinen genauso wie beim paarweisen Vergleich und bleibt schnell', () => {
    const at = (i: number, shift = 0): Box => box([(i % 40) * 3 + shift, Math.floor(i / 1600) + 0.5, (Math.floor(i / 40) % 40) * 15]);
    const many = Array.from({ length: 12_000 }, (_, i) => at(i));
    const start = performance.now();
    expect(posesCollide(many, [])).toBe(false);
    expect(posesCollide(many.slice(0, 6000), many.slice(6000))).toBe(false);
    expect(posesCollide(many.slice(0, 6000), [...many.slice(6000), at(3000, 1)])).toBe(true);
    expect(posesCollide([...many, at(7777, 0.5)], [])).toBe(true);
    expect(performance.now() - start).toBeLessThan(3000);
  });

  it('prüft neue Steine auch untereinander', () => {
    expect(posesCollide([box([1, 0.5, 0]), box([-1, 0.5, 0])], [])).toBe(true);
    expect(posesCollide([box([1.5, 0.5, 0]), box([-1.5, 0.5, 0])], [])).toBe(false);
  });
});
