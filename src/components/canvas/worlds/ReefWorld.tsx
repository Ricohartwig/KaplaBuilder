'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import {
  AdditiveBlending,
  BoxGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Object3D,
  PlaneGeometry,
  RingGeometry,
  ShaderMaterial,
  SphereGeometry,
  TorusGeometry,
  type BufferGeometry,
  type Mesh,
} from 'three';
import { noise2, placing, Sculpture, terrain } from '@/lib/three/sculpt';
import { layoutOf, plotRadius, random, type Layout, type PlotSize, type Spot } from '@/lib/worlds';
import { clock, Form, GroundShade, LightShafts, Motes, Sky, Swarm, useForm, useSwarmMaterial, WorldTone, type SkyLook } from './parts';

const SKY: Record<'day' | 'night', SkyLook> = {
  day: { top: '#a5f3ee', middle: '#2fa3bd', bottom: '#1a6f8f', orb: { color: '#f0fff4', size: 0.004, halo: 0.45, at: [0.25, 0.9, 0.2] } },
  night: { top: '#1c5f86', middle: '#0b2f52', bottom: '#071c36', orb: { color: '#a8dcff', size: 0.002, halo: 0.2, at: [0.25, 0.9, 0.2] } },
};

const TMP = new Color();

function seabed(inner: number): BufferGeometry {
  return terrain(
    1500,
    68,
    132,
    (x, z, r) => {
      if (r < 616) return -0.35;
      const t = Math.min(1, (r - 616) / 420);
      return -0.35 + t * t * (3 - 2 * t) * (120 + 80 * noise2(x * 0.007, z * 0.007)) + t * 14 * noise2(x * 0.035, z * 0.035);
    },
    (x, z, r, out) => {
      const ripple = Math.sin((x * 0.86 + z * 0.5) * 0.42 + noise2(x * 0.02, z * 0.02) * 5);
      out.set('#e3cc98').lerp(TMP.set('#f6e6bd'), 0.5 + ripple * 0.32);
      const weed = noise2(x * 0.017 + 4, z * 0.017) + noise2(x * 0.06, z * 0.06) * 0.4;
      if (weed > 0.28 && r > inner + 30) out.lerp(TMP.set('#8aa878'), Math.min(0.7, (weed - 0.28) * 1.8));
      if (r > 580) out.lerp(TMP.set('#4f7f86'), Math.min(1, (r - 580) / 240));
    },
  );
}

/** Versunkener Tempelboden: Mosaikringe, eine Bordüre und ein Wellenband. */
function temple(inner: number): BufferGeometry {
  const s = new Sculpture();
  s.add(new RingGeometry(0, inner, 96).rotateX(-Math.PI / 2), { at: [0, -0.012, 0] }, { color: '#74897f', vary: 0 });
  const rand = random(29);
  const tile = 12;
  const rings = Math.floor((inner - 4) / tile);
  for (let k = 0; k < rings; k++) {
    const r0 = k * tile;
    const r1 = r0 + tile;
    const count = Math.max(6, Math.round((Math.PI * 2 * (r0 + tile / 2)) / 15));
    const band = k === rings - 2 || k === Math.floor(rings / 2);
    for (let i = 0; i < count; i++) {
      // Hier und da fehlt eine Platte, darunter schaut Sand hervor.
      const lost = rand() > 0.965;
      const mid = r0 + tile / 2;
      const from = (i / count) * Math.PI * 2;
      const tone = band ? (i % 2 ? '#3a7f86' : '#c4bd9f') : ['#a3b0a4', '#aebbad', '#97a69b', '#a9ad9b'][Math.floor(rand() * 4)]!;
      s.add(new RingGeometry(r0 + 0.35, r1 - 0.35, 3, 1, from + 0.35 / mid, (Math.PI * 2) / count - 0.7 / mid).rotateX(-Math.PI / 2), { at: [0, 0.012, 0] }, { color: lost ? '#e3cc98' : tone, vary: 0.025, seed: i });
    }
  }
  return s.build();
}

