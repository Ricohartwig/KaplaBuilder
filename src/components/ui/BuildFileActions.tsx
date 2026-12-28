'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { downloadBuild, parseBuildFile, type BuildFile } from '@/lib/buildFile';
import { withLayers } from '@/lib/layers';
import { lastStep } from '@/lib/stepPlanner';
import { useKaplaStore } from '@/store/useKaplaStore';

const button = 'flex h-8 flex-1 items-center justify-center rounded-lg bg-raised text-xs font-semibold hover:bg-accent-soft disabled:opacity-40';

export function BuildFileActions() {
  const planks = useKaplaStore((s) => s.planks);
  const projectName = useKaplaStore((s) => s.projectName);
  const fileInput = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<BuildFile | null>(null);

  const apply = (build: BuildFile) => {
    useKaplaStore.setState({
      planks: withLayers(build.planks),
      projectName: build.name,
      activeStep: lastStep(build.planks),
      selection: [],
      carry: null,
    });
    useKaplaStore.temporal.getState().clear();
    const store = useKaplaStore.getState();
    store.notify(`„${build.name}“ geladen`);
    store.view('iso');
    setPending(null);
  };

  useEffect(() => {
    useKaplaStore.getState().set({ fileDialogOpen: pending !== null });
    if (!pending) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setPending(null);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      useKaplaStore.getState().set({ fileDialogOpen: false });
    };
  }, [pending]);

  const loadFile = async (file: File | undefined) => {
    if (!file) return;
    const read = parseBuildFile(await file.text());
    if (!read.ok) {
      useKaplaStore.getState().notify(read.error);
      return;
    }
    if (useKaplaStore.getState().planks.length > 0) setPending(read.build);
    else apply(read.build);
  };

  return (
    <div className="space-y-2">
      <div className="flex gap-1.5">
        <button
          type="button"
          className={button}
          disabled={planks.length === 0}
          onClick={() => {
            downloadBuild(projectName, planks);
            useKaplaStore.getState().notify('Bauwerk als Datei gesichert');
          }}
        >
          Sichern
        </button>
        <button type="button" className={button} onClick={() => fileInput.current?.click()}>
          Laden
        </button>
      </div>
      <input
        ref={fileInput}
        type="file"
        accept="application/json,.json"
        className="sr-only"
        aria-label="Bauwerksdatei wählen"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          void loadFile(file);
        }}
      />
      {pending &&
        createPortal(
          <div className="fixed inset-0 z-40 flex items-end justify-center bg-[rgb(30_18_8_/_0.45)] p-4 sm:items-center" role="presentation">
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="datei-ersetzen-titel"
              tabIndex={-1}
              ref={(node) => node?.focus()}
              className="glass w-full max-w-md rounded-3xl px-6 py-6 text-left"
            >
              <h2 id="datei-ersetzen-titel" className="text-lg font-bold">
                Bauwerk ersetzen?
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-muted">Wenn du „{pending.name}“ lädst, wird das aktuelle Bauwerk ersetzt.</p>
              <div className="mt-5 flex flex-col gap-2 sm:flex-row-reverse">
                <button
                  type="button"
                  className="flex h-11 flex-1 items-center justify-center rounded-2xl bg-accent text-sm font-bold text-accent-ink"
                  onClick={() => apply(pending)}
                >
                  Datei öffnen
                </button>
                <button
                  type="button"
                  className="flex h-11 flex-1 items-center justify-center rounded-2xl bg-raised text-sm font-bold"
                  onClick={() => setPending(null)}
                >
                  Abbrechen
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
