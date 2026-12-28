'use client';

import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import {
  CapsuleGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  LatheGeometry,
  PlaneGeometry,
  RingGeometry,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  type BufferGeometry,
  type Mesh,
} from 'three';
import { noise2, placing, Sculpture, terrain } from '@/lib/three/sculpt';
import { layoutOf, plotRadius, random, type Layout, type PlotSize, type Spot } from '@/lib/worlds';
import { clock, Form, GroundShade, LightShafts, Motes, Sky, Swarm, useForm, WorldTone, type SkyLook } from './parts';

const TMP = new Color();

const SKY: Record<'day' | 'night', SkyLook> = {
  day: { top: '#5fa9b8', middle: '#eef0c4', bottom: '#8fae6a', orb: { color: '#fff0b8', size: 0.0016, halo: 0.42, at: [0.42, 0.42, 0.36] } },
  night: { top: '#0b1730', middle: '#2c6069', bottom: '#12282c', orb: { color: '#dff3ff', size: 0.0012, halo: 0.28, at: [-0.5, 0.4, -0.6] }, stars: 0.9 },
};

/** Hutfarben: außen am Rand, oben in der Mitte */
const CAPS: [string, string][] = [
  ['#b8321f', '#e8573a'],
  ['#c9681c', '#f2a03d'],
  ['#6d458f', '#a874c4'],
  ['#1f7f7b', '#55bdb0'],
];

function ground(inner: number): BufferGeometry {
  return terrain(
    1500,
    64,
    120,
    (x, z, r) => {
      if (r < 618) return -0.3;
      const t = Math.min(1, (r - 618) / 520);
      return -0.3 + t * t * (3 - 2 * t) * (26 + 22 * noise2(x * 0.006, z * 0.006)) + t * 7 * noise2(x * 0.03, z * 0.03);
    },
    (x, z, r, out: Color) => {
      const n = noise2(x * 0.02, z * 0.02) * 0.5 + noise2(x * 0.075, z * 0.075) * 0.35;
      out.set('#5f8b37').lerp(TMP.set('#8fb04a'), Math.max(0, Math.min(1, 0.5 + n)));
      // Rund um den Platz ist die Erde vom Bauen festgetreten.
      const worn = Math.max(0, 1 - Math.abs(r - inner - 4) / 26);
      out.lerp(TMP.set('#8a6a43'), worn * 0.75);
      if (r > 560) out.lerp(TMP.set('#3f6b34'), Math.min(1, (r - 560) / 300));
    },
  );
}

/** Die Baumscheibe: heller Splint, dunkler Kern, Rinde am Rand. */
function stump(inner: number): BufferGeometry {
  const s = new Sculpture();
  const rand = random(3);
  let r = 0;
  let i = 0;
  while (r < inner - 4) {
    const next = Math.min(inner - 4, r + 2.2 + rand() * 4.6);
    const heart = 1 - r / inner;
    const tone = i % 2 === 0 ? ['#a98a68', '#8b6a4b'] : ['#b89a78', '#997858'];
    s.add(new RingGeometry(r, next, 72, 1).rotateX(-Math.PI / 2), {}, { color: heart > 0.62 ? tone[1]! : tone[0]!, vary: 0.035, seed: i });
    r = next;
    i++;
  }
  // Trockenrisse vom Kern nach außen
  for (const [angle, from, to] of [[0.7, 0.05, 0.42], [2.5, 0.2, 0.7], [4.1, 0.08, 0.5], [5.4, 0.45, 0.9]] as const) {
    const length = (to - from) * inner;
    s.add(new PlaneGeometry(length, 0.9).rotateX(-Math.PI / 2).translate(from * inner + length / 2, 0.012, 0), { turn: [0, angle, 0] }, { color: '#644a34', vary: 0 });
  }
  return s.build();
}

