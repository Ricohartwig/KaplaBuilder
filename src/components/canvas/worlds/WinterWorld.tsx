'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import {
  AdditiveBlending,
  BoxGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  DoubleSide,
  IcosahedronGeometry,
  InstancedMesh,
  Object3D,
  PlaneGeometry,
  RingGeometry,
  ShaderMaterial,
  SphereGeometry,
  TorusGeometry,
  type BufferGeometry,
} from 'three';
import { noise2, placing, Sculpture, terrain } from '@/lib/three/sculpt';
import { layoutOf, plotRadius, random, type Layout, type PlotSize, type Spot } from '@/lib/worlds';
import { clock, Form, GroundShade, Motes, Sky, Swarm, useForm, WorldTone, type SkyLook } from './parts';

const SKY: Record<'day' | 'night', SkyLook> = {
  day: { top: '#4f8fc9', middle: '#f3dfdc', bottom: '#dbe6f2', orb: { color: '#ffe9cf', size: 0.002, halo: 0.4, at: [0.5, 0.2, 0.4] } },
  night: { top: '#081028', middle: '#24476e', bottom: '#1b2f4c', orb: { color: '#eef6ff', size: 0.0016, halo: 0.2, at: [0.5, 0.36, -0.6] }, stars: 1.4 },
};

const TMP = new Color();
const SNOW = { color: '#c3d4ea', top: '#ffffff', vary: 0.03 } as const;
const WOOD = { color: '#5b3b27', top: '#8a5f40', rough: 0.03, vary: 0.08 } as const;

const rise = (x: number, z: number, r: number) => {
  if (r < 612) return -0.3;
  const t = Math.min(1, (r - 612) / 480);
  return -0.3 + t * t * (3 - 2 * t) * (34 + 26 * noise2(x * 0.006, z * 0.006));
};

function snowfield(inner: number): BufferGeometry {
  return terrain(1500, 64, 120, rise, (x, z, r, out) => {
    const n = noise2(x * 0.018, z * 0.018) * 0.5 + noise2(x * 0.07, z * 0.07) * 0.3;
    out.set('#cfdcec').lerp(TMP.set('#f7fafd'), Math.max(0, Math.min(1, 0.55 + n)));
    // Ausgetretener Weg vom Dorf zum See
    const path = z > 0 ? Math.max(0, 1 - Math.abs(x + 12 * Math.sin(z * 0.018)) / 17) : 0;
    if (r > inner) out.lerp(TMP.set('#b9c7da'), path * 0.8);
  });
}

/** Blankes Eis mit hellen Rissen und Kufenspuren. */
function ice(inner: number): BufferGeometry {
  const s = new Sculpture();
  const rand = random(83);
  const rings = 14;
  for (let i = 0; i < rings; i++) {
    const [r0, r1] = [(i / rings) * inner, ((i + 1) / rings) * inner];
    const tone = new Color('#7fa9c4').lerp(TMP.set('#a9cbdc'), i / rings);
    s.add(new RingGeometry(r0, r1, 72, 1).rotateX(-Math.PI / 2), {}, { color: `#${tone.getHexString()}`, vary: 0.02, seed: i });
  }
  for (let i = 0; i < 26; i++) {
    let x = (rand() * 2 - 1) * inner * 0.6;
    let z = (rand() * 2 - 1) * inner * 0.6;
    let a = rand() * Math.PI * 2;
    for (let k = 0; k < 7; k++) {
      const length = inner * (0.06 + rand() * 0.09);
      const [nx, nz] = [x + Math.cos(a) * length, z + Math.sin(a) * length];
      if (Math.hypot(nx, nz) > inner - 5) break;
      s.add(new PlaneGeometry(length, 0.55 - k * 0.06).rotateX(-Math.PI / 2).translate(length / 2, 0.012, 0), { at: [x, 0, z], turn: [0, -a, 0] }, { color: '#dcecf5', vary: 0 });
      [x, z] = [nx, nz];
      a += (rand() - 0.5) * 1.2;
    }
  }
  for (let i = 0; i < 12; i++) {
    const r = 12 + rand() * inner * 0.32;
    const from = rand() * 6.28;
    const at = [(rand() * 2 - 1) * inner * 0.5, 0.014, (rand() * 2 - 1) * inner * 0.5] as [number, number, number];
    if (Math.hypot(at[0], at[2]) + r > inner - 6) continue;
    s.add(new RingGeometry(r, r + 0.3, 40, 1, from, 2 + rand() * 2.4).rotateX(-Math.PI / 2), { at }, { color: '#c6dfec', vary: 0 });
  }
  return s.build();
}

