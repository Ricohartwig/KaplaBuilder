'use client';

import { t } from '@/lib/i18n';
import { Canvas, useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import { NeutralToneMapping } from 'three';
import type { KaplaPlank } from '@/lib/kaplaConstants';
import { liveScene } from '@/lib/snapshot';
import { findProblems } from '@/lib/stepPlanner';
import type { BatchStyle } from '@/lib/three/PlankBatch';
import { linePixelRatio, lineResolution } from '@/lib/three/plankMaterials';
import { standingPlanks } from '@/store/editorActions';
import { presentedPlanks } from '@/store/stageActions';
import { useTogether } from '@/store/together';
import { useKaplaStore, type Tool } from '@/store/useKaplaStore';
import { CameraRig } from './CameraRig';
import { ExplosionGuides } from './ExplosionGuides';
import { GhostPlank } from './GhostPlank';
import { MeasureTape } from './MeasureTape';
import { SelectionWheel } from './SelectionWheel';
import { keyboardHand } from '@/lib/keyboardHand';
import { Peers } from './Peers';
import { PerformanceProbe, type PerformanceReport } from './PerformanceProbe';
import { PhysicsSimulation } from './PhysicsSimulation';
import { PlankInstances } from './PlankMesh';
import { plotFor, plotHalf, type WorldId } from '@/lib/worlds';
import { BuildWorld } from './BuildWorld';
import { WalkMode } from './WalkMode';
import { CenterOfMass } from './CenterOfMass';
import { StudioFloor, type FloorColors } from './StudioFloor';
import { StudioLight } from './StudioLight';

const WOOD: BatchStyle = {
  surface: 'wood',
  shadows: true,
  edges: { color: '#5b3719', width: 1, opacity: 0.38 },
};
const BLUEPRINT: BatchStyle = { surface: 'flat', edges: { color: '#0b0d10', width: 1.7 } };
const XRAY_ACTIVE: BatchStyle = {
  surface: 'wood',
  glow: 0.22,
  shadows: true,
  edges: { color: '#4a2a10', width: 1.4 },
};
const XRAY_FADED: BatchStyle = {
  surface: 'wood',
  opacity: 0.16,
  edges: { color: '#5b4a3a', width: 1, opacity: 0.3 },
};
const CURRENT: BatchStyle = { surface: 'none', edges: { color: '#2b1606', width: 2.6 } };
const PROBLEM: BatchStyle = { surface: 'none', edges: { color: '#d3261b', width: 4, depthTest: false } };
/** Wackelige Steine: rot, wo es anfängt, orange, was mitgeht. */
const WOBBLE_CAUSE = '#e23a2b';
const WOBBLE_FOLLOWS = '#f39a2d';
const CAUSES = 3;
const WOBBLE: BatchStyle = { surface: 'none', edges: { color: '#c2271c', width: 2.6 } };
const SELECTED: BatchStyle = { surface: 'none', edges: { color: '#e8761f', width: 3.5 } };
const SELECTED_THROUGH: BatchStyle = {
  surface: 'none',
  edges: { color: '#e8761f', width: 1.5, opacity: 0.45, depthTest: false },
};

const SCENE: Record<'light' | 'dark' | 'blueprint', { background: string; floor: FloorColors }> = {
  light: {
    background: '#e6dccd',
    floor: { line: '#8a6f55', pool: '#fbf6ec', poolStrength: 0.85, lineStrength: 0.5 },
  },
  dark: {
    background: '#1c1815',
    floor: { line: '#c9ab88', pool: '#5a4a3c', poolStrength: 0.75, lineStrength: 0.26 },
  },
  blueprint: {
    background: '#f4f8fc',
    floor: { line: '#3d74ad', pool: '#ffffff', poolStrength: 0.6, lineStrength: 0.6 },
  },
};

const CURSORS: Record<Tool, string> = {
  build: 'grabbing',
  select: 'default',
  delete: 'pointer',
  pick: 'crosshair',
  measure: 'crosshair',
};

/** Licht der Welten, je Tag und Nacht. Die Steine sollen immer gut zu erkennen bleiben. */
const WORLD_LIGHT: Record<WorldId, Record<'light' | 'dark', { sun: string; strength: number; fill: string; around: number }>> = {
  wald: {
    light: { sun: '#fff0c4', strength: 1.55, fill: '#d9efc9', around: 0.5 },
    dark: { sun: '#bfe4ff', strength: 0.75, fill: '#8fd6c0', around: 0.3 },
  },
  inseln: {
    light: { sun: '#ffe9c9', strength: 1.6, fill: '#ffd2cf', around: 0.52 },
    dark: { sun: '#d9d2ff', strength: 0.75, fill: '#ffb0a0', around: 0.3 },
  },
  riff: {
    light: { sun: '#dffff2', strength: 1.15, fill: '#8fe0ea', around: 0.46 },
    dark: { sun: '#9fd4ff', strength: 0.7, fill: '#7f9cff', around: 0.28 },
  },
  burg: {
    light: { sun: '#fff0d2', strength: 1.55, fill: '#dbe6f2', around: 0.5 },
    dark: { sun: '#cdd8ff', strength: 0.72, fill: '#ffb070', around: 0.3 },
  },
  winter: {
    light: { sun: '#ffeedd', strength: 1.4, fill: '#d3e4ff', around: 0.52 },
    dark: { sun: '#cfe4ff', strength: 0.75, fill: '#7fe0c0', around: 0.32 },
  },
  weltraum: {
    light: { sun: '#fff2dc', strength: 1.6, fill: '#c0a8f0', around: 0.42 },
    dark: { sun: '#c4d6ff', strength: 0.8, fill: '#79e6f5', around: 0.3 },
  },
  zimmer: {
    light: { sun: '#fff0d4', strength: 1.35, fill: '#ffe6cc', around: 0.55 },
    dark: { sun: '#ffd9a4', strength: 0.75, fill: '#9fb0ff', around: 0.34 },
  },
};

const lines = (line: string, lineStrength: number): FloorColors => ({ line, pool: '#000000', poolStrength: 0, lineStrength });
const WORLD_FLOOR: Record<WorldId, Record<'light' | 'dark', FloorColors>> = {
  wald: { light: lines('#4f3014', 0.42), dark: lines('#f0d9a8', 0.4) },
  inseln: { light: lines('#6e4a3a', 0.42), dark: lines('#ffe3cf', 0.36) },
  riff: { light: lines('#1f5560', 0.42), dark: lines('#bdeaf5', 0.36) },
  burg: { light: lines('#4b4134', 0.4), dark: lines('#e6dcc6', 0.32) },
  winter: { light: lines('#2f5672', 0.38), dark: lines('#e6f4ff', 0.34) },
  weltraum: { light: lines('#2b3040', 0.42), dark: lines('#9beefa', 0.3) },
  zimmer: { light: lines('#4a3a30', 0.34), dark: lines('#fff0d8', 0.3) },
};

/** Hält die Linienbreite in Pixeln konstant, auch wenn sich Fenster oder Pixeldichte ändern. */
function LineScale() {
  const size = useThree((s) => s.size);
  const dpr = useThree((s) => s.viewport.dpr);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    lineResolution.value.set(size.width * dpr, size.height * dpr);
    linePixelRatio.value = dpr;
    invalidate();
  }, [size, dpr, invalidate]);
  return null;
}

