/** Lautstärken, 0 stumm bis 1 voll, in Zehntelschritten. */
export const DEFAULT_MUSIC_VOLUME = 0.4;
export const DEFAULT_SOUND_VOLUME = 0.6;

export function clampVolume(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(1, Math.max(0, Math.round(value * 10) / 10));
}

/** Erkennt Plus und Minus am Zeichen, nicht am Tastencode. Auf Deutsch liegt `?` auf der Taste `Minus`. */
export function volumeDirection(event: { key: string; code: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean }): 1 | -1 | 0 {
  if (event.ctrlKey || event.metaKey || event.altKey) return 0;
  if (event.key === '+' || event.key === '=' || event.code === 'NumpadAdd') return 1;
  if (event.key === '-' || event.key === '_' || event.code === 'NumpadSubtract') return -1;
  return 0;
}
