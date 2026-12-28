'use client';

import { t } from '@/lib/i18n';
import { useEffect, useState } from 'react';
import { useKaplaStore } from '@/store/useKaplaStore';

/** Fadenkreuz und der Hinweis, die Maus zu fangen. */
export function WalkHud() {
  const walkMode = useKaplaStore((s) => s.walkMode);
  const [locked, setLocked] = useState(false);

  useEffect(() => {
    if (!walkMode) return;
    const sync = () => setLocked(document.pointerLockElement !== null);
    sync();
    document.addEventListener('pointerlockchange', sync);
    return () => document.removeEventListener('pointerlockchange', sync);
  }, [walkMode]);

  if (!walkMode) return null;
  return (
    <div className="pointer-events-none absolute inset-0 z-10">
      <span
        aria-hidden
        className="absolute top-1/2 left-1/2 size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/80 shadow-[0_0_0_1px_rgb(0_0_0_/_0.35)]"
      />
      {!locked && (
        <p className="absolute top-[58%] left-1/2 -translate-x-1/2 rounded-full bg-black/45 px-3 py-1 text-xs font-medium text-white">
          {t('Klicken zum Umsehen')}
        </p>
      )}
    </div>
  );
}
