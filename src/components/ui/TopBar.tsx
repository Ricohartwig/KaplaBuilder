'use client';

import {
  Box,
  CircleHelp,
  Focus,
  Grid2x2,
  Moon,
  PanelRight,
  Redo2,
  Square,
  Sun,
  Trash,
  Undo2,
  type LucideIcon,
} from 'lucide-react';
import { useMemo } from 'react';
import { useStore } from 'zustand';
import { boundsOf, cachedBox } from '@/lib/geometry';
import { formatCm } from '@/lib/kaplaConstants';
import { redo, undo } from '@/store/editorActions';
import { useKaplaStore, type ViewMode, type ViewPreset } from '@/store/useKaplaStore';
import { IconButton, Segmented } from './controls';

const MODES: { value: ViewMode; label: string; title: string }[] = [
  { value: 'wood', label: 'Holz', title: 'Studio-Holz' },
  { value: 'blueprint', label: 'Bauplan', title: 'Technischer Bauplan mit schwarzen Kanten' },
  { value: 'xray', label: 'Röntgen', title: 'Hebt den aktiven Bauschritt hervor' },
];

const VIEWS: { preset: ViewPreset; label: string; text: string; key: string }[] = [
  { preset: 'iso', label: 'Isometrisch', text: 'Iso', key: 'Num 0' },
  { preset: 'front', label: 'Vorne', text: 'Vorne', key: 'Num 1' },
  { preset: 'side', label: 'Seite', text: 'Seite', key: 'Num 3' },
  { preset: 'top', label: 'Draufsicht', text: 'Oben', key: 'Num 7' },
];

const Divider = () => <span aria-hidden className="mx-1 h-6 w-px shrink-0 bg-line" />;

export function TopBar() {
  const { set, view, clearPlanks, notify } = useKaplaStore.getState();
  const projectName = useKaplaStore((s) => s.projectName);
  const planks = useKaplaStore((s) => s.planks);
  const viewMode = useKaplaStore((s) => s.viewMode);
  const theme = useKaplaStore((s) => s.theme);
  const orthographic = useKaplaStore((s) => s.orthographic);
  const panelOpen = useKaplaStore((s) => s.panelOpen);
  const canUndo = useStore(useKaplaStore.temporal, (s) => s.pastStates.length > 0);
  const canRedo = useStore(useKaplaStore.temporal, (s) => s.futureStates.length > 0);
  const bounds = useMemo(() => boundsOf(planks.map(cachedBox)), [planks]);
  const ThemeIcon: LucideIcon = theme === 'dark' ? Sun : Moon;

  return (
    <header className="glass absolute inset-x-0 top-0 z-20 flex h-13 items-center gap-1 border-x-0 border-t-0 px-3">
      <div className="flex shrink-0 items-center gap-2 pr-1">
        {/* eslint-disable-next-line @next/next/no-img-element -- statisches SVG, Bildoptimierung bringt nichts */}
        <img src="/icon.svg" alt="" width={26} height={26} />
        <span className="text-[15px] font-bold tracking-tight max-[1180px]:hidden">KaplaStudio</span>
      </div>
      <input
        type="text"
        aria-label="Projektname"
        value={projectName}
        maxLength={60}
        spellCheck={false}
        onChange={(e) => set({ projectName: e.target.value })}
        onBlur={(e) => !e.target.value.trim() && set({ projectName: 'Mein Bauwerk' })}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === 'Escape') && e.currentTarget.blur()}
        className="h-8 w-40 min-w-24 rounded-lg border border-transparent bg-transparent px-2 font-medium select-text hover:border-line focus:border-accent focus:bg-raised focus:outline-none"
      />

      <Divider />
      <IconButton icon={Undo2} label="Rückgängig" shortcut="Strg+Z" onClick={undo} disabled={!canUndo} />
      <IconButton icon={Redo2} label="Wiederholen" shortcut="Strg+Y" onClick={redo} disabled={!canRedo} />
      <IconButton
        icon={Trash}
        label="Alles abräumen"
        disabled={planks.length === 0}
        onClick={() => {
          clearPlanks();
          notify('Abgeräumt. Mit Strg+Z kommt alles zurück');
        }}
      />

      <div className="flex flex-1 items-center justify-center gap-1">
        <Segmented label="Darstellung" value={viewMode} options={MODES} onChange={(viewMode) => set({ viewMode })} />
        <Divider />
        {VIEWS.map((v) => (
          <button
            key={v.preset}
            type="button"
            title={`${v.label} (${v.key})`}
            onClick={() => view(v.preset)}
            className="h-8 rounded-lg px-2 text-xs font-semibold hover:bg-raised"
          >
            {v.text}
          </button>
        ))}
        <IconButton icon={Focus} label="Zentrieren" shortcut="F" onClick={() => view('focus')} />
        <IconButton
          icon={orthographic ? Square : Box}
          label={orthographic ? 'Orthografisch, zu Perspektive wechseln' : 'Perspektive, zu Orthografisch wechseln'}
          shortcut="Num 5"
          active={orthographic}
          onClick={() => set({ orthographic: !orthographic })}
        />
      </div>

      <div className="flex shrink-0 items-center gap-2 px-2 text-xs" aria-live="off">
        <Grid2x2 size={15} className="text-accent" aria-hidden />
        <span className="font-bold" data-testid="stein-zaehler">
          {planks.length.toLocaleString('de-DE')} {planks.length === 1 ? 'Stein' : 'Steine'}
        </span>
        {bounds && (
          <span className="text-muted max-[1360px]:hidden" title="Breite × Tiefe × Höhe">
            {formatCm(bounds.max[0] - bounds.min[0])} × {formatCm(bounds.max[2] - bounds.min[2])} ×{' '}
            {formatCm(bounds.max[1])} cm
          </span>
        )}
      </div>
      <Divider />
      <IconButton
        icon={ThemeIcon}
        label={theme === 'dark' ? 'Helles Studio' : 'Dunkles Studio'}
        onClick={() => set({ theme: theme === 'dark' ? 'light' : 'dark' })}
      />
      <IconButton icon={CircleHelp} label="Tastenkürzel" shortcut="?" onClick={() => set({ helpOpen: true })} />
      <IconButton
        icon={PanelRight}
        label={panelOpen ? 'Seitenleiste schließen' : 'Seitenleiste öffnen'}
        active={panelOpen}
        onClick={() => set({ panelOpen: !panelOpen })}
      />
    </header>
  );
}