function ruins(columns: readonly Spot[]): BufferGeometry {
  const s = new Sculpture();
  columns.forEach((c, i) => {
    const base = placing({ at: [c.x, -0.4, c.z], turn: [0, -c.turn, 0] });
    const height = 46 * c.scale;
    s.add(new BoxGeometry(10.4, 3, 10.4), { at: [0, 1.5, 0] }, { color: '#9fb3a8', top: '#cbd6c8', rough: 0.03, seed: i }, base);
    s.add(new CylinderGeometry(4.7, 5.2, 2, 12), { at: [0, 4, 0] }, { color: '#aebfb2', top: '#d5dccb' }, base);
    const drums = Math.max(1, Math.round(height / 9));
    for (let k = 0; k < drums; k++) {
      const wobble = k === drums - 1 && c.scale < 0.95 ? 0.14 : 0.01;
      s.add(new CylinderGeometry(3.7 - k * 0.07, 3.8 - k * 0.07, height / drums - 0.35, 10), { at: [0, 5 + (k + 0.5) * (height / drums), 0], turn: [wobble, k * 0.3, wobble] }, { color: '#b5c4b6', top: '#e0e5d4', rough: 0.03, seed: i * 5 + k, vary: 0.1 }, base);
    }
    if (c.scale >= 0.95) {
      s.add(new CylinderGeometry(5.6, 3.8, 3, 12), { at: [0, height + 6.4, 0] }, { color: '#b9c8ba', top: '#e6ead9' }, base);
      s.add(new BoxGeometry(11.4, 2.6, 11.4), { at: [0, height + 9.2, 0] }, { color: '#b9c8ba', top: '#eef0e0', rough: 0.03, seed: i }, base);
    } else {
      s.add(new CylinderGeometry(3.6, 3.6, 9, 10), { at: [11, 3, 4 - i], turn: [Math.PI / 2, 0, i] }, { color: '#aebfb2', top: '#d8decd', rough: 0.05, seed: i }, base);
    }
    s.add(new IcosahedronGeometry(3, 1), { at: [3, 5, 3], scale: [1.4, 0.6, 1] }, { color: '#4f8f6c', top: '#8cc08a', rough: 0.3, seed: i }, base);
  });
  return s.build();
}

const CORALS: [string, string][] = [
  ['#d8433f', '#ff8a6b'],
  ['#e07a1f', '#ffc35c'],
  ['#9b45b8', '#e29af0'],
  ['#d23a7c', '#ff9ac0'],
  ['#2f9c8f', '#8be6c6'],
];
const coral = (tint: number) => CORALS[Math.floor(tint * CORALS.length)]!;

function branching(s: Sculpture, base: ReturnType<typeof placing>, [low, high]: [string, string], seed: number) {
  const rand = random(seed);
  const grow = (parent: ReturnType<typeof placing>, length: number, width: number, depth: number) => {
    s.add(new CylinderGeometry(width * 0.72, width, length, 6).translate(0, length / 2, 0), {}, { color: low, top: depth > 1 ? high : low, seed, vary: 0.06 }, parent);
    if (depth === 3) {
      s.add(new SphereGeometry(width * 0.95, 6, 5), { at: [0, length, 0] }, { color: high, vary: 0.03 }, parent);
      return;
    }
    const forks = depth === 0 ? 4 : 2;
    for (let k = 0; k < forks; k++) {
      const a = (k / forks) * Math.PI * 2 + rand() * 1.2;
      const lean = 0.42 + rand() * 0.34;
      grow(placing({ at: [0, length * 0.94, 0], turn: [Math.sin(a) * lean, a, -Math.cos(a) * lean] }, parent), length * (0.72 + rand() * 0.16), width * 0.72, depth + 1);
    }
  };
  grow(base, 7, 1.9, 0);
}

