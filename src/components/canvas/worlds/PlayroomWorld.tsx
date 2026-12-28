'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import {
  AdditiveBlending,
  BoxGeometry,
  CanvasTexture,
  CapsuleGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  FrontSide,
  Group,
  LatheGeometry,
  PlaneGeometry,
  RingGeometry,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector2,
  type BufferGeometry,
  type Matrix4,
} from 'three';
import { placing, Sculpture, spike } from '@/lib/three/sculpt';
import { layoutOf, plotRadius, random, ROOM, trackRadius, type Layout, type PlotSize } from '@/lib/worlds';
import { clock, Form, GroundShade, Motes, Sky, useForm, WorldTone, type SkyLook } from './parts';

/** Nur zu sehen, wenn die Kamera außerhalb des Zimmers ist. */
const SKY: Record<'day' | 'night', SkyLook> = {
  day: { top: '#d9c8b4', middle: '#efe2cf', bottom: '#c9b59d' },
  night: { top: '#161a30', middle: '#262a45', bottom: '#12142a' },
};

const HEIGHT = 520;
const RED = { color: '#c23a31', top: '#e25a4c', vary: 0.03 } as const;
const BLUE = { color: '#2e6da8', top: '#5796d0', vary: 0.03 } as const;
const GREEN = { color: '#3a8a55', top: '#66b57c', vary: 0.03 } as const;
const YELLOW = { color: '#dda52f', top: '#f7cd5c', vary: 0.03 } as const;
const CREAM = { color: '#e8dcc6', top: '#fbf5e8', vary: 0.03 } as const;
const PINE = { color: '#c69a66', top: '#e3bd89', vary: 0.05 } as const;
const PAINTS = [RED, BLUE, GREEN, YELLOW] as const;

/** Dielenboden bis zu den Wänden */
function floorboards(): BufferGeometry {
  const s = new Sculpture();
  const rand = random(7);
  const width = 40;
  for (let x = -ROOM; x < ROOM; x += width) {
    let z = -ROOM - rand() * 200;
    while (z < ROOM) {
      const length = 260 + rand() * 240;
      const from = Math.max(-ROOM, z);
      const to = Math.min(ROOM, z + length);
      if (to > from) {
        const tone = ['#a87a4e', '#b38556', '#9f7248', '#ba8d5e'][Math.floor(rand() * 4)]!;
        s.add(new PlaneGeometry(width - 0.7, to - from - 0.7, 1, 6).rotateX(-Math.PI / 2), { at: [x + width / 2, 0, (from + to) / 2] }, { color: tone, vary: 0.05, seed: Math.round(x + z) });
      }
      z += length;
    }
  }
  s.add(new PlaneGeometry(ROOM * 2, ROOM * 2).rotateX(-Math.PI / 2), { at: [0, -0.06, 0] }, { color: '#5b3f27', vary: 0 });
  return s.build();
}

/** Runder Teppich mit bunten Ringen, Stern und Fransen */
function rug(inner: number): BufferGeometry {
  const s = new Sculpture();
  const bands: [number, string][] = [
    [0.3, '#7fa3b8'],
    [0.36, '#e6d9bf'],
    [0.55, '#9db4a0'],
    [0.59, '#e6d9bf'],
    [0.8, '#c99a80'],
    [0.84, '#e6d9bf'],
    [1, '#6f8ca6'],
  ];
  let from = 0;
  for (const [to, color] of bands) {
    const rings = Math.max(2, Math.round(((to - from) * inner) / 7));
    for (let k = 0; k < rings; k++) {
      const [r0, r1] = [from + ((to - from) * k) / rings, from + ((to - from) * (k + 1)) / rings];
      s.add(new RingGeometry(r0 * inner, r1 * inner, 90, 1).rotateX(-Math.PI / 2), {}, { color, vary: 0.035, seed: k });
    }
    from = to;
  }
  for (let i = 0; i < 10; i++) {
    const size = inner * 0.24;
    s.add(spike(size * 0.62, size).translate(0, 0.02, 0), { turn: [0, (i / 5) * Math.PI, 0], scale: i < 5 ? 1 : 0.55 }, { color: '#e6d9bf', vary: 0 });
  }
  const dots = Math.round(inner / 9);
  for (let i = 0; i < dots; i++) {
    const a = (i / dots) * Math.PI * 2;
    s.add(new CircleGeometry(inner * 0.035, 18).rotateX(-Math.PI / 2), { at: [Math.cos(a) * inner * 0.92, 0.02, Math.sin(a) * inner * 0.92] }, { color: i % 2 ? '#dfb45c' : '#c97f69', vary: 0 });
  }
  const fringe = Math.round(inner * 1.7);
  for (let i = 0; i < fringe; i++) {
    const a = (i / fringe) * Math.PI * 2;
    s.add(new BoxGeometry(5, 0.4, 1.3), { at: [Math.cos(a) * (inner + 2), -0.3, Math.sin(a) * (inner + 2)], turn: [0, -a + Math.sin(i * 7) * 0.2, 0] }, { color: '#e6d9bf', vary: 0.04, seed: i });
  }
  return s.build();
}

function rails(radius: number): BufferGeometry {
  const s = new Sculpture();
  const pieces = 24;
  for (let i = 0; i < pieces; i++) {
    const from = (i / pieces) * Math.PI * 2 + 0.004;
    const arc = (Math.PI * 2) / pieces - 0.008;
    const tone = i % 2 ? { color: '#c79c68', vary: 0.03 } : { color: '#d4ab78', vary: 0.03 };
    for (const [a, b, y] of [[-8, 8, 1], [-5.2, -3, 1.5], [3, 5.2, 1.5]] as const) {
      const flat = new RingGeometry(radius + a, radius + b, 10, 1, from, arc).rotateX(-Math.PI / 2);
      if (y === 1) {
        s.add(flat, { at: [0, y, 0] }, tone);
        for (const r of [a, b]) s.add(new CylinderGeometry(radius + r, radius + r, 1.4, 10, 1, true, -from - arc + Math.PI / 2, arc), { at: [0, 0.3, 0] }, { color: '#a87f50', vary: 0.02 });
      } else s.add(flat, { at: [0, y - 0.44, 0] }, { color: '#94693d', vary: 0.02 });
    }
  }
  return s.build();
}

