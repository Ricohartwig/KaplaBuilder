import { describe, expect, it } from 'vitest';
import type { KaplaPlank } from '@/lib/kaplaConstants';
import { loadRapier, Simulation } from '@/lib/physics';
import { getTemplate } from '@/lib/templates';

/** So wie im Editor: nach jedem Bild einmal fragen, was aufgeprallt ist. */
async function listen(planks: readonly KaplaPlank[], seconds: number, act?: (s: Simulation) => void) {
  const simulation = new Simulation(await loadRapier(), planks);
  act?.(simulation);
  const heard: number[] = [];
  while (simulation.time < seconds) {
    simulation.step();
    heard.push(...simulation.impacts().map((i) => i.strength));
  }
  simulation.dispose();
  return heard;
}

const plank = (y: number): KaplaPlank => ({ id: `s${y}`, position: [0, y, 0], rotationY: 0, tilt: [0, 0], orientation: 'flat', color: '#e2bd87', step: 1, layer: 1 });

describe('Aufpralle in der Simulation', () => {
  it('sind zu hören, wenn ein Stein fällt', async () => {
    const heard = await listen([plank(12)], 3);
    expect(heard.length).toBeGreaterThan(0);
    expect(Math.max(...heard)).toBeGreaterThan(0.3);
  });

  it('bleiben aus, solange ein Bauwerk steht', async () => {
    expect(await listen(getTemplate('sitzfigur')!.planks, 3)).toEqual([]);
  });

  it('häufen sich, wenn ein Turm umfällt', async () => {
    const heard = await listen(getTemplate('adlerturm')!.planks, 6, (s) => {
      for (let i = 0; i < 12; i++) s.remove(0);
    });
    expect(heard.length).toBeGreaterThan(20);
  });
});
