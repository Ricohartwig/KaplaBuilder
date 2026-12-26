'use client';

import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useState } from 'react';
import { NeutralToneMapping, PerspectiveCamera as PerspCamera, Vector3 } from 'three';
import { PlankInstances } from '@/components/canvas/PlankMesh';
import { StudioFloor } from '@/components/canvas/StudioFloor';
import { StudioLight } from '@/components/canvas/StudioLight';
import type { BatchStyle } from '@/lib/three/PlankBatch';
import { linePixelRatio, lineResolution } from '@/lib/three/plankMaterials';
import { getTemplate } from '@/lib/templates';

const WOOD: BatchStyle = {
  surface: 'wood',
  shadows: true,
  edges: { color: '#5b3719', width: 1, opacity: 0.38 },
};

function LineScale() {
  const size = useThree((s) => s.size);
  const dpr = useThree((s) => s.viewport.dpr);
  useEffect(() => {
    lineResolution.value.set(size.width * dpr, size.height * dpr);
    linePixelRatio.value = dpr;
  }, [size, dpr]);
  return null;
}

const STEP_MS = 110;
const HOLD_MS = 2800;

function CameraDrift() {
  const camera = useThree((s) => s.camera);
  const target = useMemo(() => new Vector3(-18, -4, 0), []);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime * 0.1;
    camera.position.set(-18 + Math.sin(t) * 58, 30, Math.cos(t) * 58);
    camera.lookAt(target);
  });
  return null;
}

function Build({ dark }: { dark: boolean }) {
  const planks = useMemo(() => {
    const template = getTemplate('kleiner-turm');
    return [...(template?.planks ?? [])].sort((a, b) => a.step - b.step || a.layer - b.layer);
  }, []);
  const [shown, setShown] = useState(0);
  const reduced = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches, []);

  useEffect(() => {
    if (reduced) return;
    const started = performance.now() + 300;
    let frame = 0;
    const tick = (now: number) => {
      const elapsed = Math.max(0, now - started);
      const cycle = planks.length * STEP_MS + HOLD_MS;
      const t = elapsed % cycle;
      const count = t >= planks.length * STEP_MS ? planks.length : Math.floor(t / STEP_MS);
      setShown(count);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [planks.length, reduced]);

  const visible = useMemo(() => planks.slice(0, reduced ? planks.length : shown), [planks, reduced, shown]);

  return (
    <>
      <StudioFloor
        grid="kapla"
        colors={
          dark
            ? { line: '#c9ab88', pool: '#5a4a3c', poolStrength: 0.55, lineStrength: 0.22 }
            : { line: '#8a6f55', pool: '#fbf6ec', poolStrength: 0.7, lineStrength: 0.4 }
        }
        symmetry="none"
      />
      <StudioLight planks={visible} intensity={1} dark={dark} />
      {visible.length > 0 && <PlankInstances planks={visible} style={WOOD} />}
      <CameraDrift />
    </>
  );
}

/** Baut hinter der Startkarte den kleinen Turm Stein für Stein auf. */
export function TitleScene({ onOpen }: { onOpen: () => void }) {
  const dark = document.documentElement.dataset.theme === 'dark';

  return (
    <div
      className="start-title"
      role="button"
      tabIndex={0}
      aria-label="Kleinen Turm öffnen"
      onClick={onOpen}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onOpen();
        }
      }}
    >
      <Canvas
        shadows="percentage"
        dpr={[1, 1.5]}
        gl={{ antialias: true, toneMapping: NeutralToneMapping }}
        camera={{ position: [44, 34, 62], fov: 30, near: 1, far: 400 }}
        onCreated={({ camera }) => {
          (camera as PerspCamera).lookAt(-18, -4, 0);
        }}
      >
        <color attach="background" args={[dark ? '#1c1815' : '#e6dccd']} />
        <LineScale />
        <Build dark={dark} />
      </Canvas>
    </div>
  );
}
