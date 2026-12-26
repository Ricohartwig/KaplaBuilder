import { describe, expect, it } from 'vitest';
import { NATURAL_COLOR, type KaplaPlank, type PlankOrientation, type Tilt, type Vec3 } from '@/lib/kaplaConstants';
import { findProblems, planSteps } from '@/lib/stepPlanner';
import { roof } from './referenceBuilds';

let n = 0;
const stone = (position: Vec3, orientation: PlankOrientation = 'flat', rotationY = 0, tilt: Tilt = [0, 0]): KaplaPlank => ({
  id: `s${n++}`, position, orientation, rotationY, tilt, color: NATURAL_COLOR, step: 99, layer: 1,
});
const steps = (planks: KaplaPlank[], max = 8) => {
  const byId = new Map(planSteps(planks, max).map((p) => [p.id, p.step]));
  return planks.map((p) => byId.get(p.id) ?? p.step);
};

describe('planSteps', () => {
  it('baut Lage für Lage, egal in welcher Reihenfolge gesetzt wurde', () => {
    const tower = [3, 0, 2, 1].map((l) => stone([0, l + 0.5, 0], 'flat', l * 90));
    expect(steps(tower)).toEqual([4, 1, 3, 2]);
  });

  it('baut den Bodenstein, bevor ein schräges Dach darüber kommt', () => {
    const planks = [stone([0, 10, 0], 'flat', 0, [35, 0]), stone([0, 0.5, 0])];
    expect(steps(planks)).toEqual([2, 1]);
  });

  it('baut den aufrechten Stein, bevor ein geneigter seitlich daran lehnt', () => {
    const s = Math.sin(Math.PI / 3);
    const c = Math.cos(Math.PI / 3);
    const reach = 0.5 + 7.5 * c + 0.5 * s;
    const y = 7.5 * s + 0.5 * c;
    // Der geneigte Stein steht weiter hinten und käme ohne die Stütze zuerst dran.
    const wall = stone([0, 7.5, 4], 'upright');
    const lean = stone([0, y, 4 - reach], 'flat', 0, [-60, 0]);
    expect(findProblems([wall, lean])).toEqual({ floating: [], colliding: [] });
    expect(steps([wall, lean], 1)).toEqual([1, 2]);
  });

  it('legt einen schwebenden Stein erst, wenn der Stein darunter dran war', () => {
    const planks = [stone([0, 8.5, 0]), stone([0, 1.5, 0]), stone([0, 0.5, 0])];
    expect(steps(planks)).toEqual([3, 2, 1]);
  });

  it('schiebt nie einen Stein unter einen anderen, auch ohne Berührung', () => {
    const bridge = [stone([-6, 7.5, 0], 'upright'), stone([6, 7.5, 0], 'upright'), stone([0, 15.5, 0], 'flat', 90)];
    const late = stone([0, 16.5, 0]);
    expect(steps([late, ...bridge])).toEqual([3, 1, 1, 2]);
  });

  it('teilt große Lagen gleichmäßig auf', () => {
    const layer = Array.from({ length: 12 }, (_, i) => stone([i * 4, 0.5, 0]));
    expect(steps(layer).filter((s) => s === 1)).toHaveLength(6);
    expect(Math.max(...steps(layer))).toBe(2);
  });

  it('setzt Steine, die sich gegenseitig halten, im selben Schritt', () => {
    // Zwei Steine lehnen unter 60° oben aneinander.
    const s = Math.sin(Math.PI / 3);
    const c = Math.cos(Math.PI / 3);
    const z = 7.5 * c + 0.5 * s;
    const y = 7.5 * s + 0.5 * c;
    const tent = [stone([0, y, z], 'flat', 0, [60, 0]), stone([0, y, -z], 'flat', 180, [60, 0])];
    expect(findProblems(tent)).toEqual({ floating: [], colliding: [] });
    expect(steps(tent, 1)).toEqual([1, 1]);
  });

  it('hält die Höchstzahl auch bei mehreren Paaren ein, die sich gegenseitig stützen', () => {
    const pairs = [0, 10, 20, 30, 40].flatMap((x) =>
      roof(60).map((p) => ({ ...p, id: `${p.id}-${x}`, position: [p.position[0] + x, p.position[1], p.position[2]] as Vec3 })),
    );
    expect(roof(60)).toHaveLength(2);
    const result = steps(pairs, 3);
    for (const s of new Set(result)) expect(result.filter((r) => r === s).length).toBeLessThanOrEqual(3);
  });

  it('meldet nur Steine, deren Schritt sich ändert', () => {
    const first = { ...stone([0, 0.5, 0]), step: 1 };
    expect(planSteps([first, stone([0, 1.5, 0])], 8).map((p) => p.step)).toEqual([2]);
  });
});

describe('findProblems', () => {
  it('findet schwebende und ineinandersteckende Steine', () => {
    const base = stone([0, 0.5, 0]);
    const inside = stone([1, 0.5, 0]);
    const air = stone([30, 5, 0]);
    const onAir = stone([30, 6, 0]);
    expect(findProblems([base, inside, air, onAir])).toEqual({ floating: [air.id, onAir.id], colliding: [base.id, inside.id] });
  });
});