function wheels(s: Sculpture, base: Matrix4, xs: readonly number[]) {
  for (const x of xs) for (const z of [-4.6, 4.6]) {
    s.add(new CylinderGeometry(2.5, 2.5, 1.5, 16).rotateX(Math.PI / 2), { at: [x, 2.5, z] }, { color: '#4b3728', top: '#6a4f3b' }, base);
    s.add(new CylinderGeometry(0.9, 0.9, 1.8, 10).rotateX(Math.PI / 2), { at: [x, 2.5, z] }, YELLOW, base);
  }
}

const CARS: ((s: Sculpture, base: Matrix4) => void)[] = [
  (s, base) => {
    s.add(new BoxGeometry(20, 2.6, 8.6), { at: [0, 4.4, 0] }, { color: '#3b4350', top: '#5a6474' }, base);
    s.add(new CylinderGeometry(3.7, 3.7, 12, 18).rotateZ(Math.PI / 2), { at: [3, 9, 0] }, GREEN, base);
    s.add(new CylinderGeometry(3.9, 3.9, 1.4, 18).rotateZ(Math.PI / 2), { at: [9, 9, 0] }, YELLOW, base);
    s.add(new BoxGeometry(6.6, 10.4, 8), { at: [-6.4, 10.4, 0] }, RED, base);
    s.add(new BoxGeometry(8.6, 1.2, 10), { at: [-6.4, 16.2, 0] }, YELLOW, base);
    s.add(new CylinderGeometry(1.7, 1.2, 5.4, 12), { at: [5.8, 14.6, 0] }, { color: '#3b4350', top: '#5a6474' }, base);
    s.add(new SphereGeometry(1.7, 10, 7), { at: [1, 13, 0] }, YELLOW, base);
    wheels(s, base, [-6.4, 0.4, 6.6]);
  },
  (s, base) => {
    s.add(new BoxGeometry(17, 1.8, 8.4), { at: [0, 4.4, 0] }, BLUE, base);
    for (const z of [-4, 4]) s.add(new BoxGeometry(17, 4.6, 0.9), { at: [0, 7, z] }, BLUE, base);
    for (const x of [-8, 8]) s.add(new BoxGeometry(0.9, 4.6, 8), { at: [x, 7, 0] }, BLUE, base);
    for (let k = 0; k < 8; k++) s.add(new BoxGeometry(3.8, 3.8, 3.8), { at: [-5.8 + (k % 4) * 3.9, 8 + (k > 3 ? 2.6 : 0), k > 3 ? 1.6 : -1.6], turn: [0, k * 0.5, 0] }, PAINTS[k % 4]!, base);
    wheels(s, base, [-5, 5]);
  },
  (s, base) => {
    s.add(new BoxGeometry(17, 1.8, 8.4), { at: [0, 4.4, 0] }, YELLOW, base);
    for (const y of [7, 10]) for (const z of [-2.2, 2.2]) if (y === 7 || z > 0) s.add(new CylinderGeometry(1.8, 1.8, 15, 12).rotateZ(Math.PI / 2), { at: [0, y, y === 7 ? z : 0] }, PINE, base);
    wheels(s, base, [-5, 5]);
  },
  (s, base) => {
    s.add(new BoxGeometry(17, 1.8, 8.4), { at: [0, 4.4, 0] }, RED, base);
    s.add(new BoxGeometry(15, 7, 7.4), { at: [0, 8.8, 0] }, CREAM, base);
    s.add(new CylinderGeometry(4.3, 4.3, 17, 14, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2), { at: [0, 12, 0], scale: [1, 0.5, 1] }, RED, base);
    for (const x of [-4.4, 0, 4.4]) s.add(new BoxGeometry(2.6, 3.2, 7.7), { at: [x, 9.6, 0] }, { color: '#41607a', top: '#8fb9d8' }, base);
    wheels(s, base, [-5, 5]);
  },
];

function carForm(i: number): BufferGeometry {
  const s = new Sculpture();
  CARS[i]!(s, placing({}));
  s.add(new CylinderGeometry(0.5, 0.5, 5, 6).rotateZ(Math.PI / 2), { at: [-11, 4.4, 0] }, { color: '#4b3728' });
  return s.build();
}

/** Die Holzeisenbahn fährt um den Teppich. */
function Train({ radius }: { radius: number }) {
  const a = useForm(() => carForm(0));
  const b = useForm(() => carForm(1));
  const c = useForm(() => carForm(2));
  const d = useForm(() => carForm(3));
  const cars = useRef<(Group | null)[]>([]);
  useFrame(() => {
    cars.current.forEach((car, i) => {
      if (!car) return;
      const at = (clock.value * 15 - i * 22) / radius;
      car.position.set(Math.cos(at) * radius, 1.1, -Math.sin(at) * radius);
      car.rotation.y = at + Math.PI / 2;
    });
  });
  return (
    <>
      {[a, b, c, d].map((form, i) => (
        <group key={i} ref={(g) => void (cars.current[i] = g)}>
          <Form geometry={form} />
        </group>
      ))}
    </>
  );
}

