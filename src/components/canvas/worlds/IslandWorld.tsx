'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import {
  BoxGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  LatheGeometry,
  Object3D,
  PlaneGeometry,
  RingGeometry,
  ShaderMaterial,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  type BufferGeometry,
} from 'three';
import { noise2, placing, Sculpture, terrain } from '@/lib/three/sculpt';
import { ISLAND_WALK, layoutOf, plotRadius, random, type Layout, type PlotSize, type Spot } from '@/lib/worlds';
import { clock, Form, GroundShade, Motes, Sky, Swarm, useForm, WorldTone, type SkyLook } from './parts';

const SKY: Record<'day' | 'night', SkyLook> = {
  day: { top: '#4f9bdc', middle: '#ffe3c6', bottom: '#f6cdbb', orb: { color: '#fff1cf', size: 0.0022, halo: 0.36, at: [0.42, 0.3, 0.36] } },
  night: { top: '#0f1536', middle: '#8a5a86', bottom: '#3a2f5c', orb: { color: '#fdf1d8', size: 0.0024, halo: 0.22, at: [-0.55, 0.42, -0.55] }, stars: 1.2 },
};

const TMP = new Color();
/** Unregelmäßiger Umriss der Insel */
const coast = (angle: number) => ISLAND_WALK + 26 + 13 * Math.sin(angle * 3 + 0.6) + 8 * Math.sin(angle * 7 + 2) + 5 * Math.sin(angle * 13);

function meadow(inner: number): BufferGeometry {
  return terrain(
    1,
    40,
    144,
    (x, z, r) => (r > 0.985 ? -5 : -0.3),
    (x, z, r, out) => {
      const a = Math.atan2(z, x);
      const far = r * coast(a);
      const n = noise2(Math.cos(a) * far * 0.024, Math.sin(a) * far * 0.024);
      out.set('#6fa556').lerp(TMP.set('#9cbf68'), Math.max(0, Math.min(1, 0.5 + n * 0.6)));
      const path = Math.max(0, 1 - Math.abs(far - inner - 9) / 11);
      out.lerp(TMP.set('#d9c49a'), path * 0.85);
      if (r > 0.95) out.lerp(TMP.set('#6a9a4c'), (r - 0.95) * 18);
    },
  );
}

/** Zieht die runde Wiese auf den Umriss der Insel. */
function shaped(geometry: BufferGeometry): BufferGeometry {
  const p = geometry.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const k = coast(Math.atan2(p.getZ(i), p.getX(i)));
    p.setXYZ(i, p.getX(i) * k, p.getY(i), p.getZ(i) * k);
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** Felsiger Unterbau: läuft nach unten in Zacken aus. `size` ist der Halbmesser oben. */
function underside(s: Sculpture, size: number, base: ReturnType<typeof placing>, seed: number, outline?: (a: number) => number) {
  const rand = random(seed);
  const layers = [
    [1, 0],
    [0.97, -0.07],
    [0.8, -0.2],
    [0.62, -0.38],
    [0.36, -0.62],
    [0.12, -0.92],
    [0, -1.05],
  ] as const;
  const profile = [...layers].reverse().map(([r, y]) => new Vector2(r * size, y * size * 0.95));
  const body = new LatheGeometry(profile, outline ? 72 : 14);
  if (outline) {
    const p = body.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const k = outline(Math.atan2(p.getZ(i), p.getX(i))) / size;
      p.setX(i, p.getX(i) * k);
      p.setZ(i, p.getZ(i) * k);
    }
  }
  s.add(body, { at: [0, -2, 0] }, { color: '#7d6076', top: '#c79f86', rough: 0.1, seed, vary: 0.12 }, base);
  for (let i = 0; i < 9; i++) {
    const a = rand() * 6.28;
    const r = size * (0.25 + rand() * 0.5);
    const h = size * (0.25 + rand() * 0.3);
    s.add(new ConeGeometry(size * (0.09 + rand() * 0.08), h, 6), { at: [Math.cos(a) * r, -size * (0.62 - (r / size) * 0.5) - h * 0.32, Math.sin(a) * r], turn: [Math.PI, 0, 0] }, { color: '#b58f80', top: '#7b5f74', rough: 0.2, seed: seed + i, vary: 0.12 }, base);
  }
}