function bark(inner: number): BufferGeometry {
  const s = new Sculpture();
  const rand = random(8);
  const count = Math.round(inner * 0.62);
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const width = ((Math.PI * 2 * inner) / count) * 1.16;
    s.add(
      new DodecahedronGeometry(1, 0),
      { at: [Math.cos(a) * inner, -0.2, Math.sin(a) * inner], turn: [0, -a, 0], scale: [3 + rand() * 1.6, 0.9 + rand() * 0.9, width * 0.62] },
      { color: '#4e3625', top: '#7a573a', rough: 0.3, seed: i, vary: 0.14 },
    );
    if (i % 7 === 3) {
      s.add(new ConeGeometry(3.4, 26 + rand() * 22, 6), { at: [Math.cos(a) * (inner + 12), -0.6, Math.sin(a) * (inner + 12)], turn: [Math.PI / 2, 0, -a + Math.PI / 2 + Math.PI], scale: [1, 1, 0.55] }, { color: '#5b3f2b', top: '#6f4e35', rough: 0.24, seed: i });
    }
  }
  return s.build();
}

function capProfile(width: number, height: number): LatheGeometry {
  const points = [
    [0.12, 0.02],
    [0.62, -0.08],
    [0.97, -0.16],
    [1, -0.06],
    [0.93, 0.22],
    [0.74, 0.56],
    [0.46, 0.84],
    [0.18, 0.98],
    [0, 1],
  ].map(([x, y]) => new Vector2(x! * width, y! * height));
  return new LatheGeometry(points, 16);
}

function stem(height: number, foot: number): LatheGeometry {
  const points = [
    [1.25, 0],
    [1.05, 0.1],
    [0.78, 0.4],
    [0.7, 0.75],
    [0.82, 1],
  ].map(([x, y]) => new Vector2(x! * foot, y! * height));
  return new LatheGeometry(points, 10);
}

/** Alle Pilze einer Art. Hüte und Rest getrennt, denn nachts leuchten nur die Hüte. */
function mushrooms(spots: readonly Spot[]): { bodies: BufferGeometry; caps: BufferGeometry } {
  const bodies = new Sculpture();
  const caps = new Sculpture();
  spots.forEach((spot, i) => {
    const rand = random(100 + i);
    const [edge, top] = CAPS[Math.floor(spot.tint * CAPS.length)]!;
    const cluster = spot.scale > 0.9 ? 3 : 1;
    for (let k = 0; k < cluster; k++) {
      const s = spot.scale * (k === 0 ? 1 : 0.34 + rand() * 0.25);
      const away = k === 0 ? 0 : 8 + rand() * 4;
      const at = spot.turn + k * 2.3;
      const height = (24 + rand() * 12) * s;
      const width = (11 + rand() * 6) * s;
      const lean = (rand() - 0.5) * 0.18;
      const base = placing({ at: [spot.x + Math.cos(at) * away, -0.4, spot.z + Math.sin(at) * away], turn: [lean, at, lean] });
      bodies.add(stem(height, 3 * s), {}, { color: '#cbb793', top: '#f4e8cc', rough: 0.06, seed: i, vary: 0.05 }, base);
      bodies.add(new ConeGeometry(width * 0.8, height * 0.12, 16, 1, true), { at: [0, height * 0.95, 0], turn: [Math.PI, 0, 0] }, { color: '#d9c39c', top: '#a98f68', vary: 0.12 }, base);
      caps.add(capProfile(width, width * 0.72), { at: [0, height, 0] }, { color: edge, top, rough: 0.05, seed: i, vary: 0.06 }, base);
      const dots = Math.round(7 + rand() * 5);
      for (let d = 0; d < dots; d++) {
        const u = 0.16 + (d / dots) * 0.66;
        const turn = d * 2.4 + spot.turn;
        const y = Math.cos(u * 1.45) * width * 0.74;
        caps.add(new SphereGeometry(width * (0.05 + rand() * 0.055), 6, 4), { at: [Math.cos(turn) * width * u * 1.02, height + y, Math.sin(turn) * width * u * 1.02], scale: [1, 0.55, 1] }, { color: '#fbf3dc', vary: 0.02 }, base);
      }
    }
  });
  return { bodies: bodies.build(), caps: caps.build() };
}