function reefForms(layout: Layout<'riff'>): BufferGeometry {
  const s = new Sculpture();
  layout.branches.forEach((c, i) => branching(s, placing({ at: [c.x, -0.4, c.z], turn: [0, c.turn, 0], scale: c.scale }), coral(c.tint), 500 + i));
  layout.brains.forEach((c, i) => {
    const [low, high] = coral((c.tint * 3.1) % 1);
    s.add(new IcosahedronGeometry(8, 2), { at: [c.x, c.scale * 2.4, c.z], turn: [0, c.turn, 0], scale: [c.scale, c.scale * 0.78, c.scale] }, { color: low, top: high, rough: 0.17, seed: i, vary: 0.16 });
  });
  layout.tubes.forEach((c, i) => {
    const rand = random(800 + i);
    const [low, high] = coral((c.tint * 5.3) % 1);
    for (let k = 0; k < 6; k++) {
      const a = k * 1.1;
      const r = k === 0 ? 0 : 3.6;
      const h = 9 + rand() * 12;
      const at: [number, number, number] = [Math.cos(a) * r, 0, Math.sin(a) * r];
      const base = placing({ at: [c.x, -0.4, c.z], scale: c.scale });
      const lean: [number, number, number] = [Math.sin(a) * 0.16, 0, -Math.cos(a) * 0.16];
      s.add(new CylinderGeometry(2.1, 1.4, h, 9, 2, true).translate(0, h / 2, 0), { at, turn: lean }, { color: low, top: high, rough: 0.04, seed: k }, base);
      s.add(new TorusGeometry(2.05, 0.5, 5, 10).rotateX(Math.PI / 2).translate(0, h, 0), { at, turn: lean }, { color: high, vary: 0.03 }, base);
      s.add(new CircleGeometry(1.9, 9).rotateX(-Math.PI / 2).translate(0, h - 0.7, 0), { at, turn: lean }, { color: '#2b2140', vary: 0 }, base);
    }
  });
  layout.cliffs.forEach((c, i) => {
    const rand = random(1200 + i);
    const base = placing({ at: [c.x, 0, c.z], turn: [0, c.turn, 0], scale: c.scale });
    for (let k = 0; k < 4; k++) {
      s.add(new DodecahedronGeometry(48 - k * 7, 1), { at: [(rand() - 0.5) * 46, 16 + k * 44, (rand() - 0.5) * 46], scale: [1, 1.05, 1], turn: [rand(), rand() * 6, rand()] }, { color: '#2f5a6b', top: '#6f97a0', rough: 0.26, seed: i * 4 + k, vary: 0.1 }, base);
      const [low, high] = coral(rand());
      s.add(new IcosahedronGeometry(12, 1), { at: [(rand() - 0.5) * 78, 26 + k * 40, (rand() - 0.5) * 78], scale: [1.2, 0.7, 1.2] }, { color: low, top: high, rough: 0.3, seed: k }, base);
    }
  });
  return s.build();
}

/** Weiche Pflanzen, die in der Strömung schwingen. */
function swaying(layout: Layout<'riff'>): BufferGeometry {
  const s = new Sculpture();
  layout.kelp.forEach((c, i) => {
    const rand = random(1500 + i);
    const height = (62 + rand() * 70) * c.scale;
    const parts = Math.round(height / 9);
    const base = placing({ at: [c.x, -0.5, c.z], turn: [0, c.turn, 0] });
    s.add(new CylinderGeometry(0.35, 0.6, height, 4, parts).translate(0, height / 2, 0), {}, { color: '#3f6a34', top: '#a0b545' }, base);
    for (let k = 1; k < parts; k++) {
      const side = k % 2 ? 1 : -1;
      s.add(new PlaneGeometry(3.4, 11, 1, 2).translate(0, 5.5, 0), { at: [0, k * 9 - 4, 0], turn: [0, k * 0.7, side * 0.8] }, { color: '#4f7f36', top: '#b5c24d', vary: 0.1, seed: k }, base);
    }
  });
  layout.fans.forEach((c, i) => {
    const [low, high] = coral((c.tint * 7.7) % 1);
    const base = placing({ at: [c.x, -0.4, c.z], turn: [0, c.turn, 0], scale: c.scale });
    s.add(new CylinderGeometry(0.7, 1.2, 6, 6).translate(0, 3, 0), {}, { color: low }, base);
    for (let k = 0; k < 11; k++) {
      const lean = ((k - 5) / 5) * 1.05;
      const h = 17 - Math.abs(k - 5) * 1.2;
      s.add(new PlaneGeometry(2.1, h, 1, 3).translate(0, h / 2, 0), { at: [0, 5, 0], turn: [0, 0, lean] }, { color: low, top: high, vary: 0.08, seed: i + k }, base);
    }
    for (const r of [8, 12.5, 16.4]) {
      s.add(new TorusGeometry(r, 0.32, 4, 14, 2.1).rotateZ(Math.PI / 2 - 1.05), { at: [0, 5, 0] }, { color: high }, base);
    }
  });
  return s.build();
}

