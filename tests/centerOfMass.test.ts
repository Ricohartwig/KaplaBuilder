import { describe, expect, it } from 'vitest';
import { centerOfMass } from '@/lib/centerOfMass';
import { NATURAL_COLOR, type KaplaPlank } from '@/lib/kaplaConstants';

const stone = (x: number, y: number, z: number): KaplaPlank => ({
  id: `${x}:${y}:${z}`,
  position: [x, y, z],
  rotationY: 0,
  tilt: [0, 0],
  orientation: 'flat',
  color: NATURAL_COLOR,
  step: 1,
  layer: 1,
});

describe('Schwerpunkt', () => {
  it('liegt ohne Steine nirgends', () => {
    expect(centerOfMass([])).toBeNull();
  });

  it('liegt bei gleichen Steinen in der Mitte', () => {
    expect(centerOfMass([stone(-3, 0.5, 0), stone(3, 1.5, 2)])).toEqual([0, 1, 1]);
  });
});