function houses(spots: Layout<'wald'>['houses']): { walls: BufferGeometry; lights: BufferGeometry } {
  const walls = new Sculpture();
  const lights = new Sculpture();
  spots.forEach((spot, i) => {
    const [edge, top] = CAPS[[0, 2, 1][i]!]!;
    const size = [1, 0.8, 0.92][i]!;
    const base = placing({ at: [spot.x, -0.4, spot.z], turn: [0, spot.turn, 0], scale: size });
    const body = new LatheGeometry([[14, 0], [13.4, 4], [11.4, 16], [10.4, 26], [11.4, 34]].map(([x, y]) => new Vector2(x!, y!)), 16);
    walls.add(body, {}, { color: '#dcc79d', top: '#f7ecd2', rough: 0.03, seed: i, vary: 0.05 }, base);
    walls.add(capProfile(27, 23), { at: [0, 31, 0], turn: [0.05, 0, -0.04] }, { color: edge, top, rough: 0.045, seed: i, vary: 0.05 }, base);
    for (let d = 0; d < 13; d++) {
      const u = 0.18 + (d / 13) * 0.68;
      const turn = d * 2.4;
      walls.add(new SphereGeometry(1.4 + (d % 3) * 0.7, 7, 5), { at: [Math.cos(turn) * 27 * u, 31 + Math.cos(u * 1.45) * 23.5, Math.sin(turn) * 27 * u], scale: [1, 0.5, 1] }, { color: '#fbf3dc', vary: 0.02 }, base);
    }
    // Tür mit Rahmen, Stufe und Klinke
    walls.add(new CapsuleGeometry(4.6, 8.5, 4, 12), { at: [0, 6.6, 11.4], scale: [1, 1, 0.42] }, { color: '#6b4528', top: '#8d5f38', vary: 0.03 }, base);
    walls.add(new CapsuleGeometry(3.7, 8, 4, 12), { at: [0, 6.2, 12.4], scale: [1, 1, 0.42] }, { color: '#a8623a', top: '#c27a48', vary: 0.03 }, base);
    walls.add(new CylinderGeometry(7, 8, 1.6, 12), { at: [0, 0.6, 16] }, { color: '#8f8a80', top: '#b5afa3' }, base);
    walls.add(new SphereGeometry(0.5, 6, 5), { at: [2.2, 6, 14.2] }, { color: '#e8c45a' }, base);
    walls.add(new CylinderGeometry(2, 2.4, 12, 8), { at: [11, 49, -3], turn: [0, 0, -0.12] }, { color: '#8d8478', top: '#b0a698', rough: 0.05 }, base);
    walls.add(new ConeGeometry(3.2, 3, 8), { at: [11.9, 56.5, -3], turn: [0, 0, -0.12] }, { color: edge, top }, base);
    for (const [angle, y] of [[0.95, 20], [-0.95, 20], [2.5, 17]] as const) {
      const window = placing({ at: [Math.sin(angle) * 10.9, y, Math.cos(angle) * 10.9], turn: [0, angle, 0] }, base);
      lights.add(new CylinderGeometry(2.5, 2.5, 0.8, 14).rotateX(Math.PI / 2), {}, { color: '#ffd577', vary: 0 }, window);
      walls.add(new TorusGeometry(2.7, 0.5, 6, 16), { at: [0, 0, 0.3] }, { color: '#7a5030' }, window);
      walls.add(new CylinderGeometry(0.22, 0.22, 5, 5), { at: [0, 0, 0.6] }, { color: '#7a5030' }, window);
      walls.add(new CylinderGeometry(0.22, 0.22, 5, 5), { at: [0, 0, 0.6], turn: [0, 0, Math.PI / 2] }, { color: '#7a5030' }, window);
    }
  });
  return { walls: walls.build(), lights: lights.build() };
}

