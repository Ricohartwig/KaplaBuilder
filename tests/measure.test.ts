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

  it('rastet nahe einer Ecke auf die Ecke ein', () => {
    const plank = box([0, 0.5, 0]);
    const point = measurePoint(rayTo([1.35, 1, 7.3]), [plank], 1, false);
    expect(point?.[0]).toBeCloseTo(1.5);
    expect(point?.[1]).toBeCloseTo(1);
    expect(point?.[2]).toBeCloseTo(7.5);
  });

  it('rastet nahe der Kantenmitte auf die Mitte ein', () => {
    const plank = box([0, 0.5, 0]);
    const point = measurePoint(rayTo([1.4, 1, 0.15]), [plank], 1, false);
    expect(point?.[0]).toBeCloseTo(1.5);
    expect(point?.[1]).toBeCloseTo(1);
    expect(point?.[2]).toBeCloseTo(0);
  });

  it('rastet nahe der Flächenmitte auf die Mitte ein', () => {
    const plank = box([0, 0.5, 0]);
    const point = measurePoint(rayTo([0.2, 1, -0.15]), [plank], 1, false);
    expect(point?.[0]).toBeCloseTo(0);
    expect(point?.[1]).toBeCloseTo(1);
    expect(point?.[2]).toBeCloseTo(0);
  });

  it('rastet nahe einer Kante auf die Kante ein', () => {
    const plank = box([0, 0.5, 0]);
    const point = measurePoint(rayTo([1.35, 1, 3]), [plank], 1, false);
    expect(point?.[0]).toBeCloseTo(1.5);
    expect(point?.[1]).toBeCloseTo(1);
    expect(point?.[2]).toBeCloseTo(3);
  });

  it('lässt die Mitte einer schmalen Stirnfläche stehen', () => {
    const plank = box([0, 0.5, 0]);
    const point = measurePoint(rayTo([0, 0.5, 7.5], [0, -0.15, -1]), [plank], 1, false);
    expect(point?.[0]).toBeCloseTo(0);
    expect(point?.[1]).toBeCloseTo(0.5);
    expect(point?.[2]).toBeCloseTo(7.5);
  });

  it('lässt die Mitte einer kurzen Kante stehen', () => {
    const plank = box([0, 0.5, 0]);
    const point = measurePoint(rayTo([1.5, 0.5, 7.5], [-1, -0.1, -0.2]), [plank], 1, false);
    expect(point?.[0]).toBeCloseTo(1.5);
    expect(point?.[1]).toBeCloseTo(0.5);
    expect(point?.[2]).toBeCloseTo(7.5);
  });

  it('lässt mit Alt den freien Treffer stehen', () => {
    const plank = box([0, 0.5, 0]);
    const point = measurePoint(rayTo([1.35, 1, 7.3]), [plank], 1, true);
    expect(point?.[0]).toBeCloseTo(1.35, 1);
    expect(point?.[2]).toBeCloseTo(7.3, 1);
  });
});