function blossomTree(s: Sculpture, base: ReturnType<typeof placing>, seed: number, tint: number) {
  const rand = random(seed);
  const [low, high] = ([['#e0799b', '#ffd0dc'], ['#ec9aa6', '#ffe4e0'], ['#c98bd0', '#f3d4f4']] as const)[Math.floor(tint * 3)]!;
  s.add(new CylinderGeometry(1.4, 2.8, 22, 7, 3).translate(0, 11, 0), { turn: [0.08, 0, -0.1] }, { color: '#5d4338', top: '#80604c', rough: 0.1, seed }, base);
  for (const [turn, lean] of [[0.4, 0.6], [2.5, 0.55], [4.4, 0.7]] as const) {
    s.add(new CylinderGeometry(0.6, 1.2, 15, 5).translate(0, 7.5, 0), { at: [2, 18, 1], turn: [Math.sin(turn) * lean, 0, -Math.cos(turn) * lean] }, { color: '#70513f' }, base);
  }
  for (let k = 0; k < 7; k++) {
    const a = k * 0.9;
    const r = k === 6 ? 0 : 10 + rand() * 4;
    s.add(new IcosahedronGeometry(k === 6 ? 12 : 7.5 + rand() * 4, 1), { at: [2 + Math.cos(a) * r, 31 + (k === 6 ? 8 : rand() * 6), Math.sin(a) * r], scale: [1, 0.76, 1] }, { color: low, top: high, rough: 0.2, seed: seed + k, vary: 0.06 }, base);
  }
}

function cypress(s: Sculpture, base: ReturnType<typeof placing>, seed: number) {
  s.add(new CylinderGeometry(1, 1.4, 6, 6).translate(0, 3, 0), {}, { color: '#6d4f3c' }, base);
  const body = new LatheGeometry([[0, 0], [4.2, 3], [5, 11], [4.1, 24], [2.2, 36], [0, 44]].map(([x, y]) => new Vector2(x!, y!)), 9);
  s.add(body, { at: [0, 4, 0] }, { color: '#2f6f56', top: '#74b272', rough: 0.09, seed, vary: 0.09 }, base);
}

function plants(layout: Layout<'inseln'>): BufferGeometry {
  const s = new Sculpture();
  layout.trees.forEach((t, i) => blossomTree(s, placing({ at: [t.x, -0.4, t.z], turn: [0, t.turn, 0], scale: t.scale }), 400 + i * 11, t.tint));
  layout.cypresses.forEach((t, i) => cypress(s, placing({ at: [t.x, -0.4, t.z], turn: [0, t.turn, 0], scale: t.scale }), i));
  layout.rocks.forEach((r, i) => {
    s.add(new IcosahedronGeometry(4, 1), { at: [r.x, r.scale * 0.6, r.z], turn: [0, r.turn, 0], scale: [r.scale * 1.15, r.scale * 0.8, r.scale] }, { color: '#a58579', top: '#e0c3ab', rough: 0.3, seed: i });
  });
  return s.build();
}

/** Runder Platz aus hellen Steinplatten mit einem Stern in der Mitte. */
function plaza(inner: number): BufferGeometry {
  const s = new Sculpture();
  const rings = Math.max(5, Math.round((inner - 20) / 15));
  const step = (inner - 20) / rings;
  s.add(new RingGeometry(0, 20, 48).rotateX(-Math.PI / 2), {}, { color: '#c9bba6', vary: 0 });
  for (let i = 0; i < 16; i++) {
    const long = i % 2 === 0;
    const a = (i / 16) * Math.PI * 2;
    s.add(new ConeGeometry(long ? 3.4 : 2.4, long ? 17 : 11, 2).rotateX(-Math.PI / 2).scale(1, 0.001, 1).translate(0, 0.02 + i * 0.001, long ? -8.5 : -5.5), { turn: [0, a, 0] }, { color: long ? '#c0785a' : '#6f8fa8', vary: 0 });
  }
  const rand = random(17);
  for (let k = 0; k < rings; k++) {
    const r0 = 20 + k * step;
    const r1 = r0 + step;
    const count = Math.round((Math.PI * 2 * (r0 + step / 2)) / 21);
    for (let i = 0; i < count; i++) {
      const from = ((i + (k % 2) * 0.5) / count) * Math.PI * 2;
      const gap = 0.5;
      const mid = (r0 + r1) / 2;
      const tone = ['#b9aa97', '#c6b8a5', '#ab9c8a', '#beb09d'][Math.floor(rand() * 4)]!;
      s.add(new RingGeometry(r0 + gap, r1 - gap, 4, 1, from + gap / mid, (Math.PI * 2) / count - (gap * 2) / mid).rotateX(-Math.PI / 2), { at: [0, 0.012, 0] }, { color: k === rings - 1 ? '#a27a66' : tone, vary: 0.02, seed: i });
    }
  }
  s.add(new RingGeometry(0, inner, 96).rotateX(-Math.PI / 2), { at: [0, -0.012, 0] }, { color: '#8c7b69', vary: 0 });
  return s.build();
}