function trees(spots: readonly Spot[]): BufferGeometry {
  const s = new Sculpture();
  const LEAVES: [string, string][] = [['#2f6b39', '#6fae49'], ['#3b7a3c', '#93bf52'], ['#2b6446', '#58a865'], ['#6b7f2f', '#c2b84e']];
  spots.forEach((spot, i) => {
    const rand = random(300 + i);
    const base = placing({ at: [spot.x, -0.5, spot.z], turn: [0, spot.turn, 0], scale: spot.scale });
    const height = 52 + rand() * 26;
    const lean = (rand() - 0.5) * 0.14;
    s.add(new CylinderGeometry(2.8, 6, height, 8, 4).translate(0, height / 2, 0), { turn: [lean, 0, lean] }, { color: '#54392a', top: '#80603f', rough: 0.09, seed: i, vary: 0.1 }, base);
    for (let k = 0; k < 4; k++) {
      s.add(new ConeGeometry(2.6, 13, 5), { at: [Math.cos(k * 1.57 + 0.4) * 5.6, 2, Math.sin(k * 1.57 + 0.4) * 5.6], turn: [Math.sin(k * 1.57 + 0.4) * 1.15, 0, -Math.cos(k * 1.57 + 0.4) * 1.15 + Math.PI] }, { color: '#54392a', rough: 0.12, seed: k }, base);
    }
    const [low, high] = LEAVES[Math.floor(spot.tint * LEAVES.length)]!;
    const blobs = 6;
    for (let k = 0; k < blobs; k++) {
      const a = (k / (blobs - 1)) * Math.PI * 2;
      const last = k === blobs - 1;
      const r = last ? 0 : 13 + rand() * 5;
      const size = last ? 21 : 13 + rand() * 6;
      s.add(new IcosahedronGeometry(size, 1), { at: [Math.cos(a) * r, height + (last ? 13 : rand() * 9 - 3), Math.sin(a) * r], scale: [1, 0.78, 1] }, { color: low, top: high, rough: 0.2, seed: i * 9 + k, vary: 0.09 }, base);
    }
  });
  return s.build();
}

function giants(spots: readonly Spot[]): BufferGeometry {
  const s = new Sculpture();
  spots.forEach((spot, i) => {
    const rand = random(700 + i);
    const base = placing({ at: [spot.x, 0, spot.z], turn: [0, spot.turn, 0], scale: [spot.scale, 1, spot.scale] });
    s.add(new CylinderGeometry(19, 32, 620, 9, 7).translate(0, 300, 0), { turn: [(rand() - 0.5) * 0.06, 0, (rand() - 0.5) * 0.06] }, { color: '#4b3a2c', top: '#6e5a41', rough: 0.09, seed: i, vary: 0.1 }, base);
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2 + rand();
      s.add(new ConeGeometry(12, 92, 6), { at: [Math.cos(a) * 34, 22, Math.sin(a) * 34], turn: [Math.sin(a) * 0.62, 0, -Math.cos(a) * 0.62 + 0] }, { color: '#47372a', top: '#5f4d38', rough: 0.12, seed: k }, base);
      const y = 210 + rand() * 260;
      s.add(new IcosahedronGeometry(62 + rand() * 40, 1), { at: [Math.cos(a) * 62, y, Math.sin(a) * 62], scale: [1, 0.6, 1] }, { color: '#2c5e36', top: '#5f9a48', rough: 0.22, seed: i * 7 + k, vary: 0.08 }, base);
    }
  });
  return s.build();
}

