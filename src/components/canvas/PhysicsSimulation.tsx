'use client';

import { useFrame, useThree } from '@react-three/fiber';
import { useCallback, useEffect, useRef } from 'react';
import { Mesh, MeshStandardMaterial, Raycaster, SphereGeometry, Vector2, Vector3 } from 'three';
import { cachedBox, castRay, type Ray } from '@/lib/geometry';
import type { KaplaPlank } from '@/lib/kaplaConstants';
import { BALL_RADIUS, Simulation, TICK, loadRapier } from '@/lib/physics';
import { playKnock, playQuake, playRoll } from '@/lib/soundEffects';
import { stockNotice } from '@/lib/stock';
import { HELPER_LAYER } from '@/lib/three/GhostVisual';
import { WindStreaks } from '@/lib/three/WindStreaks';
import { PlankBatch, writeMatrix, type BatchStyle } from '@/lib/three/PlankBatch';
import { liveSimulation } from '@/store/simulationActions';
import { createId, useKaplaStore } from '@/store/useKaplaStore';

/** So viele Steine, die sich zuerst bewegt haben, werden rot markiert. */
const MARKED = 3;
const DROP_HEIGHT = 12;
/** Mehr gleichzeitige Aufpralle wären nur noch Rauschen. */
const KNOCKS_PER_FRAME = 3;
const seen = new Vector3();

