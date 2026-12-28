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
import { setViewTheta } from '@/lib/viewAxes';
import { selectedPlanks } from '@/store/editorActions';
import { presentedPlanks } from '@/store/stageActions';
import { plotFor, plotHalf } from '@/lib/worlds';
import { useKaplaStore, type ViewPreset } from '@/store/useKaplaStore';

/** Bewegungen gegenüber der jetzigen Ansicht: Drehung und Abstand */
const MOVES: Partial<Record<ViewPreset, { turn: number; zoom: number }>> = {
  turnLeft: { turn: -Math.PI / 4, zoom: 1 },
  turnRight: { turn: Math.PI / 4, zoom: 1 },
  closer: { turn: 0, zoom: 1 / 1.25 },
  farther: { turn: 0, zoom: 1.25 },
};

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

/** Anteil des Bildes, den das Modell füllen darf. Seitlich liegen die Bedienfelder. */
const FILL_X = 0.62;
const FILL_Y = 0.76;

/** Kleinster Abstand, bei dem alle Ecken der Bounding-Box im freien Bildbereich liegen. */
function fitDistance(bounds: Bounds, theta: number, phi: number, aspect: number, orthographic: boolean): number {
  const back = new Vector3().setFromSphericalCoords(1, phi, theta);
  const right = new Vector3(Math.cos(theta), 0, -Math.sin(theta));
  const up = new Vector3().crossVectors(back, right);
  const corner = new Vector3();
  let distance = 34;
  for (let i = 0; i < 8; i++) {
    corner.set(
      ((bounds.max[0] - bounds.min[0]) / 2) * (i & 1 ? 1 : -1),
      ((bounds.max[1] - bounds.min[1]) / 2) * (i & 2 ? 1 : -1),
      ((bounds.max[2] - bounds.min[2]) / 2) * (i & 4 ? 1 : -1),
    );
    const across = Math.abs(corner.dot(right)) / (HALF_TAN * aspect * FILL_X);
    const along = Math.abs(corner.dot(up)) / (HALF_TAN * FILL_Y);
    distance = Math.max(distance, Math.max(across, along) + (orthographic ? 0 : corner.dot(back)));
  }
  return Math.min(980, distance);
}

