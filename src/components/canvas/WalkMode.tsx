'use client';

import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { DoubleSide, type Group, type PerspectiveCamera } from 'three';
import {
  eyeHeight,
  FIGURE_RADIUS,
  lookBy,
  spawnBody,
  MOON_GRAVITY,
  stepWalk,
  worldSolids,
  type WalkBody,
} from '@/lib/walk';
import { groundUnder, playJump, playLanding, playStep } from '@/lib/soundEffects';
import { plotFor, plotRadius, walkRadius } from '@/lib/worlds';
import { standingPlanks } from '@/store/editorActions';
import { showWalk } from '@/store/together';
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

function reducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Ego-Lauf: WASD, Mausblick, Sprung. Die Kamera sitzt auf Augenhöhe. */
export function WalkMode() {
  const walkMode = useKaplaStore((s) => s.walkMode);
  const world = useKaplaStore((s) => s.world);
  const size = useKaplaStore((s) => plotFor(s.plotSize, s.planks));
  const gl = useThree((s) => s.gl);
  const body = useRef<WalkBody>(spawnBody());
  const jumpUntil = useRef(0);
  const shadow = useRef<Group>(null);
  const camY = useRef(spawnBody().y);
  const bob = useRef(0);
  const stride = useRef(0);
  const land = useRef(0);
  const wasGrounded = useRef(true);
  const fallSpeed = useRef(0);

  useEffect(() => {
    if (!walkMode) return;
    body.current = spawnBody(size);
    jumpUntil.current = 0;
    camY.current = body.current.y;
    bob.current = 0;
    stride.current = 0;
    land.current = 0;
    wasGrounded.current = true;
    keys.clear();
    window.kaplaWalk = () => body.current;
    const canvas = gl.domElement;
    if (document.pointerLockElement !== canvas) void canvas.requestPointerLock();

    const down = (e: KeyboardEvent) => {
      keys.add(e.code);
      if (e.code === 'Space' && !e.repeat) jumpUntil.current = performance.now() + 140;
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
      showWalk(null);
      delete window.kaplaWalk;
      if (document.pointerLockElement === canvas) document.exitPointerLock();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- wächst der Platz beim Laufen, bleibt die Figur stehen
  }, [walkMode, gl]);

  useFrame(({ camera }, dt) => {
    if (!walkMode) return;
    const solids = worldSolids(standingPlanks(useKaplaStore.getState()), world, size);
    const jump = performance.now() < jumpUntil.current;
    // Umsehen ohne Maus
    const turn = (pressed('KeyE') ? 1 : 0) - (pressed('KeyQ') ? 1 : 0);
    if (turn !== 0) body.current = lookBy(body.current, turn * 700 * Math.min(dt, 0.05), 0);
    const before = body.current;
    body.current = stepWalk(
      before,
      {
        forward: (pressed('KeyW', 'ArrowUp') ? 1 : 0) - (pressed('KeyS', 'ArrowDown') ? 1 : 0),
        strafe: (pressed('KeyD', 'ArrowRight') ? 1 : 0) - (pressed('KeyA', 'ArrowLeft') ? 1 : 0),
        jump,
        run: pressed('ShiftLeft', 'ShiftRight'),
        crouch: pressed('ControlLeft', 'ControlRight', 'KeyC'),
      },
      dt,
      solids,
      world === 'weltraum' ? MOON_GRAVITY : undefined,
    );
    const pose = body.current;
    if (jump && !pose.grounded) {
      jumpUntil.current = 0;
      playJump();
    }

    const calm = reducedMotion();
    const follow = 1 - Math.exp(-Math.min(dt, 0.05) * (pose.grounded ? 16 : 22));
    camY.current += (pose.y - camY.current) * follow;
    const speed = Math.hypot(pose.vx, pose.vz);
    if (pose.grounded && speed > 2) {
      stride.current += speed * dt;
      bob.current = calm ? 0 : Math.sin(stride.current * 0.55) * Math.min(0.16, speed * 0.004);
      const stepGap = pose.crouch > 0.45 ? 7.5 : pressed('ShiftLeft', 'ShiftRight') ? 5.4 : 6.4;
      if (stride.current > stepGap) {
        stride.current = 0;
        playStep(groundUnder(world, pose.y, Math.hypot(pose.x, pose.z) < plotRadius(size)), pressed('ShiftLeft', 'ShiftRight'));
      }
    } else {
      bob.current *= Math.exp(-Math.min(dt, 0.05) * 10);
    }

    if (!wasGrounded.current && pose.grounded) {
      land.current = Math.min(0.55, Math.abs(fallSpeed.current) * 0.018);
      playLanding(Math.abs(fallSpeed.current));
    }
    land.current *= Math.exp(-Math.min(dt, 0.05) * 9);
    wasGrounded.current = pose.grounded;
    fallSpeed.current = pose.vy;

    camera.position.set(pose.x, camY.current + eyeHeight(pose) + bob.current - land.current, pose.z);
    camera.rotation.order = 'YXZ';
    camera.rotation.y = pose.yaw;
    camera.rotation.x = pose.pitch;
    camera.rotation.z = 0;
    const perspective = camera as PerspectiveCamera;
    if (perspective.isPerspectiveCamera) {
      const want = pressed('ShiftLeft', 'ShiftRight') && speed > 8 ? 74 : 68;
      const nextFov = perspective.fov + (want - perspective.fov) * (1 - Math.exp(-Math.min(dt, 0.05) * 6));
      if (Math.abs(perspective.fov - nextFov) > 0.01 || perspective.near !== 0.2) {
        perspective.fov = nextFov;
        perspective.near = 0.2;
        perspective.updateProjectionMatrix();
      }
    }
    shadow.current?.position.set(pose.x, pose.y + 0.04, pose.z);
    showWalk([pose.x, pose.y, pose.z, pose.yaw]);
  });

  if (!walkMode) return null;
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.03, 0]}>
        <ringGeometry args={[walkRadius(world) - 0.7, walkRadius(world) + 0.7, 96]} />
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