/** Stellt dem Dialog „Bild speichern“ die Szene bereit. */
function SceneHandle() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    liveScene.current = { gl, scene, camera, refresh: () => invalidate() };
    return () => {
      liveScene.current = null;
    };
  }, [gl, scene, camera, invalidate]);
  return null;
}

function Planks() {
  const planks = useKaplaStore(standingPlanks);
  const viewMode = useKaplaStore((s) => s.viewMode);
  const activeStep = useKaplaStore((s) => s.activeStep);
  const selection = useKaplaStore((s) => s.selection);

  const moved = useKaplaStore((s) => (s.imageOpen ? undefined : s.stability?.moved));

  const [shown, wobbly] = useMemo<[KaplaPlank[], KaplaPlank[]]>(() => {
    if (!moved || moved.length === 0) return [planks, []];
    const order = new Map(moved.map((id, i) => [id, i]));
    const colored = planks.map((p) => {
      const at = order.get(p.id);
      return at === undefined ? p : { ...p, color: at < CAUSES ? WOBBLE_CAUSE : WOBBLE_FOLLOWS };
    });
    return [colored, colored.filter((p) => order.has(p.id))];
  }, [planks, moved]);

  // Was ein Mitbauer gerade trägt, bleibt nur als blasser Umriss stehen.
  const peers = useTogether((s) => s.peers);
  const [active, faded] = useMemo<[KaplaPlank[], KaplaPlank[]]>(() => {
    const carried = new Set(peers.flatMap((p) => p.holding));
    if (viewMode !== 'xray' && carried.size === 0) return [shown, []];
    const clear = (p: KaplaPlank) => !carried.has(p.id) && (viewMode !== 'xray' || p.step === activeStep);
    return [shown.filter(clear), shown.filter((p) => !clear(p))];
  }, [shown, viewMode, activeStep, peers]);

  const selected = useMemo(() => {
    const ids = new Set(selection);
    return planks.filter((p) => ids.has(p.id));
  }, [planks, selection]);

  return (
    <>
      <PlankInstances
        planks={active}
        style={viewMode === 'blueprint' ? BLUEPRINT : viewMode === 'xray' ? XRAY_ACTIVE : WOOD}
      />
      {faded.length > 0 && <PlankInstances planks={faded} style={XRAY_FADED} />}
      {wobbly.length > 0 && <PlankInstances planks={wobbly} style={WOBBLE} helper />}
      {selected.length > 0 && (
        <>
          <PlankInstances planks={selected} style={SELECTED} helper />
          <PlankInstances planks={selected} style={SELECTED_THROUGH} helper />
        </>
      )}
    </>
  );
}