function toys(layout: Layout<'zimmer'>): BufferGeometry {
  const s = new Sculpture();
  const { teddy, ball, castleBlocks, books, robot, rings } = layout;

  // Teddybär, sitzend
  const FUR = { color: '#93612f', top: '#c8924f', rough: 0.035, vary: 0.05 } as const;
  const SOFT = { color: '#dcb983', top: '#f1d8ab', rough: 0.02, vary: 0.03 } as const;
  const bear = placing({ at: [teddy.x, -0.4, teddy.z], turn: [0, teddy.turn, 0] });
  s.add(new SphereGeometry(21, 24, 18), { at: [0, 21, 0], scale: [1, 1.12, 0.9] }, FUR, bear);
  s.add(new SphereGeometry(14, 20, 14), { at: [0, 20, 11.4], scale: [1, 1.1, 0.72] }, SOFT, bear);
  s.add(new SphereGeometry(16, 24, 18), { at: [0, 55, 2], scale: [1.06, 0.96, 0.96] }, FUR, bear);
  s.add(new SphereGeometry(7, 16, 12), { at: [0, 51, 15], scale: [1.1, 0.8, 0.9] }, SOFT, bear);
  s.add(new SphereGeometry(2.2, 10, 8), { at: [0, 54, 21], scale: [1.3, 0.9, 0.8] }, { color: '#33241b' }, bear);
  for (const x of [-1, 1]) {
    s.add(new SphereGeometry(6, 14, 10), { at: [x * 12.6, 68, 1], scale: [1, 1, 0.6] }, FUR, bear);
    s.add(new SphereGeometry(3.8, 12, 8), { at: [x * 12.6, 68, 3.4], scale: [1, 1, 0.5] }, SOFT, bear);
    s.add(new SphereGeometry(1.6, 10, 8), { at: [x * 5.8, 59, 16.4] }, { color: '#241a14' }, bear);
    s.add(new CapsuleGeometry(6, 16, 5, 14), { at: [x * 20, 30, 9], turn: [-0.75, 0, x * 0.5] }, FUR, bear);
    s.add(new CapsuleGeometry(8, 15, 5, 14), { at: [x * 14, 8, 20], turn: [Math.PI / 2, 0, x * -0.3] }, FUR, bear);
    s.add(new SphereGeometry(7, 14, 10), { at: [x * 17.4, 9, 34], scale: [1, 1.05, 0.4] }, SOFT, bear);
  }
  s.add(new SphereGeometry(3, 10, 8), { at: [0, 41, 16], scale: [1, 1, 0.8] }, RED, bear);
  for (const x of [-1, 1]) s.add(new ConeGeometry(5.4, 10, 10), { at: [x * 6.6, 41, 15.4], turn: [0, 0, x * (Math.PI / 2)], scale: [1, 1, 0.5] }, RED, bear);

  for (let k = 0; k < 8; k++) s.add(new SphereGeometry(16, 5, 20, (k / 8) * Math.PI * 2, Math.PI / 4), { at: [ball.x, 15.6, ball.z], turn: [0.5, 0, 0.35] }, k % 2 ? CREAM : PAINTS[(k / 2) % 4]!);

  // Burg aus Bauklötzen
  const block = placing({ at: [castleBlocks.x, -0.4, castleBlocks.z], turn: [0, castleBlocks.turn, 0] });
  for (const x of [-15, 15]) {
    s.add(new BoxGeometry(11, 11, 11), { at: [x, 5.5, 0] }, x < 0 ? BLUE : RED, block);
    s.add(new BoxGeometry(11, 11, 11), { at: [x, 16.6, 0], turn: [0, 0.06, 0] }, x < 0 ? YELLOW : GREEN, block);
    s.add(new CylinderGeometry(5.4, 5.4, 9, 20), { at: [x, 26.7, 0] }, PINE, block);
    s.add(new ConeGeometry(7, 12, 20), { at: [x, 37.3, 0] }, x < 0 ? RED : BLUE, block);
  }
  s.add(new BoxGeometry(42, 5.4, 9), { at: [0, 24.6, -9.6] }, GREEN, block);
  for (const x of [-15, 0, 15]) s.add(new BoxGeometry(8, 21.6, 8), { at: [x, 10.8, -10.6] }, PINE, block);
  s.add(new CylinderGeometry(9, 9, 8, 24, 1, false, 0, Math.PI).rotateX(-Math.PI / 2).rotateZ(Math.PI / 2 - Math.PI / 2), { at: [0, 27.4, -9.6] }, YELLOW, block);

  // Bücherstapel
  const pile = placing({ at: [books.x, -0.4, books.z], turn: [0, books.turn, 0] });
  [[44, 6.4, 32, RED, 0], [40, 4.6, 30, GREEN, 0.16], [36, 6, 27, BLUE, -0.12], [33, 3.4, 25, YELLOW, 0.3]].reduce((y, entry) => {
    const [w, h, d, paint, turn] = entry as [number, number, number, typeof RED, number];
    const book = placing({ at: [0, y, 0], turn: [0, turn, 0] }, pile);
    s.add(new BoxGeometry(w - 1.6, h - 1, d - 1.6), { at: [0.8, h / 2, 0] }, { color: '#e9e0cb', top: '#fffaf0' }, book);
    for (const at of [0.35, h - 0.35]) s.add(new BoxGeometry(w, 0.7, d), { at: [0, at, 0] }, paint, book);
    s.add(new BoxGeometry(0.8, h, d), { at: [-w / 2 + 0.4, h / 2, 0] }, paint, book);
    return y + h;
  }, 0);

  // Blechroboter
  const bot = placing({ at: [robot.x, -0.4, robot.z], turn: [0, robot.turn, 0] });
  const TIN = { color: '#7f93a3', top: '#c5d3dd', vary: 0.03 } as const;
  s.add(new BoxGeometry(20, 21, 13), { at: [0, 24, 0] }, TIN, bot);
  s.add(new BoxGeometry(14, 11, 11), { at: [0, 42, 0] }, TIN, bot);
  s.add(new CylinderGeometry(2.6, 2.6, 4, 12), { at: [0, 36, 0] }, { color: '#4d5a66' }, bot);
  s.add(new CylinderGeometry(0.4, 0.4, 7, 6), { at: [0, 50.6, 0] }, { color: '#4d5a66' }, bot);
  s.add(new SphereGeometry(1.7, 10, 8), { at: [0, 54.8, 0] }, RED, bot);
  s.add(new BoxGeometry(8, 1.6, 0.6), { at: [0, 38.6, 5.7] }, RED, bot);
  for (const x of [-1, 1]) {
    s.add(new CylinderGeometry(2.1, 2.1, 0.8, 16).rotateX(Math.PI / 2), { at: [x * 3.4, 43.6, 5.7] }, YELLOW, bot);
    s.add(new CylinderGeometry(0.9, 0.9, 1.2, 12).rotateX(Math.PI / 2), { at: [x * 3.4, 43.6, 5.8] }, { color: '#26303a' }, bot);
    s.add(new BoxGeometry(7, 13, 8), { at: [x * 5.4, 7, 0] }, { color: '#4d5a66', top: '#74838f' }, bot);
    s.add(new BoxGeometry(8, 3.6, 12), { at: [x * 5.4, 1.8, 1.6] }, RED, bot);
    s.add(new CapsuleGeometry(2.3, 12, 4, 10), { at: [x * 13, 25, 2], turn: [-0.35, 0, x * 0.12] }, { color: '#4d5a66', top: '#74838f' }, bot);
    s.add(new TorusGeometry(2.7, 1, 6, 12, 4.6), { at: [x * 14, 14.8, 6], turn: [0, Math.PI / 2, 0.4] }, RED, bot);
    s.add(new CylinderGeometry(1.7, 1.7, 1, 14).rotateX(Math.PI / 2), { at: [x * 5, 27, 6.8] }, x < 0 ? GREEN : YELLOW, bot);
  }
  s.add(new CylinderGeometry(4, 4, 1, 18).rotateX(Math.PI / 2), { at: [0, 20, 6.7] }, CREAM, bot);

  // Ringpyramide
  const tower = placing({ at: [rings.x, -0.4, rings.z] });
  s.add(new CylinderGeometry(14, 14.6, 3, 26), { at: [0, 1.5, 0] }, PINE, tower);
  [RED, YELLOW, GREEN, BLUE, RED].forEach((paint, k) => s.add(new TorusGeometry(9.4 - k * 1.25, 3.2 - k * 0.2, 12, 28).rotateX(Math.PI / 2), { at: [0, 6 + k * 5.6, 0] }, paint, tower));
  s.add(new SphereGeometry(4, 16, 12), { at: [0, 35.4, 0] }, YELLOW, tower);

  layout.cubes.forEach((spot, i) => {
    const base = placing({ at: [spot.x, -0.4, spot.z], turn: [0, spot.turn, 0], scale: spot.scale });
    const paint = PAINTS[i % 4]!;
    s.add(new BoxGeometry(9, 9, 9), { at: [0, 4.5, 0] }, PINE, base);
    for (const [at, turn] of [[[0, 4.5, 4.56], [0, 0, 0]], [[0, 4.5, -4.56], [0, Math.PI, 0]], [[4.56, 4.5, 0], [0, Math.PI / 2, 0]], [[-4.56, 4.5, 0], [0, -Math.PI / 2, 0]], [[0, 9.06, 0], [-Math.PI / 2, 0, 0]]] as [[number, number, number], [number, number, number]][]) {
      s.add(new RingGeometry(4.6, 5.7, 4, 1, Math.PI / 4), { at, turn }, paint, base);
      s.add(i % 3 === 0 ? new CircleGeometry(2.4, 20) : i % 3 === 1 ? new CircleGeometry(2.8, 3, Math.PI / 2) : new CircleGeometry(2.7, 5, Math.PI / 2), { at, turn }, paint, base);
    }
  });
  layout.crayons.forEach((spot, i) => {
    const paint = PAINTS[(i + 1) % 4]!;
    const base = placing({ at: [spot.x, 1.1, spot.z], turn: [0, spot.turn, 0], scale: spot.scale });
    s.add(new CylinderGeometry(1.5, 1.5, 17, 12).rotateZ(Math.PI / 2), {}, paint, base);
    s.add(new CylinderGeometry(1.55, 1.55, 1, 12).rotateZ(Math.PI / 2), { at: [6, 0, 0] }, { color: '#2b2622' }, base);
    s.add(new ConeGeometry(1.4, 3.6, 12).rotateZ(-Math.PI / 2), { at: [10.2, 0, 0] }, paint, base);
  });
  layout.marbles.forEach((spot, i) => s.add(new SphereGeometry(1.7 * spot.scale, 14, 10), { at: [spot.x, 1.3 * spot.scale, spot.z] }, PAINTS[i % 4]!));
  return s.build();
}