function shore(inner: number, drifts: readonly Spot[]): BufferGeometry {
  const s = new Sculpture();
  const rand = random(19);
  const count = Math.round(inner * 0.52);
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const width = ((Math.PI * 2 * inner) / count) * 1.5;
    s.add(new IcosahedronGeometry(1, 1), { at: [Math.cos(a) * (inner + 2), -0.4, Math.sin(a) * (inner + 2)], turn: [0, -a, 0], scale: [4 + rand() * 2.4, 1.3 + rand() * 1.3, width * 0.62] }, { ...SNOW, rough: 0.16, seed: i });
  }
  drifts.forEach((d, i) => s.add(new IcosahedronGeometry(6, 1), { at: [d.x, -1.2, d.z], turn: [0, d.turn, 0], scale: [d.scale * 1.7, d.scale * 0.42, d.scale] }, { ...SNOW, rough: 0.14, seed: i }));
  return s.build();
}

function firs(spots: readonly Spot[], ground: (x: number, z: number) => number, seed: number): BufferGeometry {
  const s = new Sculpture();
  spots.forEach((spot, i) => {
    const rand = random(seed + i);
    const base = placing({ at: [spot.x, ground(spot.x, spot.z) - 0.4, spot.z], turn: [(rand() - 0.5) * 0.06, spot.turn, 0], scale: spot.scale });
    s.add(new CylinderGeometry(1.8, 2.8, 12, 7).translate(0, 5, 0), {}, { color: '#4c3526', top: '#6d4e38' }, base);
    const tiers = 5;
    for (let k = 0; k < tiers; k++) {
      const t = k / (tiers - 1);
      const radius = 15 - t * 10.4;
      const height = 17 - t * 4;
      const y = 8 + k * 9.6;
      s.add(new ConeGeometry(radius, height, 11, 2), { at: [0, y + height / 2, 0], turn: [0, k * 0.7, 0] }, { color: '#1f4d43', top: '#3f7d63', rough: 0.13, seed: i * 5 + k, vary: 0.1 }, base);
      s.add(new ConeGeometry(radius * 0.8, height * 0.74, 11, 1), { at: [0, y + height * 0.665, 0], turn: [0, k * 0.7 + 0.25, 0] }, { ...SNOW, rough: 0.2, seed: i * 5 + k }, base);
    }
  });
  return s.build();
}