function wreckForm({ wreck, clam }: Layout<'riff'>): BufferGeometry {
  const s = new Sculpture();
  const ship = placing({ at: [wreck.x, 14, wreck.z], turn: [0.06, wreck.turn, 0.32] });
  const LENGTH = 150;
  // Halbe Breite und Kielhöhe entlang des Rumpfs
  const shape = (t: number) => ({ half: 25 * Math.sin(Math.min(1, 0.14 + t * 0.95) * Math.PI) ** 0.55, keel: -22 + 16 * Math.abs(t - 0.45) ** 1.6 * 2.4, deck: 14 + 16 * Math.abs(t - 0.5) ** 2 * 3 });
  const stations = 26;
  for (let i = 0; i < stations; i++) {
    const t = (i + 0.5) / stations;
    const { half, keel, deck } = shape(t);
    const z = (t - 0.5) * LENGTH;
    for (const side of [-1, 1]) {
      for (let row = 0; row < 7; row++) {
        // Ein Loch in der Bordwand und ein paar fehlende Planken
        if (side === 1 && i > 9 && i < 15 && row > 0 && row < 5) continue;
        if ((i * 7 + row * 5) % 23 === 0) continue;
        const u = (row + 0.5) / 7;
        const x = side * half * Math.sin((u * Math.PI) / 2) ** 0.7;
        const y = keel + (deck - keel) * u;
        s.add(new BoxGeometry(1.5, ((deck - keel) / 7) * 1.04, LENGTH / stations - 0.2), { at: [x, y, z], turn: [0, 0, -side * (1 - u) * 1.05] }, { color: '#5a4434', top: row > 4 ? '#8b6b4c' : '#6f573f', vary: 0.16, seed: i * 9 + row }, ship);
      }
      if (i % 3 === 0) s.add(new BoxGeometry(2, deck - keel - 6, 1.6), { at: [side * half * 0.92, (deck + keel) / 2 + 5, z], turn: [0, 0, -side * 0.12] }, { color: '#4a3729' }, ship);
    }
    if (i > 2 && i < 23 && (i < 10 || i > 15)) s.add(new BoxGeometry(half * 1.86, 1, LENGTH / stations - 0.35), { at: [0, deck - 7, z] }, { color: '#7c6046', vary: 0.14, seed: i }, ship);
  }
  for (const [z, h, lean] of [[-26, 92, 0.1], [22, 58, -0.22]] as const) {
    s.add(new CylinderGeometry(1.3, 2.4, h, 8), { at: [0, h / 2, z], turn: [lean, 0, 0] }, { color: '#5a4434', top: '#86684a', rough: 0.05 }, ship);
    s.add(new CylinderGeometry(0.9, 0.9, 46, 6).rotateZ(Math.PI / 2), { at: [0, h * 0.72, z + lean * h * 0.4], turn: [0, 0, lean] }, { color: '#6f573f' }, ship);
  }
  s.add(new CylinderGeometry(0.8, 1.7, 44, 6).rotateX(Math.PI / 2), { at: [0, 26, LENGTH / 2 + 14], turn: [-0.35, 0, 0] }, { color: '#6f573f' }, ship);
  s.add(new TorusGeometry(6, 0.8, 6, 18), { at: [0, 21, -LENGTH / 2 + 14] }, { color: '#8b6b4c' }, ship);
  for (let k = 0; k < 8; k++) s.add(new CylinderGeometry(0.4, 0.4, 14, 5), { at: [0, 21, -LENGTH / 2 + 14], turn: [0, 0, (k / 8) * Math.PI] }, { color: '#8b6b4c' }, ship);
  for (let k = 0; k < 16; k++) {
    const [low, high] = coral((k * 0.37) % 1);
    s.add(new IcosahedronGeometry(3 + (k % 4), 1), { at: [(k % 2 ? 1 : -1) * (17 + (k % 5)), 10 + (k % 3) * 3, -62 + k * 8], scale: [1, 0.6, 1.2] }, { color: low, top: high, rough: 0.3, seed: k }, ship);
  }
  // Riesenmuschel mit Perle
  const shell = placing({ at: [clam.x, 0, clam.z], turn: [0, clam.turn, 0] });
  for (const [open, y] of [[0, 2.4], [-1.05, 4]] as const) {
    for (let k = 0; k < 9; k++) {
      const a = ((k - 4) / 4) * 1.12;
      s.add(new ConeGeometry(2.9, 14, 7).rotateX(-Math.PI / 2).translate(0, 0, 7).scale(1, 0.6, 1), { at: [0, y, -7], turn: [open, a, 0] }, { color: '#c79fb2', top: '#ffe9ea', vary: 0.05, seed: k }, shell);
    }
  }
  s.add(new SphereGeometry(2.9, 16, 12), { at: [0, 6.4, 1.6] }, { color: '#e9e4f2', top: '#ffffff', vary: 0 }, shell);
  return s.build();
}