/** Möbel an den Wänden, von innen gesehen riesig */
function furniture(): { things: BufferGeometry; glow: BufferGeometry } {
  const s = new Sculpture();
  const glow = new Sculpture();
  const rand = random(301);
  // Bett an der Rückwand
  const bed = placing({ at: [-300, 0, -ROOM + 76] });
  for (const x of [-190, 190]) {
    s.add(new BoxGeometry(12, x < 0 ? 170 : 110, 136, 1, 4, 4), { at: [x, x < 0 ? 85 : 55, 0] }, PINE, bed);
    for (const z of [-66, 66]) s.add(new SphereGeometry(10, 14, 10), { at: [x, x < 0 ? 176 : 116, z] }, PINE, bed);
  }
  s.add(new BoxGeometry(372, 34, 12), { at: [0, 48, 64] }, PINE, bed);
  s.add(new BoxGeometry(368, 34, 124), { at: [0, 74, 0] }, CREAM, bed);
  s.add(new BoxGeometry(250, 20, 140, 16, 2, 8), { at: [60, 92, 4] }, { color: '#4f7ea8', top: '#8ab4d6', rough: 0.016, vary: 0.05 }, bed);
  s.add(new BoxGeometry(250, 44, 5), { at: [60, 74, 73] }, { color: '#4f7ea8', top: '#8ab4d6', vary: 0.04 }, bed);
  for (let k = 0; k < 15; k++) s.add(new CircleGeometry(6, 5, Math.PI / 2).rotateX(-Math.PI / 2), { at: [-50 + (k % 5) * 55, 103.4, -40 + Math.floor(k / 5) * 40], turn: [0, k, 0] }, { color: '#f7e2a0', vary: 0 }, bed);
  s.add(new SphereGeometry(42, 20, 12), { at: [-132, 104, 0], scale: [0.9, 0.42, 1.25] }, CREAM, bed);

  // Regal mit Büchern und Kisten an der linken Wand
  const shelf = placing({ at: [-ROOM + 48, 0, 130], turn: [0, Math.PI / 2, 0] });
  for (const x of [-172, 0, 172]) s.add(new BoxGeometry(9, 330, 84), { at: [x, 165, 0] }, CREAM, shelf);
  for (const y of [6, 112, 218, 326]) s.add(new BoxGeometry(352, 9, 84), { at: [0, y, 0] }, CREAM, shelf);
  s.add(new BoxGeometry(350, 326, 4), { at: [0, 164, -40] }, { color: '#d9c9ad', top: '#eadfc8' }, shelf);
  for (const y of [116, 222]) {
    for (const side of [-1, 1]) {
      let x = side < 0 ? -162 : 10;
      const end = x + 110 + rand() * 30;
      while (x < end) {
        const w = 8 + rand() * 10;
        const h = 58 + rand() * 32;
        const paint = [RED, BLUE, GREEN, YELLOW, CREAM][Math.floor(rand() * 5)]!;
        s.add(new BoxGeometry(w - 0.8, h, 52), { at: [x + w / 2, y + h / 2, 4] }, paint, shelf);
        s.add(new BoxGeometry(w - 0.6, 4, 52.6), { at: [x + w / 2, y + h * 0.8, 4] }, { color: '#f4ead4' }, shelf);
        x += w;
      }
    }
  }
  [RED, YELLOW].forEach((paint, k) => {
    s.add(new BoxGeometry(130, 72, 72), { at: [-86 + k * 172, 47, 4] }, paint, shelf);
    s.add(new BoxGeometry(40, 12, 3), { at: [-86 + k * 172, 60, 41] }, { color: '#4a3524' }, shelf);
  });
  s.add(new SphereGeometry(33, 26, 18), { at: [-90, 374, 0] }, { color: '#2f7fb0', top: '#6cb7dc' }, shelf);
  for (let k = 0; k < 9; k++) s.add(new SphereGeometry(33.5, 10, 8, rand() * 6, 0.5 + rand() * 0.6, 0.5 + rand() * 1.4, 0.4 + rand() * 0.4), { at: [-90, 374, 0] }, GREEN, shelf);
  s.add(new CylinderGeometry(16, 20, 9, 18), { at: [-90, 335, 0] }, PINE, shelf);
  s.add(new TorusGeometry(37, 2, 6, 30, Math.PI), { at: [-90, 374, 0], turn: [0, 0, -Math.PI / 2 - 0.4] }, YELLOW, shelf);

  // Schreibtisch mit Lampe rechts
  const desk = placing({ at: [ROOM - 82, 0, -210], turn: [0, -Math.PI / 2, 0] });
  s.add(new BoxGeometry(330, 11, 148), { at: [0, 205, 0] }, PINE, desk);
  for (const x of [-152, 152]) for (const z of [-60, 60]) s.add(new BoxGeometry(14, 200, 14), { at: [x, 100, z] }, PINE, desk);
  s.add(new BoxGeometry(110, 128, 126), { at: [88, 138, 0] }, CREAM, desk);
  for (let k = 0; k < 3; k++) {
    s.add(new BoxGeometry(100, 36, 3), { at: [88, 98 + k * 41, 64] }, [BLUE, YELLOW, RED][k]!, desk);
    s.add(new SphereGeometry(4.4, 10, 8), { at: [88, 98 + k * 41, 68] }, PINE, desk);
  }
  const lamp = placing({ at: [-110, 211, -20] }, desk);
  s.add(new CylinderGeometry(25, 28, 6, 24), { at: [0, 3, 0] }, RED, lamp);
  s.add(new CylinderGeometry(2.6, 2.6, 84, 10), { at: [-12, 44, 0], turn: [0, 0, 0.3] }, { color: '#4d5a66' }, lamp);
  s.add(new CylinderGeometry(2.6, 2.6, 70, 10), { at: [4, 100, 0], turn: [0, 0, -0.9] }, { color: '#4d5a66' }, lamp);
  s.add(new CylinderGeometry(9, 28, 34, 26, 1, true), { at: [42, 112, 0], turn: [0, 0, 0.35] }, RED, lamp);
  glow.add(new SphereGeometry(13, 16, 12), { at: [46, 103, 0] }, { color: '#fff0c0', vary: 0 }, lamp);
  s.add(new CylinderGeometry(15, 13, 34, 18), { at: [40, 228, 30] }, GREEN, desk);
  for (let k = 0; k < 7; k++) s.add(new CylinderGeometry(2.2, 2.2, 46, 8), { at: [40 + Math.cos(k) * 7, 250, 30 + Math.sin(k) * 7], turn: [Math.sin(k) * 0.16, 0, -Math.cos(k) * 0.16] }, PAINTS[k % 4]!, desk);
  // Stuhl
  const chair = placing({ at: [ROOM - 190, 0, -240], turn: [0, -1.9, 0] });
  s.add(new BoxGeometry(96, 9, 92), { at: [0, 124, 0] }, BLUE, chair);
  s.add(new BoxGeometry(96, 62, 8), { at: [0, 196, -44] }, BLUE, chair);
  for (const x of [-40, 40]) for (const z of [-40, 40]) s.add(new BoxGeometry(9, z < 0 ? 226 : 122, 9), { at: [x, z < 0 ? 113 : 61, z] }, PINE, chair);

  // Spielzeugkiste und Puppenhaus vorn an der Wand
  const chest = placing({ at: [-330, 0, ROOM - 66], turn: [0, Math.PI, 0] });
  s.add(new BoxGeometry(230, 96, 100), { at: [0, 48, 0] }, YELLOW, chest);
  s.add(new BoxGeometry(238, 12, 106), { at: [0, 100, 0] }, RED, chest);
  for (let k = 0; k < 5; k++) s.add(new CircleGeometry(15, 5, Math.PI / 2), { at: [-84 + k * 42, 52, 50.6] }, k % 2 ? BLUE : CREAM, chest);
  const house = placing({ at: [330, 0, ROOM - 86], turn: [0, Math.PI, 0] });
  s.add(new BoxGeometry(210, 210, 110), { at: [0, 105, 0] }, { color: '#e3a5a0', top: '#f5cfc8' }, house);
  for (const side of [-1, 1]) s.add(new BoxGeometry(152, 9, 128), { at: [side * 57, 254, 0], turn: [0, 0, side * -0.72] }, { color: '#a3443b', top: '#cc6a5c' }, house);
  s.add(new CylinderGeometry(104, 104, 108, 3).rotateX(Math.PI / 2), { at: [0, 262, 0], scale: [1, 0.62, 1] }, { color: '#e3a5a0', top: '#f5cfc8' }, house);
  for (const [x, y] of [[-62, 150], [0, 150], [62, 150], [-62, 58], [62, 58]] as const) {
    glow.add(new BoxGeometry(32, 40, 2), { at: [x, y, 55.4] }, { color: '#ffdf9a', vary: 0 }, house);
    for (const [w, h] of [[38, 4], [4, 46]] as const) s.add(new BoxGeometry(w, h, 3), { at: [x, y, 56.4] }, CREAM, house);
    for (const sx of [-1, 1]) s.add(new BoxGeometry(4, 46, 3), { at: [x + sx * 18, y, 56.4] }, CREAM, house);
  }
  s.add(new BoxGeometry(36, 72, 3), { at: [0, 36, 55.6] }, BLUE, house);
  s.add(new SphereGeometry(2.6, 8, 6), { at: [12, 36, 58] }, YELLOW, house);

  // Fensterrahmen in der Rückwand, Fensterbank, Vorhänge
  const window = placing({ at: [250, 300, -ROOM + 4] });
  for (const x of [-142, 0, 142]) s.add(new BoxGeometry(x === 0 ? 9 : 15, 250, 14), { at: [x, 0, 4] }, CREAM, window);
  for (const y of [-124, 0, 124]) s.add(new BoxGeometry(298, y === 0 ? 9 : 15, 14), { at: [0, y, 4] }, CREAM, window);
  s.add(new BoxGeometry(330, 10, 46), { at: [0, -136, 22] }, CREAM, window);
  for (const side of [-1, 1]) for (let k = 0; k < 6; k++) s.add(new CylinderGeometry(9, 11, 330, 10), { at: [side * (158 + k * 13), -18, 18 + (k % 2) * 8] }, { color: '#cf8a55', top: '#eab07e', vary: 0.04, seed: k }, window);
  s.add(new CylinderGeometry(4, 4, 520, 10).rotateZ(Math.PI / 2), { at: [0, 152, 22] }, PINE, window);
  s.add(new CylinderGeometry(20, 14, 30, 18), { at: [96, -116, 24] }, { color: '#b5603c', top: '#d8845c' }, window);
  for (let k = 0; k < 9; k++) s.add(new SphereGeometry(10, 10, 6), { at: [96 + Math.cos(k * 0.7) * 16, -88 + (k % 3) * 13, 24 + Math.sin(k * 0.7) * 12], scale: [1, 0.35, 0.6], turn: [k, k * 0.7, 0] }, GREEN, window);

  // Wimpelkette und Bilder
  for (let k = 0; k < 22; k++) {
    const t = k / 21;
    s.add(new ConeGeometry(17, 34, 3).rotateX(Math.PI).scale(1, 1, 0.08), { at: [-ROOM + 40 + t * 700, 430 - Math.sin(t * Math.PI * 2) ** 2 * 40, -ROOM + 8] }, PAINTS[k % 4]!);
  }
  [[-1, 330, 330, BLUE], [-1, -220, 300, RED], [1, 200, 330, GREEN]].forEach((entry, k) => {
    const [side, z, y, paint] = entry as [number, number, number, typeof RED];
    const frame = placing({ at: [side * (ROOM - 5), y, z], turn: [0, side * -Math.PI / 2, 0] });
    s.add(new BoxGeometry(126, 96, 6), {}, PINE, frame);
    s.add(new BoxGeometry(110, 80, 7), {}, CREAM, frame);
    s.add(new CircleGeometry(24, 24), { at: [k === 1 ? -20 : 12, 2, 3.8] }, paint, frame);
    s.add(new CircleGeometry(16, 3, Math.PI / 2), { at: [k === 1 ? 22 : -26, -8, 3.9] }, YELLOW, frame);
  });
  // Sockelleisten
  for (let k = 0; k < 4; k++) s.add(new BoxGeometry(ROOM * 2, 22, 6), { at: [Math.sin((k * Math.PI) / 2) * (ROOM - 3), 11, Math.cos((k * Math.PI) / 2) * (ROOM - 3)], turn: [0, (k * Math.PI) / 2, 0] }, CREAM);
  return { things: s.build(), glow: glow.build() };
}

