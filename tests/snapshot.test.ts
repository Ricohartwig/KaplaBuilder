import { describe, expect, it } from 'vitest';
import { filledRegion, imageSize, tilesOf } from '@/lib/snapshot';

describe('Bild in hoher Auflösung', () => {
  it('behält das Seitenverhältnis der Ansicht', () => {
    expect(imageSize(1440, 900, 3840)).toEqual([3840, 2400]);
    expect(imageSize(390, 780, 1920)).toEqual([960, 1920]);
  });

  it('deckt das Bild lückenlos und ohne Überlappung ab', () => {
    const tiles = tilesOf(7680, 4801);
    expect(tiles.reduce((sum, t) => sum + t.w * t.h, 0)).toBe(7680 * 4801);
    expect(tiles.every((t) => t.w > 0 && t.h > 0 && t.x + t.w <= 7680 && t.y + t.h <= 4801)).toBe(true);
  });

  it('schneidet auf das Bauwerk zu und lässt einen Rand', () => {
    const pixels = new Uint8ClampedArray(100 * 50 * 4);
    for (let y = 20; y < 30; y++) for (let x = 40; x < 60; x++) pixels[(y * 100 + x) * 4 + 3] = 255;
    const region = filledRegion(pixels, 100, 50);
    expect(region.x).toBeGreaterThan(0.36);
    expect(region.x).toBeLessThan(0.4);
    expect(region.x + region.w).toBeGreaterThan(0.6);
    expect(region.h * 50).toBeLessThan(15);
    expect(filledRegion(new Uint8ClampedArray(16), 2, 2)).toEqual({ x: 0, y: 0, w: 1, h: 1 });
  });
});