/** Bauwerk bis zum gezeigten Schritt, neue Steine kräftig umrandet, Problemsteine rot. */
function StepPlanks() {
  const planks = useKaplaStore(presentedPlanks);
  const all = useKaplaStore((s) => s.planks);
  const viewMode = useKaplaStore((s) => s.viewMode);
  const shownStep = useKaplaStore((s) => s.shownStep);
  const check = useKaplaStore((s) => s.stepCheck);
  const current = useMemo(() => planks.filter((p) => p.step === shownStep), [planks, shownStep]);
  const earlier = useMemo(() => planks.filter((p) => p.step !== shownStep), [planks, shownStep]);
  const issues = useMemo(() => findProblems(all), [all]);
  const marked = useMemo(() => {
    const wobbling = check?.planks === all ? (check.wobbling.get(shownStep) ?? []) : [];
    const ids = new Set([...issues.floating, ...issues.colliding, ...wobbling]);
    return planks.filter((p) => ids.has(p.id));
  }, [planks, all, issues, check, shownStep]);
  const base = viewMode === 'blueprint' ? BLUEPRINT : WOOD;
  return (
    <>
      <PlankInstances planks={earlier} style={viewMode === 'xray' ? XRAY_FADED : base} />
      <PlankInstances planks={current} style={viewMode === 'blueprint' ? BLUEPRINT : XRAY_ACTIVE} />
      <PlankInstances planks={current} style={CURRENT} />
      {marked.length > 0 && <PlankInstances planks={marked} style={PROBLEM} helper />}
      <ExplosionGuides planks={planks} />
    </>
  );
}

