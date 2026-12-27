'use client';

import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useKaplaStore } from '@/store/useKaplaStore';

/** Fragt nach, bevor „Alles abräumen“ das Bauwerk vom Bauplatz nimmt. */
export function ClearConfirm() {
  const open = useKaplaStore((s) => s.clearDialogOpen);
  const count = useKaplaStore((s) => s.planks.length);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      useKaplaStore.getState().set({ clearDialogOpen: false });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (!open) return null;

  const close = () => useKaplaStore.getState().set({ clearDialogOpen: false });
  const clear = () => {
    const store = useKaplaStore.getState();
    store.clearPlanks();
    store.set({ clearDialogOpen: false });
    store.notify('Abgeräumt. Mit Strg+Z kommt alles zurück');
  };

  return createPortal(
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-[rgb(30_18_8_/_0.45)] p-4 sm:items-center" role="presentation">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="abraeumen-titel"
        tabIndex={-1}
        ref={(node) => node?.focus()}
        className="glass w-full max-w-md rounded-3xl px-6 py-6 text-left"
      >
        <h2 id="abraeumen-titel" className="text-lg font-bold">
          Alles abräumen?
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          {count === 1 ? 'Der Stein wird vom Bauplatz genommen.' : `Alle ${count.toLocaleString('de-DE')} Steine werden vom Bauplatz genommen.`} Mit
          Strg+Z kommt das Bauwerk zurück.
        </p>
        <div className="mt-5 flex flex-col gap-2 sm:flex-row-reverse">
          <button
            type="button"
            className="flex h-11 flex-1 items-center justify-center rounded-2xl bg-accent text-sm font-bold text-accent-ink"
            onClick={clear}
          >
            Alles abräumen
          </button>
          <button type="button" className="flex h-11 flex-1 items-center justify-center rounded-2xl bg-raised text-sm font-bold" onClick={close}>
            Abbrechen
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
