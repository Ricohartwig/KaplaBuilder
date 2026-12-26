import { describe, expect, it } from 'vitest';
import { buildFileName, parseBuildFile, serializeBuild } from '@/lib/buildFile';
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
});
