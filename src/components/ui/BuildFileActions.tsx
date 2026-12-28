'use client';

import { t } from '@/lib/i18n';
import { useRef } from 'react';
import { downloadBuild, parseBuildFile } from '@/lib/buildFile';
import { createProject } from '@/lib/projects';
import { lastStep } from '@/lib/stepPlanner';
import { openDraft, openProject } from '@/store/projectSession';
import { useKaplaStore } from '@/store/useKaplaStore';

const button = 'flex h-8 flex-1 items-center justify-center rounded-lg bg-raised text-xs font-semibold hover:bg-accent-soft disabled:opacity-40';

export function BuildFileActions() {
  const planks = useKaplaStore((s) => s.planks);
  const projectName = useKaplaStore((s) => s.projectName);
  const fileInput = useRef<HTMLInputElement>(null);

  const loadFile = async (file: File | undefined) => {
    if (!file) return;
    const { notify, view } = useKaplaStore.getState();
    const read = parseBuildFile(await file.text());
    if (!read.ok) {
      notify(read.error);
      return;
    }
    const { name, planks } = read.build;
    try {
      openProject(createProject(name, planks));
      notify(t('„{name}“ als neues Projekt geöffnet', { name }));
    } catch {
      openDraft(name, planks, lastStep(planks));
      useKaplaStore.setState({ saveStatus: 'error' });
    }
    view('iso');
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
            useKaplaStore.getState().notify(t('Bauwerk als Datei gesichert'));
          }}
        >
          {t('Sichern')}
        </button>
        <button type="button" className={button} onClick={() => fileInput.current?.click()}>
          {t('Laden')}
        </button>
      </div>
      <input
        ref={fileInput}
        type="file"
        accept="application/json,.json"
        className="sr-only"
        aria-label={t('Bauwerksdatei wählen')}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          void loadFile(file);
        }}
      />
    </div>
  );
}