/** Tapete mit Streifen, oben mit Wolken und Sternen. Gezeichnet, nicht geladen. */
function wallpaper(night: boolean): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = night ? '#4f6285' : '#cfe0e6';
  ctx.fillRect(0, 0, 1024, 512);
  ctx.fillStyle = night ? '#5a6d92' : '#dce9ec';
  for (let x = 0; x < 1024; x += 64) ctx.fillRect(x, 0, 32, 512);
  const rand = random(12);
  const star = (x: number, y: number, r: number) => {
    ctx.beginPath();
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2 - Math.PI / 2;
      const q = k % 2 ? r * 0.45 : r;
      ctx.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
    }
    ctx.fill();
  };
  for (let i = 0; i < 26; i++) {
    const x = 32 + (i % 13) * 78 + rand() * 18;
    const y = 40 + Math.floor(i / 13) * 120 + (i % 2) * 52;
    if (i % 3 === 0) {
      ctx.fillStyle = night ? '#8294b8' : '#ffffff';
      for (const [dx, dy, r] of [[-15, 3, 10], [0, -3, 14], [15, 3, 10]] as const) {
        ctx.beginPath();
        ctx.arc(x + dx, y + dy, r, 0, 7);
        ctx.fill();
      }
      ctx.fillRect(x - 16, y + 2, 32, 11);
    } else {
      ctx.fillStyle = night ? '#ffe9a6' : '#f2c869';
      star(x, y, 7 + (i % 2) * 3);
    }
  }
  ctx.fillStyle = night ? '#6d5a4c' : '#e9d9bf';
  ctx.fillRect(0, 372, 1024, 140);
  ctx.fillStyle = night ? '#8b7565' : '#fbf4e4';
  ctx.fillRect(0, 366, 1024, 12);
  ctx.fillStyle = night ? '#624f42' : '#dfcdb0';
  for (let x = 0; x < 1024; x += 64) ctx.fillRect(x, 380, 3, 132);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Wände und Decke. Sie zeigen nur nach innen, von außen schaut man hindurch. */