function rocksAndLog(spots: readonly Spot[], log: Spot): BufferGeometry {
  const s = new Sculpture();
  spots.forEach((spot, i) => {
    s.add(new IcosahedronGeometry(4, 1), { at: [spot.x, spot.scale * 0.7, spot.z], turn: [0, spot.turn, 0], scale: [spot.scale * 1.15, spot.scale * 0.78, spot.scale] }, { color: '#6f7468', top: '#a3a58f', rough: 0.3, seed: i, vary: 0.08 });
    s.add(new IcosahedronGeometry(3.3, 1), { at: [spot.x, spot.scale * 1.75, spot.z], turn: [0, spot.turn, 0], scale: [spot.scale * 1.05, spot.scale * 0.5, spot.scale * 0.9] }, { color: '#5f8b37', top: '#93b84f', rough: 0.25, seed: i });
  });
  const base = placing({ at: [log.x, 5.4, log.z], turn: [0, log.turn, Math.PI / 2] });
  s.add(new CylinderGeometry(6, 7, 46, 11, 4, true), {}, { color: '#5a3f2b', top: '#7b5a3c', rough: 0.09, vary: 0.12 }, base);
  for (const y of [-23, 23]) {
    s.add(new CylinderGeometry(6.2, 6.2, 0.6, 14), { at: [0, y, 0] }, { color: '#c79a63', vary: 0.03 }, base);
    s.add(new CylinderGeometry(3, 3, 0.8, 12), { at: [0, y, 0] }, { color: '#9d6e3f', vary: 0.03 }, base);
  }
  s.add(new IcosahedronGeometry(6, 1), { at: [5, 3, 0], scale: [0.5, 2.4, 0.95] }, { color: '#5f8b37', top: '#86ad48', rough: 0.24 }, base);
  return s.build();
}

function pondForm(pond: Spot): { rim: BufferGeometry; pads: BufferGeometry } {
  const rim = new Sculpture();
  const pads = new Sculpture();
  const rand = random(41);
  for (let i = 0; i < 46; i++) {
    const a = (i / 46) * Math.PI * 2;
    const r = 46 + noise2(Math.cos(a) * 3, Math.sin(a) * 3) * 4;
    const s = 2.2 + rand() * 2.8;
    rim.add(new DodecahedronGeometry(1, 0), { at: [pond.x + Math.cos(a) * r, 0.4, pond.z + Math.sin(a) * r], turn: [rand(), rand() * 6, 0], scale: [s, s * 0.62, s] }, { color: '#737869', top: '#aaac96', rough: 0.2, seed: i });
    if (i % 3 === 0) {
      const x = pond.x + Math.cos(a) * (r + 4);
      const z = pond.z + Math.sin(a) * (r + 4);
      for (let k = 0; k < 4; k++) {
        const h = 15 + rand() * 13;
        const ox = (rand() - 0.5) * 5;
        const oz = (rand() - 0.5) * 5;
        rim.add(new CylinderGeometry(0.22, 0.4, h, 4).translate(0, h / 2, 0), { at: [x + ox, 0, z + oz], turn: [(rand() - 0.5) * 0.2, 0, (rand() - 0.5) * 0.2] }, { color: '#4d7d38', top: '#8fae4c' });
        if (k < 2) rim.add(new CapsuleGeometry(0.75, 3.4, 3, 7), { at: [x + ox, h, z + oz] }, { color: '#6d4327', top: '#8b5a35' });
      }
    }
  }
  for (let i = 0; i < 13; i++) {
    const a = rand() * 6.28;
    const r = 8 + rand() * 30;
    const s = 3 + rand() * 3.4;
    const at: [number, number, number] = [pond.x + Math.cos(a) * r, 0.18 + i * 0.012, pond.z + Math.sin(a) * r];
    pads.add(new CircleGeometry(1, 14, 0.3, 5.7).rotateX(-Math.PI / 2), { at, turn: [0, rand() * 6, 0], scale: s }, { color: i % 2 ? '#4f8d45' : '#6ca650', vary: 0.03 });
    if (i % 3 === 0) {
      for (let k = 0; k < 7; k++) {
        pads.add(new ConeGeometry(0.7, 2.6, 4), { at: [at[0] + Math.cos(k * 0.9) * 0.9, 1.2, at[2] + Math.sin(k * 0.9) * 0.9], turn: [Math.sin(k * 0.9) * 0.6, 0, -Math.cos(k * 0.9) * 0.6] }, { color: '#e58bb0', top: '#fff0f4' });
      }
    }
  }
  return { rim: rim.build(), pads: pads.build() };
}

