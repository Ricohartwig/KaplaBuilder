'use client';

import { t } from '@/lib/i18n';
import { PLOTS, plotFor, plotText, WORLDS, type WorldId } from '@/lib/worlds';
import { leaveStage } from '@/store/stageActions';
import { useKaplaStore } from '@/store/useKaplaStore';

const card = 'group overflow-hidden rounded-xl border-2 text-left transition-colors';

/** Auswahl von Welt und Bauplatzgröße. */
export function WorldPicker() {
  const { set } = useKaplaStore.getState();
  const backdrop = useKaplaStore((s) => s.backdrop);
  const world = useKaplaStore((s) => s.world);
  const night = useKaplaStore((s) => s.theme === 'dark');
  const chosen = useKaplaStore((s) => s.plotSize);
  const actual = useKaplaStore((s) => plotFor(s.plotSize, s.planks));
  const inWorld = backdrop === 'world';

  const enter = (id: WorldId) => {
    // Bauschritte und Simulation laufen im Studio. Wer eine Welt wählt, will sie auch sehen.
    if (useKaplaStore.getState().stage !== 'edit') leaveStage();
    const { viewMode } = useKaplaStore.getState();
    set({ backdrop: 'world', world: id, viewMode: viewMode === 'blueprint' ? 'wood' : viewMode, walkMode: false });
  };

  return (
    <div className="space-y-3 p-1.5">
      <div role="group" aria-label={t('Umgebung')} className="grid grid-cols-2 gap-2">
        {WORLDS.map((w) => {
          const on = inWorld && world === w.id;
          return (
            <button key={w.id} type="button" aria-pressed={on} title={t(w.hint)} onClick={() => enter(w.id)} className={`${card} ${on ? 'border-accent' : 'border-transparent bg-raised hover:border-line'}`}>
              {/* eslint-disable-next-line @next/next/no-img-element -- kleines, fertig verkleinertes Vorschaubild */}
              <img src={`/welten/${w.id}-${night ? 'nacht' : 'tag'}.webp`} alt="" width={272} height={170} loading="lazy" className="aspect-[8/5] w-full object-cover" />
              <span className="block px-2 py-1.5 text-xs font-bold">{t(w.label)}</span>
            </button>
          );
        })}
        <button type="button" aria-pressed={!inWorld} title={t('Ruhiger Hintergrund ohne Welt')} onClick={() => set({ backdrop: 'studio', walkMode: false })} className={`${card} ${inWorld ? 'border-transparent bg-raised hover:border-line' : 'border-accent'}`}>
          <span
            aria-hidden
            className="block aspect-[8/5] w-full"
            style={{
              backgroundImage: `linear-gradient(var(--line) 1px, transparent 1px), linear-gradient(90deg, var(--line) 1px, transparent 1px)`,
              backgroundSize: '18px 18px',
              backgroundColor: night ? '#2b241e' : '#eadfce',
            }}
          />
          <span className="block px-2 py-1.5 text-xs font-bold">{t('Studio')}</span>
        </button>
      </div>
      <div className={inWorld ? '' : 'opacity-45'}>
        <p className="mb-1.5 text-[11px] font-semibold text-muted">{t('Bauplatz')}</p>
        <div role="group" aria-label={t('Größe des Bauplatzes')} className="grid grid-cols-3 gap-1.5">
          {PLOTS.map((p) => (
            <button
              key={p.id}
              type="button"
              disabled={!inWorld}
              aria-pressed={chosen === p.id}
              onClick={() => set({ plotSize: p.id })}
              className={`rounded-lg border px-1 py-1.5 text-center ${chosen === p.id ? 'border-accent bg-accent-soft' : 'border-transparent bg-raised enabled:hover:border-line'}`}
            >
              <span className="block text-xs font-bold">{t(p.label)}</span>
              <span className="block text-[10.5px] whitespace-nowrap text-muted">{plotText(p.id)}</span>
            </button>
          ))}
        </div>
        {inWorld && actual !== chosen && (
          <p role="status" className="mt-1.5 text-[11px] leading-snug text-muted">
            {t('Dein Bauwerk braucht mehr Platz, deshalb ist der Bauplatz gerade größer.')}
          </p>
        )}
      </div>
    </div>
  );
}