function Walls({ night }: { night: boolean }) {
  const texture = useMemo(() => wallpaper(night), [night]);
  useEffect(() => () => texture.dispose(), [texture]);
  const view = useMemo(
    () =>
      new ShaderMaterial({
        uniforms: { uNight: { value: night ? 1 : 0 }, uTime: clock },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: /* glsl */ `
          uniform float uNight, uTime; varying vec2 vUv;
          float cloud(vec2 p) { return smoothstep(0.55, 1.1, sin(p.x * 3.0) * 0.5 + sin(p.x * 7.3 + p.y * 5.0) * 0.25 + sin(p.y * 9.0 + p.x * 2.0) * 0.3 + 0.35); }
          float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          void main() {
            vec3 day = mix(vec3(0.72, 0.88, 0.98), vec3(0.24, 0.56, 0.88), vUv.y);
            day = mix(day, vec3(1.0), cloud(vUv * vec2(2.2, 1.6) + vec2(uTime * 0.012, 0.0)) * 0.85 * smoothstep(0.25, 0.5, vUv.y));
            vec3 dark = mix(vec3(0.14, 0.2, 0.42), vec3(0.03, 0.05, 0.16), vUv.y);
            vec2 cell = floor(vUv * vec2(46.0, 40.0));
            dark += step(0.965, hash(cell)) * smoothstep(0.4, 0.0, length(fract(vUv * vec2(46.0, 40.0)) - 0.5));
            dark = mix(dark, vec3(1.0, 0.96, 0.82), smoothstep(0.086, 0.078, length((vUv - vec2(0.7, 0.72)) * vec2(1.15, 1.0))));
            vec3 c = mix(day, dark, uNight);
            float hill = 0.2 + 0.05 * sin(vUv.x * 9.0) + 0.03 * sin(vUv.x * 21.0);
            c = mix(c, mix(vec3(0.42, 0.64, 0.34), vec3(0.07, 0.13, 0.17), uNight), smoothstep(hill + 0.005, hill, vUv.y));
            gl_FragColor = vec4(c, 1.0);
            #include <colorspace_fragment>
          }`,
      }),
    [night],
  );
  useEffect(() => () => view.dispose(), [view]);
  return (
    <>
      {[0, 1, 2, 3].map((k) => (
        <mesh key={k} position={[-Math.sin((k * Math.PI) / 2) * ROOM, HEIGHT / 2, -Math.cos((k * Math.PI) / 2) * ROOM]} rotation-y={(k * Math.PI) / 2}>
          <planeGeometry args={[ROOM * 2, HEIGHT]} />
          <meshLambertMaterial map={texture} side={FrontSide} />
        </mesh>
      ))}
      <mesh position-y={HEIGHT} rotation-x={Math.PI / 2}>
        <planeGeometry args={[ROOM * 2, ROOM * 2]} />
        <meshLambertMaterial color={night ? '#5b678c' : '#fdf8ee'} side={FrontSide} />
      </mesh>
      <mesh position={[250, 300, -ROOM + 3]} material={view}>
        <planeGeometry args={[284, 248]} />
      </mesh>
    </>
  );
}

