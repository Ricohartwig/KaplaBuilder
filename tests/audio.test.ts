import { existsSync, readdirSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EFFECTS, LOOPS } from '@/lib/audio';
import type { KaplaPlank } from '@/lib/kaplaConstants';
import { buildSound, groundUnder, sceneFor } from '@/lib/soundEffects';
import { clampVolume, volumeDirection } from '@/lib/volume';
import { WORLDS } from '@/lib/worlds';

describe('Klangdateien', () => {
  it('gibt es alle, und keine liegt ungenutzt herum', () => {
    const wanted = [...Object.keys(LOOPS), ...EFFECTS.map((name) => `effekt-${name}`)].map((name) => `${name}.mp3`);
    for (const file of wanted) {
      expect(existsSync(`public/klang/${file}`), file).toBe(true);
      expect(statSync(`public/klang/${file}`).size, file).toBeGreaterThan(500);
    }
    expect(readdirSync('public/klang').sort()).toEqual(wanted.sort());
  });
});

describe('Lautstärke', () => {
  it('bleibt in Zehntelschritten zwischen stumm und voll', () => {
    expect(clampVolume(-0.4, 0.4)).toBe(0);
    expect(clampVolume(1.8, 0.4)).toBe(1);
    expect(clampVolume(0.4 + 0.1, 0.4)).toBe(0.5);
    for (const wrong of [undefined, 'laut', Number.NaN]) expect(clampVolume(wrong, 0.4)).toBe(0.4);
  });

  it('nimmt Plus und Minus am Zeichen und lässt dem deutschen Fragezeichen die Hilfe', () => {
    const key = (key: string, code: string, ctrlKey = false) => volumeDirection({ key, code, ctrlKey, metaKey: false, altKey: false });
    expect(key('+', 'BracketRight')).toBe(1);
    expect(key('=', 'Equal')).toBe(1);
    expect(key('+', 'NumpadAdd')).toBe(1);
    expect(key('-', 'Slash')).toBe(-1);
    expect(key('_', 'Slash')).toBe(-1);
    expect(key('-', 'NumpadSubtract')).toBe(-1);
    expect(key('?', 'Minus')).toBe(0);
    expect(key('ß', 'Minus')).toBe(0);
    expect(key('-', 'Minus', true)).toBe(0);
  });
});

describe('Musik zum Ort', () => {
  const sim = { running: true, slow: false, tool: 'push', run: 1, strength: 2, wind: false, quakes: 0 } as const;
  const calm = { stage: 'edit', sim } as const;

  it('lässt es bei Wind stürmen, je stärker, desto lauter', () => {
    const windy = (strength: 1 | 3) => sceneFor({ backdrop: 'studio', world: 'wald', theme: 'dark', walkMode: false, stage: 'sim', sim: { ...sim, wind: true, strength } });
    expect(windy(1).ambience).toBe('umgebung-sturm');
    expect(windy(3).ambienceLevel).toBeGreaterThan(windy(1).ambienceLevel);
  });

  it('hat für Startseite, Studio und jede Welt das passende Stück', () => {
    expect(sceneFor(null).music).toBe('musik-start');
    expect(sceneFor({ backdrop: 'studio', world: 'riff', theme: 'dark', walkMode: false, ...calm })).toMatchObject({ music: 'musik-bauen', ambience: null });
    for (const { id } of WORLDS) {
      for (const theme of ['light', 'dark'] as const) {
        const building = sceneFor({ backdrop: 'world', world: id, theme, walkMode: false, ...calm });
        const walking = sceneFor({ backdrop: 'world', world: id, theme, walkMode: true, ...calm });
        expect(building.music).toBe('musik-bauen');
        expect(walking.music).toBe(`musik-${id}`);
        expect(Object.keys(LOOPS)).toContain(walking.music);
        expect(Object.keys(LOOPS)).toContain(walking.ambience);
        expect(walking.ambienceLevel).toBeGreaterThan(building.ambienceLevel);
      }
    }
  });
});

describe('Geräusche beim Bauen', () => {
  const plank = (id: string, x = 0): KaplaPlank => ({ id, position: [x, 0.5, 0], rotationY: 0, tilt: [0, 0], orientation: 'flat', color: '#e2bd87', step: 1, layer: 1 });
  type Heard = Parameters<typeof buildSound>[0];
  const base: Heard = {
    planks: [plank('a')],
    carry: null,
    held: { orientation: 'flat', rotationY: 0, tilt: [0, 0] },
    toast: null,
    stage: 'edit',
    shownStep: 1,
    simStatus: { moved: [], resting: false, quaking: false },
  };
  const heard = (patch: Partial<Heard>, before: Partial<Heard> = {}) => buildSound({ ...base, ...before, ...patch }, { ...base, ...before });

  it('klackert beim Setzen und Verschieben, nicht beim Färben', () => {
    expect(heard({ planks: [...base.planks, plank('b', 4), plank('c', 8)] })).toEqual({ kind: 'place', count: 2 });
    expect(heard({ planks: [plank('a', 3)] })).toEqual({ kind: 'place', count: 1 });
    expect(heard({ planks: [{ ...plank('a'), color: '#c8372d', step: 4 }] })).toBeNull();
  });

  it('unterscheidet Wegnehmen und Abräumen', () => {
    expect(heard({ planks: [] })).toEqual({ kind: 'remove' });
    expect(heard({ planks: [] }, { planks: Array.from({ length: 30 }, (_, i) => plank(`${i}`, i * 4)) })).toEqual({ kind: 'crash' });
  });

  it('meldet, wenn etwas nicht geht', () => {
    expect(heard({ toast: { text: 'Hier ist kein Platz', nonce: 1, refused: true } })).toEqual({ kind: 'refuse' });
    expect(heard({ toast: { text: 'Stein übernommen', nonce: 1, refused: false } })).toBeNull();
  });

  it('freut sich nur, wenn in der Simulation alles stehen blieb', () => {
    expect(heard({ simStatus: { moved: [], resting: true, quaking: false } }, { stage: 'sim' })).toEqual({ kind: 'cheer' });
    expect(heard({ simStatus: { moved: ['a'], resting: true, quaking: false } }, { stage: 'sim' })).toBeNull();
    expect(heard({ simStatus: { moved: [], resting: true, quaking: false } })).toBeNull();
  });

  it('kennt den Boden unter den Füßen', () => {
    expect(groundUnder('wald', 0, true)).toBe('holz');
    expect(groundUnder('inseln', 0, true)).toBe('stein');
    expect(groundUnder('riff', 0, false)).toBe('sand');
    expect(groundUnder('riff', 5, true)).toBe('holz');
  });
});