function village(layout: Layout<'winter'>): { things: BufferGeometry; glow: BufferGeometry } {
  const s = new Sculpture();
  const glow = new Sculpture();
  layout.cabins.forEach((spot, i) => {
    const base = placing({ at: [spot.x, -0.4, spot.z], turn: [0, spot.turn, 0], scale: [1.08, 0.95, 1][i]! });
    for (let k = 0; k < 8; k++) {
      const y = 2 + k * 3.7;
      for (const z of [-16, 16]) s.add(new CylinderGeometry(2.05, 2.05, 46, 8).rotateZ(Math.PI / 2), { at: [0, y, z] }, { ...WOOD, seed: k + z }, base);
      for (const x of [-20.5, 20.5]) s.add(new CylinderGeometry(2.05, 2.05, 38, 8).rotateX(Math.PI / 2), { at: [x, y + 1.8, 0] }, { ...WOOD, seed: k + x }, base);
    }
    // Giebel, Dach mit dicker Schneedecke
    for (const x of [-20, 20]) for (let k = 0; k < 5; k++) s.add(new BoxGeometry(2.6, 3.4, 33 - k * 6.6), { at: [x, 33 + k * 3.4, 0] }, { ...WOOD, seed: k }, base);
    for (const side of [-1, 1]) {
      s.add(new BoxGeometry(54, 1.8, 27), { at: [0, 40.4, side * 11], turn: [side * 0.8, 0, 0] }, { color: '#4a3021', top: '#6c4932' }, base);
      s.add(new BoxGeometry(55, 3.4, 27.4, 14, 1, 6), { at: [0, 43, side * 11.4], turn: [side * 0.8, 0, 0] }, { ...SNOW, rough: 0.02, seed: i }, base);
      for (let k = 0; k < 11; k++) s.add(new ConeGeometry(0.55, 3 + ((k * 7) % 5) * 0.8, 5), { at: [-25 + k * 5, 30.4, side * 21.6], turn: [Math.PI, 0, 0] }, { color: '#d9eefb', top: '#a9d2ee' }, base);
    }
    s.add(new BoxGeometry(7, 22, 7), { at: [11, 53, -6] }, { color: '#8b8178', top: '#aaa197', rough: 0.03 }, base);
    s.add(new BoxGeometry(8.4, 2.4, 8.4), { at: [11, 65, -6] }, { ...SNOW }, base);
    s.add(new BoxGeometry(9.4, 17, 1.4), { at: [-6, 9, 18.6] }, { color: '#8f3427', top: '#b84a37' }, base);
    s.add(new TorusGeometry(2.7, 0.85, 6, 14), { at: [-6, 12, 19.8] }, { color: '#2f6b46', top: '#4f9460' }, base);
    s.add(new BoxGeometry(14, 1.6, 7), { at: [-6, 0.6, 22] }, WOOD, base);
    for (const [x, y, z, turn] of [[10, 15, 18.7, 0], [22.9, 15, 5, Math.PI / 2], [-22.9, 15, -3, Math.PI / 2], [0, 40, 0, 0]] as const) {
      if (y === 40) continue;
      const window = placing({ at: [x, y, z], turn: [0, turn, 0] }, base);
      glow.add(new BoxGeometry(9, 8, 0.7), {}, { color: '#ffcf73', vary: 0 }, window);
      for (const [w, h, ox, oy] of [[10.8, 1.2, 0, 4.4], [10.8, 1.2, 0, -4.4], [1.2, 9.6, 5, 0], [1.2, 9.6, -5, 0], [0.7, 8, 0, 0], [9, 0.7, 0, 0]] as const) s.add(new BoxGeometry(w, h, 1.5), { at: [ox, oy, 0] }, { color: '#f0e4d0' }, window);
      s.add(new BoxGeometry(11.4, 1.6, 3), { at: [0, -5.4, z > 0 ? 0.8 : 0] }, SNOW, window);
    }
    // Lichterkette unter der Traufe
    for (let k = 0; k < 13; k++) glow.add(new SphereGeometry(0.8, 6, 5), { at: [-24 + k * 4, 29 - Math.sin((k / 12) * Math.PI * 3) ** 2 * 1.6, 21.4] }, { color: ['#ff6b5a', '#ffd15c', '#6fd0ff', '#8be07c'][k % 4]!, vary: 0 }, base);
    // Holzstapel an der Wand
    for (let k = 0; k < 12; k++) s.add(new CylinderGeometry(1.5, 1.5, 9, 7).rotateX(Math.PI / 2), { at: [-28 + (k % 4) * 3 - 6, 1.6 + Math.floor(k / 4) * 2.8, 4] }, { color: '#8d6240', top: '#c29a6c' }, base);
  });

  const { igloo, sled } = layout;
  const hut = placing({ at: [igloo.x, -0.4, igloo.z], turn: [0, igloo.turn, 0] });
  for (let row = 0; row < 6; row++) {
    const up = (row / 6) * (Math.PI / 2);
    const radius = Math.cos(up) * 18;
    const count = Math.max(5, Math.round(radius));
    for (let k = 0; k < count; k++) {
      const a = ((k + (row % 2) * 0.5) / count) * Math.PI * 2;
      if (row < 3 && Math.abs(((a - Math.PI / 2 + Math.PI * 3) % (Math.PI * 2)) - Math.PI) < 0.4) continue;
      s.add(new BoxGeometry(3, 4.6, ((Math.PI * 2 * radius) / count) * 0.96), { at: [Math.cos(a) * radius, Math.sin(up) * 18 + 2, Math.sin(a) * radius], turn: [0, -a, up * 0.95] }, { color: '#b5d0e6', top: '#f3faff', seed: k + row * 9, vary: 0.05 }, hut);
    }
  }
  s.add(new SphereGeometry(6, 10, 5, 0, Math.PI * 2, 0, 1), { at: [0, 13.6, 0] }, { color: '#cfe2f0', top: '#ffffff' }, hut);
  for (let k = 0; k < 7; k++) s.add(new BoxGeometry(4, 3, 9), { at: [Math.cos((k / 6) * Math.PI) * 7, 1 + Math.sin((k / 6) * Math.PI) * 8, 20], turn: [0, 0, (k / 6) * Math.PI] }, { color: '#b5d0e6', top: '#f3faff', seed: k }, hut);

  const sleigh = placing({ at: [sled.x, -0.4, sled.z], turn: [0, sled.turn, 0] });
  for (const z of [-4, 4]) {
    s.add(new BoxGeometry(20, 0.9, 1), { at: [0, 0.8, z] }, { color: '#a92f26', top: '#d2483a' }, sleigh);
    s.add(new TorusGeometry(3, 0.5, 6, 12, Math.PI), { at: [10, 3.8, z], turn: [0, 0, -Math.PI / 2] }, { color: '#a92f26', top: '#d2483a' }, sleigh);
    for (const x of [-6, 5]) s.add(new BoxGeometry(1, 4, 1), { at: [x, 2.8, z] }, WOOD, sleigh);
  }
  for (let k = 0; k < 4; k++) s.add(new BoxGeometry(19, 0.8, 2.2), { at: [-1, 5, -3.9 + k * 2.6] }, WOOD, sleigh);
  for (const [x, y, z, size, low, high, band] of [[-5, 8.4, 0, 6, '#2f7a52', '#51a873', '#ffd15c'], [2.6, 7.6, 1.4, 4.4, '#b3342b', '#de5747', '#ffffff'], [-4.6, 13, 0.4, 3.6, '#2f6aa3', '#5b98cf', '#ffd15c']] as const) {
    s.add(new BoxGeometry(size, size, size), { at: [x, y, z] }, { color: low, top: high }, sleigh);
    s.add(new BoxGeometry(size * 1.03, size * 1.03, size * 0.2), { at: [x, y, z] }, { color: band }, sleigh);
    s.add(new BoxGeometry(size * 0.2, size * 1.03, size * 1.03), { at: [x, y, z] }, { color: band }, sleigh);
  }

  layout.lanterns.forEach((spot, i) => {
    const base = placing({ at: [spot.x, -0.4, spot.z], turn: [0, spot.turn, 0] });
    s.add(new CylinderGeometry(0.55, 0.9, 17, 7).translate(0, 8.5, 0), {}, { color: '#2b3038', top: '#4a525e' }, base);
    glow.add(new CylinderGeometry(1.7, 1.3, 3.6, 6), { at: [0, 19, 0] }, { color: i % 2 ? '#ffc861' : '#ffdc92', vary: 0 }, base);
    s.add(new ConeGeometry(2.6, 2, 6), { at: [0, 21.8, 0] }, { color: '#2b3038' }, base);
    s.add(new SphereGeometry(2.1, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), { at: [0, 22, 0], scale: [1, 0.7, 1] }, SNOW, base);
  });

  layout.snowmen.forEach((spot, i) => {
    const base = placing({ at: [spot.x, -0.6, spot.z], turn: [0, Math.PI / 2 - Math.atan2(-spot.z, -spot.x), 0], scale: spot.scale });
    const [scarf, bright] = ([['#b3342b', '#de5747'], ['#2f6aa3', '#5b98cf'], ['#2f7a52', '#51a873']] as const)[i % 3]!;
    for (const [y, r] of [[4.6, 5.6], [11.6, 4.2], [17.2, 3]] as const) s.add(new IcosahedronGeometry(r, 2), { at: [0, y, 0] }, { ...SNOW, rough: 0.03, seed: i }, base);
    for (const x of [-1, 1]) s.add(new SphereGeometry(0.42, 6, 5), { at: [x, 18, 2.75] }, { color: '#22242a' }, base);
    s.add(new ConeGeometry(0.55, 3.6, 7), { at: [0, 17.1, 4.4], turn: [Math.PI / 2, 0, 0] }, { color: '#e07a2c', top: '#f7a04e' }, base);
    for (const y of [10, 12, 14]) s.add(new SphereGeometry(0.45, 6, 5), { at: [0, y, y === 14 ? 3.7 : 4.15] }, { color: '#22242a' }, base);
    s.add(new TorusGeometry(2.9, 0.8, 6, 14), { at: [0, 14.8, 0], turn: [Math.PI / 2, 0, 0] }, { color: scarf, top: bright }, base);
    s.add(new BoxGeometry(1.7, 5.4, 0.7), { at: [2, 12.4, 3.2], turn: [0.2, 0, -0.12] }, { color: scarf, top: bright }, base);
    s.add(new CylinderGeometry(3.4, 3.4, 0.5, 12), { at: [0, 19.6, 0] }, { color: '#2a2c33' }, base);
    s.add(new CylinderGeometry(2.1, 2.3, 4.2, 12), { at: [0, 21.8, 0] }, { color: '#2a2c33', top: '#454a55' }, base);
    for (const side of [-1, 1]) s.add(new CylinderGeometry(0.2, 0.35, 8, 5), { at: [side * 6.6, 13.4, 0], turn: [0, 0, side * -1.05] }, WOOD, base);
  });

  layout.rocks.forEach((r, i) => {
    s.add(new DodecahedronGeometry(4, 1), { at: [r.x, r.scale * 0.6, r.z], turn: [0, r.turn, 0], scale: [r.scale * 1.15, r.scale * 0.8, r.scale] }, { color: '#6c7685', top: '#9aa6b5', rough: 0.22, seed: i });
    s.add(new IcosahedronGeometry(3.5, 1), { at: [r.x, r.scale * 1.9, r.z], turn: [0, r.turn, 0], scale: [r.scale * 1.12, r.scale * 0.5, r.scale] }, { ...SNOW, rough: 0.2, seed: i });
  });
  return { things: s.build(), glow: glow.build() };
}

