'use client';

import { formatNumber, t } from '@/lib/i18n';
import { Activity, Check, Pause, Play, RotateCcw, Wind } from 'lucide-react';
import type { Strength } from '@/lib/forces';
import { adoptSimulation, restartSimulation, setSim, startQuake } from '@/store/simulationActions';
import { leaveStage } from '@/store/stageActions';
import { useKaplaStore, type SimTool } from '@/store/useKaplaStore';
import { IconButton, Segmented } from './controls';

const TOOLS: { value: SimTool; label: string; title: string }[] = [
  { value: 'push', label: 'Anstupsen', title: 'Klick auf einen Stein gibt ihm einen Stoß' },
  { value: 'drag', label: 'Ziehen', title: 'Stein mit gedrückter Maustaste bewegen' },
  { value: 'remove', label: 'Herausnehmen', title: 'Klick entfernt den Stein' },
  { value: 'drop', label: 'Fallen lassen', title: 'Klick lässt den Stein aus der Hand von oben fallen' },
  { value: 'ball', label: 'Kugel', title: 'Klick rollt eine Holzkugel dorthin' },
];
const STRENGTHS: { value: Strength; label: string }[] = [
  { value: 1, label: 'Leicht' },
  { value: 2, label: 'Mittel' },
  { value: 3, label: 'Stark' },
];
const SPEEDS = [
  { value: 'normal', label: 'Normal' },
  { value: 'slow', label: 'Zeitlupe' },
] as const;

export function SimulationBar() {
  const sim = useKaplaStore((s) => s.sim);
  const { moved, resting, quaking } = useKaplaStore((s) => s.simStatus);
  const text =
    moved.length > 0
      ? t(moved.length === 1 ? '{n} Stein hat sich bewegt. Rot: die ersten.' : '{n} Steine haben sich bewegt. Rot: die ersten.', { n: formatNumber(moved.length) })
      : quaking
        ? t('Die Erde bebt …')
        : sim.wind
          ? t('Wind weht. Bis jetzt hält alles.')
          : resting
            ? sim.quakes > 0
              ? t('Hält! Das Erdbeben hat nichts verschoben.')
              : t('Hält! Alle Steine stehen still.')
            : t('Schwerkraft wirkt …');
  const force = 'flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold disabled:opacity-45';
  return (
    <div className="glass rise absolute inset-x-0 bottom-3 z-10 mx-auto flex w-fit max-w-[96vw] flex-col items-center gap-2 rounded-2xl p-3">
      <p role="status" data-testid="sim-status" className={`text-sm font-bold ${moved.length > 0 ? 'text-[#c2271c] dark:text-[#ff8a7d]' : ''}`}>
        {text}
      </p>
      <div className="flex flex-wrap items-center justify-center gap-2 whitespace-nowrap">
        <button type="button" disabled={quaking} onClick={startQuake} className={`${force} bg-raised enabled:hover:bg-accent-soft`} title={t('Lässt den Boden fünf Sekunden beben')}>
          <Activity size={14} aria-hidden />{' '}{t('Erdbeben')}
        </button>
        <button
          type="button"
          aria-pressed={sim.wind}
          onClick={() => setSim({ wind: !sim.wind, running: true })}
          className={`${force} ${sim.wind ? 'bg-accent text-accent-ink' : 'bg-raised hover:bg-accent-soft'}`}
          title={t('Wind von links nach rechts, aus deiner Blickrichtung')}
        >
          <Wind size={14} aria-hidden />{' '}{t('Wind')}
        </button>
        <Segmented label={t('Stärke von Erdbeben und Wind')} value={sim.strength} options={STRENGTHS} onChange={(strength) => setSim({ strength })} />
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2 whitespace-nowrap">
        <IconButton icon={sim.running ? Pause : Play} label={sim.running ? t('Pause') : t('Weiter')} onClick={() => setSim({ running: !sim.running })} />
        <IconButton icon={RotateCcw} label={t('Zurücksetzen')} onClick={restartSimulation} />
        <Segmented label={t('Tempo')} value={sim.slow ? 'slow' : 'normal'} options={SPEEDS} onChange={(v) => setSim({ slow: v === 'slow' })} />
        <Segmented label={t('Mit der Maus')} value={sim.tool} options={TOOLS} onChange={(tool) => setSim({ tool })} />
        <button type="button" onClick={adoptSimulation} className="flex h-8 items-center gap-1.5 rounded-lg bg-raised px-3 text-xs font-semibold hover:bg-accent-soft">
          <Check size={14} aria-hidden />{' '}{t('Übernehmen')}
        </button>
        <button type="button" onClick={leaveStage} title={t('Zurück zum Editor, das Bauwerk bleibt wie vorher (Esc)')} className="h-8 rounded-lg bg-accent px-3 text-xs font-semibold text-accent-ink">
          {t('Zurück zum Editor')}
        </button>
      </div>
    </div>
  );
}
