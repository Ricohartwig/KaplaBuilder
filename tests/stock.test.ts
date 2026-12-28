import { describe, expect, it } from 'vitest';
import { NATURAL_COLOR } from '@/lib/kaplaConstants';
import { missingStones, remainingOf, sanitizeStock, stockNotice } from '@/lib/stock';

const RED = '#C8453B';
const stone = (color: string) => ({ color });

describe('Steinvorrat', () => {
  it('lässt Farben ohne Eintrag unbegrenzt', () => {
    expect(missingStones([stone(RED), stone(RED)], {})).toEqual([]);
    expect(remainingOf([stone(RED)], {}, RED)).toBeNull();
    expect(stockNotice([], [stone(RED)], {})).toBeNull();
  });

  it('zählt, was noch frei ist, und was fehlt', () => {
    expect(remainingOf([stone(NATURAL_COLOR), stone(NATURAL_COLOR)], { [NATURAL_COLOR]: 5 }, NATURAL_COLOR)).toBe(3);
    expect(missingStones(Array.from({ length: 8 }, () => stone(NATURAL_COLOR)), { [NATURAL_COLOR]: 5 })).toEqual([
      { color: NATURAL_COLOR, missing: 3 },
    ]);
  });

  it('sagt beim Setzen, dass die Farbe aufgebraucht ist', () => {
    const before = [stone(RED), stone(RED)];
    expect(stockNotice(before, [...before, stone(RED)], { [RED]: 2 })).toBe('Die roten Steine sind aufgebraucht.');
  });

  it('blockiert einen Zug, für den die restlichen Steine nicht reichen', () => {
    const before = [stone(RED)];
    expect(stockNotice(before, [...before, stone(RED), stone(RED)], { [RED]: 2 })).toBe(
      'Für diesen Zug reichen die roten Steine nicht. Es bleibt noch 1.',
    );
  });

  it('lässt einen schon zu großen Stand stehen, solange keine weitere Farbe dazukommt', () => {
    const before = [stone(RED), stone(RED), stone(RED)];
    expect(stockNotice(before, before, { [RED]: 1 })).toBeNull();
    expect(stockNotice(before, [...before, stone(NATURAL_COLOR)], { [RED]: 1 })).toBeNull();
  });

  it('nimmt nur bekannte Farben und ganze Zahlen', () => {
    expect(sanitizeStock({ [RED]: 2.4, '#000000': 3, [NATURAL_COLOR]: -1, blau: 'x' })).toEqual({ [RED]: 2, [NATURAL_COLOR]: 0 });
  });
});
