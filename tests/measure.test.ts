import { describe, expect, it } from 'vitest';
import { measurePoint, measureSpan } from '@/lib/measure';
import { box, rayTo } from './helpers';

describe('Maßband', () => {
  it('misst den Abstand im Raum, die waagerechte Spanne und die Höhe', () => {
    const span = measureSpan([0, 0, 0], [3, 4, 0]);
    expect(span.straight).toBeCloseTo(5);
    expect(span.flat).toBeCloseTo(3);
    expect(span.rise).toBeCloseTo(4);
  });

  it('trifft einen Stein vor dem Boden', () => {
    const plank = box([0, 0.5, 0]);
    const point = measurePoint(rayTo([0, 0.5, 0]), [plank], 1, true);
    expect(point).not.toBeNull();
    expect(point![1]).toBeGreaterThan(0.4);
  });

  it('rastet einen Bodenpunkt auf das Raster ein', () => {
    const point = measurePoint({ origin: [1.2, 10, 2.4], dir: [0, -1, 0] }, [], 1, false);
    expect(point).toEqual([1, 0, 2]);
  });
});
