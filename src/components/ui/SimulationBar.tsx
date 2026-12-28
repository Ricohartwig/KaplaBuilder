'use client';

import { Check, Pause, Play, RotateCcw } from 'lucide-react';
import { adoptSimulation, restartSimulation, setSim } from '@/store/simulationActions';
import { leaveStage } from '@/store/stageActions';
import { useKaplaStore, type SimTool } from '@/store/useKaplaStore';
import { IconButton, Segmented } from './controls';

const TOOLS: { value: SimTool; label: string; title: string }[] = [
  { value: 'push', label: 'Anstupsen', title: 'Klick auf einen Stein gibt ihm einen Stoß' },
  { value: 'drag', label: 'Ziehen', title: 'Stein mit gedrückter Maustaste bewegen' },
  { value: 'remove', label: 'Herausnehmen', title: 'Klick entfernt den Stein' },
  { value: 'drop', label: 'Fallen lassen', title: 'Klick lässt den Stein aus der Hand von oben fallen' },
];
const SPEEDS = [
  { value: 'normal', label: 'Normal' },
  { value: 'slow', label: 'Zeitlupe' },
] as const;

export function SimulationBar() {
  const sim = useKaplaStore((s) => s.sim);
  const { moved, resting } = useKaplaStore((s) => s.simStatus);
  const text =
    moved.length > 0
      ? `${moved.length} ${moved.length === 1 ? 'Stein hat' : 'Steine haben'} sich bewegt. Rot: die ersten.`
      : resting
        ? 'Hält! Alle Steine stehen still.'
        : 'Schwerkraft wirkt …';
  return (
    <div className="glass rise absolute bottom-3 left-1/2 z-10 flex -translate-x-1/2 flex-col items-center gap-2 rounded-2xl p-3">
      <p role="status" data-testid="sim-status" className={`text-sm font-bold ${moved.length > 0 ? 'text-[#c2271c] dark:text-[#ff8a7d]' : ''}`}>
        {text}
      </p>
      <div className="flex items-center gap-2 whitespace-nowrap">
        <IconButton icon={sim.running ? Pause : Play} label={sim.running ? 'Pause' : 'Weiter'} onClick={() => setSim({ running: !sim.running })} />
        <IconButton icon={RotateCcw} label="Zurücksetzen" onClick={restartSimulation} />
        <Segmented label="Tempo" value={sim.slow ? 'slow' : 'normal'} options={SPEEDS} onChange={(v) => setSim({ slow: v === 'slow' })} />
        <Segmented label="Mit der Maus" value={sim.tool} options={TOOLS} onChange={(tool) => setSim({ tool })} />
        <button type="button" onClick={adoptSimulation} className="flex h-8 items-center gap-1.5 rounded-lg bg-raised px-3 text-xs font-semibold hover:bg-accent-soft">
          <Check size={14} aria-hidden /> Übernehmen
        </button>
        <button type="button" onClick={leaveStage} title="Zurück zum Editor, das Bauwerk bleibt wie vorher (Esc)" className="h-8 rounded-lg bg-accent px-3 text-xs font-semibold text-accent-ink">
          Zurück zum Editor
        </button>
      </div>
    </div>
  );
}
