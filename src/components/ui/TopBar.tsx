'use client';

import {
  Box,
  CircleHelp,
  Columns2,
  Crosshair,
  FileText,
  Focus,
  Layers,
  Grid2x2,
  Moon,
  Trees,
  Footprints,
  PanelRight,
  Redo2,
  Square,
  Sun,
  Trash,
  Undo2,
  Weight,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { useMemo } from 'react';
import { useStore } from 'zustand';
import { boundsOf, cachedBox } from '@/lib/geometry';
import { formatCm } from '@/lib/kaplaConstants';
import { redo, undo } from '@/store/editorActions';
import { enterSimulation, enterSteps, leaveStage, openPlan } from '@/store/stageActions';
import { useKaplaStore, type ViewMode, type ViewPreset } from '@/store/useKaplaStore';
import { IconButton, Segmented } from './controls';
import { MusicVolume } from './MusicVolume';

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
  const { set, view } = useKaplaStore.getState();
  const projectName = useKaplaStore((s) => s.projectName);
  const planks = useKaplaStore((s) => s.planks);
  const viewMode = useKaplaStore((s) => s.viewMode);
  const theme = useKaplaStore((s) => s.theme);
  const backdrop = useKaplaStore((s) => s.backdrop);
  const walkMode = useKaplaStore((s) => s.walkMode);
  const orthographic = useKaplaStore((s) => s.orthographic);
  const splitView = useKaplaStore((s) => s.splitView);
  const showCenter = useKaplaStore((s) => s.showCenter);
  const panelOpen = useKaplaStore((s) => s.panelOpen);
  const canUndo = useStore(useKaplaStore.temporal, (s) => s.pastStates.length > 0);
  const canRedo = useStore(useKaplaStore.temporal, (s) => s.futureStates.length > 0);
  const bounds = useMemo(() => boundsOf(planks.map(cachedBox)), [planks]);
  const stage = useKaplaStore((s) => s.stage);
  const editing = stage === 'edit';
  const stageButton = (active: boolean) =>
    `flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold whitespace-nowrap disabled:opacity-35 ${active ? 'bg-accent text-accent-ink' : 'bg-raised enabled:hover:bg-accent-soft'}`;
  const ThemeIcon: LucideIcon = theme === 'dark' ? Sun : Moon;

  return (
    <header className="glass absolute inset-x-0 top-0 z-20 flex h-13 items-center gap-1 overflow-x-auto border-x-0 border-t-0 px-3 max-[700px]:pr-0">
      <Link href="/" aria-label="Zur Startseite" className="flex shrink-0 items-center gap-2 pr-1" title="Zur Startseite">
        {/* eslint-disable-next-line @next/next/no-img-element -- statisches SVG, Bildoptimierung bringt nichts */}
        <img src="/icon.svg" alt="" width={26} height={26} />
        <span className="text-[15px] font-bold tracking-tight max-[1180px]:hidden">KaplaStudio</span>
      </Link>
      <input
        type="text"
        aria-label="Projektname"
        value={projectName}
        maxLength={60}
        spellCheck={false}
        onChange={(e) => set({ projectName: e.target.value })}
        onBlur={(e) => !e.target.value.trim() && set({ projectName: 'Mein Bauwerk' })}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === 'Escape') && e.currentTarget.blur()}
        className="h-8 w-40 min-w-20 shrink rounded-lg border border-transparent bg-transparent px-2 font-medium select-text hover:border-line focus:border-accent focus:bg-raised focus:outline-none max-[1280px]:w-28"
      />

      <Divider />
      <IconButton icon={Undo2} label="Rückgängig" shortcut="Strg+Z" onClick={undo} disabled={!canUndo || !editing} />
      <IconButton icon={Redo2} label="Wiederholen" shortcut="Strg+Y" onClick={redo} disabled={!canRedo || !editing} />
      <IconButton
        icon={Trash}
        label="Alles abräumen"
        disabled={planks.length === 0 || !editing}
        onClick={() => set({ clearDialogOpen: true })}
      />

      <div className="flex flex-1 items-center justify-center gap-1">
        <Segmented
          label="Darstellung"
          value={viewMode}
          options={MODES}
          disabled={walkMode}
          onChange={(viewMode) => set({ viewMode })}
        />
        <Divider />
        {VIEWS.map((v) => (
          <button
            key={v.preset}
            type="button"
            disabled={walkMode}
            title={`${v.label} (${v.key})`}
            onClick={() => {
              set({ splitView: false });
              view(v.preset);
            }}
            className="h-8 rounded-lg px-2 text-xs font-semibold hover:bg-raised disabled:opacity-35"
          >
            {v.text}
          </button>
        ))}
        <IconButton icon={Focus} label="Zentrieren" shortcut="F" disabled={walkMode} onClick={() => view('focus')} />
        <IconButton
          icon={Columns2}
          label={splitView ? 'Normale Ansicht' : 'Zwei Ansichten'}
          active={splitView}
          disabled={stage === 'sim' || walkMode}
          onClick={() => set({ splitView: !splitView })}
        />
        <IconButton
          icon={Crosshair}
          label={showCenter ? 'Schwerpunkt ausblenden' : 'Schwerpunkt einblenden'}
          active={showCenter}
          disabled={planks.length === 0 || stage === 'sim'}
          onClick={() => set({ showCenter: !showCenter })}
        />
        <IconButton
          icon={orthographic ? Square : Box}
          label={orthographic ? 'Orthografisch, zu Perspektive wechseln' : 'Perspektive, zu Orthografisch wechseln'}
          shortcut="Num 5"
          active={orthographic}
          disabled={walkMode}
          onClick={() => set({ orthographic: !orthographic })}
        />
      </div>

      <div className="flex shrink-0 items-center gap-2 px-2 text-xs max-[700px]:hidden" aria-live="off">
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
      <button
        type="button"
        disabled={planks.length === 0}
        aria-pressed={stage === 'steps'}
        aria-label="Bauschritte"
        title="Aufbau Schritt für Schritt ansehen"
        className={stageButton(stage === 'steps')}
        onClick={stage === 'steps' ? leaveStage : enterSteps}
      >
        <Layers size={15} aria-hidden /> <span className="max-[1440px]:hidden">Bauschritte</span>
      </button>
      <button
        type="button"
        disabled={planks.length === 0}
        aria-pressed={stage === 'sim'}
        aria-label="Stabilität testen"
        title="Schwerkraft einschalten und sehen, ob das Bauwerk hält"
        className={stageButton(stage === 'sim')}
        onClick={stage === 'sim' ? leaveStage : enterSimulation}
      >
        <Weight size={15} aria-hidden /> <span className="max-[1440px]:hidden">Stabilität testen</span>
      </button>
      <button
        type="button"
        disabled={planks.length === 0}
        aria-label="Bauplan (PDF)"
        title="Anleitung zum Nachbauen als PDF"
        className="flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-accent px-3 text-xs font-bold whitespace-nowrap text-accent-ink disabled:opacity-35"
        onClick={openPlan}
      >
        <FileText size={15} aria-hidden /> <span className="max-[1320px]:hidden">Bauplan (PDF)</span>
      </button>
      <div className="sticky right-0 z-10 ml-auto flex shrink-0 items-center gap-1 bg-(--panel) py-1 pr-3 pl-1 -mr-3">
        <Divider />
        <MusicVolume />
        <IconButton
          icon={Trees}
          label={backdrop === 'world' ? 'Normaler Hintergrund' : '3D-Welt'}
          active={backdrop === 'world'}
          disabled={stage !== 'edit'}
          onClick={() => set({ backdrop: backdrop === 'world' ? 'studio' : 'world', walkMode: false })}
        />
        <IconButton
          icon={Footprints}
          label={walkMode ? 'Zurück zum Bauen' : 'Durch die Welt laufen'}
          shortcut="Esc"
          active={walkMode}
          disabled={stage !== 'edit'}
          onClick={() => {
            if (!walkMode) document.querySelector('canvas')?.requestPointerLock();
            set(
              walkMode
                ? { walkMode: false }
                : {
                    walkMode: true,
                    backdrop: 'world',
                    splitView: false,
                    orthographic: false,
                    viewMode: viewMode === 'blueprint' ? 'wood' : viewMode,
                    carry: null,
                    measure: { a: null, b: null },
                  },
            );
          }}
        />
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
      </div>
    </header>
  );
}