function buildings(layout: Layout<'inseln'>): { stone: BufferGeometry; glow: BufferGeometry } {
  const s = new Sculpture();
  const glow = new Sculpture();
  // Windmühle
  const mill = placing({ at: [layout.windmill.x, -0.4, layout.windmill.z], turn: [0, layout.windmill.turn, 0] });
  s.add(new CylinderGeometry(17, 18.5, 4, 12).translate(0, 2, 0), {}, { color: '#a98a78', top: '#cfb59c', rough: 0.03 }, mill);
  s.add(new CylinderGeometry(9.4, 14.6, 50, 12, 5).translate(0, 29, 0), {}, { color: '#ead9bd', top: '#fff6e4', rough: 0.025, vary: 0.05 }, mill);
  s.add(new CylinderGeometry(10.8, 10.8, 2.4, 12), { at: [0, 54.5, 0] }, { color: '#8a5c40' }, mill);
  s.add(new ConeGeometry(13, 17, 12), { at: [0, 64, 0] }, { color: '#a8482f', top: '#de7a4c', rough: 0.03, vary: 0.08 }, mill);
  s.add(new BoxGeometry(6.4, 11, 1.4), { at: [0, 9, 14.6] }, { color: '#7a4b30', top: '#9c6440' }, mill);
  s.add(new CylinderGeometry(3.2, 3.2, 1.4, 14, 1, false, 0, Math.PI).rotateX(-Math.PI / 2).rotateZ(-Math.PI / 2), { at: [0, 14.5, 14.6] }, { color: '#9c6440' }, mill);
  s.add(new CylinderGeometry(1.4, 1.4, 10, 8).rotateX(Math.PI / 2), { at: [0, 52, 12] }, { color: '#6b452e' }, mill);
  for (const y of [25, 38]) {
    glow.add(new CylinderGeometry(2.2, 2.2, 1, 12).rotateX(Math.PI / 2), { at: [0, y, y === 25 ? 12.6 : 11.3], turn: [-0.1, 0, 0] }, { color: '#ffd98a', vary: 0 }, mill);
    s.add(new TorusGeometry(2.4, 0.5, 6, 14), { at: [0, y, y === 25 ? 13 : 11.7], turn: [-0.1, 0, 0] }, { color: '#8a5c40' }, mill);
  }
  // Steinbogen
  const gate = placing({ at: [layout.arch.x, -0.4, layout.arch.z], turn: [0, layout.arch.turn, 0] });
  for (const side of [-1, 1]) {
    for (let k = 0; k < 5; k++) {
      s.add(new BoxGeometry(8 + (k === 0 ? 2.4 : 0), 6.4, 8 + (k === 0 ? 2.4 : 0), 2, 2, 2), { at: [side * 15, 3.2 + k * 6.3, 0], turn: [0, (k % 2) * 0.05, 0] }, { color: '#b8a08c', top: '#ded0b8', rough: 0.05, seed: k + side * 5, vary: 0.08 }, gate);
    }
  }
  for (let k = 0; k <= 8; k++) {
    const a = (k / 8) * Math.PI;
    s.add(new BoxGeometry(7.4, 6.4, 8, 2, 2, 2), { at: [Math.cos(a) * 15, 32 + Math.sin(a) * 15, 0], turn: [0, 0, a] }, { color: '#bba48f', top: '#e2d5be', rough: 0.05, seed: k, vary: 0.08 }, gate);
  }
  for (let k = 0; k < 6; k++) s.add(new IcosahedronGeometry(3.4, 1), { at: [-15 + k * 6, 40 + Math.sin(((k + 0.4) / 6) * Math.PI) * 11, 3.4], scale: [1.2, 0.7, 0.8] }, { color: '#4f8f4c', top: '#8cc46a', rough: 0.3, seed: k }, gate);
  // Laternen rund um den Platz
  layout.lanterns.forEach((l, i) => {
    const post = placing({ at: [l.x, -0.4, l.z], turn: [0, l.turn, 0] });
    s.add(new CylinderGeometry(0.5, 0.8, 15, 6).translate(0, 7.5, 0), {}, { color: '#5b4b4a', top: '#7a6660' }, post);
    s.add(new ConeGeometry(2.5, 2, 6), { at: [0, 19.6, 0] }, { color: '#a8482f', top: '#de7a4c' }, post);
    glow.add(new SphereGeometry(1.7, 10, 8), { at: [0, 17, 0] }, { color: i % 2 ? '#ffcf7a' : '#ffe2a3', vary: 0 }, post);
  });
  // Quelle, aus der der Bach zur Kante läuft
  const spring = layout.spring;
  for (let k = 0; k < 18; k++) {
    const a = (k / 18) * Math.PI * 2;
    s.add(new DodecahedronGeometry(3.2, 0), { at: [spring.x + Math.cos(a) * 19, 0.6, spring.z + Math.sin(a) * 19], turn: [k, k * 2, 0], scale: [1, 0.75, 1] }, { color: '#a58579', top: '#dcc3ad', rough: 0.2, seed: k });
  }
  return { stone: s.build(), glow: glow.build() };
}