/** Lichtfleck, den das Fenster auf den Boden wirft */
function WindowLight({ night }: { night: boolean }) {
  const material = useMemo(
    () =>
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        blending: AdditiveBlending,
        uniforms: { uColor: { value: new Color(night ? '#5f7fd0' : '#ffdf9e') }, uOpacity: { value: night ? 0.2 : 0.2 } },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: /* glsl */ `
          uniform vec3 uColor; uniform float uOpacity; varying vec2 vUv;
          float pane(float t) { return smoothstep(0.03, 0.07, t) * smoothstep(0.485, 0.445, t) + smoothstep(0.515, 0.555, t) * smoothstep(0.97, 0.93, t); }
          void main() { gl_FragColor = vec4(uColor, pane(vUv.x) * pane(vUv.y) * uOpacity); }`,
      }),
    [night],
  );
  useEffect(() => () => material.dispose(), [material]);
  const form = useForm(() => {
    // Schräg einfallendes Licht verzerrt das Fenster zu einem Parallelogramm.
    const g = new PlaneGeometry(300, 420).rotateX(-Math.PI / 2);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) - p.getZ(i) * 0.42);
    return g;
  });
  return <mesh geometry={form} material={material} position={[150, 0.12, -330]} renderOrder={-3} />;
}

/** Nachts leuchten Sterne an der Decke. */
function stickers(): BufferGeometry {
  const s = new Sculpture();
  const rand = random(77);
  for (let i = 0; i < 70; i++) {
    const r = 7 + rand() * 11;
    const at: [number, number, number] = [(rand() * 2 - 1) * (ROOM - 50), HEIGHT - 2, (rand() * 2 - 1) * (ROOM - 50)];
    for (const turn of [0, 1]) s.add(new CircleGeometry(r, 5).rotateX(Math.PI / 2), { at, turn: [0, turn * Math.PI + i, 0], scale: turn ? 0.55 : 1 }, { color: '#b9f7a8', vary: 0 });
  }
  return s.build();
}