function blade(): BufferGeometry {
  const s = new Sculpture();
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05;
    s.add(new PlaneGeometry(0.9, 7 + (i % 3) * 2.4, 1, 2).translate(0, 3.6, 0), { at: [Math.cos(a) * 1.2, -0.3, Math.sin(a) * 1.2], turn: [Math.sin(a) * 0.28, a, -Math.cos(a) * 0.28] }, { color: '#8a8a8a', top: '#ffffff' });
  }
  return s.build();
}

/** Seestern und Muschel im Wechsel */
function shell(): BufferGeometry {
  const s = new Sculpture();
  for (let k = 0; k < 5; k++) s.add(new ConeGeometry(0.75, 3, 4).rotateX(Math.PI / 2).translate(0, 0, 1.4).scale(1, 0.55, 1), { at: [0, 0.2, 0], turn: [0, (k / 5) * Math.PI * 2, 0] }, { color: '#dcdcdc', top: '#ffffff' });
  return s.build();
}

const FISH: { count: number; colors: [string, string]; radius: number; y: number; speed: number; scale: number; phase: number }[] = [
  { count: 46, colors: ['#ff9a3c', '#fff1d6'], radius: 60, y: 46, speed: 0.13, scale: 1, phase: 0.5 },
  { count: 60, colors: ['#ffe05a', '#fff8c8'], radius: 150, y: 78, speed: -0.09, scale: 0.85, phase: 2.4 },
  { count: 40, colors: ['#4b7df0', '#a8d2ff'], radius: 240, y: 60, speed: 0.07, scale: 1.3, phase: 4.2 },
];

function fishForm([low, high]: [string, string]): BufferGeometry {
  const s = new Sculpture();
  s.add(new SphereGeometry(1, 10, 7), { scale: [0.62, 1.15, 2.1] }, { color: high, top: low, vary: 0.03 });
  s.add(new ConeGeometry(1.15, 1.7, 4).rotateX(Math.PI / 2), { at: [0, 0, -2.6], scale: [0.2, 1.2, 1] }, { color: low });
  s.add(new ConeGeometry(0.9, 1.5, 4), { at: [0, 1.25, -0.2], scale: [0.16, 1, 1.4], turn: [-0.5, 0, 0] }, { color: low });
  s.add(new CylinderGeometry(0.64, 0.64, 0.42, 10).rotateX(Math.PI / 2), { at: [0, 0.02, 0.62], scale: [1.02, 1.72, 1] }, { color: '#ffffff', vary: 0 });
  for (const side of [-1, 1]) s.add(new SphereGeometry(0.22, 6, 5), { at: [side * 0.42, 0.3, 1.4] }, { color: '#1b1b2a', vary: 0 });
  return s.build();
}

const dummy = new Object3D();