function fern(): BufferGeometry {
  const s = new Sculpture();
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const base = placing({ turn: [0, a, 0] });
    for (let k = 0; k < 4; k++) {
      const t = k / 4;
      s.add(new PlaneGeometry(4.6 * (1 - t * 0.72), 4.4).rotateX(-Math.PI / 2), { at: [0, 1.5 + Math.sin(t * 2.4) * 6.4, 1.6 + t * 13], turn: [-0.75 + t * 1.5, 0, 0] }, { color: '#9c9c9c', top: '#e8e8e8', vary: 0.1, seed: k }, base);
    }
  }
  return s.build();
}

function tuft(): BufferGeometry {
  const s = new Sculpture();
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05;
    s.add(new ConeGeometry(0.42, 5 + (i % 3) * 1.8, 3).translate(0, 2.5, 0), { at: [Math.cos(a) * 1.1, -0.3, Math.sin(a) * 1.1], turn: [Math.sin(a) * 0.3, a, -Math.cos(a) * 0.3] }, { color: '#8a8a8a', top: '#ffffff' });
  }
  return s.build();
}

function blossom(): BufferGeometry {
  const s = new Sculpture();
  s.add(new CylinderGeometry(0.12, 0.18, 4.6, 4).translate(0, 2.3, 0), {}, { color: '#4a7a36' });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    s.add(new SphereGeometry(0.78, 6, 4), { at: [Math.cos(a) * 0.95, 4.7, Math.sin(a) * 0.95], scale: [1, 0.42, 1] }, { color: '#ffffff', vary: 0.02 });
  }
  s.add(new SphereGeometry(0.55, 6, 4), { at: [0, 4.95, 0] }, { color: '#ffd765' });
  return s.build();
}

function tiny(): BufferGeometry {
  const s = new Sculpture();
  for (const [x, z, k] of [[0, 0, 1], [2.1, 0.8, 0.66], [-1.2, 1.7, 0.5]] as const) {
    s.add(new CylinderGeometry(0.42 * k, 0.56 * k, 3.6 * k, 6).translate(0, 1.8 * k, 0), { at: [x, 0, z] }, { color: '#f0e4c8' });
    s.add(capProfile(1.9 * k, 1.5 * k), { at: [x, 3.4 * k, z] }, { color: '#dddddd', top: '#ffffff' });
  }
  return s.build();
}

const WINGS = ['#f2b33d', '#6fb7e6', '#f4efe2', '#e07ab0', '#ef7d45'];

function Butterfly({ seed, radius }: { seed: number; radius: number }) {
  const group = useRef<Group>(null);
  const left = useRef<Mesh>(null);
  const right = useRef<Mesh>(null);
  const way = useMemo(() => {
    const rand = random(seed * 77);
    return { r: radius + 10 + rand() * 60, y: 9 + rand() * 13, speed: 0.12 + rand() * 0.1, phase: rand() * 6.28, bob: 2 + rand() * 3 };
  }, [seed, radius]);
  useFrame(() => {
    const t = clock.value * way.speed + way.phase;
    const wobble = Math.sin(t * 5.3) * 12;
    group.current?.position.set(Math.cos(t) * (way.r + wobble), way.y + Math.sin(t * 9) * way.bob, Math.sin(t) * (way.r + wobble));
    if (group.current) group.current.rotation.y = -t + Math.sin(t * 5.3) * 0.5;
    const flap = Math.sin(clock.value * 13 + seed) * 0.95;
    if (left.current) left.current.rotation.z = flap;
    if (right.current) right.current.rotation.z = -flap;
  });
  const color = WINGS[seed % WINGS.length]!;
  return (
    <group ref={group} scale={1.5}>
      <mesh ref={left}>
        <circleGeometry args={[1.1, 5, Math.PI / 2, Math.PI]} />
        <meshBasicMaterial color={color} side={DoubleSide} />
      </mesh>
      <mesh ref={right}>
        <circleGeometry args={[1.1, 5, -Math.PI / 2, Math.PI]} />
        <meshBasicMaterial color={color} side={DoubleSide} />
      </mesh>
    </group>
  );
}