function Studio() {
  const planks = useKaplaStore((s) => (s.stage === 'steps' ? presentedPlanks(s) : standingPlanks(s)));
  const light = useKaplaStore((s) => s.light);
  const dark = useKaplaStore((s) => s.theme === 'dark');
  // Bauschritte und Simulation zeigen das Studio, auch wenn eine Welt gewählt ist.
  const inWorld = useKaplaStore((s) => s.backdrop === 'world' && s.stage === 'edit');
  const world = useKaplaStore((s) => s.world);
  return (
    <StudioLight planks={planks} intensity={light} dark={dark} reach={inWorld ? 45 : 30} sky={inWorld ? WORLD_LIGHT[world][dark ? 'dark' : 'light'] : undefined} />
  );
}

export default function KaplaScene({
  onReport,
  lock,
  simulate = true,
}: {
  onReport?: (report: PerformanceReport) => void;
  lock?: 'front' | 'top';
  /** Die zweite Ansicht zeigt nur mit, die Physik läuft einmal. */
  simulate?: boolean;
}) {
  const viewMode = useKaplaStore((s) => s.viewMode);
  const theme = useKaplaStore((s) => s.theme);
  const backdrop = useKaplaStore((s) => s.backdrop);
  const worldId = useKaplaStore((s) => s.world);
  const size = useKaplaStore((s) => plotFor(s.plotSize, s.planks));
  const floorGrid = useKaplaStore((s) => s.floorGrid);
  const symmetry = useKaplaStore((s) => s.symmetry);
  const tool = useKaplaStore((s) => s.tool);
  const stage = useKaplaStore((s) => s.stage);
  const walkMode = useKaplaStore((s) => s.walkMode);
  const carrying = useKaplaStore((s) => s.carry !== null);
  const world = backdrop === 'world' && viewMode !== 'blueprint' && stage === 'edit';
  const look = SCENE[viewMode === 'blueprint' ? 'blueprint' : theme];
  const floor = world ? WORLD_FLOOR[worldId][theme] : look.floor;

  return (
    <div
      className="bauplatz size-full"
      role="application"
      tabIndex={lock === 'top' ? -1 : 0}
      aria-label={t('Bauplatz')}
      aria-describedby="bauplatz-hilfe"
      onFocus={(e) => {
        if (e.target === e.currentTarget && e.currentTarget.matches(':focus-visible') && !walkMode) keyboardHand()?.show();
      }}
      style={{ cursor: walkMode ? 'none' : stage !== 'edit' ? 'default' : carrying ? 'grabbing' : CURSORS[tool] }}
    >
      <Canvas
        frameloop={world ? 'always' : 'demand'}
        shadows="percentage"
        dpr={[1, 2]}
        gl={{ preserveDrawingBuffer: true, antialias: true, toneMapping: NeutralToneMapping }}
        style={{ touchAction: 'none' }}
        onContextMenu={(e) => e.preventDefault()}
        // Mittelklick startet unter Windows sonst das automatische Scrollen.
        onMouseDown={(e) => e.button === 1 && e.preventDefault()}
      >
        <color attach="background" args={[look.background]} />
        <LineScale />
        {simulate && <SceneHandle />}
        <CameraRig lock={lock} />
        {world && <BuildWorld world={worldId} size={size} night={theme === 'dark'} />}
        {world && walkMode && !lock && <WalkMode />}
        <StudioFloor grid={floorGrid} colors={floor} symmetry={symmetry} plot={world ? plotHalf(size) : 0} />
        {viewMode !== 'blueprint' && <Studio />}
        {stage === 'edit' && (
          <>
            <Planks />
            <Peers />
            {!walkMode && <GhostPlank />}
            {!walkMode && <MeasureTape />}
            {!walkMode && <SelectionWheel />}
          </>
        )}
        {stage === 'steps' && <StepPlanks />}
        {stage === 'sim' && simulate && <PhysicsSimulation style={viewMode === 'blueprint' ? BLUEPRINT : WOOD} marked={PROBLEM} />}
        {stage === 'sim' && !simulate && <Planks />}
        <CenterOfMass />
        {onReport && <PerformanceProbe onReport={onReport} />}
      </Canvas>
    </div>
  );
}
