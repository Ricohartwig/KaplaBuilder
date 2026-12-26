import { beforeAll, describe, expect, it } from 'vitest';
import { boxesCollide, cachedBox } from '@/lib/geometry';
import { Simulation, checkSteps, loadRapier, settle } from '@/lib/physics';
import { findProblems, planSteps } from '@/lib/stepPlanner';
import * as builds from './referenceBuilds';

let rapier: Awaited<ReturnType<typeof loadRapier>>;
beforeAll(async () => {
  rapier = await loadRapier();
});

const STABLE = {
  'Drehsäule mit 36 Lagen': builds.twistColumn(),
  'Drehsäule mit 100 Lagen': builds.twistColumn(100),
  'Kreuzturm mit 200 Steinen': builds.crossTower(100),
  'Hochkantturm mit 80 Steinen': builds.crossTower(40, 'edge'),
  Burg: builds.castle(),
  Turmbrücke: builds.towerBridge(),
  Schiff: builds.ship(),
  'Dach 60°': builds.roof(60),
  'Mast mit Balken': builds.mastWithBeam(1),
  Brücke: builds.bridge(true),
};
const UNSTABLE = {
  'Dach 45°': builds.roof(45),
  'Überhang knapp über der Kante': builds.overhang(0.1),
  'Mast mit versetztem Balken': builds.mastWithBeam(2),
  'Brücke mit einem Pfeiler': builds.bridge(false),
  'Kragarm ohne Gegengewicht': builds.cantileverWithoutWeight(),
  'schräger Pfosten': builds.tiltedPost(6),
  'schwebender Stein': builds.floating(),
};

describe('Stabilität', () => {
  for (const [name, planks] of Object.entries(STABLE)) it(`${name} bleibt stehen`, () => expect(settle(rapier, planks)).toEqual([]));
  for (const [name, planks] of Object.entries(UNSTABLE)) it(`${name} bewegt sich`, () => expect(settle(rapier, planks)).not.toEqual([]));

  it('übernimmt ein eingestürztes Bauwerk ohne Überschneidungen und lässt ruhende Steine unverändert', () => {
    const planks = builds.bridge(false);
    const simulation = new Simulation(rapier, planks);
    for (let i = 0; i < 600; i++) simulation.step();
    const after = simulation.toPlanks();
    expect(after).not.toEqual(planks);
    expect(findProblems(after)).toEqual({ floating: [], colliding: [] });
    expect(cachedBox(after[0]!).min[1]).toBeGreaterThanOrEqual(-1e-6);
    simulation.dispose();
    const calm = new Simulation(rapier, builds.roof(60));
    for (let i = 0; i < 60; i++) calm.step();
    expect(calm.toPlanks()).toEqual(builds.roof(60));
    calm.dispose();
  });
});

describe('Bauschritte der Referenzbauwerke', () => {
  for (const name of ['Burg', 'Turmbrücke', 'Drehsäule mit 36 Lagen'] as const) {
    it(`${name}: jeder Stein findet Halt, jeder Zwischenstand steht`, async () => {
      const planks = STABLE[name];
      expect(findProblems(planks)).toEqual({ floating: [], colliding: [] });
      const byId = new Map(planSteps(planks, 8).map((p) => [p.id, p]));
      const planned = planks.map((p) => byId.get(p.id) ?? p);
      const wobbling = await checkSteps(planned, () => true);
      expect([...wobbling!.keys()]).toEqual([]);
      expect(planned.some((a, i) => planned.some((b, j) => i < j && boxesCollide(cachedBox(a), cachedBox(b))))).toBe(false);
    }, 60000);
  }

  it('Schiff: nur die äußeren Deckplanken kippen, bis die Reling sie hält', async () => {
    const planks = STABLE.Schiff;
    const byId = new Map(planSteps(planks, 8).map((p) => [p.id, p]));
    const planned = planks.map((p) => byId.get(p.id) ?? p);
    const wobbling = (await checkSteps(planned, () => true))!;
    expect(new Set([...wobbling.values()].flat()).size).toBe(2);
    expect(wobbling.has(Math.max(...planned.map((p) => p.step)))).toBe(false);
  });
});
