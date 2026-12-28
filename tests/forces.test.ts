import { beforeAll, describe, expect, it } from 'vitest';
import { gust, QUAKE_SECONDS, quakeShift, windAreas, type Strength } from '@/lib/forces';
import { cachedBox } from '@/lib/geometry';
import type { KaplaPlank } from '@/lib/kaplaConstants';
import { loadRapier, Simulation } from '@/lib/physics';
import { getTemplate } from '@/lib/templates';

const plank = (id: string, x: number, y: number, orientation: KaplaPlank['orientation'] = 'flat'): KaplaPlank => ({ id, position: [x, y, 0], rotationY: 0, tilt: [0, 0], orientation, color: '#E3C396', step: 1, layer: 1 });

let rapier: Awaited<ReturnType<typeof loadRapier>>;
beforeAll(async () => {
  rapier = await loadRapier();
});

function fallen(id: string, act: (s: Simulation) => void, seconds = 7): number {
  const simulation = new Simulation(rapier, getTemplate(id)!.planks);
  act(simulation);
  while (simulation.time < seconds) simulation.step();
  const { length } = simulation.moved;
  simulation.dispose();
  return length;
}

describe('Erdbeben', () => {
  it('beginnt und endet dort, wo der Boden vorher war', () => {
    for (const t of [0, QUAKE_SECONDS, QUAKE_SECONDS + 1]) expect(quakeShift(t, 3, 19.6)).toEqual([0, 0]);
    expect(Math.hypot(...quakeShift(2.3, 3, 19.6))).toBeGreaterThan(0);
  });

  it('lässt einen festen Turm stehen und bringt ein wackeliges Bauwerk ins Rutschen', () => {
    expect(fallen('kleiner-turm', (s) => s.startQuake(2))).toBe(0);
    expect(fallen('adlerturm', (s) => s.startQuake(3))).toBeGreaterThan(5);
  });

  it('kommt danach wieder zur Ruhe', () => {
    const simulation = new Simulation(rapier, getTemplate('kleiner-turm')!.planks);
    simulation.startQuake(1);
    simulation.step();
    expect(simulation.quaking).toBe(true);
    while (simulation.time < 12 && !simulation.resting) simulation.step();
    expect(simulation.quaking).toBe(false);
    expect(simulation.resting).toBe(true);
    simulation.dispose();
  });
});

describe('Wind', () => {
  it('trifft nur, was nicht im Windschatten steht', () => {
    const boxes = [plank('vorn', -5, 7.5, 'upright'), plank('hinten', 5, 7.5, 'upright')].map(cachedBox);
    const [first, second] = windAreas(boxes, 1, 0);
    expect(first).toBeCloseTo(15, 0);
    expect(second).toBe(0);
    expect(windAreas(boxes, -1, 0)[0]).toBe(0);
  });

  it('weht nie rückwärts', () => {
    for (let t = 0; t < 20; t += 0.1) expect(gust(t)).toBeGreaterThan(0.4);
  });

  it('wirft mit steigender Stärke mehr um', () => {
    const [low, , high] = ([1, 2, 3] as Strength[]).map((k) => fallen('drehsaeule', (s) => s.setWind(k)));
    expect(low).toBe(0);
    expect(high).toBeGreaterThan(20);
  });
});

describe('Kugel', () => {
  it('startet vor dem Bauwerk, trifft es und zählt nicht als Stein', () => {
    const simulation = new Simulation(rapier, getTemplate('drehsaeule')!.planks);
    simulation.rollBall([0, 0, 0], [50, 40, 0]);
    expect(simulation.balls[0]!.translation().x).toBeGreaterThan(15);
    while (simulation.time < 5) simulation.step();
    expect(simulation.moved.length).toBeGreaterThan(10);
    expect(simulation.toPlanks()).toHaveLength(50);
    simulation.dispose();
  });
});
