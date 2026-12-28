'use client';

import { FolderOpen, Search, Settings, User } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { parseBuildFile } from '@/lib/buildFile';
import { cloudAvailable } from '@/lib/cloud/client';
import { adoptLegacyProject, countHiddenProjects, createProject, listProjects, noProjects, subscribeProjects } from '@/lib/projects';
import { getTemplate, listTemplates, type Template } from '@/lib/templates';
import { useAccount } from '@/store/account';
import { changedAt, countText, ProjectList, ProjectPreview } from './ProjectList';
import { Sound } from './ui/Sound';
import { SoundMenu } from './ui/SoundMenu';
import { StartParticles } from './StartParticles';
import { TemplatePreview } from './TemplatePreview';

type Filter = 'alle' | '50' | 'mittel' | 'gross' | 'statik';

const NAV = [
  { id: 'start', label: 'Start' },
  { id: 'vorlagen', label: 'Vorlagen' },
  { id: 'projekte', label: 'Meine Projekte' },
  { id: 'statik', label: 'Statik-Prüfung' },
  { id: 'hilfe', label: 'Hilfe' },
] as const;

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'alle', label: 'Alle' },
  { id: '50', label: '50 Steine (Einstieg)' },
  { id: 'mittel', label: '100–200 Steine' },
  { id: 'gross', label: 'Große Bauwerke' },
  { id: 'statik', label: 'Statik-Herausforderungen' },
];

const SHOWCASE = ['eiffelturm', 'lokomotive', 'adlerturm', 'tempel', 'landhaus', 'sitzfigur', 'segelschiff', 'turmbruecke', 'helix-turm', 'haus-mit-turm'];

function matches(template: Template, filter: Filter, query: string): boolean {
  const text = query.trim().toLowerCase();
  if (text && !template.name.toLowerCase().includes(text)) return false;
  if (filter === '50') return template.group === 50;
  if (filter === 'mittel') return template.group === 100 || template.group === 200;
  if (filter === 'gross') return template.group === 500;
  if (filter === 'statik') return template.level !== 'Anfänger';
  return true;
}