function School({ look, inner }: { look: (typeof FISH)[number]; inner: number }) {
  const mesh = useRef<InstancedMesh>(null);
  const geometry = useForm(() => fishForm(look.colors), look);
  const material = useSwarmMaterial();
  const seats = useMemo(() => {
    const rand = random(Math.round(look.phase * 100));
    return Array.from({ length: look.count }, () => ({ along: (rand() - 0.5) * 0.42, out: (rand() - 0.5) * 42, up: (rand() - 0.5) * 24, beat: rand() * 6 }));
  }, [look]);
  useFrame(() => {
    const m = mesh.current;
    if (!m) return;
    const way = Math.sign(look.speed);
    const base = clock.value * look.speed + look.phase;
    seats.forEach((seat, i) => {
      const t = base + seat.along;
      const r = inner + look.radius + seat.out + Math.sin(t * 3) * 26;
      dummy.position.set(Math.cos(t) * r, look.y + seat.up + Math.sin(t * 4 + seat.beat) * 6, Math.sin(t) * r);
      dummy.rotation.set(0, -t + (way > 0 ? 0 : Math.PI) + Math.sin(clock.value * 7 + seat.beat) * 0.16, 0);
      dummy.scale.setScalar(look.scale * 1.7);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={mesh} args={[geometry, material, look.count]} frustumCulled={false} />
  );
}

function turtle(): { body: BufferGeometry; flipper: BufferGeometry } {
  const s = new Sculpture();
  s.add(new SphereGeometry(8, 12, 8), { scale: [1, 0.5, 1.2] }, { color: '#e6d7a6', top: '#4f7a4a', vary: 0.12 });
  for (let k = 0; k < 7; k++) {
    const a = k * 1.047;
    const r = k === 6 ? 0 : 4.8;
    s.add(new CylinderGeometry(2.3, 2.7, 0.8, 6), { at: [Math.cos(a) * r, 4 - r * 0.24, Math.sin(a) * r * 1.2], turn: [Math.sin(a) * 0.4 * (r ? 1 : 0), 0, -Math.cos(a) * 0.5 * (r ? 1 : 0)] }, { color: '#3c6440', top: '#86a85a' });
  }
  s.add(new SphereGeometry(2.8, 9, 7), { at: [0, 0.8, 12], scale: [0.9, 0.85, 1.25] }, { color: '#b9b478', top: '#6d8a52' });
  for (const side of [-1, 1]) {
    s.add(new SphereGeometry(0.45, 6, 5), { at: [side * 1.9, 1.6, 13.4] }, { color: '#1b1b2a', vary: 0 });
    s.add(new SphereGeometry(2, 7, 5), { at: [side * 5.6, -0.4, -9], scale: [1.4, 0.3, 1.5] }, { color: '#8a9a5c' });
  }
  const f = new Sculpture();
  f.add(new SphereGeometry(3, 8, 6), { at: [6.5, 0, -1.6], scale: [2.6, 0.22, 1], turn: [0, 0.35, 0] }, { color: '#8a9a5c', top: '#6d8a52' });
  return { body: s.build(), flipper: f.build() };
}

function Turtle({ inner }: { inner: number }) {
  const forms = useMemo(() => turtle(), []);
  const body = useForm(() => forms.body, forms);
  const flipper = useForm(() => forms.flipper, forms);
  const group = useRef<Group>(null);
  const left = useRef<Group>(null);
  const right = useRef<Group>(null);
  useFrame(() => {
    const t = clock.value * 0.05 + 3.4;
    const r = inner + 96 + Math.sin(t * 2) * 30;
    group.current?.position.set(Math.cos(t) * r, 58 + Math.sin(clock.value * 0.4) * 7, Math.sin(t) * r);
    group.current?.rotation.set(Math.cos(clock.value * 0.4) * -0.1, -t, 0.16);
    const beat = Math.sin(clock.value * 1.3) * 0.55;
    if (left.current) left.current.rotation.z = beat;
    if (right.current) right.current.rotation.z = -beat;
  });
  return (
    <group ref={group} scale={1.25}>
      <Form geometry={body} />
      <group ref={left} position={[6, 0, 5]}>
        <Form geometry={flipper} />
      </group>
      <group ref={right} position={[-6, 0, 5]} scale={[-1, 1, 1]}>
        <Form geometry={flipper} />
      </group>
    </group>
  );
}

/** Tanzendes Licht auf dem Meeresgrund. Auf dem Bauplatz bleibt es aus, damit das Raster ruhig bleibt. */
function Caustics({ inner, strength }: { inner: number; strength: number }) {
  const mesh = useRef<Mesh>(null);
  const material = useMemo(
    () =>
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        uniforms: { uTime: clock, uInner: { value: inner }, uStrength: { value: strength } },
        vertexShader: 'varying vec2 vAt; void main() { vAt = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: /* glsl */ `
          uniform float uTime, uInner, uStrength; varying vec2 vAt;
          float web(vec2 p, float t) {
            vec2 i = p; float c = 1.0;
            for (int n = 0; n < 4; n++) {
              float k = t * (1.0 - 3.5 / float(n + 1));
              i = p + vec2(cos(k - i.x) + sin(k + i.y), sin(k - i.y) + cos(k + i.x));
              c += 1.0 / length(vec2(p.x / (sin(i.x + k) / 0.005), p.y / (cos(i.y + k) / 0.005)));
            }
            c = 1.17 - pow(c / 4.0, 1.4);
            return pow(abs(c), 8.0);
          }
          void main() {
            float r = length(vAt);
            float fade = smoothstep(uInner, uInner + 14.0, r) * (1.0 - smoothstep(330.0, 600.0, r));
            float light = clamp(web(mod(vAt * 0.055, 6.28318) - 250.0, uTime * 0.45 + 20.0), 0.0, 1.0);
            gl_FragColor = vec4(vec3(0.85, 1.0, 0.92), light * fade * uStrength);
          }`,
      }),
    [inner, strength],
  );
  useEffect(() => () => material.dispose(), [material]);
  return (
    <mesh ref={mesh} rotation-x={-Math.PI / 2} position-y={-0.1} material={material} renderOrder={-5}>
      <planeGeometry args={[1300, 1300]} />
    </mesh>
  );
}

export function ReefWorld({ size, night }: { size: PlotSize; night: boolean }) {
  const layout = layoutOf('riff', size);
  const inner = plotRadius(size);
  const land = useForm(() => seabed(inner), inner);
  const floor = useForm(() => temple(inner), inner);
  const ruinForm = useForm(() => ruins(layout.columns), layout);
  const corals = useForm(() => reefForms(layout), layout);
  const soft = useForm(() => swaying(layout), layout);
  const ship = useForm(() => wreckForm(layout), layout);
  const bladeForm = useForm(blade);
  const shellForm = useForm(shell);
  const tone = night ? '#3d70a6' : '#d2e6e6';
  return (
    <WorldTone.Provider value={tone}>
      <Sky look={night ? SKY.night : SKY.day} />
      <fog attach="fog" args={night ? ['#0b2f52', 110, 1000] : ['#2fa3bd', 170, 1250]} />
      <hemisphereLight args={night ? ['#5aa9e0', '#123a5a', 0.7] : ['#c8fff6', '#5fa6a0', 0.85]} />
      <mesh geometry={land}>
        <meshLambertMaterial color={tone} vertexColors />
      </mesh>
      <Caustics inner={inner} strength={night ? 0.14 : 0.34} />
      <group position-y={-0.05}>
        <WorldTone.Provider value={night ? '#86abc9' : '#ffffff'}>
          <Form geometry={floor} smooth />
        </WorldTone.Provider>
      </group>
      <Form geometry={ruinForm} />
      <Form geometry={corals} glow={night ? 0.55 : 0.06} />
      <Form geometry={soft} sway={0.045} />
      <Form geometry={ship} />
      <GroundShade spots={layout.columns} size={14} color="#0d3a48" opacity={0.4} />
      <GroundShade spots={layout.branches} size={13} color="#0d3a48" />
      <GroundShade spots={layout.brains} size={13} color="#0d3a48" opacity={0.4} />
      <GroundShade spots={layout.tubes} size={11} color="#0d3a48" />
      <Swarm geometry={bladeForm} spots={layout.grass} colors={['#5fae6c', '#8cc873', '#4a9a78', '#b5cf6a']} />
      <Swarm geometry={shellForm} spots={layout.shells} colors={['#ff8f6b', '#f7c0d0', '#fff1d8', '#e8a24c', '#c49ae0']} />
      {FISH.map((look, i) => (
        <School key={i} look={look} inner={inner} />
      ))}
      <Turtle inner={inner} />
      <LightShafts color={night ? '#5fb0ff' : '#d8fff0'} opacity={night ? 0.1 : 0.2} radius={inner + 40} tilt={0.22} />
      <Motes count={260} area={inner + 300} height={230} size={0.9} color="#e8fffb" opacity={night ? 0.4 : 0.6} rise={9} />
    </WorldTone.Provider>
  );
}
