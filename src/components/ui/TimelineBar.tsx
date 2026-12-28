'use client';

import { t } from '@/lib/i18n';
import { ChevronLeft, ChevronRight, Pause, Play, ShieldCheck, Wand2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { boundsOf, cachedBox } from '@/lib/geometry';
import { formatCm } from '@/lib/kaplaConstants';
import { checkSteps } from '@/lib/physics';
import { findProblems, lastStep } from '@/lib/stepPlanner';
import { leaveStage, replanSteps, showStep } from '@/store/stageActions';
import { useKaplaStore } from '@/store/useKaplaStore';
import { IconButton, Stepper, Switch } from './controls';

const PLAY_INTERVAL = 900;
const button = 'flex h-8 items-center gap-1.5 rounded-lg bg-raised px-3 text-xs font-semibold whitespace-nowrap hover:bg-accent-soft disabled:opacity-50';

function Slider({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <label className="flex items-center gap-2 text-xs font-medium whitespace-nowrap">
      {label}
      <input
        type="range"
        min={0}
        max={1}
        step={0.01}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        onPointerUp={(e) => e.currentTarget.blur()}
        className="w-28 accent-(--accent)"
      />
      <span className="w-9 text-right font-bold">{Math.round(value * 100)} %</span>
    </label>
  );
}

export function TimelineBar() {
  const { set, notify, view } = useKaplaStore.getState();
  const planks = useKaplaStore((s) => s.planks);
  const shownStep = useKaplaStore((s) => s.shownStep);
  const explosion = useKaplaStore((s) => s.explosion);
  const spread = useKaplaStore((s) => s.spread);
  const guides = useKaplaStore((s) => s.guides);
  const maxPerStep = useKaplaStore((s) => s.maxPerStep);
  const stepCheck = useKaplaStore((s) => s.stepCheck);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const total = useMemo(() => lastStep(planks), [planks]);
  const problems = useMemo(() => findProblems(planks), [planks]);
  const fresh = useMemo(() => planks.filter((p) => p.step === shownStep).length, [planks, shownStep]);
  const height = useMemo(() => boundsOf(planks.filter((p) => p.step <= shownStep).map(cachedBox))?.max[1] ?? 0, [planks, shownStep]);
  const wobbling = stepCheck?.planks === planks ? stepCheck.wobbling : null;
  const active = playing && shownStep < total;

  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(() => showStep(shownStep + 1), PLAY_INTERVAL);
    return () => clearTimeout(timer);
  }, [active, shownStep]);

  const play = () => {
    if (active) {
      setPlaying(false);
      return;
    }
    if (shownStep >= total) showStep(1);
    setPlaying(true);
  };

  const check = async () => {
    setProgress(t('Prüft …'));
    try {
      const result = await checkSteps(planks, (done, all) => {
        if (mounted.current) setProgress(t('Prüft {n} von {alle}', { n: done, alle: all }));
        return mounted.current;
      });
      if (result) {
        set({ stepCheck: { planks, wobbling: result } });
        const first = [...result.keys()][0];
        if (first !== undefined) showStep(first);
      }
    } catch {
      notify(t('Die Prüfung ließ sich nicht starten'));
    }
    if (mounted.current) setProgress(null);
  };

  const pull = (patch: { explosion?: number; spread?: number }) => {
    set(patch);
    view('focus');
  };

  return (
    <div className="glass rise absolute bottom-3 left-1/2 z-10 flex w-[min(1080px,96vw)] -translate-x-1/2 flex-col gap-2 rounded-2xl p-3">
      {(problems.floating.length > 0 || problems.colliding.length > 0) && (
        <p role="alert" className="text-xs font-semibold text-[#c2271c] dark:text-[#ff8a7d]">
          {t('Rot markiert:')}{' '}
          {[
            problems.floating.length > 0 && t('{n} schweben in der Luft', { n: problems.floating.length }),
            problems.colliding.length > 0 && t('{n} stecken ineinander', { n: problems.colliding.length }),
          ]
            .filter(Boolean)
            .join(', ')}
        </p>
      )}
      {wobbling && (
        <p role="status" data-testid="schritt-pruefung" className="flex flex-wrap items-center gap-1.5 text-xs font-semibold">
          {wobbling.size === 0
            ? t('Jeder Zwischenstand hält.')
            : wobbling.has(total)
              ? t('Das fertige Bauwerk hält nicht von allein. Es wackelt bei Schritt:')
              : t('Hier beim Bauen festhalten, Schritt:')}
          {[...wobbling.keys()].map((step) => (
            <button key={step} type="button" onClick={() => showStep(step)} className="rounded-md bg-[#c2271c] px-1.5 text-white">
              {step}
            </button>
          ))}
        </p>
      )}
      <div className="flex items-center gap-2">
        <IconButton icon={active ? Pause : Play} label={active ? t('Pause') : t('Aufbau abspielen')} active={active} onClick={play} />
        <IconButton icon={ChevronLeft} label={t('Schritt zurück')} shortcut="←" disabled={shownStep <= 1} onClick={() => showStep(shownStep - 1)} />
        <input
          type="range"
          aria-label={t('Bauschritt')}
          min={1}
          max={Math.max(2, total)}
          disabled={total === 1}
          value={shownStep}
          onChange={(e) => showStep(Number(e.target.value))}
          onPointerUp={(e) => e.currentTarget.blur()}
          className="flex-1 accent-(--accent)"
        />
        <IconButton icon={ChevronRight} label={t('Schritt vor')} shortcut="→" disabled={shownStep >= total} onClick={() => showStep(shownStep + 1)} />
        <p className="min-w-56 text-right text-xs font-bold" data-testid="schritt">
          {t('Schritt')}{' '}{shownStep}{' '}{t('von')}{' '}{total}
          <span className="font-medium text-muted">
            {' '}
            · +{fresh} {fresh === 1 ? t('Stein') : t('Steine')} · {formatCm(height)}{' '}{t('cm hoch')}
          </span>
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex items-center gap-2">
          <button type="button" className={button} onClick={replanSteps} title={t('Teilt alle Steine in eine baubare Reihenfolge ein')}>
            <Wand2 size={14} aria-hidden />{' '}{t('Automatisch einteilen')}
          </button>
          <span className="text-xs text-muted">{t('höchstens')}</span>
          <Stepper label={t('Steine pro Schritt')} value={maxPerStep} onChange={(maxPerStep) => set({ maxPerStep })} />
          <button type="button" className={button} disabled={progress !== null} onClick={() => void check()} title={t('Testet nach jedem Schritt, ob alles stehen bleibt')}>
            <ShieldCheck size={14} aria-hidden /> {progress ?? t('Zwischenstände prüfen')}
          </button>
        </div>
        <Slider label={t('Auseinander')} value={explosion} onChange={(explosion) => pull({ explosion })} />
        <Slider label={t('Nach außen')} value={spread} onChange={(spread) => pull({ spread })} />
        <div className="w-24">
          <Switch label={t('Linien')} checked={guides} onChange={(guides) => set({ guides })} />
        </div>
        <button type="button" onClick={leaveStage} title={t('Esc')} className="h-8 rounded-lg bg-accent px-3 text-xs font-semibold text-accent-ink">
          {t('Weiterbauen')}
        </button>
      </div>
    </div>
  );
}
