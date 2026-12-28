import { describe, expect, it } from 'vitest';
import { NATURAL_COLOR, type KaplaPlank } from '@/lib/kaplaConstants';
import { FIGURE_RADIUS, spawnBody } from '@/lib/walk';
import { layoutOf, plotFor, plotHalf, plotRadius, PLOTS, plotText, WORLDS } from '@/lib/worlds';

const at = (x: number, z = 0): KaplaPlank => ({
  id: `${x}:${z}`,
  position: [x, 0.5, z],
  rotationY: 0,
  tilt: [0, 0],
  orientation: 'flat',
  color: NATURAL_COLOR,
  step: 1,
  layer: 1,
});

describe('Bauplatz', () => {
  it('nennt die echte Größe', () => {
    expect(PLOTS.map((p) => plotText(p.id))).toEqual(['70 × 70 cm', '140 × 140 cm', '234 × 234 cm']);
  });

  it('bleibt bei der gewählten Größe und wächst nur, wenn das Bauwerk nicht passt', () => {
    expect(plotFor('klein', [])).toBe('klein');
    expect(plotFor('gross', [at(0)])).toBe('gross');
    expect(plotFor('klein', [at(44)])).toBe('klein');
    expect(plotFor('klein', [at(80)])).toBe('mittel');
    expect(plotFor('klein', [at(0, -140)])).toBe('gross');
  });
});

describe('Welten', () => {
  for (const { id, label } of WORLDS) {
    for (const plot of PLOTS) {
      it(`${label}, ${plot.label}: Bauplatz und Startpunkt bleiben frei`, () => {
        const corner = plotHalf(plot.id) * Math.SQRT2;
        const start = spawnBody(plot.id);
        for (const c of layoutOf(id, plot.id).colliders) {
          expect(Math.hypot(c.x, c.z) - c.r).toBeGreaterThan(corner);
          expect(Math.hypot(c.x - start.x, c.z - start.z)).toBeGreaterThan(c.r + FIGURE_RADIUS);
        }
        expect(plotRadius(plot.id)).toBeGreaterThan(corner);
      });
    }
  }
});