/** Mobile mit Wolken und Mond über dem Bett */
function Mobile() {
  const form = useForm(() => {
    const s = new Sculpture();
    s.add(new TorusGeometry(46, 2, 6, 36).rotateX(Math.PI / 2), {}, PINE);
    s.add(new LatheGeometry([[0, 0], [3, 2], [0, 8]].map(([x, y]) => new Vector2(x!, y!)), 10), { at: [0, 8, 0] }, YELLOW);
    for (let k = 0; k < 3; k++) s.add(new CylinderGeometry(0.5, 0.5, 52, 5), { at: [Math.cos(k * 2.09) * 23, 9, Math.sin(k * 2.09) * 23], turn: [Math.sin(k * 2.09) * -1.2, 0, Math.cos(k * 2.09) * 1.2] }, CREAM);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const drop = 34 + (k % 3) * 14;
      const hang = placing({ at: [Math.cos(a) * 46, -drop, Math.sin(a) * 46] });
      s.add(new CylinderGeometry(0.4, 0.4, drop, 4), { at: [0, drop / 2, 0] }, CREAM, hang);
      if (k % 2) for (const [x, y, r] of [[-7, 0, 7], [2, 3, 9], [10, 0, 6]] as const) s.add(new SphereGeometry(r, 12, 8), { at: [x, y, 0], scale: [1, 0.85, 0.6] }, CREAM, hang);
      else s.add(new SphereGeometry(8, 14, 10), { scale: [1, 1, 0.5] }, PAINTS[k / 2]!, hang);
    }
    return s.build();
  });
  const mobile = useRef<Group>(null);
  useFrame(() => {
    if (mobile.current) mobile.current.rotation.y = Math.sin(clock.value * 0.16) * 1.6;
  });
  return (
    <group ref={mobile} position={[-390, 330, -ROOM + 120]}>
      <Form geometry={form} />
    </group>
  );
}

export function PlayroomWorld({ size, night }: { size: PlotSize; night: boolean }) {
  const layout = layoutOf('zimmer', size);
  const inner = plotRadius(size);
  const track = trackRadius(size);
  const boards = useForm(floorboards);
  const carpet = useForm(() => rug(inner), inner);
  const railForm = useForm(() => rails(track), track);
  const toyForm = useForm(() => toys(layout), layout);
  const built = useMemo(() => furniture(), []);
  const things = useForm(() => built.things, built);
  const lights = useForm(() => built.glow, built);
  const starForm = useForm(stickers);
  const tone = night ? '#8f97c9' : '#e9e4da';
  const shade = '#24150a';
  return (
    <WorldTone.Provider value={tone}>
      <Sky look={night ? SKY.night : SKY.day} />
      <hemisphereLight args={night ? ['#b9c2ff', '#6b5a68', 0.62] : ['#fffaf0', '#d5b48c', 0.85]} />
      {night && <pointLight position={[ROOM - 180, 300, -150]} color="#ffca82" intensity={260000} distance={900} decay={2} />}
      <group position-y={-0.4}>
        <Form geometry={boards} smooth />
      </group>
      <group position-y={-0.05}>
        <WorldTone.Provider value={night ? '#b4b9de' : '#ffffff'}>
          <Form geometry={carpet} smooth />
        </WorldTone.Provider>
      </group>
      <WindowLight night={night} />
      <Walls night={night} />
      <Form geometry={railForm} smooth />
      <Train radius={track} />
      <Form geometry={toyForm} smooth />
      <Form geometry={things} />
      <Form geometry={lights} glow={night ? 1.6 : 0.3} />
      {night && <Form geometry={starForm} glow={1.6} />}
      <Mobile />
      <GroundShade spots={[layout.teddy]} size={52} color={shade} opacity={0.5} />
      <GroundShade spots={[layout.ball]} size={19} color={shade} opacity={0.5} />
      <GroundShade spots={[layout.castleBlocks, layout.books]} size={36} color={shade} opacity={0.42} />
      <GroundShade spots={[layout.robot, layout.rings]} size={23} color={shade} opacity={0.45} />
      <GroundShade spots={layout.cubes} size={11} color={shade} opacity={0.42} />
      <GroundShade spots={layout.crayons} size={8} color={shade} opacity={0.3} />
      <GroundShade spots={layout.marbles} size={3} color={shade} opacity={0.5} />
      <Motes count={night ? 60 : 150} area={420} height={260} size={0.7} color={night ? '#aebcff' : '#fff2cf'} opacity={night ? 0.35 : 0.5} />
    </WorldTone.Provider>
  );
}