function peaks(): BufferGeometry {
  const s = new Sculpture();
  const rand = random(71);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2 + rand() * 0.2;
    const r = 1700 + rand() * 520;
    const h = 520 + rand() * 520;
    const at: [number, number, number] = [Math.cos(a) * r, h / 2 - 50, Math.sin(a) * r];
    const turn: [number, number, number] = [0, rand() * 6, 0];
    s.add(new ConeGeometry(300 + rand() * 170, h, 7, 5), { at, turn }, { color: '#6f86a6', top: '#ffffff', rough: 0.14, seed: i, vary: 0.05 });
  }
  return s.build();
}

function twig(): BufferGeometry {
  const s = new Sculpture();
  for (let k = 0; k < 4; k++) s.add(new CylinderGeometry(0.08, 0.2, 6, 4).translate(0, 3, 0), { at: [0, -0.4, 0], turn: [Math.sin(k * 1.7) * 0.5, 0, -Math.cos(k * 1.7) * 0.5] }, { color: '#8a7568', top: '#c9b7ac' });
  for (let k = 0; k < 5; k++) s.add(new SphereGeometry(0.42, 5, 4), { at: [Math.cos(k * 1.3) * 1.8, 3.4 + (k % 3) * 0.9, Math.sin(k * 1.3) * 1.8] }, { color: '#d8443a' });
  return s.build();
}

