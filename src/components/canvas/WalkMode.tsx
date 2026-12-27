'use client';

import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { DoubleSide, type Group, type PerspectiveCamera } from 'three';
import {
  EYE_HEIGHT,
  FIGURE_RADIUS,
  lookBy,
  spawnBody,
  stepWalk,
  WALK_RADIUS,
  worldSolids,
  type WalkBody,
} from '@/lib/walk';
import { standingPlanks } from '@/store/editorActions';
import { useKaplaStore } from '@/store/useKaplaStore';

const keys = new Set<string>();

declare global {
  interface Window {
    /** Lage der Lauffigur. Nur für die Prüfung im Browser. */
    kaplaWalk?: () => WalkBody;
  }
}

function pressed(...codes: string[]) {
  return codes.some((code) => keys.has(code));
}

/** Ego-Lauf: WASD, Mausblick, Sprung. Die Kamera sitzt auf Augenhöhe. */
export function WalkMode() {
  const walkMode = useKaplaStore((s) => s.walkMode);
  const gl = useThree((s) => s.gl);
  const body = useRef<WalkBody>(spawnBody());
  const jumpQueued = useRef(false);
  const shadow = useRef<Group>(null);

  useEffect(() => {
    if (!walkMode) return;
    body.current = spawnBody();
    jumpQueued.current = false;
    keys.clear();
    window.kaplaWalk = () => body.current;
    const canvas = gl.domElement;

    const down = (e: KeyboardEvent) => {
      keys.add(e.code);
      if (e.code === 'Space' && !e.repeat) jumpQueued.current = true;
    };
    const up = (e: KeyboardEvent) => {
      keys.delete(e.code);
    };
    const blur = () => keys.clear();
    const click = () => {
      if (document.pointerLockElement !== canvas) void canvas.requestPointerLock();
    };
    const move = (e: MouseEvent) => {
      if (document.pointerLockElement !== canvas) return;
      body.current = lookBy(body.current, e.movementX, e.movementY);
    };

    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    canvas.addEventListener('click', click);
    window.addEventListener('mousemove', move);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
      canvas.removeEventListener('click', click);
      window.removeEventListener('mousemove', move);
      keys.clear();
      delete window.kaplaWalk;
      if (document.pointerLockElement === canvas) document.exitPointerLock();
    };
  }, [walkMode, gl]);

  useFrame(({ camera }, dt) => {
    if (!walkMode) return;
    const solids = worldSolids(standingPlanks(useKaplaStore.getState()));
    const jump = jumpQueued.current;
    jumpQueued.current = false;
    body.current = stepWalk(
      body.current,
      {
        forward: (pressed('KeyW', 'ArrowUp') ? 1 : 0) - (pressed('KeyS', 'ArrowDown') ? 1 : 0),
        strafe: (pressed('KeyD', 'ArrowRight') ? 1 : 0) - (pressed('KeyA', 'ArrowLeft') ? 1 : 0),
        jump,
        run: pressed('ShiftLeft', 'ShiftRight'),
      },
      dt,
      solids,
    );
    const pose = body.current;
    camera.position.set(pose.x, pose.y + EYE_HEIGHT, pose.z);
    camera.rotation.order = 'YXZ';
    camera.rotation.y = pose.yaw;
    camera.rotation.x = pose.pitch;
    camera.rotation.z = 0;
    const perspective = camera as PerspectiveCamera;
    if (perspective.isPerspectiveCamera && (perspective.fov !== 68 || perspective.near !== 0.2)) {
      perspective.fov = 68;
      perspective.near = 0.2;
      perspective.updateProjectionMatrix();
    }
    shadow.current?.position.set(pose.x, pose.y + 0.04, pose.z);
  }, 1);

  if (!walkMode) return null;
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.03, 0]}>
        <ringGeometry args={[WALK_RADIUS - 0.7, WALK_RADIUS + 0.7, 96]} />
        <meshBasicMaterial color="#f0d7a2" transparent opacity={0.55} side={DoubleSide} depthWrite={false} />
      </mesh>
      <group ref={shadow} position={[0, 0.04, 72]}>
        <mesh rotation-x={-Math.PI / 2}>
          <circleGeometry args={[FIGURE_RADIUS * 0.9, 20]} />
          <meshBasicMaterial color="#1a120c" transparent opacity={0.28} depthWrite={false} />
        </mesh>
      </group>
    </group>
  );
}
