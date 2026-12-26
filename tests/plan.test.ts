import { describe, expect, it } from 'vitest';
import { NATURAL_COLOR, type KaplaPlank } from '@/lib/kaplaConstants';
import { countParts, groundPlan, missingStones, planPictures, slopeOf } from '@/lib/pdf/plan';
import { planSteps } from '@/lib/stepPlanner';
import { castle, crossTower, roof, twistColumn } from './referenceBuilds';

const planned = (planks: KaplaPlank[]) => {
  const byId = new Map(planSteps(planks, 8).map((p) => [p.id, p]));
  return planks.map((p) => byId.get(p.id) ?? p);
};

describe('planPictures', () => {
  it('fasst gleichmäßig gedrehte Lagen zusammen', () => {
    const pictures = planPictures(planned(twistColumn(20, 6)));
    expect(pictures.map((p) => [p.from, p.to, p.repeat])).toEqual([
      [1, 1, null],
      [2, 20, { times: 19, turn: 6 }],
    ]);
  });

  it('behält die Drehrichtung einer gegenläufigen Säule', () => {
    const pictures = planPictures(planned(twistColumn(8, -6)));
    expect(pictures[1]!.repeat).toEqual({ times: 7, turn: -6 });
  });

  it('erkennt auch abwechselnd gekreuzte Lagen', () => {
    const pictures = planPictures(planned(crossTower(10)));
    expect(pictures[1]!.repeat).toEqual({ times: 9, turn: 90 });
  });

  it('fasst nichts zusammen, wenn sich eine Farbe ändert', () => {
    const tower = planned(twistColumn(3, 6)).map((p, i) => (i === 1 ? { ...p, color: '#C8453B' } : p));
    expect(planPictures(tower)).toHaveLength(3);
  });

  it('zeigt jeden Stein genau einmal als neu', () => {
    const planks = planned(castle());
    const ids = planPictures(planks).flatMap((p) => p.fresh.map((q) => q.id));
    expect(ids).toHaveLength(planks.length);
    expect(new Set(ids).size).toBe(planks.length);
  });
});

describe('Legebogen', () => {
  it('deckt jede Ecke jedes Bodensteins ab und behält die Originalgröße', () => {
    const plan = groundPlan(castle(), 186, 240, 12)!;
    expect(plan.sheets.length).toBeGreaterThan(1);
    for (const { points } of plan.outlines) {
      for (const [x, z] of points) {
        expect(plan.sheets.some((s) => x >= s.x && x <= s.x + 186 && z >= s.z && z <= s.z + 240)).toBe(true);
      }
    }
    const single = groundPlan(twistColumn(2), 186, 240, 12)!;
    expect(single.sheets).toHaveLength(1);
    const [a, b, c] = single.outlines[0]!.points as [[number, number], [number, number], [number, number]];
    const sides = [Math.hypot(a[0] - b[0], a[1] - b[1]), Math.hypot(b[0] - c[0], b[1] - c[1])].sort((x, y) => x - y);
    expect(sides[0]).toBeCloseTo(23.4, 6);
    expect(sides[1]).toBeCloseTo(117, 6);
  });
});

it('zählt Teile, Vorrat und Neigung', () => {
  const planks = crossTower(4);
  expect(countParts(planks)).toEqual([{ orientation: 'flat', color: NATURAL_COLOR, count: 8 }]);
  expect(missingStones(planks, { [NATURAL_COLOR]: 5 })).toEqual([{ color: NATURAL_COLOR, missing: 3 }]);
  expect(missingStones(planks, {})).toEqual([]);
  expect(slopeOf(roof(60)[0]!)).toBe(60);
});
