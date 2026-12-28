'use client';

import { locale, stones, t } from '@/lib/i18n';
import { Blocks, Copy, Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { duplicateProject, removeProject, renameProject, type Project } from '@/lib/projects';
import { TemplatePreview } from './TemplatePreview';

/** Darüber wäre die gezeichnete Vorschau für eine Liste zu schwer. */
const PREVIEW_LIMIT = 1200;

const time = (at: Date) => at.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });

export function changedAt(at: number, now = new Date()): string {
  const day = new Date(at);
  if (day.toDateString() === now.toDateString()) return t('heute, {zeit}', { zeit: time(day) });
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (day.toDateString() === yesterday.toDateString()) return t('gestern, {zeit}', { zeit: time(day) });
  return day.toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' });
}

export function ProjectPreview({ project, className }: { project: Project; className: string }) {
  if (project.planks.length > 0 && project.planks.length <= PREVIEW_LIMIT) {
    return <TemplatePreview planks={project.planks} title={project.name} className={className} />;
  }
  return (
    <span className={`flex items-center justify-center text-[#cbbba8] ${className}`}>
      <Blocks size={28} strokeWidth={1.4} aria-hidden />
    </span>
  );
}

function ProjectTile({ project, onOpen, onError }: { project: Project; onOpen: () => void; onError: (text: string) => void }) {
  const [mode, setMode] = useState<'view' | 'rename' | 'delete'>('view');
  const attempt = (change: () => void) => {
    try {
      change();
    } catch {
      onError(t('Das ließ sich nicht speichern. Der Speicher dieses Browsers ist voll oder gesperrt.'));
    }
  };
  const action = 'flex size-9 items-center justify-center rounded-lg text-[#e7d8c8] hover:bg-white/10';

  return (
    <div className="start-tile" data-projekt={project.id}>
      {mode === 'rename' ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            attempt(() => renameProject(project.id, String(new FormData(e.currentTarget).get('name'))));
            setMode('view');
          }}
        >
          <input
            name="name"
            autoFocus
            defaultValue={project.name}
            maxLength={60}
            aria-label={t('Neuer Name')}
            onFocus={(e) => e.currentTarget.select()}
            onKeyDown={(e) => e.key === 'Escape' && setMode('view')}
            onBlur={(e) => e.currentTarget.form?.requestSubmit()}
            className="h-9 w-full rounded-lg border border-[#e08a3c] bg-black/30 px-2 text-sm font-bold focus:outline-none"
          />
        </form>
      ) : (
        <span className="truncate text-sm font-bold" title={project.name}>
          {project.name}
        </span>
      )}
      <span className="text-[11px] text-[#cbbba8]">
        {stones(project.planks.length)} · {changedAt(project.updatedAt)}
      </span>
      <button type="button" onClick={onOpen} aria-label={t('„{name}“ öffnen', { name: project.name })} className="mt-1 rounded-lg">
        <ProjectPreview project={project} className="h-[108px] w-full" />
      </button>
      {mode === 'delete' ? (
        <div className="mt-auto flex items-center gap-2 pt-1">
          <span className="flex-1 text-xs font-semibold">{t('Endgültig löschen?')}</span>
          <button type="button" className="h-9 rounded-lg bg-white/10 px-2.5 text-xs font-bold" onClick={() => setMode('view')}>
            {t('Nein')}
          </button>
          <button type="button" className="h-9 rounded-lg bg-[#c2271c] px-2.5 text-xs font-bold text-white" onClick={() => attempt(() => removeProject(project.id))}>
            {t('Löschen')}
          </button>
        </div>
      ) : (
        <div className="mt-auto flex items-center pt-1">
          <button type="button" className={action} title={t('Umbenennen')} aria-label={t('„{name}“ umbenennen', { name: project.name })} onClick={() => setMode('rename')}>
            <Pencil size={15} aria-hidden />
          </button>
          <button type="button" className={action} title={t('Kopieren')} aria-label={t('„{name}“ kopieren', { name: project.name })} onClick={() => attempt(() => void duplicateProject(project.id))}>
            <Copy size={15} aria-hidden />
          </button>
          <button type="button" className={action} title={t('Löschen')} aria-label={t('„{name}“ löschen', { name: project.name })} onClick={() => setMode('delete')}>
            <Trash2 size={15} aria-hidden />
          </button>
          <button type="button" onClick={onOpen} className="start-open ml-auto">
            {t('Öffnen →')}
          </button>
        </div>
      )}
    </div>
  );
}

export function ProjectList({
  projects,
  onOpen,
  onError,
}: {
  projects: readonly Project[];
  onOpen: (id: string) => void;
  onError: (text: string) => void;
}) {
  return (
    <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
      {projects.map((project) => (
        <li key={project.id} className="min-w-0">
          <ProjectTile project={project} onOpen={() => onOpen(project.id)} onError={onError} />
        </li>
      ))}
    </ul>
  );
}