export function ForestWorld({ size, night }: { size: PlotSize; night: boolean }) {
  const layout = layoutOf('wald', size);
  const inner = plotRadius(size);
  const land = useForm(() => ground(inner), inner);
  const disc = useForm(() => stump(inner), inner);
  const rim = useForm(() => bark(inner), inner);
  const caps = useMemo(() => mushrooms(layout.mushrooms), [layout]);
  const capForm = useForm(() => caps.caps, caps);
  const bodyForm = useForm(() => caps.bodies, caps);
  const home = useMemo(() => houses(layout.houses), [layout]);
  const wallForm = useForm(() => home.walls, home);
  const windowForm = useForm(() => home.lights, home);
  const treeForm = useForm(() => trees(layout.trees), layout);
  const giantForm = useForm(() => giants(layout.giants), layout);
  const rockForm = useForm(() => rocksAndLog(layout.rocks, layout.log), layout);
  const water = useMemo(() => pondForm(layout.pond), [layout]);
  const pondRim = useForm(() => water.rim, water);
  const pondPads = useForm(() => water.pads, water);
  const fernForm = useForm(fern);
  const tuftForm = useForm(tuft);
  const flowerForm = useForm(blossom);
  const tinyForm = useForm(tiny);
  const tone = night ? '#7ba6bb' : '#d9e0cc';
  return (
    <WorldTone.Provider value={tone}>
      <Sky look={night ? SKY.night : SKY.day} />
      <fog attach="fog" args={night ? ['#1f5058', 200, 1250] : ['#d3dfa9', 240, 1500]} />
      <hemisphereLight args={night ? ['#7fb4d8', '#1f3a2c', 0.62] : ['#eef4da', '#5d7a3a', 0.78]} />
      <mesh geometry={land}>
        <meshLambertMaterial color={tone} vertexColors />
      </mesh>
      <group position-y={-0.05}>
        <WorldTone.Provider value={night ? '#8fa6b8' : '#ffffff'}>
          <Form geometry={disc} smooth />
        </WorldTone.Provider>
      </group>
      <Form geometry={rim} />
      <Form geometry={bodyForm} />
      <Form geometry={capForm} glow={night ? 0.75 : 0} />
      <Form geometry={wallForm} />
      <Form geometry={windowForm} glow={night ? 1.6 : 0.35} />
      <Form geometry={treeForm} />
      <Form geometry={giantForm} />
      <Form geometry={rockForm} />
      <mesh position={[layout.pond.x, 0, layout.pond.z]} rotation-x={-Math.PI / 2}>
        <circleGeometry args={[46, 40]} />
        <meshStandardMaterial color={night ? '#17464f' : '#4aa3a0'} roughness={0.12} metalness={0.25} />
      </mesh>
      <Form geometry={pondRim} />
      <Form geometry={pondPads} smooth />
      <GroundShade spots={layout.mushrooms} size={17} />
      <GroundShade spots={layout.trees} size={34} />
      <GroundShade spots={layout.houses} size={34} />
      <GroundShade spots={layout.rocks} size={7.5} />
      <Swarm geometry={fernForm} spots={layout.ferns} colors={['#4f8f3f', '#6aa647', '#3f7d45', '#85b04a']} />
      <Swarm geometry={tuftForm} spots={layout.grass} colors={['#7fae45', '#99bf4f', '#6b9c3e', '#b3c95c']} />
      <Swarm geometry={flowerForm} spots={layout.flowers} colors={['#ffffff', '#f7c6d8', '#ffe28a', '#c9b3ef', '#f79a7a']} />
      <Swarm geometry={tinyForm} spots={layout.small} colors={['#e2543a', '#f0a441', '#b98ad0', '#7fd0c4']} glow={night ? 1 : 0} />
      {!night && <LightShafts color="#fff2b0" opacity={0.17} radius={inner + 60} />}
      {!night && Array.from({ length: 9 }, (_, i) => <Butterfly key={i} seed={i + 1} radius={inner} />)}
      <Motes count={night ? 620 : 240} area={inner + 330} height={night ? 60 : 80} size={night ? 2.1 : 0.55} color={night ? '#e9ff8a' : '#fff6c4'} opacity={night ? 0.95 : 0.5} blink={night} />
    </WorldTone.Provider>
  );
}
