'use client';

import { Blocks, Copy, Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { duplicateProject, removeProject, renameProject, type Project } from '@/lib/projects';
import { TemplatePreview } from './TemplatePreview';

/** Darüber wäre die gezeichnete Vorschau für eine Liste zu schwer. */
const PREVIEW_LIMIT = 1200;

const date = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'long', year: 'numeric' });
const time = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' });

export function changedAt(at: number, now = new Date()): string {
  const day = new Date(at);
  if (day.toDateString() === now.toDateString()) return `heute, ${time.format(day)}`;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (day.toDateString() === yesterday.toDateString()) return `gestern, ${time.format(day)}`;
  return date.format(day);
}

export const countText = (n: number) => `${n.toLocaleString('de-DE')} ${n === 1 ? 'Stein' : 'Steine'}`;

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
      onError('Das ließ sich nicht speichern. Der Speicher dieses Browsers ist voll oder gesperrt.');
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
            aria-label="Neuer Name"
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
        {countText(project.planks.length)} · {changedAt(project.updatedAt)}
      </span>
      <button type="button" onClick={onOpen} aria-label={`„${project.name}“ öffnen`} className="mt-1 rounded-lg">
        <ProjectPreview project={project} className="h-[108px] w-full" />
      </button>
      {mode === 'delete' ? (
        <div className="mt-auto flex items-center gap-2 pt-1">
          <span className="flex-1 text-xs font-semibold">Endgültig löschen?</span>
          <button type="button" className="h-9 rounded-lg bg-white/10 px-2.5 text-xs font-bold" onClick={() => setMode('view')}>
            Nein
          </button>
          <button type="button" className="h-9 rounded-lg bg-[#c2271c] px-2.5 text-xs font-bold text-white" onClick={() => attempt(() => removeProject(project.id))}>
            Löschen
          </button>
        </div>
      ) : (
        <div className="mt-auto flex items-center pt-1">
          <button type="button" className={action} title="Umbenennen" aria-label={`„${project.name}“ umbenennen`} onClick={() => setMode('rename')}>
            <Pencil size={15} aria-hidden />
          </button>
          <button type="button" className={action} title="Kopieren" aria-label={`„${project.name}“ kopieren`} onClick={() => attempt(() => void duplicateProject(project.id))}>
            <Copy size={15} aria-hidden />
          </button>
          <button type="button" className={action} title="Löschen" aria-label={`„${project.name}“ löschen`} onClick={() => setMode('delete')}>
            <Trash2 size={15} aria-hidden />
          </button>
          <button type="button" onClick={onOpen} className="start-open ml-auto">
            Öffnen →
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
