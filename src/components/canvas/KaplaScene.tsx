'use client';

import { Canvas, useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import { NeutralToneMapping } from 'three';
import type { KaplaPlank } from '@/lib/kaplaConstants';
import { findProblems } from '@/lib/stepPlanner';
import type { BatchStyle } from '@/lib/three/PlankBatch';
import { linePixelRatio, lineResolution } from '@/lib/three/plankMaterials';
import { standingPlanks } from '@/store/editorActions';
import { presentedPlanks } from '@/store/stageActions';
import { useKaplaStore, type Tool } from '@/store/useKaplaStore';
import { CameraRig } from './CameraRig';
import { ExplosionGuides } from './ExplosionGuides';
import { GhostPlank } from './GhostPlank';
import { MeasureTape } from './MeasureTape';
import { SelectionWheel } from './SelectionWheel';
import { PerformanceProbe, type PerformanceReport } from './PerformanceProbe';
import { PhysicsSimulation } from './PhysicsSimulation';
import { PlankInstances } from './PlankMesh';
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

function Planks() {
  const planks = useKaplaStore(standingPlanks);
  const viewMode = useKaplaStore((s) => s.viewMode);
  const activeStep = useKaplaStore((s) => s.activeStep);
  const selection = useKaplaStore((s) => s.selection);

  const [active, faded] = useMemo<[KaplaPlank[], KaplaPlank[]]>(() => {
    if (viewMode !== 'xray') return [planks, []];
    return [planks.filter((p) => p.step === activeStep), planks.filter((p) => p.step !== activeStep)];
  }, [planks, viewMode, activeStep]);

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
  const world = useKaplaStore((s) => s.backdrop === 'world');
  return <StudioLight planks={planks} intensity={light} dark={dark} reach={world ? 680 : 30} />;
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
  const floorGrid = useKaplaStore((s) => s.floorGrid);
  const symmetry = useKaplaStore((s) => s.symmetry);
  const tool = useKaplaStore((s) => s.tool);
  const stage = useKaplaStore((s) => s.stage);
  const walkMode = useKaplaStore((s) => s.walkMode);
  const carrying = useKaplaStore((s) => s.carry !== null);
  const world = backdrop === 'world' && viewMode !== 'blueprint' && stage === 'edit';
  const look = SCENE[viewMode === 'blueprint' ? 'blueprint' : theme];
  const floor = world
    ? theme === 'dark'
      ? { line: '#e2d2b4', pool: '#6a543c', poolStrength: 0.35, lineStrength: 0.34 }
      : { line: '#6d5438', pool: '#c4a574', poolStrength: 0.42, lineStrength: 0.46 }
    : look.floor;

  return (
    <div
      className="size-full"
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
        aria-label="3D-Bauplatz"
      >
        <color attach="background" args={[world ? (theme === 'dark' ? '#1a2430' : '#b9d4ea') : look.background]} />
        <LineScale />
        <CameraRig lock={lock} />
        {world && <BuildWorld dark={theme === 'dark'} />}
        {world && walkMode && !lock && <WalkMode />}
        <StudioFloor grid={floorGrid} colors={floor} symmetry={symmetry} />
        {viewMode !== 'blueprint' && <Studio />}
        {stage === 'edit' && (
          <>
            <Planks />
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
