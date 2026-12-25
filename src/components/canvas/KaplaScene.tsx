'use client';

import { Canvas, useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import { NeutralToneMapping } from 'three';
import type { KaplaPlank } from '@/lib/kaplaConstants';
import type { BatchStyle } from '@/lib/three/PlankBatch';
import { linePixelRatio, lineResolution } from '@/lib/three/plankMaterials';
import { standingPlanks } from '@/store/editorActions';
import { useKaplaStore, type Tool } from '@/store/useKaplaStore';
import { CameraRig } from './CameraRig';
import { GhostPlank } from './GhostPlank';
import { PerformanceProbe, type PerformanceReport } from './PerformanceProbe';
import { PlankInstances } from './PlankMesh';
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

const CURSORS: Record<Tool, string> = { build: 'grabbing', select: 'default', delete: 'pointer', pick: 'crosshair' };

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

function Studio() {
  const planks = useKaplaStore(standingPlanks);
  const light = useKaplaStore((s) => s.light);
  const dark = useKaplaStore((s) => s.theme === 'dark');
  return <StudioLight planks={planks} intensity={light} dark={dark} />;
}

export default function KaplaScene({ onReport }: { onReport?: (report: PerformanceReport) => void }) {
  const viewMode = useKaplaStore((s) => s.viewMode);
  const theme = useKaplaStore((s) => s.theme);
  const floorGrid = useKaplaStore((s) => s.floorGrid);
  const symmetry = useKaplaStore((s) => s.symmetry);
  const tool = useKaplaStore((s) => s.tool);
  const carrying = useKaplaStore((s) => s.carry !== null);
  const look = SCENE[viewMode === 'blueprint' ? 'blueprint' : theme];

  return (
    <div className="size-full" style={{ cursor: carrying ? 'grabbing' : CURSORS[tool] }}>
      <Canvas
        frameloop="demand"
        shadows="percentage"
        dpr={[1, 2]}
        gl={{ preserveDrawingBuffer: true, antialias: true, toneMapping: NeutralToneMapping }}
        style={{ touchAction: 'none' }}
        onContextMenu={(e) => e.preventDefault()}
        // Mittelklick startet unter Windows sonst das automatische Scrollen.
        onMouseDown={(e) => e.button === 1 && e.preventDefault()}
        aria-label="3D-Bauplatz"
      >
        <color attach="background" args={[look.background]} />
        <LineScale />
        <CameraRig />
        <StudioFloor grid={floorGrid} colors={look.floor} symmetry={symmetry} />
        {viewMode !== 'blueprint' && <Studio />}
        <Planks />
        <GhostPlank />
        {onReport && <PerformanceProbe onReport={onReport} />}
      </Canvas>
    </div>
  );
}