export function PhysicsSimulation({ style, marked }: { style: BatchStyle; marked: BatchStyle }) {
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  const connected = useThree((s) => s.events.connected) as HTMLElement | undefined;
  const invalidate = useThree((s) => s.invalidate);
  const run = useKaplaStore((s) => s.sim.run);
  const running = useKaplaStore((s) => s.sim.running);
  const wind = useKaplaStore((s) => s.sim.wind);
  const strength = useKaplaStore((s) => s.sim.strength);
  const quakes = useKaplaStore((s) => s.sim.quakes);
  const view = useRef<{ simulation: Simulation; draw: () => void; rest: number; streaks: WindStreaks } | null>(null);

  const blow = useCallback(() => {
    const v = view.current;
    if (!v) return;
    const { sim } = useKaplaStore.getState();
    // Der Wind weht immer von links nach rechts durchs Bild.
    const side = new Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
    v.simulation.setWind(sim.wind ? sim.strength : null, side.x, side.z);
    v.streaks.blow(sim.wind ? sim.strength : null, side.x, side.z);
    invalidate();
  }, [camera, invalidate]);
  const resumeWind = useRef(blow);
  useEffect(() => {
    resumeWind.current = blow;
    blow();
  }, [blow, wind, strength]);

  useEffect(() => {
    let active = true;
    let cleanup = () => {};
    void loadRapier().then((rapier) => {
      if (!active) return;
      const { planks, set } = useKaplaStore.getState();
      const simulation = new Simulation(rapier, planks);
      const capacity = planks.length + 256;
      const batch = new PlankBatch(capacity, style);
      const highlight = new PlankBatch(MARKED, marked);
      highlight.traverse((o) => o.layers.set(HELPER_LAYER));
      const streaks = new WindStreaks(planks);
      const ballGeometry = new SphereGeometry(BALL_RADIUS, 40, 28);
      const ballMaterial = new MeshStandardMaterial({ color: '#b8402f', roughness: 0.42 });
      const balls: Mesh[] = [];
      scene.add(batch, highlight, streaks);
      let drawn = -1;
      let changes = -1;
      const draw = () => {
        const { stones, moved } = simulation;
        if (drawn !== stones.length) {
          batch.setPlanks(stones.map((s) => s.plank));
          drawn = stones.length;
        }
        const first = new Set(moved.slice(0, MARKED));
        let k = 0;
        stones.forEach(({ plank }, i) => {
          const box = simulation.box(i);
          if (i < capacity) writeMatrix(batch.matrices.array, i, box, plank.orientation);
          if (first.has(plank.id)) writeMatrix(highlight.matrices.array, k++, box, plank.orientation);
        });
        batch.commitMatrices();
        highlight.commitMatrices();
        highlight.setCount(k);
        while (balls.length < simulation.balls.length) {
          const ball = new Mesh(ballGeometry, ballMaterial);
          ball.castShadow = true;
          balls.push(ball);
          scene.add(ball);
        }
        simulation.balls.forEach((body, i) => {
          balls[i]!.position.copy(body.translation() as Vector3);
          balls[i]!.quaternion.copy(body.rotation() as Mesh['quaternion']);
        });
        const { quaking, resting } = simulation;
        const change = moved.length * 4 + (resting ? 1 : 0) + (quaking ? 2 : 0);
        if (change !== changes) {
          changes = change;
          set({ simStatus: { moved: [...moved], resting, quaking } });
        }
      };
      draw();
      view.current = { simulation, draw, rest: 0, streaks };
      liveSimulation.current = simulation;
      // Nach einem Wechsel der Darstellung weht der Wind in der neuen Simulation weiter.
      resumeWind.current();
      invalidate();
      cleanup = () => {
        view.current = null;
        liveSimulation.current = null;
        scene.remove(batch, highlight, streaks, ...balls);
        streaks.dispose();
        ballGeometry.dispose();
        ballMaterial.dispose();
        batch.dispose();
        highlight.dispose();
        simulation.dispose();
      };
    });
    return () => {
      active = false;
      cleanup();
      invalidate();
    };
  }, [run, style, marked, scene, invalidate]);

  useEffect(() => invalidate(), [running, invalidate]);

  useEffect(() => {
    if (quakes === 0) return;
    view.current?.simulation.startQuake(useKaplaStore.getState().sim.strength);
    playQuake(useKaplaStore.getState().sim.strength);
    invalidate();
  }, [quakes, invalidate]);


  useFrame(({ camera }, delta) => {
    const v = view.current;
    const { sim } = useKaplaStore.getState();
    if (!v || !sim.running) return;
    v.rest = Math.min(v.rest + Math.min(delta, 0.1) * (sim.slow ? 0.25 : 1), TICK * 4);
    while (v.rest >= TICK) {
      v.simulation.step();
      v.rest -= TICK;
    }
    for (const { strength, at } of v.simulation.impacts().slice(0, KNOCKS_PER_FRAME)) {
      playKnock(strength, Math.max(-0.8, Math.min(0.8, seen.set(...at).project(camera).x * 0.7)), sim.slow);
    }
    v.streaks.move(delta * (sim.slow ? 0.25 : 1));
    v.draw();
    if (!v.simulation.resting) invalidate();
  });

  useEffect(() => {
    const element = connected ?? gl.domElement;
    const raycaster = new Raycaster();
    const rayAt = (e: PointerEvent): Ray => {
      const rect = gl.domElement.getBoundingClientRect();
      raycaster.setFromCamera(new Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, 1 - ((e.clientY - rect.top) / rect.height) * 2), camera);
      return { origin: raycaster.ray.origin.toArray(), dir: raycaster.ray.direction.toArray() };
    };
    const resume = () => {
      const s = useKaplaStore.getState();
      if (!s.sim.running) s.set({ sim: { ...s.sim, running: true } });
      invalidate();
    };
    const onDown = (e: PointerEvent) => {
      const v = view.current;
      if (!v || e.button !== 0) return;
      const { sim, held, color } = useKaplaStore.getState();
      const { simulation } = v;
      const ray = rayAt(e);
      const hit = simulation.hit(ray);
      if (sim.tool === 'ball') {
        const t = hit?.distance ?? (ray.dir[1] < -0.01 ? -ray.origin[1] / ray.dir[1] : null);
        if (t === null || t > 600) return;
        simulation.rollBall(ray.origin.map((o, k) => o + ray.dir[k]! * t) as KaplaPlank['position'], camera.position.toArray());
        playRoll();
        resume();
        return;
      }
      if (sim.tool === 'drop') {
        const t = hit?.distance ?? (ray.dir[1] < -0.01 ? -ray.origin[1] / ray.dir[1] : null);
        if (t === null || t > 600) return;
        const base: KaplaPlank = { id: createId(), ...held, color, step: 1, layer: 1, position: [0, 0, 0] };
        const x = ray.origin[0] + ray.dir[0] * t;
        const z = ray.origin[2] + ray.dir[2] * t;
        let y = ray.origin[1] + ray.dir[1] * t + DROP_HEIGHT;
        const boxes = simulation.stones.map((_, i) => simulation.box(i));
        // Unter einem Vorsprung würde der Stein im Bauwerk entstehen, dann fällt er von weiter oben.
        const above = castRay({ origin: [x, 1000, z], dir: [0, -1, 0] }, boxes);
        if (above) y = Math.max(y, 1000 - above.distance + DROP_HEIGHT);
        const dropped = { ...base, position: [x, y - cachedBox(base).min[1], z] as KaplaPlank['position'] };
        const standing = simulation.toPlanks();
        const notice = stockNotice(standing, [...standing, dropped], useKaplaStore.getState().stock);
        if (notice) {
          useKaplaStore.getState().notify(notice, true);
          return;
        }
        simulation.add(dropped);
        resume();
        return;
      }
      if (!hit) return;
      if (sim.tool === 'remove') simulation.remove(hit.index);
      else if (sim.tool === 'push') simulation.push(hit.index, ray, hit.distance);
      else {
        simulation.grab(hit.index, ray, hit.distance);
        element.setPointerCapture(e.pointerId);
      }
      resume();
    };
    const onMove = (e: PointerEvent) => {
      if ((e.buttons & 1) === 0) return;
      view.current?.simulation.drag(rayAt(e));
      invalidate();
    };
    const onUp = () => view.current?.simulation.release();
    element.addEventListener('pointerdown', onDown);
    element.addEventListener('pointermove', onMove);
    element.addEventListener('pointerup', onUp);
    element.addEventListener('pointercancel', onUp);
    return () => {
      element.removeEventListener('pointerdown', onDown);
      element.removeEventListener('pointermove', onMove);
      element.removeEventListener('pointerup', onUp);
      element.removeEventListener('pointercancel', onUp);
    };
  }, [camera, gl, connected, invalidate]);

  return null;
}