export function CameraRig({ lock }: { lock?: 'front' | 'top' }) {
  const storedOrtho = useKaplaStore((s) => s.orthographic);
  const orthographic = lock ? true : storedOrtho;
  const world = useKaplaStore((s) => s.backdrop === 'world' && s.stage === 'edit' && s.viewMode !== 'blueprint');
  const plot = useKaplaStore((s) => s.plotSize);
  const walkMode = useKaplaStore((s) => s.walkMode && !lock);
  const command = useKaplaStore((s) => s.viewCommand);
  const invalidate = useThree((s) => s.invalidate);
  const height = useThree((s) => s.size.height);
  const aspect = useThree((s) => s.size.width / Math.max(1, s.size.height));

  const perspective = useRef<PerspCamera>(null);
  const ortho = useRef<OrthoCamera>(null);
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null);
  const view = useRef<View>(
    lock
      ? { target: new Vector3(0, 4, 0), ...PRESETS[lock], distance: 66 }
      : cloneView(DEFAULT_VIEW),
  );
  const beforeTop = useRef<View | null>(null);
  const flight = useRef<{ from: View; to: View; time: number } | null>(null);
  const handled = useRef<typeof command>(null);

  const apply = useCallback(() => {
    if (walkMode) return;
    const camera = orthographic ? ortho.current : perspective.current;
    if (!camera) return;
    if (!orthographic && perspective.current) {
      perspective.current.fov = FOV;
      perspective.current.near = 1;
      perspective.current.updateProjectionMatrix();
    }
    const { target, theta, phi, distance } = view.current;
    offset.setFromSpherical(spherical.set(orthographic ? ORTHO_DISTANCE : distance, phi, theta));
    camera.position.copy(target).add(offset);
    if (orthographic) {
      camera.zoom = height / (2 * distance * HALF_TAN);
      camera.updateProjectionMatrix();
    }
    camera.lookAt(target);
    camera.updateMatrixWorld();
    if (!lock || lock === 'front') setViewTheta(theta);
    if (controls.current) {
      controls.current.target.copy(target);
      controls.current.update();
    }
    invalidate();
  }, [orthographic, height, invalidate, lock, walkMode]);

  // Nach Projektionswechsel oder Größenänderung denselben Ausschnitt wiederherstellen.
  useLayoutEffect(() => {
    apply();
  }, [apply]);

  const framedLock = useRef(false);
  useEffect(() => {
    if (!lock || framedLock.current) return;
    framedLock.current = true;
    const planks = presentedPlanks(useKaplaStore.getState());
    const bounds = boundsOf(planks.map(cachedBox));
    const angles = PRESETS[lock];
    if (!bounds) {
      view.current = { target: new Vector3(0, 4, 0), ...angles, distance: 66 };
    } else {
      view.current = {
        target: new Vector3(
          (bounds.min[0] + bounds.max[0]) / 2,
          (bounds.min[1] + bounds.max[1]) / 2,
          (bounds.min[2] + bounds.max[2]) / 2,
        ),
        ...angles,
        distance: fitDistance(bounds, angles.theta, angles.phi, aspect, true),
      };
    }
    apply();
  }, [lock, aspect, apply]);

  // Beim Betreten einer Welt und nach dem Wechsel der Bauplatzgröße den ganzen Platz mit Umgebung zeigen.
  const framedWorld = useRef<string | null>(null);
  useEffect(() => {
    if (!world || lock) {
      framedWorld.current = null;
      return;
    }
    if (framedWorld.current === plot) return;
    framedWorld.current = plot;
    const { planks } = useKaplaStore.getState();
    const bounds = boundsOf(planks.map(cachedBox));
    const angles = { theta: ISO.theta - 0.2, phi: 1.36 };
    const wide = 96 + plotHalf(plotFor(plot, planks)) * 1.2;
    view.current = {
      target: new Vector3(0, Math.max(14, (bounds?.max[1] ?? 0) * 0.5), 0),
      ...angles,
      distance: bounds ? Math.max(wide, fitDistance(bounds, angles.theta, angles.phi, aspect, orthographic)) : wide,
    };
    apply();
    // Die Steuerung setzt beim Einhängen ihr Ziel auf die Mitte zurück. Ein kurzer Nachlauf stellt es richtig.
    flight.current = { from: cloneView(view.current), to: cloneView(view.current), time: 0.8 };
    invalidate();
  }, [world, plot, lock, aspect, orthographic, apply, invalidate]);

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
    if (!lock || lock === 'front') setViewTheta(spherical.theta);
  }, [orthographic, height, lock]);

  useEffect(() => {
    // Fenstergröße und Projektion lösen den Effekt ebenfalls aus, der Befehl gilt aber nur einmal.
    if (lock && command?.preset !== 'focus') return;
    if (!command || handled.current === command) return;
    handled.current = command;
    const destination = (preset: ViewPreset): View => {
      const selected = selectedPlanks();
      const planks = selected.length > 0 && preset === 'focus' ? selected : presentedPlanks(useKaplaStore.getState());
      const bounds = boundsOf(planks.map(cachedBox));
      const angles = lock ? PRESETS[lock] : preset in PRESETS ? PRESETS[preset as keyof typeof PRESETS] : view.current;
      const { theta, phi } = angles;
      if (!bounds) return { target: DEFAULT_VIEW.target.clone(), theta, phi, distance: DEFAULT_VIEW.distance };
      const target = new Vector3(
        (bounds.min[0] + bounds.max[0]) / 2,
        (bounds.min[1] + bounds.max[1]) / 2,
        (bounds.min[2] + bounds.max[2]) / 2,
      );
      return { target, theta, phi, distance: fitDistance(bounds, theta, phi, aspect, orthographic) };
    };

    let to: View;
    const move = MOVES[command.preset];
    if (move) {
      // Schnell nacheinander gedrückt, zählt jeder Druck.
      to = cloneView(flight.current?.to ?? view.current);
      to.theta += move.turn;
      to.distance = Math.min(980, Math.max(14, to.distance * move.zoom));
    } else if (command.preset === 'toggleTop') {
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
  }, [command, aspect, orthographic, invalidate, lock]);

  useFrame((_, dt) => {
    const f = flight.current;
    if (!f) return;
    // Wer Bewegung reduziert, springt gleich ans Ziel.
    f.time = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : Math.min(1, f.time + Math.min(dt, 0.05) / DURATION);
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
        far={22000}
        onUpdate={(c) => c.layers.enable(HELPER_LAYER)}
      />
      <OrthographicCamera
        ref={ortho}
        makeDefault={orthographic}
        near={1}
        far={22000}
        onUpdate={(c) => c.layers.enable(HELPER_LAYER)}
      />
      <OrbitControls
        ref={controls}
        makeDefault={!walkMode}
        enabled={!walkMode}
        enableDamping
        dampingFactor={0.12}
        rotateSpeed={0.85}
        minDistance={12}
        maxDistance={1180}
        minZoom={0.8}
        maxZoom={90}
        minPolarAngle={TOP_PHI}
        maxPolarAngle={Math.PI / 2}
        enableRotate={!lock}
        mouseButtons={{ LEFT: undefined, MIDDLE: MOUSE.PAN, RIGHT: lock ? MOUSE.PAN : MOUSE.ROTATE }}
        onStart={() => (flight.current = null)}
        onChange={remember}
      />
    </>
  );
}
