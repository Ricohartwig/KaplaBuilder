import { describe, expect, it } from 'vitest';
import { buildError, buildFileName, parseBuildFile, serializeBuild } from '@/lib/buildFile';
import { NATURAL_COLOR, type KaplaPlank } from '@/lib/kaplaConstants';

const stone = (id: string): KaplaPlank => ({
  id,
  position: [0, 0.5, 0],
  rotationY: 0,
  tilt: [0, 0],
  orientation: 'flat',
  color: NATURAL_COLOR,
  step: 1,
  layer: 1,
});

describe('Bauwerksdatei', () => {
  it('schreibt und liest Name und Steine', () => {
    const text = serializeBuild('  Brücke  ', [stone('a'), stone('b')]);
    const read = parseBuildFile(text);
    expect(read).toEqual({ ok: true, build: { name: 'Brücke', planks: [stone('a'), stone('b')] } });
  });

  it('lehnt fremde und leere Dateien ab', () => {
    expect(parseBuildFile('kein json')).toEqual({ ok: false, error: 'Die Datei lässt sich nicht lesen.' });
    expect(parseBuildFile('{"format":"anders","planks":[]}')).toEqual({ ok: false, error: 'Das ist kein Bauwerk von KaplaStudio.' });
    expect(parseBuildFile('{"name":"Leer","planks":[]}')).toEqual({ ok: false, error: 'In der Datei sind keine Steine.' });
  });

  it('lässt kaputte Steine weg und behält den Rest', () => {
    const read = parseBuildFile(JSON.stringify({ name: 'Turm', planks: [stone('gut'), { id: 'kaputt' }] }));
    expect(read.ok && read.build.planks.map((plank) => plank.id)).toEqual(['gut']);
  });

  it('macht aus dem Namen einen Dateinamen', () => {
    expect(buildFileName('Große Burg!')).toBe('Große Burg.json');
    expect(buildFileName('???')).toBe('Bauwerk.json');
  });

  it('zählt Bauschritte aus fremden Dateien ohne Lücken neu', () => {
    const planks = [{ ...stone('a'), step: 3 }, { ...stone('b'), step: 4_000_000_000 }, { ...stone('c'), step: 70 }];
    const read = parseBuildFile(JSON.stringify({ planks }));
    expect(read.ok && read.build.planks.map((p) => p.step)).toEqual([1, 3, 2]);
  });

  it('lässt große Türme auch beim gemeinsamen Bauen zu', () => {
    const tower: KaplaPlank[] = [];
    for (let level = 0; level < 200; level++) {
      for (let k = 0; k < 25; k++) {
        const position: [number, number, number] = level % 2 ? [Math.floor(k / 5) * 3.5, level + 0.5, (k % 5) * 16] : [Math.floor(k / 5) * 16, level + 0.5, (k % 5) * 3.5];
        tower.push({ id: `${level}-${k}`, position, rotationY: 0, tilt: [0, 0], orientation: 'flat', color: '#E3C396', step: 1, layer: 1 });
      }
    }
    expect(buildError(tower, 0.2)).toBeNull();
  });

  it('lehnt Dateien ab, die den Browser blockieren würden', () => {
    const pile = Array.from({ length: 4000 }, (_, i) => ({ ...stone(`${i}`), position: [(i % 10) / 2, 5 + i / 1e4, 0], tilt: [10 + (i % 50), 5] }));
    expect(parseBuildFile(JSON.stringify({ planks: pile }))).toEqual({ ok: false, error: 'In diesem Bauwerk stecken zu viele Steine ineinander.' });
    const bright = Array.from({ length: 300 }, (_, i) => ({ ...stone(`${i}`), position: [i * 4, 0.5, 0], color: `#${(i + 4096).toString(16).padStart(6, '0')}` }));
    expect(parseBuildFile(JSON.stringify({ planks: bright }))).toMatchObject({ ok: false });
  });

  it('nimmt ein sehr großes, aber echtes Bauwerk an', () => {
    const wall = Array.from({ length: 20_000 }, (_, i) => ({ ...stone(`${i}`), position: [((i % 100) % 10) * 3.2, Math.floor(i / 100) + 0.5, Math.floor((i % 100) / 10) * 15.1] }));
    expect(parseBuildFile(JSON.stringify({ planks: wall })).ok).toBe(true);
  });
});
