import { describe, expect, it } from 'vitest';
import { clampMusicVolume, DEFAULT_MUSIC_VOLUME, nudgeMusicVolume } from '@/lib/buildMusic';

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
});
