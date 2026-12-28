'use client';

import {
  Box,
  Camera,
  CircleHelp,
  Columns2,
  Ellipsis,
  Eye,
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
  TriangleAlert,
  Undo2,
  Users,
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
import { Menu, MenuItem, MenuLine } from './Menu';
import { SaveStatus } from './SaveStatus';
import { SoundControls, SoundMenu } from './SoundMenu';
import { togetherAvailable } from '@/lib/together/wire';
import { useTogether } from '@/store/together';
import { TogetherButton } from './Together';
import { WorldPicker } from './WorldPicker';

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

const Divider = ({ className = '' }: { className?: string }) => (
  <span aria-hidden className={`mx-1 h-6 w-px shrink-0 bg-line ${className}`} />
);

interface BarAction {
  icon: LucideIcon;
  label: string;
  shortcut?: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
}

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
  const showWobble = useKaplaStore((s) => s.showWobble);
  const panelOpen = useKaplaStore((s) => s.panelOpen);
  const canUndo = useStore(useKaplaStore.temporal, (s) => s.pastStates.length > 0);
  const canRedo = useStore(useKaplaStore.temporal, (s) => s.futureStates.length > 0);
  const bounds = useMemo(() => boundsOf(planks.map(cachedBox)), [planks]);
  const stage = useKaplaStore((s) => s.stage);
  const editing = stage === 'edit';
  const stageButton = (active: boolean) =>
    `flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold whitespace-nowrap disabled:opacity-35 ${active ? 'bg-accent text-accent-ink' : 'bg-raised enabled:hover:bg-accent-soft'}`;

  const clear: BarAction = {
    icon: Trash,
    label: 'Alles abräumen',
    disabled: planks.length === 0 || !editing,
    onClick: () => set({ clearDialogOpen: true }),
  };
  const showView = (preset: ViewPreset) => {
    set({ splitView: false });
    view(preset);
  };
  const viewActions: BarAction[] = [
    { icon: Focus, label: 'Zentrieren', shortcut: 'F', disabled: walkMode, onClick: () => view('focus') },
    {
      icon: Columns2,
      label: splitView ? 'Normale Ansicht' : 'Zwei Ansichten',
      active: splitView,
      disabled: stage === 'sim' || walkMode,
      onClick: () => set({ splitView: !splitView }),
    },
    {
      icon: Crosshair,
      label: showCenter ? 'Schwerpunkt ausblenden' : 'Schwerpunkt einblenden',
      active: showCenter,
      disabled: planks.length === 0 || stage === 'sim',
      onClick: () => set({ showCenter: !showCenter }),
    },
    {
      icon: TriangleAlert,
      label: showWobble ? 'Wackelige Steine nicht färben' : 'Wackelige Steine färben',
      active: showWobble,
      disabled: !editing,
      onClick: () => set({ showWobble: !showWobble }),
    },
    {
      icon: orthographic ? Square : Box,
      label: orthographic ? 'Orthografisch, zu Perspektive wechseln' : 'Perspektive, zu Orthografisch wechseln',
      shortcut: 'Num 5',
      active: orthographic,
      disabled: walkMode,
      onClick: () => set({ orthographic: !orthographic }),
    },
  ];
  const moreActions: BarAction[] = [
    {
      icon: Footprints,
      label: walkMode ? 'Zurück zum Bauen' : 'Durch die Welt laufen',
      shortcut: walkMode ? 'Esc' : undefined,
      active: walkMode,
      disabled: !editing,
      onClick: () => {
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
      },
    },
    {
      icon: theme === 'dark' ? Sun : Moon,
      label: theme === 'dark' ? 'Helles Studio' : 'Dunkles Studio',
      onClick: () => set({ theme: theme === 'dark' ? 'light' : 'dark' }),
    },
    { icon: Camera, label: 'Bild speichern', disabled: planks.length === 0 || walkMode, onClick: () => set({ imageOpen: true }) },
    { icon: CircleHelp, label: 'Tastenkürzel', shortcut: '?', onClick: () => set({ helpOpen: true }) },
  ];
  const modes = (
    <Segmented label="Darstellung" value={viewMode} options={MODES} disabled={walkMode} onChange={(viewMode) => set({ viewMode })} />
  );

  // Die Leiste scrollt nie. Wird es eng, wandern erst die Ansichten und dann die Extras in ein Menü,
  // damit Bauschritte, Stabilität und Bauplan bei jeder Breite erreichbar bleiben.
  return (
    <header className="glass absolute inset-x-0 top-0 z-20 flex h-13 items-center gap-1 border-x-0 border-t-0 px-3 max-[560px]:gap-0.5 max-[560px]:px-1.5">
      <Link href="/" aria-label="Zur Startseite" className="flex shrink-0 items-center gap-2 pr-1" title="Zur Startseite">
        {/* eslint-disable-next-line @next/next/no-img-element -- statisches SVG, Bildoptimierung bringt nichts */}
        <img src="/icon.svg" alt="" width={26} height={26} />
        <span className="text-[15px] font-bold tracking-tight max-[1599px]:hidden">KaplaStudio</span>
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
        className="h-8 w-40 min-w-0 shrink rounded-lg border border-transparent bg-transparent px-2 font-medium text-ellipsis select-text hover:border-line focus:border-accent focus:bg-raised focus:outline-none max-[1599px]:w-28"
      />
      <SaveStatus />

      <Divider className="max-[767px]:hidden" />
      <IconButton icon={Undo2} label="Rückgängig" shortcut="Strg+Z" onClick={undo} disabled={!canUndo || !editing} />
      <IconButton icon={Redo2} label="Wiederholen" shortcut="Strg+Y" onClick={redo} disabled={!canRedo || !editing} />
      <div className="max-[560px]:hidden">
        <IconButton {...clear} />
      </div>

      <div className="flex flex-1 items-center justify-center gap-1">
        <div className="max-[899px]:hidden">{modes}</div>
        <div className="hidden items-center gap-1 min-[1840px]:flex">
          <Divider />
          {VIEWS.map((v) => (
            <button
              key={v.preset}
              type="button"
              disabled={walkMode}
              title={`${v.label} (${v.key})`}
              onClick={() => showView(v.preset)}
              className="h-8 rounded-lg px-2 text-xs font-semibold hover:bg-raised disabled:opacity-35"
            >
              {v.text}
            </button>
          ))}
          {viewActions.map((action) => (
            <IconButton key={action.label} {...action} />
          ))}
        </div>
        <Menu icon={Eye} label="Ansicht" text="Ansicht" className="min-[1840px]:hidden">
          {(close) => (
            <>
              <div className="pb-1 min-[900px]:hidden">{modes}</div>
              {VIEWS.map((v) => (
                <MenuItem
                  key={v.preset}
                  label={v.label}
                  shortcut={v.key}
                  disabled={walkMode}
                  onClick={() => {
                    showView(v.preset);
                    close();
                  }}
                />
              ))}
              <MenuLine />
              {viewActions.map((action) => (
                <MenuItem key={action.label} {...action} />
              ))}
            </>
          )}
        </Menu>
      </div>

      <div className="flex shrink-0 items-center gap-2 px-2 text-xs max-[700px]:hidden" aria-live="off">
        <Grid2x2 size={15} className="text-accent" aria-hidden />
        <span className="font-bold whitespace-nowrap" data-testid="stein-zaehler">
          {planks.length.toLocaleString('de-DE')} {planks.length === 1 ? 'Stein' : 'Steine'}
        </span>
        {bounds && (
          <span className="whitespace-nowrap text-muted max-[1599px]:hidden" title="Breite × Tiefe × Höhe">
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
        <Layers size={15} aria-hidden /> <span className="max-[1199px]:hidden">Bauschritte</span>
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
        <Weight size={15} aria-hidden /> <span className="max-[1199px]:hidden">Stabilität testen</span>
      </button>
      <button
        type="button"
        disabled={planks.length === 0}
        aria-label="Bauplan (PDF)"
        title="Anleitung zum Nachbauen als PDF"
        className="flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-accent px-3 text-xs font-bold whitespace-nowrap text-accent-ink disabled:opacity-35 max-[560px]:px-2.5"
        onClick={openPlan}
      >
        <FileText size={15} aria-hidden /> <span className="max-[1199px]:hidden">Bauplan (PDF)</span>
      </button>
      <Divider className="max-[767px]:hidden" />
      {togetherAvailable && (
        <div className="max-[560px]:hidden">
          <TogetherButton />
        </div>
      )}
      <Menu icon={Trees} label="Welt und Bauplatz" align="right" wide active={backdrop === 'world'} className="max-[560px]:hidden">
        {() => <WorldPicker />}
      </Menu>
      <div className="hidden items-center gap-1 min-[1420px]:flex">
        <SoundMenu />
        {moreActions.map((action) => (
          <IconButton key={action.label} {...action} />
        ))}
      </div>
      <Menu icon={Ellipsis} label="Mehr" align="right" wide className="min-[1420px]:hidden">
        {(close) => (
          <>
            <div className="min-[561px]:hidden">
              <WorldPicker />
              <MenuLine />
            </div>
            {togetherAvailable && (
              <div className="min-[561px]:hidden">
                <MenuItem
                  icon={Users}
                  label="Zusammen bauen"
                  onClick={() => {
                    useTogether.setState({ dialogOpen: true });
                    close();
                  }}
                />
              </div>
            )}
            {moreActions.map((action) => (
              <MenuItem
                key={action.label}
                {...action}
                onClick={() => {
                  action.onClick();
                  close();
                }}
              />
            ))}
            <div className="min-[561px]:hidden">
              <MenuItem
                {...clear}
                onClick={() => {
                  clear.onClick();
                  close();
                }}
              />
            </div>
            <MenuLine />
            <SoundControls />
          </>
        )}
      </Menu>
      <IconButton
        icon={PanelRight}
        label={panelOpen ? 'Seitenleiste schließen' : 'Seitenleiste öffnen'}
        active={panelOpen}
        onClick={() => set({ panelOpen: !panelOpen })}
      />
    </header>
  );
}
