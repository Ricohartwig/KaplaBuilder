'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { hasSavedBuild, writeTemplateProject } from '@/lib/savedProject';
import { TEMPLATE_GROUPS, getTemplate, templatesInGroup, type Template } from '@/lib/templates';
import { STORAGE_KEY } from '@/store/useKaplaStore';
import { TemplatePreview } from './TemplatePreview';

const TitleScene = dynamic(() => import('./TitleScene').then((m) => m.TitleScene), { ssr: false });

const WOOD = ['#e8c89a', '#d7ae78', '#c99662', '#efd3a6', '#e2c396'] as const;
const PAINT = ['#c8453b', '#3b74b4', '#edb93b'] as const;

/** Feste Lagen, damit Server und Browser dieselben Steine zeichnen. */
const STONES = Array.from({ length: 28 }, (_, i) => {
  const depth = 0.35 + ((i * 17) % 65) / 100;
  return {
    left: `${(i * 37 + 8) % 100}%`,
    delay: `${-((i * 1.7) % 18)}s`,
    duration: `${16 + (i % 7) * 2.4}s`,
    drift: `${((i % 5) - 2) * 18}px`,
    spin: `${(i * 23) % 50 - 25}deg`,
    tilt: `${12 + (i % 4) * 8}deg`,
    length: Math.round(54 + depth * 78),
    color: i % 6 === 0 ? PAINT[(i / 6) % PAINT.length]! : WOOD[i % WOOD.length]!,
    depth,
  };
});

const MOTES = Array.from({ length: 22 }, (_, i) => ({
  left: `${(i * 19 + 4) % 100}%`,
  delay: `${-((i * 0.9) % 12)}s`,
  duration: `${9 + (i % 5)}s`,
  size: 2 + (i % 3),
}));

function savedTheme(): 'light' | 'dark' {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const theme = raw ? (JSON.parse(raw) as { state?: { theme?: string } }).state?.theme : undefined;
    return theme === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function StartPage() {
  const router = useRouter();
  const [pending, setPending] = useState<Template | null>(null);
  const groups = useMemo(() => TEMPLATE_GROUPS.map((group) => ({ ...group, items: templatesInGroup(group.group) })), []);

  useEffect(() => {
    document.documentElement.dataset.theme = savedTheme();
  }, []);

  const openTemplate = (template: Template) => {
    writeTemplateProject(template);
    router.push('/bauen');
  };

  const choose = (id: string) => {
    const template = getTemplate(id);
    if (!template) return;
    if (hasSavedBuild()) setPending(template);
    else openTemplate(template);
  };

  return (
    <main className="start-page relative min-h-dvh overflow-x-hidden overflow-y-auto px-4 py-8 text-center sm:px-6">
      <div className="start-glow" aria-hidden />
      <div className="start-stones" aria-hidden>
        {STONES.map((stone, i) => (
          <span
            key={i}
            className="start-stone"
            style={
              {
                left: stone.left,
                '--delay': stone.delay,
                '--duration': stone.duration,
                '--drift': stone.drift,
                '--spin': stone.spin,
                '--tilt': stone.tilt,
                '--length': `${stone.length}px`,
                '--color': stone.color,
                '--depth': stone.depth,
              } as CSSProperties
            }
          />
        ))}
      </div>
      <div className="start-motes" aria-hidden>
        {MOTES.map((mote, i) => (
          <span
            key={i}
            className="start-mote"
            style={
              {
                left: mote.left,
                width: mote.size,
                height: mote.size,
                '--delay': mote.delay,
                '--duration': mote.duration,
              } as CSSProperties
            }
          />
        ))}
      </div>

      <div className="relative z-10 mx-auto flex w-full max-w-6xl flex-col items-center gap-8">
        <div className="start-hero relative flex w-full items-center justify-center">
          <TitleScene onOpen={() => choose('kleiner-turm')} />
        <div className="start-card glass relative z-10 flex w-full max-w-md flex-col items-center gap-5 rounded-3xl px-8 py-10">
          {/* eslint-disable-next-line @next/next/no-img-element -- statisches SVG, Bildoptimierung bringt nichts */}
          <img src="/icon.svg" alt="" width={64} height={64} />
          <div>
            <p className="text-xs font-semibold tracking-[0.22em] text-accent uppercase">KaplaStudio</p>
            <h1 className="mt-2 text-4xl font-bold tracking-tight text-balance">Bauwerke aus Holzsteinen</h1>
            <p className="mt-3 text-sm leading-relaxed text-muted">Stein für Stein, genau wie in der Hand. Danach kannst du prüfen, ob es hält, und einen Bauplan drucken.</p>
          </div>
          <Link
            href="/bauen"
            className="flex h-12 w-full items-center justify-center rounded-2xl bg-accent text-base font-bold text-accent-ink shadow-lg transition-transform hover:scale-[1.02] active:scale-[0.99]"
          >
            Bauwerk starten
          </Link>
        </div>
        </div>

        <section className="w-full text-left" aria-labelledby="vorlagen-titel">
          <h2 id="vorlagen-titel" className="text-center text-2xl font-bold tracking-tight">
            Beispiel-Vorlagen
          </h2>
          <p className="mx-auto mt-2 max-w-xl text-center text-sm leading-relaxed text-muted">
            Wähle ein fertiges Bauwerk. Es öffnet sich im Editor, du kannst weiterbauen und einen Bauplan drucken.
          </p>

          {groups.map((group) => (
            <div key={group.group} className="mt-8">
              <h3 className="text-lg font-bold">{group.title}</h3>
              <p className="mt-1 text-sm text-muted">{group.hint}</p>
              <ul className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
                {group.items.map((template) => (
                  <li key={template.id}>
                    <button
                      type="button"
                      data-template={template.id}
                      onClick={() => choose(template.id)}
                      className="glass flex h-full w-full flex-col overflow-hidden rounded-2xl p-2 text-left transition-transform hover:scale-[1.015] active:scale-[0.99]"
                    >
                      <TemplatePreview planks={template.planks} title={template.name} />
                      <span className="flex flex-1 flex-col gap-1 px-2 pt-2 pb-1">
                        <span className="text-sm font-bold">{template.name}</span>
                        <span className="text-xs text-muted">
                          {template.count} Steine · {template.level}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      </div>

      {pending && (
        <div className="fixed inset-0 z-30 flex items-end justify-center bg-[rgb(30_18_8_/_0.45)] p-4 sm:items-center" role="presentation">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="ersetzen-titel"
            className="glass w-full max-w-md rounded-3xl px-6 py-6 text-left"
          >
            <h2 id="ersetzen-titel" className="text-lg font-bold">
              Eigenes Bauwerk ersetzen?
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              Du hast schon ein gespeichertes Bauwerk. Wenn du „{pending.name}“ öffnest, wird es durch die Vorlage ersetzt.
            </p>
            <div className="mt-5 flex flex-col gap-2 sm:flex-row-reverse">
              <button
                type="button"
                className="flex h-11 flex-1 items-center justify-center rounded-2xl bg-accent text-sm font-bold text-accent-ink"
                onClick={() => openTemplate(pending)}
              >
                Vorlage öffnen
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
        </div>
      )}
    </main>
  );
}
