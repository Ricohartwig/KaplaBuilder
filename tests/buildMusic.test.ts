import { describe, expect, it } from 'vitest';
import { clampMusicVolume, DEFAULT_MUSIC_VOLUME, musicVolumeDirection, nudgeMusicVolume } from '@/lib/buildMusic';

const key = (partial: Partial<Parameters<typeof musicVolumeDirection>[0]> & Pick<Parameters<typeof musicVolumeDirection>[0], 'key' | 'code'>) =>
  musicVolumeDirection({ ctrlKey: false, metaKey: false, altKey: false, ...partial });

describe('Lautstärke der Hintergrundmusik', () => {
  it('nimmt fehlende oder ungültige Werte als Standard', () => {
    expect(clampMusicVolume(undefined)).toBe(DEFAULT_MUSIC_VOLUME);
    expect(clampMusicVolume('laut')).toBe(DEFAULT_MUSIC_VOLUME);
    expect(clampMusicVolume(Number.NaN)).toBe(DEFAULT_MUSIC_VOLUME);
  });

  it('hält die Lautstärke zwischen stumm und voll', () => {
    expect(clampMusicVolume(-0.4)).toBe(0);
    expect(clampMusicVolume(1.8)).toBe(1);
    expect(clampMusicVolume(0.44)).toBe(0.4);
  });

  it('ändert die Lautstärke in Zehntelschritten', () => {
    expect(nudgeMusicVolume(0.4, 1)).toBe(0.5);
    expect(nudgeMusicVolume(0.4, -1)).toBe(0.3);
    expect(nudgeMusicVolume(1, 1)).toBe(1);
    expect(nudgeMusicVolume(0, -1)).toBe(0);
  });

  it('nimmt Plus und Minus am Zeichen und lässt das deutsche Fragezeichen die Hilfe', () => {
    expect(key({ key: '+', code: 'BracketRight' })).toBe(1);
    expect(key({ key: '=', code: 'Equal' })).toBe(1);
    expect(key({ key: '+', code: 'NumpadAdd' })).toBe(1);
    expect(key({ key: '-', code: 'Slash' })).toBe(-1);
    expect(key({ key: '_', code: 'Slash' })).toBe(-1);
    expect(key({ key: '-', code: 'NumpadSubtract' })).toBe(-1);
    expect(key({ key: '?', code: 'Minus' })).toBe(0);
    expect(key({ key: 'ß', code: 'Minus' })).toBe(0);
    expect(musicVolumeDirection({ key: '-', code: 'Minus', ctrlKey: true, metaKey: false, altKey: false })).toBe(0);
  });
});