/** Nordlicht: weich wehende Vorhänge am Nachthimmel. */
function Aurora() {
  const geometry = useForm(() => {
    const g = new CylinderGeometry(1500, 1500, 760, 120, 1, true, 0.9, 3.4);
    return g.translate(0, 720, 0);
  });
  const material = useMemo(
    () =>
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        blending: AdditiveBlending,
        uniforms: { uTime: clock },
        vertexShader: /* glsl */ `
          uniform float uTime; varying vec2 vUv;
          void main() {
            vUv = uv;
            vec3 p = position;
            float wave = sin(uv.x * 17.0 + uTime * 0.16) + 0.6 * sin(uv.x * 41.0 - uTime * 0.23);
            p.xz *= 1.0 + 0.05 * wave;
            p.y += 60.0 * sin(uv.x * 9.0 + uTime * 0.1);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform float uTime; varying vec2 vUv;
          void main() {
            float rays = 0.55 + 0.45 * sin(vUv.x * 150.0 + sin(vUv.x * 31.0 + uTime * 0.4) * 3.0 + uTime * 0.5);
            float folds = 0.5 + 0.5 * sin(vUv.x * 21.0 - uTime * 0.21);
            float up = smoothstep(0.0, 0.16, vUv.y) * pow(1.0 - vUv.y, 1.7);
            float ends = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x);
            vec3 c = mix(vec3(0.15, 0.95, 0.55), vec3(0.45, 0.3, 0.95), smoothstep(0.1, 0.75, vUv.y));
            gl_FragColor = vec4(c, up * ends * (0.35 + 0.65 * rays) * (0.3 + 0.7 * folds) * 0.85);
            #include <colorspace_fragment>
          }`,
      }),
    [],
  );
  useEffect(() => () => material.dispose(), [material]);
  return <mesh geometry={geometry} material={material} frustumCulled={false} renderOrder={-6} />;
}