export function StartPage() {
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('alle');
  const projects = useSyncExternalStore(subscribeProjects, listProjects, noProjects);
  const hidden = useSyncExternalStore(subscribeProjects, countHiddenProjects, () => 0);
  const signedIn = useAccount((s) => s.status === 'in');
  const search = query.trim().toLowerCase();
  const shownProjects = search ? projects.filter((p) => p.name.toLowerCase().includes(search)) : projects;

  const templates = useMemo(() => {
    const all = listTemplates();
    const ordered = [
      ...SHOWCASE.map((id) => all.find((item) => item.id === id)!),
      ...all.filter((item) => !SHOWCASE.includes(item.id)),
    ];
    return ordered.filter((item) => matches(item, filter, query));
  }, [filter, query]);

  useEffect(() => {
    document.documentElement.dataset.theme = 'dark';
    adoptLegacyProject();
  }, []);

  const openProject = (id: string) => router.push(`/bauen?projekt=${encodeURIComponent(id)}`);
  const choose = (id: string) => router.push(`/bauen?vorlage=${id}`);

  const loadFile = async (file: File | undefined) => {
    if (!file) return;
    setFileError(null);
    const read = parseBuildFile(await file.text());
    if (!read.ok) {
      setFileError(read.error);
      return;
    }
    try {
      openProject(createProject(read.build.name, read.build.planks).id);
    } catch {
      setFileError('Der Speicher dieses Browsers ist voll oder gesperrt. Lösche ein altes Projekt und versuche es noch einmal.');
    }
  };

  const showProjects = () => {
    if (projects.length === 0) {
      setFileError('Noch kein eigenes Bauwerk gespeichert.');
      return;
    }
    setQuery('');
    document.getElementById('projekte')?.scrollIntoView({ behavior: 'smooth' });
  };

  const house = getTemplate('haus-mit-turm');
  const bridge = getTemplate('bruecke');

  return (
    <main data-theme="dark" className="start-page min-h-dvh text-[#f6efe6]">
      <StartParticles />
      <Sound place="start" />
      <header className="start-top">
        <div className="start-top-bar">
          <Link href="/" className="start-brand">
            {/* eslint-disable-next-line @next/next/no-img-element -- statisches SVG */}
            <img src="/logo-mark.svg" alt="" width={26} height={30} />
            <span>KAPLASTUDIO</span>
          </Link>
          <nav className="start-nav" aria-label="Startbereiche">
            {NAV.map((item) => (
              <button
                key={item.id}
                type="button"
                className={item.id === 'start' ? 'start-nav-active' : undefined}
                onClick={() => {
                  if (item.id === 'vorlagen') document.getElementById('vorlagen')?.scrollIntoView({ behavior: 'smooth' });
                  if (item.id === 'projekte') showProjects();
                }}
              >
                {item.label}
              </button>
            ))}
          </nav>
          <label className="start-search">
            <Search size={14} aria-hidden />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Bauwerke durchsuchen..."
              aria-label="Bauwerke durchsuchen"
            />
          </label>
          <div className="start-top-end">
            <SoundMenu />
            {cloudAvailable ? (
              <Link href="/konto" className="start-account">
                <User size={15} aria-hidden /> {signedIn ? 'Mein Konto' : 'Anmelden'}
              </Link>
            ) : (
              <span className="start-icon" aria-hidden>
                <User size={15} />
              </span>
            )}
            <span className="start-icon" aria-hidden>
              <Settings size={15} />
            </span>
            <span className="start-window" aria-hidden>
              <svg viewBox="0 0 12 12" width="12" height="12"><path d="M2 6.2h8" /></svg>
              <svg viewBox="0 0 12 12" width="12" height="12"><rect x="2.4" y="2.4" width="7.2" height="7.2" rx="1" /></svg>
              <svg viewBox="0 0 12 12" width="12" height="12"><path d="M3 3l6 6M9 3l-6 6" /></svg>
            </span>
          </div>
        </div>
      </header>

      <div className="mx-auto grid w-full max-w-[1280px] gap-6 px-6 pt-6 lg:grid-cols-[minmax(280px,420px)_1fr] lg:items-center">
        <section className="start-hero-card">
          <p className="start-kicker">★ KaplaStudio · Die digitale Bauwerkstatt</p>
          <h1>Bauwerke aus Holzsteinen</h1>
          <p className="mt-3 max-w-sm text-sm leading-relaxed text-[#d5c4b2]">
            Stein für Stein, genau wie in der Hand. Konstruieren, Statik prüfen und Baupläne drucken.
          </p>
          <Link href="/bauen?neu" className="start-primary">
            + Bauwerk starten
          </Link>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button type="button" className="start-secondary" onClick={() => fileInput.current?.click()}>
              <FolderOpen size={15} aria-hidden /> Bauwerk laden
            </button>
            <button type="button" className="start-secondary" onClick={showProjects}>
              Meine Projekte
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
          {fileError && (
            <p className="mt-3 text-sm font-semibold text-red-300" role="alert">
              {fileError}
            </p>
          )}

          <h2 className="mt-5 text-sm font-bold">{projects.length > 0 ? 'Zuletzt geändert' : 'Zum Ausprobieren'}</h2>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {projects.slice(0, 2).map((project) => (
              <button key={project.id} type="button" className="start-recent min-w-0" onClick={() => openProject(project.id)}>
                <ProjectPreview project={project} className="h-10 w-14 shrink-0" />
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{project.name}</span>
                  <span className="block text-[11px] text-[#cbbba8]">
                    {countText(project.planks.length)} · {changedAt(project.updatedAt)}
                  </span>
                </span>
              </button>
            ))}
            {[house, bridge].slice(0, Math.max(0, 2 - projects.length)).map(
              (template) =>
                template && (
                  <button key={template.id} type="button" className="start-recent" onClick={() => choose(template.id)}>
                    <TemplatePreview planks={template.planks} title={template.name} className="h-10 w-14" />
                    <span>
                      <span className="block font-semibold">{template.name}</span>
                      <span className="text-[11px] text-[#cbbba8]">Vorlage</span>
                    </span>
                  </button>
                ),
            )}
          </div>
        </section>

        <div className="start-hero-art">
          {/* eslint-disable-next-line @next/next/no-img-element -- freigestelltes Titelbild */}
          <img src="/start-bauwerk.png" alt="Holzbauwerk mit Turm, Treppe und Säulen" />
        </div>
      </div>

      {shownProjects.length > 0 && (
        <section id="projekte" className="mx-auto w-full max-w-[1280px] px-6 pt-4 pb-6" aria-labelledby="projekte-titel">
          <h2 id="projekte-titel" className="text-lg font-bold">
            Meine Projekte
          </h2>
          <p className="mt-1 text-sm text-[#cbbba8]">
            {signedIn ? (
              'Jedes Bauwerk wird für sich gespeichert, auch in deinem Konto. So hast du es auf allen Geräten.'
            ) : (
              <>
                Jedes Bauwerk wird für sich gespeichert, in diesem Browser.
                {cloudAvailable && (
                  <>
                    {' '}
                    <Link href="/konto" className="font-semibold text-[#f0a15a] underline underline-offset-2">
                      Mit einem Konto
                    </Link>{' '}
                    hast du sie auf allen Geräten.
                  </>
                )}
              </>
            )}
          </p>
          <ProjectList projects={shownProjects} onOpen={openProject} onError={setFileError} />
        </section>
      )}

      {cloudAvailable && !signedIn && hidden > 0 && (
        <p className="mx-auto w-full max-w-[1280px] px-6 pb-4 text-sm text-[#cbbba8]">
          {hidden === 1 ? 'Ein Bauwerk gehört' : `${hidden} Bauwerke gehören`} zu einem Konto.{' '}
          <Link href="/konto" className="font-semibold text-[#f0a15a] underline underline-offset-2">
            Melde dich an
          </Link>
          , um {hidden === 1 ? 'es' : 'sie'} wieder zu sehen.
        </p>
      )}

      <section id="vorlagen" className="mx-auto w-full max-w-[1280px] px-6 pt-4 pb-10" aria-labelledby="vorlagen-titel">
        <h2 id="vorlagen-titel" className="text-lg font-bold">
          Beispiel-Vorlagen
        </h2>
        <p className="mt-1 text-sm text-[#cbbba8]">Wähle ein fertiges Bauwerk, um im Editor weiterzubauen und deinen Bauplan zu drucken. Deine eigenen Projekte bleiben dabei erhalten.</p>
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Vorlagen filtern">
          {FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={filter === item.id}
              className={filter === item.id ? 'start-chip start-chip-on' : 'start-chip'}
              onClick={() => setFilter(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
        {templates.length === 0 ? (
          <p className="mt-6 text-sm text-[#cbbba8]">Keine Vorlage passt zu dieser Auswahl.</p>
        ) : (
          <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {templates.map((template) => (
              <li key={template.id}>
                <button type="button" data-template={template.id} onClick={() => choose(template.id)} className="start-tile">
                  <span className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                    <span className="text-sm font-bold">{template.name}</span>
                    <span className="start-badge">
                      {template.count} Steine · {template.level}
                    </span>
                  </span>
                  <TemplatePreview planks={template.planks} title={template.name} className="mt-1 h-[108px] w-full" />
                  <span className="start-open">Öffnen →</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

    </main>
  );
}
