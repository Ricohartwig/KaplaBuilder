'use client';

import { ContactShadows, Environment, Lightformer } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import type { DirectionalLight } from 'three';
import { boundsOf, cachedBox } from '@/lib/geometry';
import type { KaplaPlank, Vec3 } from '@/lib/kaplaConstants';

const SUN: Vec3 = [0.42, 0.78, 0.36];

interface Props {
  planks: readonly KaplaPlank[];
  intensity: number;
  dark: boolean;
  reach?: number;
  /** Farbe und Stärke von Sonne oder Mond in den Welten */
  sky?: { sun: string; strength: number; fill: string; around: number };
}

/**
 * Warmes Studiolicht ohne externe Dateien. Schatten werden nur neu berechnet, wenn sich Steine
 * oder Licht ändern. Beim Drehen der Kamera kosten sie nichts.
 */
export function StudioLight({ planks, intensity, dark, reach = 30, sky }: Props) {
  const invalidate = useThree((s) => s.invalidate);
  const sun = useRef<DirectionalLight>(null);

  const frame = useMemo((): { centre: Vec3; radius: number } => {
    const bounds = boundsOf(planks.map(cachedBox));
    if (!bounds) return { centre: [0, 0, 0], radius: 30 };
    const centre = [0, 1, 2].map((i) => (bounds.min[i]! + bounds.max[i]!) / 2) as Vec3;
    const size =
      Math.hypot(bounds.max[0] - bounds.min[0], bounds.max[1] - bounds.min[1], bounds.max[2] - bounds.min[2]) / 2;
    // In groben Stufen, damit sich die Schattenschärfe nicht bei jedem Stein ändert.
    return { centre, radius: Math.max(reach, Math.ceil((size + 6) / 15) * 15) };
  }, [planks, reach]);

  useLayoutEffect(() => {
    const light = sun.current;
    if (!light) return;
    const { centre, radius } = frame;
    light.position.set(centre[0] + SUN[0] * 260, centre[1] + SUN[1] * 260, centre[2] + SUN[2] * 260);
    light.target.position.set(...centre);
    light.target.updateMatrixWorld();
    const camera = light.shadow.camera;
    camera.left = camera.bottom = -radius;
    camera.right = camera.top = radius;
    camera.near = 260 - radius - 40;
    camera.far = 260 + radius + 120;
    camera.updateProjectionMatrix();
    light.shadow.autoUpdate = false;
    light.shadow.needsUpdate = true;
    invalidate();
  }, [planks, frame, invalidate]);

  return (
    <>
      <directionalLight
        ref={sun}
        castShadow
        color={sky?.sun ?? '#fff3e2'}
        intensity={(sky?.strength ?? 1.75) * intensity}
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.06}
        shadow-radius={5}
      />
      <directionalLight color={sky?.fill ?? '#cfe0ff'} intensity={0.45 * intensity} position={[-60, 40, -50]} />

      <Environment resolution={128} frames={1} environmentIntensity={(sky?.around ?? (dark ? 0.5 : 0.62)) * intensity}>
        <color attach="background" args={['#a39c92']} />
        <Lightformer intensity={3.2} color="#fff3e0" position={[0, 9, 0]} rotation-x={Math.PI / 2} scale={[14, 14, 1]} />
        <Lightformer intensity={1.6} color="#fff0dc" position={[8, 3, 4]} rotation-y={-Math.PI / 2} scale={[10, 5, 1]} />
        <Lightformer intensity={1} color="#dbe7ff" position={[-8, 3, -3]} rotation-y={Math.PI / 2} scale={[10, 5, 1]} />
      </Environment>

      <mesh rotation-x={-Math.PI / 2} position-y={-0.015} receiveShadow renderOrder={-3}>
        <planeGeometry args={[900, 900]} />
        <shadowMaterial color={dark ? '#000000' : '#4a2f18'} opacity={sky ? (dark ? 0.55 : 0.42) : dark ? 0.5 : 0.3} depthWrite={false} />
      </mesh>
      <BakedContactShadows key={dark ? 'dark' : 'light'} planks={planks} dark={dark} />
    </>
  );
}

/** Wird bei jeder Änderung der Steine einmal neu gezeichnet (`frames={1}` zählt ab jedem Rendern neu). */
function BakedContactShadows({ planks, dark }: { planks: readonly KaplaPlank[]; dark: boolean }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => invalidate(), [planks, invalidate]);
  return (
    <ContactShadows
      position-y={-0.01}
      frames={1}
      scale={170}
      far={9}
      blur={1.1}
      resolution={1024}
      opacity={dark ? 0.75 : 0.55}
      color={dark ? '#000000' : '#3b2210'}
      renderOrder={-2}
    />
  );
}