function neighbours(layout: Layout<'inseln'>): BufferGeometry {
  const s = new Sculpture();
  layout.far.forEach((spot, i) => {
    const rand = random(900 + i);
    const base = placing({ at: [spot.x, spot.y, spot.z], turn: [0, spot.turn, 0], scale: spot.scale });
    const size = 86;
    s.add(new CylinderGeometry(size, size * 0.985, 7, 14), { at: [0, -1.5, 0] }, { color: '#6fa552', top: '#a9d470', rough: 0.05, seed: i, vary: 0.05 }, base);
    underside(s, size, base, 60 + i);
    for (let k = 0; k < 6; k++) {
      const a = rand() * 6.28;
      const r = rand() * size * 0.72;
      const place = placing({ at: [Math.cos(a) * r, 1.5, Math.sin(a) * r], scale: 1 + rand() * 0.9 }, base);
      if (rand() > 0.45) blossomTree(s, place, i * 31 + k, rand());
      else cypress(s, place, i * 31 + k);
    }
    if (i % 4 === 1) {
      const tower = placing({ at: [18, 1, -10] }, base);
      s.add(new CylinderGeometry(11, 13, 60, 10, 3).translate(0, 30, 0), {}, { color: '#e2cfb4', top: '#fff3dd', rough: 0.03 }, tower);
      s.add(new ConeGeometry(16, 30, 10), { at: [0, 75, 0] }, { color: '#4b6d9c', top: '#86a9d0', rough: 0.03 }, tower);
    }
  });
  return s.build();
}

function sails(): BufferGeometry {
  const s = new Sculpture();
  for (let k = 0; k < 4; k++) {
    const wing = placing({ turn: [0, 0, (k * Math.PI) / 2] });
    s.add(new BoxGeometry(1, 34, 0.8), { at: [0, 17, 0] }, { color: '#6b452e' }, wing);
    s.add(new BoxGeometry(7.4, 25, 0.35), { at: [3.6, 20.5, 0.2] }, { color: '#f3e4c8', top: '#fffaf0', vary: 0.02 }, wing);
    for (let r = 0; r < 5; r++) s.add(new BoxGeometry(8, 0.5, 0.7), { at: [3.6, 9.5 + r * 5.6, 0.3] }, { color: '#8a5c40' }, wing);
  }
  s.add(new SphereGeometry(2, 10, 8), {}, { color: '#8a5c40', top: '#b07850' });
  return s.build();
}

function Sails({ spot }: { spot: Spot }) {
  const form = useForm(sails);
  const wheel = useRef<Group>(null);
  useFrame(() => {
    if (wheel.current) wheel.current.rotation.z = clock.value * 0.38;
  });
  return (
    <group position={[spot.x, 51.6, spot.z]} rotation-y={spot.turn}>
      <group ref={wheel} position-z={17}>
        <Form geometry={form} />
      </group>
    </group>
  );
}

