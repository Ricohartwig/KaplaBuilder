'use client';

import { nudgeMusicVolume, unlockBuildMusic } from '@/lib/buildMusic';
import { useKaplaStore } from '@/store/useKaplaStore';

export function changeMusicVolume(direction: 1 | -1) {
  const current = useKaplaStore.getState().musicVolume;
  const next = nudgeMusicVolume(current, direction);
  unlockBuildMusic();
  if (next !== current) useKaplaStore.getState().set({ musicVolume: next });
}

export function MusicVolume() {
  const volume = useKaplaStore((s) => s.musicVolume);
  const percent = Math.round(volume * 100);
  const button =
    'flex size-8 items-center justify-center rounded-lg text-base font-bold leading-none hover:bg-raised disabled:opacity-35';

  return (
    <div
      role="group"
      aria-label="Lautstärke der Hintergrundmusik"
      data-testid="musik-lautstaerke"
      className="flex shrink-0 items-center"
    >
      <button
        type="button"
        className={button}
        aria-label="Lautstärke verringern"
        title="Leiser (−)"
        disabled={volume <= 0}
        onClick={() => changeMusicVolume(-1)}
      >
        −
      </button>
      <span className="min-w-8 text-center text-[11px] font-bold tabular-nums" aria-live="polite">
        {percent}%
      </span>
      <button
        type="button"
        className={button}
        aria-label="Lautstärke erhöhen"
        title="Lauter (+)"
        disabled={volume >= 1}
        onClick={() => changeMusicVolume(1)}
      >
        +
      </button>
    </div>
  );
}
