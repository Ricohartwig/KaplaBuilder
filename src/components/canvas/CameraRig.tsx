'use client';

import { OrbitControls, OrthographicCamera, PerspectiveCamera } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useCallback, useEffect, useLayoutEffect, useRef, type ComponentRef } from 'react';
import {
  MOUSE,
  Spherical,
  Vector3,
  type OrthographicCamera as OrthoCamera,
  type PerspectiveCamera as PerspCamera,
} from 'three';
import { boundsOf, cachedBox, type Bounds } from '@/lib/geometry';
import { HELPER_LAYER } from '@/lib/three/GhostVisual';
import { selectedPlanks } from '@/store/editorActions';
import { useKaplaStore, type ViewPreset } from '@/store/useKaplaStore';

const FOV = 32;
const HALF_TAN = Math.tan((FOV * Math.PI) / 360);
/** Abstand der orthografischen Kamera. Er ändert das Bild nicht, muss aber hinter allen Steinen liegen. */
const ORTHO_DISTANCE = 900;
const DURATION = 0.38;
const TOP_PHI = 0.0005;

/** Kameraunabhängige Beschreibung der Ansicht, damit Perspektive und Orthografie ineinander übergehen. */
interface View {
  target: Vector3;
  theta: number;
  phi: number;
  distance: number;
}

const ISO = { theta: Math.PI / 4, phi: Math.acos(1 / Math.sqrt(3)) };

const PRESETS: Record<'iso' | 'front' | 'side' | 'top', { theta: number; phi: number }> = {
  iso: ISO,
  front: { theta: 0, phi: Math.PI / 2 },
  side: { theta: Math.PI / 2, phi: Math.PI / 2 },
  top: { theta: 0, phi: TOP_PHI },
};

const DEFAULT_VIEW: View = { target: new Vector3(0, 4, 0), theta: ISO.theta - 0.12, phi: 1.05, distance: 66 };

const cloneView = (v: View): View => ({ ...v, target: v.target.clone() });
const spherical = new Spherical();
const offset = new Vector3();

/** Abstand, bei dem die Bounding-Box aus der Blickrichtung gut ins Bild passt. */
function fitDistance(bounds: Bounds, theta: number, phi: number, aspect: number): number {
  const forward = new Vector3().setFromSphericalCoords(1, phi, theta);
  const right = new Vector3(Math.cos(theta), 0, -Math.sin(theta));
  const up = new Vector3().crossVectors(forward, right);
  const half = [0, 1, 2].map((i) => (bounds.max[i]! - bounds.min[i]!) / 2);
  const reach = (v: Vector3) => Math.abs(v.x) * half[0]! + Math.abs(v.y) * half[1]! + Math.abs(v.z) * half[2]!;
  const needed = Math.max(reach(up) / HALF_TAN, reach(right) / (HALF_TAN * aspect * 0.66));
  return Math.min(420, Math.max(34, needed * 1.35 + reach(forward)));
}