const dummy = new Object3D();

/** Rauch aus den Schornsteinen: Wölkchen, die aufsteigen und dabei größer und blasser werden. */
function Smoke({ spots, night }: { spots: Layout<'winter'>['cabins']; night: boolean }) {
  const mesh = useRef<InstancedMesh>(null);
  const PUFFS = 9;
  const form = useForm(() => new IcosahedronGeometry(4, 1));
  useFrame(() => {
    const m = mesh.current;
    if (!m) return;
    spots.forEach((spot, i) => {
      const x = spot.x + Math.cos(spot.turn) * 11 - Math.sin(spot.turn) * 6;
      const z = spot.z - Math.sin(spot.turn) * 11 - Math.cos(spot.turn) * 6;
      for (let k = 0; k < PUFFS; k++) {
        const t = (clock.value * 0.07 + k / PUFFS + i * 0.31) % 1;
        dummy.position.set(x + t * 26 + Math.sin(t * 7 + i) * 3, 66 + t * 78, z + t * 9);
        dummy.scale.setScalar((0.5 + t * 2.4) * Math.min(1, (1 - t) * 3));
        dummy.rotation.set(t * 2, k, 0);
        dummy.updateMatrix();
        m.setMatrixAt(i * PUFFS + k, dummy.matrix);
      }
    });
    m.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={mesh} args={[form, undefined, spots.length * PUFFS]} frustumCulled={false}>
      <meshLambertMaterial color={night ? '#8fa0c0' : '#f4f1f2'} transparent opacity={0.55} depthWrite={false} />
    </instancedMesh>
  );
}

export function WinterWorld({ size, night }: { size: PlotSize; night: boolean }) {
  const layout = layoutOf('winter', size);
  const inner = plotRadius(size);
  const land = useForm(() => snowfield(inner), inner);
  const floor = useForm(() => ice(inner), inner);
  const edge = useForm(() => shore(inner, layout.drifts), layout);
  const forest = useForm(() => firs(layout.firs, () => 0, 900), layout);
  const farForest = useForm(() => firs(layout.far, (x, z) => rise(x, z, Math.hypot(x, z)), 1400), layout);
  const built = useMemo(() => village(layout), [layout]);
  const things = useForm(() => built.things, built);
  const lights = useForm(() => built.glow, built);
  const mountains = useForm(peaks);
  const twigForm = useForm(twig);
  const tone = night ? '#6d83c4' : '#dfe4ec';
  return (
    <WorldTone.Provider value={tone}>
      <Sky look={night ? SKY.night : SKY.day} />
      {night && <Aurora />}
      <fog attach="fog" args={night ? ['#22406a', 500, 2900] : ['#ecdfe2', 600, 3100]} />
      <hemisphereLight args={night ? ['#8fb4f0', '#3b4d78', 0.68] : ['#eaf2ff', '#d9ccd4', 0.75]} />
      <mesh geometry={land}>
        <meshLambertMaterial color={tone} vertexColors />
      </mesh>
      <group position-y={-0.05}>
        <WorldTone.Provider value={night ? '#8fa9d6' : '#ffffff'}>
          <Form geometry={floor} smooth />
        </WorldTone.Provider>
      </group>
      <Form geometry={edge} smooth />
      <Form geometry={forest} />
      <Form geometry={farForest} />
      <Form geometry={things} />
      <Form geometry={lights} glow={night ? 1.9 : 0.6} />
      <Form geometry={mountains} />
      <Smoke spots={layout.cabins} night={night} />
      <GroundShade spots={layout.cabins} size={42} color="#26406b" opacity={0.36} />
      <GroundShade spots={layout.firs} size={17} color="#26406b" />
      <GroundShade spots={layout.snowmen} size={9} color="#26406b" />
      <GroundShade spots={[layout.igloo, layout.sled]} size={24} color="#26406b" opacity={0.28} />
      <Swarm geometry={twigForm} spots={layout.twigs} colors={['#ffffff', '#e9dcd4', '#f6e9e2']} />
      <Motes count={900} area={inner + 330} height={260} size={night ? 1 : 1.15} color="#ffffff" opacity={night ? 0.7 : 0.95} rise={-15} soft />
    </WorldTone.Provider>
  );
}