function balloon(colors: [string, string, string]): BufferGeometry {
  const s = new Sculpture();
  const profile = [[2.4, -21], [7, -14], [14, -3], [17, 7], [15, 16], [8.4, 22.6], [0, 24.6]].map(([x, y]) => new Vector2(x!, y!));
  for (let k = 0; k < 12; k++) {
    s.add(new LatheGeometry(profile, 2, (k / 12) * Math.PI * 2, Math.PI / 6), {}, { color: colors[k % 3]!, vary: 0.02 });
  }
  s.add(new CylinderGeometry(3, 2.5, 4.4, 8), { at: [0, -30, 0] }, { color: '#7d5535', top: '#a8774c' });
  for (let k = 0; k < 4; k++) s.add(new CylinderGeometry(0.14, 0.14, 8.6, 4), { at: [Math.cos(k * 1.571) * 2.6, -24.4, Math.sin(k * 1.571) * 2.6] }, { color: '#5e4634' });
  return s.build();
}

const BALLOONS: { colors: [string, string, string]; r: number; y: number; phase: number; scale: number }[] = [
  { colors: ['#d8543a', '#f7ead0', '#e9a13a'], r: 430, y: 96, phase: 3.7, scale: 1.25 },
  { colors: ['#3f7fae', '#f7ead0', '#7cc0c8'], r: 620, y: 170, phase: 4.6, scale: 1.4 },
  { colors: ['#8a5aa5', '#f7dfe6', '#e58bb0'], r: 520, y: 130, phase: 1.2, scale: 1.2 },
  { colors: ['#4d9464', '#f7ead0', '#d8c04a'], r: 760, y: 60, phase: 5.6, scale: 1.5 },
];

function Balloon({ look, night }: { look: (typeof BALLOONS)[number]; night: boolean }) {
  const form = useForm(() => balloon(look.colors), look);
  const group = useRef<Group>(null);
  useFrame(() => {
    const t = clock.value * 0.012 + look.phase;
    group.current?.position.set(Math.cos(t) * look.r, look.y + Math.sin(clock.value * 0.25 + look.phase) * 7, Math.sin(t) * look.r);
  });
  return (
    <group ref={group} scale={look.scale}>
      <Form geometry={form} smooth glow={night ? 0.55 : 0.1} />
    </group>
  );
}

const dummy = new Object3D();

/** Wolkenmeer unter den Inseln und einzelne Wolken am Himmel. */
function Clouds({ night }: { night: boolean }) {
  const mesh = useRef<InstancedMesh>(null);
  const count = 620;
  const geometry = useForm(() => new IcosahedronGeometry(1, 2));
  useLayoutEffect(() => {
    const m = mesh.current;
    if (!m) return;
    const rand = random(77);
    for (let i = 0; i < count; i++) {
      const bank = i < 500;
      const a = rand() * Math.PI * 2;
      const r = bank ? 260 + Math.sqrt(rand()) * 3100 : 900 + rand() * 1500;
      const size = bank ? 90 + rand() * 170 : 34 + rand() * 44;
      const group = Math.floor(i / 5);
      const lift = bank ? -330 - rand() * 50 : 190 + ((group * 53) % 260);
      const angle = bank ? a : (group * 2.4 + (i % 5) * 0.045) % (Math.PI * 2);
      const far = bank ? r : 1100 + ((group * 137) % 1100);
      dummy.position.set(Math.cos(angle) * far, lift + (bank ? 0 : (i % 2) * 14), Math.sin(angle) * far);
      dummy.rotation.set(0, rand() * 6, 0);
      dummy.scale.set(size * 1.35, size * (bank ? 0.46 : 0.55), size);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
  }, []);
  return (
    <instancedMesh ref={mesh} args={[geometry, undefined, count]}>
      <meshLambertMaterial color={night ? '#a99fce' : '#ffffff'} emissive={night ? '#2e2a55' : '#f0c9b4'} emissiveIntensity={night ? 0.5 : 0.34} />
    </instancedMesh>
  );
}

/** Fallendes Wasser: Streifen laufen nach unten und lösen sich auf. */
function Water({ at, turn, width, height, flat = false }: { at: [number, number, number]; turn: number; width: number; height: number; flat?: boolean }) {
  const material = useMemo(
    () =>
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        uniforms: { uTime: clock, uFlat: { value: flat ? 1 : 0 } },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; vec3 p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }',
        fragmentShader: /* glsl */ `
          uniform float uTime, uFlat; varying vec2 vUv;
          float n(vec2 p) { return fract(sin(dot(floor(p), vec2(12.9898, 78.233))) * 43758.5453); }
          void main() {
            float lane = floor(vUv.x * 13.0);
            float speed = 0.55 + n(vec2(lane, 3.0)) * 0.5;
            float run = fract(vUv.y * (1.0 + uFlat * 1.5) + uTime * speed * (uFlat > 0.5 ? 0.35 : 0.8) + n(vec2(lane, 9.0)));
            float foam = smoothstep(0.35, 0.95, run);
            vec3 c = mix(vec3(0.33, 0.66, 0.82), vec3(0.95, 0.99, 1.0), foam * 0.75);
            float side = smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x);
            float fade = uFlat > 0.5 ? 1.0 : smoothstep(0.0, 0.55, vUv.y);
            gl_FragColor = vec4(c, side * fade * 0.86);
            #include <colorspace_fragment>
          }`,
      }),
    [flat],
  );
  useEffect(() => () => material.dispose(), [material]);
  return (
    <mesh position={at} rotation={[0, turn, 0]} material={material}>
      <planeGeometry args={[width, height]} />
    </mesh>
  );
}