export function CameraRig() {
  const orthographic = useKaplaStore((s) => s.orthographic);
  const command = useKaplaStore((s) => s.viewCommand);
  const invalidate = useThree((s) => s.invalidate);
  const height = useThree((s) => s.size.height);
  const aspect = useThree((s) => s.size.width / Math.max(1, s.size.height));

  const perspective = useRef<PerspCamera>(null);
  const ortho = useRef<OrthoCamera>(null);
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null);
  const view = useRef<View>(cloneView(DEFAULT_VIEW));
  const beforeTop = useRef<View | null>(null);
  const flight = useRef<{ from: View; to: View; time: number } | null>(null);

  const apply = useCallback(() => {
    const camera = orthographic ? ortho.current : perspective.current;
    if (!camera) return;
    const { target, theta, phi, distance } = view.current;
    offset.setFromSpherical(spherical.set(orthographic ? ORTHO_DISTANCE : distance, phi, theta));
    camera.position.copy(target).add(offset);
    if (orthographic) {
      camera.zoom = height / (2 * distance * HALF_TAN);
      camera.updateProjectionMatrix();
    }
    camera.lookAt(target);
    camera.updateMatrixWorld();
    if (controls.current) {
      controls.current.target.copy(target);
      controls.current.update();
    }
    invalidate();
  }, [orthographic, height, invalidate]);

  // Nach Projektionswechsel oder Größenänderung denselben Ausschnitt wiederherstellen.
  useLayoutEffect(() => {
    apply();
  }, [apply]);

  const remember = useCallback(() => {
    const c = controls.current;
    const camera = orthographic ? ortho.current : perspective.current;
    if (!c || !camera || flight.current) return;
    spherical.setFromVector3(offset.copy(camera.position).sub(c.target));
    view.current = {
      target: c.target.clone(),
      theta: spherical.theta,
      phi: spherical.phi,
      distance: orthographic ? height / (2 * camera.zoom * HALF_TAN) : spherical.radius,
    };
  }, [orthographic, height]);

  useEffect(() => {
    if (!command) return;
    const destination = (preset: ViewPreset): View => {
      const selected = selectedPlanks();
      const planks = selected.length > 0 && preset === 'focus' ? selected : useKaplaStore.getState().planks;
      const bounds = boundsOf(planks.map(cachedBox));
      const angles = preset === 'focus' || preset === 'toggleTop' ? view.current : PRESETS[preset];
      const { theta, phi } = angles;
      if (!bounds) return { target: DEFAULT_VIEW.target.clone(), theta, phi, distance: DEFAULT_VIEW.distance };
      const target = new Vector3(
        (bounds.min[0] + bounds.max[0]) / 2,
        (bounds.min[1] + bounds.max[1]) / 2,
        (bounds.min[2] + bounds.max[2]) / 2,
      );
      return { target, theta, phi, distance: fitDistance(bounds, theta, phi, aspect) };
    };

    let to: View;
    if (command.preset === 'toggleTop') {
      const isTop = view.current.phi < 0.05;
      if (isTop) to = beforeTop.current ?? destination('iso');
      else {
        beforeTop.current = cloneView(view.current);
        to = { ...cloneView(view.current), ...PRESETS.top };
      }
    } else to = destination(command.preset);

    const from = cloneView(view.current);
    // Kürzester Weg um die Hochachse
    from.theta = to.theta + Math.atan2(Math.sin(from.theta - to.theta), Math.cos(from.theta - to.theta));
    flight.current = { from, to: cloneView(to), time: 0 };
    invalidate();
  }, [command, aspect, invalidate]);

  useFrame((_, dt) => {
    const f = flight.current;
    if (!f) return;
    f.time = Math.min(1, f.time + Math.min(dt, 0.05) / DURATION);
    const k = 1 - (1 - f.time) ** 3;
    view.current = {
      target: f.from.target.clone().lerp(f.to.target, k),
      theta: f.from.theta + (f.to.theta - f.from.theta) * k,
      phi: f.from.phi + (f.to.phi - f.from.phi) * k,
      distance: f.from.distance * (f.to.distance / f.from.distance) ** k,
    };
    apply();
    if (f.time >= 1) flight.current = null;
    else invalidate();
  }, -2);

  return (
    <>
      <PerspectiveCamera
        ref={perspective}
        makeDefault={!orthographic}
        fov={FOV}
        near={1}
        far={2500}
        onUpdate={(c) => c.layers.enable(HELPER_LAYER)}
      />
      <OrthographicCamera
        ref={ortho}
        makeDefault={orthographic}
        near={1}
        far={2500}
        onUpdate={(c) => c.layers.enable(HELPER_LAYER)}
      />
      <OrbitControls
        ref={controls}
        makeDefault
        enableDamping
        dampingFactor={0.12}
        rotateSpeed={0.85}
        minDistance={12}
        maxDistance={420}
        minZoom={0.8}
        maxZoom={90}
        minPolarAngle={TOP_PHI}
        maxPolarAngle={Math.PI / 2}
        mouseButtons={{ LEFT: undefined, MIDDLE: MOUSE.PAN, RIGHT: MOUSE.ROTATE }}
        onStart={() => (flight.current = null)}
        onChange={remember}
      />
    </>
  );
}