function Birds() {
  const mesh = useRef<InstancedMesh>(null);
  const geometry = useForm(() => {
    const s = new Sculpture();
    s.add(new PlaneGeometry(5, 1.7).rotateX(-Math.PI / 2), { at: [2.5, 0, 0], turn: [0, 0.25, 0.32] }, { color: '#ffffff' });
    s.add(new PlaneGeometry(5, 1.7).rotateX(-Math.PI / 2), { at: [-2.5, 0, 0], turn: [0, -0.25, -0.32] }, { color: '#ffffff' });
    return s.build();
  });
  useFrame(() => {
    const m = mesh.current;
    if (!m) return;
    for (let i = 0; i < 14; i++) {
      const flock = i < 8 ? 0 : 1;
      const row = flock ? i - 8 : i;
      const t = clock.value * (flock ? -0.05 : 0.06) + flock * 2.6 - Math.ceil(row / 2) * 0.032 * (flock ? -1 : 1);
      const r = 330 + flock * 170 + (row % 2 ? 1 : -1) * Math.ceil(row / 2) * 9;
      dummy.position.set(Math.cos(t) * r, 128 + flock * 46 + Math.sin(clock.value * 0.7 + i) * 4, Math.sin(t) * r);
      dummy.rotation.set(0, -t + (flock ? Math.PI : 0), 0);
      const flap = 0.75 + Math.sin(clock.value * 6 + i * 1.7) * 0.6;
      dummy.scale.set(1.5, 1.5 * flap, 1.5);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={mesh} args={[geometry, undefined, 14]} frustumCulled={false}>
      <meshBasicMaterial color="#6a5a72" side={DoubleSide} />
    </instancedMesh>
  );
}

function tuft(): BufferGeometry {
  const s = new Sculpture();
  for (let i = 0; i < 5; i++) {
    const a = i * 1.26;
    s.add(new ConeGeometry(0.4, 4 + (i % 3) * 1.4, 3).translate(0, 2, 0), { at: [Math.cos(a), -0.3, Math.sin(a)], turn: [Math.sin(a) * 0.3, a, -Math.cos(a) * 0.3] }, { color: '#9a9a9a', top: '#ffffff' });
  }
  return s.build();
}

function tulip(): BufferGeometry {
  const s = new Sculpture();
  s.add(new CylinderGeometry(0.13, 0.18, 4.4, 4).translate(0, 2.2, 0), {}, { color: '#5b9a4a' });
  s.add(new LatheGeometry([[0, 0], [0.9, 0.5], [1.05, 1.5], [0.7, 2.4]].map(([x, y]) => new Vector2(x!, y!)), 6), { at: [0, 4.2, 0] }, { color: '#dcdcdc', top: '#ffffff' });
  return s.build();
}

export function IslandWorld({ size, night }: { size: PlotSize; night: boolean }) {
  const layout = layoutOf('inseln', size);
  const inner = plotRadius(size);
  const land = useForm(() => shaped(meadow(inner)), inner);
  const rock = useForm(() => {
    const s = new Sculpture();
    underside(s, ISLAND_WALK, placing({}), 1, coast);
    return s.build();
  });
  const floor = useForm(() => plaza(inner), inner);
  const plantForm = useForm(() => plants(layout), layout);
  const built = useMemo(() => buildings(layout), [layout]);
  const stone = useForm(() => built.stone, built);
  const lights = useForm(() => built.glow, built);
  const farForm = useForm(() => neighbours(layout), layout);
  const tuftForm = useForm(tuft);
  const tulipForm = useForm(tulip);
  // Der Bach läuft von der Quelle gerade nach außen und fällt über die Kante.
  const angle = Math.atan2(layout.spring.z, layout.spring.x);
  const start = Math.hypot(layout.spring.x, layout.spring.z);
  const end = coast(angle) - 1;
  const middle = (start + end) / 2;
  const turn = -angle + Math.PI / 2;
  const tone = night ? '#7a72b8' : '#dcdad4';
  return (
    <WorldTone.Provider value={tone}>
      <Sky look={night ? SKY.night : SKY.day} />
      <fog attach="fog" args={night ? ['#6d4f7e', 700, 3400] : ['#ffdcc4', 800, 3800]} />
      <hemisphereLight args={night ? ['#a7a6e8', '#6a4a72', 0.6] : ['#fff2e0', '#c79a86', 0.72]} />
      <mesh geometry={land}>
        <meshLambertMaterial color={tone} vertexColors />
      </mesh>
      <Form geometry={rock} />
      <group position-y={-0.05}>
        <WorldTone.Provider value={night ? '#b5aed6' : '#ffffff'}>
          <Form geometry={floor} smooth />
        </WorldTone.Provider>
      </group>
      <Form geometry={plantForm} />
      <Form geometry={stone} />
      <Form geometry={lights} glow={night ? 1.8 : 0.4} />
      <Sails spot={layout.windmill} />
      <Form geometry={farForm} />
      {layout.far.filter((_, i) => i % 3 === 0).map((f, i) => (
        <Water key={i} at={[f.x * (1 - (84 * f.scale) / Math.hypot(f.x, f.z)), f.y - 78 * f.scale, f.z * (1 - (84 * f.scale) / Math.hypot(f.x, f.z))]} turn={Math.atan2(f.x, f.z)} width={16 * f.scale} height={156 * f.scale} />
      ))}
      <mesh position={[layout.spring.x, -0.05, layout.spring.z]} rotation-x={-Math.PI / 2}>
        <circleGeometry args={[18.5, 28]} />
        <meshStandardMaterial color={night ? '#3f6d9c' : '#62b6d2'} roughness={0.15} metalness={0.2} />
      </mesh>
      <group position={[Math.cos(angle) * middle, -0.06, Math.sin(angle) * middle]} rotation-y={turn}>
        <group rotation-x={-Math.PI / 2}>
          <Water at={[0, 0, 0]} turn={0} width={13} height={end - start - 8} flat />
        </group>
      </group>
      <Water at={[Math.cos(angle) * end, -92, Math.sin(angle) * end]} turn={turn} width={13} height={184} />
      <Clouds night={night} />
      {BALLOONS.map((look, i) => (
        <Balloon key={i} look={look} night={night} />
      ))}
      {!night && <Birds />}
      <GroundShade spots={layout.trees} size={19} opacity={0.26} color="#3a2440" />
      <GroundShade spots={layout.cypresses} size={11} opacity={0.3} color="#3a2440" />
      <GroundShade spots={layout.rocks} size={7} opacity={0.3} color="#3a2440" />
      <Swarm geometry={tuftForm} spots={layout.grass} colors={['#8ecb62', '#a9d873', '#7cbb58', '#c2e07f']} />
      <Swarm geometry={tulipForm} spots={layout.flowers} colors={['#ff8f8f', '#ffd36b', '#ffffff', '#d99bf0', '#ff9fc6']} />
      <Motes count={night ? 320 : 170} area={360} height={90} size={night ? 1.6 : 1} color={night ? '#ffe6a8' : '#ffb9cb'} opacity={night ? 0.8 : 0.75} blink={night} />
    </WorldTone.Provider>
  );
}
