'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import {
  BoxGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  IcosahedronGeometry,
  PlaneGeometry,
  RingGeometry,
  SphereGeometry,
  TorusGeometry,
  type BufferGeometry,
  type Matrix4,
} from 'three';
import { noise2, placing, Sculpture, spike, terrain } from '@/lib/three/sculpt';
import { layoutOf, plotRadius, random, WALL, type Layout, type PlotSize, type Spot } from '@/lib/worlds';
import { clock, Form, GroundShade, Motes, Sky, Swarm, useForm, useSwarmMaterial, WorldTone, type SkyLook } from './parts';

const SKY: Record<'day' | 'night', SkyLook> = {
  day: { top: '#3f86c9', middle: '#dfeaf0', bottom: '#8fa07a', orb: { color: '#fff2cc', size: 0.0018, halo: 0.34, at: [0.45, 0.4, 0.4] } },
  night: { top: '#0c1330', middle: '#4a4266', bottom: '#1d1f33', orb: { color: '#f4efdc', size: 0.0022, halo: 0.24, at: [-0.5, 0.42, -0.55] }, stars: 1.1 },
};

const TMP = new Color();
const SIDES = 14;
const RED = ['#a32a24', '#d8493a'] as const;
const GOLD = ['#d79a2b', '#f2c65a'] as const;

function yard(inner: number): BufferGeometry {
  return terrain(
    1700,
    66,
    112,
    (x, z, r) => {
      if (r < WALL + 40) return -0.3;
      const t = Math.min(1, (r - WALL - 40) / 900);
      return -0.3 + t * (60 + 90 * (0.5 + 0.5 * noise2(x * 0.003, z * 0.003))) * t;
    },
    (x, z, r, out) => {
      const n = noise2(x * 0.022, z * 0.022) * 0.5 + noise2(x * 0.08, z * 0.08) * 0.35;
      out.set('#7d9a4c').lerp(TMP.set('#a3b861'), Math.max(0, Math.min(1, 0.5 + n)));
      // Festgetretene Erde um den Platz und auf dem Weg zum Tor
      const ring = Math.max(0, 1 - Math.abs(r - inner - 18) / 46);
      const road = z > 0 ? Math.max(0, 1 - Math.abs(x + 8 * Math.sin(z * 0.02)) / 34) : 0;
      out.lerp(TMP.set('#b59a6c'), Math.min(0.92, Math.max(ring, r > inner ? road * 1.3 : 0)));
      if (r > WALL + 60) out.lerp(TMP.set('#58813f'), 0.6);
    },
  );
}

/** Kopfsteinpflaster in Ringen, in der Mitte eine Sonne. */
function cobbles(inner: number): BufferGeometry {
  const s = new Sculpture();
  const rand = random(29);
  s.add(new RingGeometry(0, inner, 96).rotateX(-Math.PI / 2), { at: [0, -0.012, 0] }, { color: '#6d675e', vary: 0 });
  s.add(new RingGeometry(0, 17, 48).rotateX(-Math.PI / 2), {}, { color: '#c0b59f', vary: 0 });
  for (let i = 0; i < 16; i++) {
    const long = i % 2 === 0;
    s.add(spike(long ? 4.4 : 3, long ? 10 : 6.6).translate(0, 0.02 + i * 0.001, -4.6), { turn: [0, (i / 16) * Math.PI * 2, 0] }, { color: long ? '#b98a35' : '#8f3a30', vary: 0 });
  }
  s.add(new RingGeometry(0, 5, 32).rotateX(-Math.PI / 2), { at: [0, 0.05, 0] }, { color: '#d9ab4c', vary: 0 });
  const rows = Math.max(6, Math.round((inner - 18) / 9.5));
  const step = (inner - 18) / rows;
  for (let k = 0; k < rows; k++) {
    const mid = 18 + (k + 0.5) * step;
    const count = Math.round((Math.PI * 2 * mid) / 12.5);
    for (let i = 0; i < count; i++) {
      const tone = ['#a39b8d', '#b1a899', '#948c7f', '#a8a08f'][Math.floor(rand() * 4)]!;
      const from = ((i + (k % 2) * 0.5) / count) * Math.PI * 2;
      s.add(new RingGeometry(mid - step / 2 + 0.4, mid + step / 2 - 0.4, 3, 1, from + 0.4 / mid, (Math.PI * 2) / count - 0.8 / mid).rotateX(-Math.PI / 2), { at: [0, 0.012, 0] }, { color: k === rows - 1 ? '#7f776b' : tone, vary: 0.03, seed: i });
    }
  }
  return s.build();
}

const STONE = { color: '#8d8679', top: '#b9b1a1', rough: 0.02, vary: 0.09 } as const;

function crenels(s: Sculpture, base: Matrix4, width: number, y: number, depth: number, seed: number) {
  const count = Math.max(2, Math.round(width / 11));
  for (let i = 0; i < count; i++) {
    s.add(new BoxGeometry(6, 8, depth), { at: [-width / 2 + (i + 0.5) * (width / count), y + 4, 0] }, { ...STONE, seed: seed + i }, base);
  }
}

function tower(s: Sculpture, glow: Sculpture, base: Matrix4, radius: number, height: number, seed: number, roof: readonly [string, string]) {
  s.add(new CylinderGeometry(radius, radius * 1.12, height, 14, 6).translate(0, height / 2, 0), {}, { ...STONE, seed }, base);
  s.add(new CylinderGeometry(radius * 1.2, radius, 8, 14), { at: [0, height + 2, 0] }, { ...STONE, seed: seed + 1 }, base);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    s.add(new BoxGeometry(radius * 0.4, 7, radius * 0.22), { at: [Math.cos(a) * radius * 1.1, height + 9, Math.sin(a) * radius * 1.1], turn: [0, -a + Math.PI / 2, 0] }, { ...STONE, seed: seed + i }, base);
  }
  s.add(new ConeGeometry(radius * 1.12, radius * 2, 14), { at: [0, height + 8 + radius, 0] }, { color: roof[0], top: roof[1], rough: 0.02, vary: 0.07, seed }, base);
  s.add(new CylinderGeometry(0.4, 0.4, 16, 5), { at: [0, height + 14 + radius * 2, 0] }, { color: '#5a4634' }, base);
  s.add(new BoxGeometry(12, 6, 0.4), { at: [6.4, height + 18 + radius * 2, 0] }, { color: roof[0], top: roof[1] }, base);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    glow.add(new BoxGeometry(3, 9, 0.8), { at: [Math.cos(a) * radius * 1.05, height * (0.5 + (i % 2) * 0.24), Math.sin(a) * radius * 1.05], turn: [0, -a + Math.PI / 2, 0] }, { color: '#ffc768', vary: 0 }, base);
  }
}

/** Mauerring mit Türmen, vorn das Tor, hinten der große Bergfried. */
function fortress(): { stone: BufferGeometry; glow: BufferGeometry } {
  const s = new Sculpture();
  const glow = new Sculpture();
  const corner = (i: number) => (i / SIDES) * Math.PI * 2 + Math.PI / 2 + Math.PI / SIDES;
  for (let i = 0; i < SIDES; i++) {
    const a = corner(i);
    const b = corner(i + 1);
    const [ax, az, bx, bz] = [Math.cos(a) * WALL, Math.sin(a) * WALL, Math.cos(b) * WALL, Math.sin(b) * WALL];
    const length = Math.hypot(bx - ax, bz - az);
    const base = placing({ at: [(ax + bx) / 2, -0.4, (az + bz) / 2], turn: [0, Math.atan2(-(bz - az), bx - ax), 0] });
    const gate = i === SIDES - 1;
    if (!gate) {
      s.add(new BoxGeometry(length, 62, 14, 12, 5, 1).translate(0, 31, 0), {}, { ...STONE, seed: i }, base);
      s.add(new BoxGeometry(length, 3, 24).translate(0, 60, 0), {}, { color: '#7d5b3c', top: '#96714b' }, base);
      crenels(s, base, length, 62, 5, i * 20);
    } else {
      for (const side of [-1, 1]) {
        s.add(new BoxGeometry(length / 2 - 30, 62, 14, 5, 5, 1).translate(0, 31, 0), { at: [side * (length / 4 + 15), 0, 0] }, { ...STONE, seed: i + side }, base);
        tower(s, glow, placing({ at: [side * 38, 0, 0] }, base), 17, 88, 700 + side, RED);
      }
      s.add(new BoxGeometry(60, 26, 16).translate(0, 66, 0), {}, { ...STONE, seed: 91 }, base);
      crenels(s, base, 60, 79, 16, 960);
      for (let k = -4; k <= 4; k++) s.add(new BoxGeometry(1.6, 54, 1.6), { at: [k * 5.4, 27, 0] }, { color: '#4a3524' }, base);
      for (let k = 0; k < 5; k++) s.add(new BoxGeometry(48, 1.6, 1.6), { at: [0, 8 + k * 11, 0] }, { color: '#4a3524' }, base);
    }
    tower(s, glow, placing({ at: [ax, -0.4, az], turn: [0, -a, 0] }), 23, 92, i * 40, i % 3 === 0 ? GOLD : i % 3 === 1 ? RED : ['#2f5a8c', '#5f8fc4']);
  }
  // Bergfried hinter der Mauer
  const keep = placing({ at: [0, -0.4, -WALL - 150] });
  s.add(new BoxGeometry(220, 170, 130, 14, 10, 8).translate(0, 85, 0), {}, { ...STONE, seed: 5 }, keep);
  for (const z of [-62, 62]) crenels(s, placing({ at: [0, 0, z] }, keep), 220, 170, 8, 300 + z);
  s.add(new BoxGeometry(96, 120, 84, 8, 8, 8).translate(0, 230, 0), {}, { ...STONE, seed: 6 }, keep);
  s.add(new ConeGeometry(76, 70, 4).rotateY(Math.PI / 4), { at: [0, 325, 0], scale: [1, 1, 0.9] }, { color: '#2f5a8c', top: '#5f8fc4', vary: 0.05 }, keep);
  for (const [x, z, h] of [[-112, 62, 230], [112, 62, 230], [-112, -62, 280], [112, -62, 280]] as const) tower(s, glow, placing({ at: [x, 0, z] }, keep), 26, h, 800 + x + z, RED);
  for (let k = 0; k < 7; k++) glow.add(new BoxGeometry(9, 26, 1.4), { at: [-84 + k * 28, 118, 65.4] }, { color: '#ffc768', vary: 0 }, keep);
  for (let k = 0; k < 3; k++) {
    s.add(new BoxGeometry(24, 70, 1), { at: [-60 + k * 60, 40 + 20, 66] }, { color: k === 1 ? GOLD[0] : RED[0], top: k === 1 ? GOLD[1] : RED[1], vary: 0.02 }, keep);
  }
  return { stone: s.build(), glow: glow.build() };
}

const WOOD = { color: '#6e4b30', top: '#93683f', rough: 0.03, vary: 0.08 } as const;

function wheel(s: Sculpture, base: Matrix4, radius: number) {
  s.add(new TorusGeometry(radius, radius * 0.12, 6, 18), {}, { color: '#5b3d27', top: '#7b5535' }, base);
  for (let k = 0; k < 4; k++) s.add(new BoxGeometry(radius * 1.9, radius * 0.13, radius * 0.12), { turn: [0, 0, (k * Math.PI) / 4] }, WOOD, base);
  s.add(new CylinderGeometry(radius * 0.2, radius * 0.2, radius * 0.4, 8).rotateX(Math.PI / 2), {}, { color: '#4a3524' }, base);
}

function market(layout: Layout<'burg'>): { things: BufferGeometry; glow: BufferGeometry } {
  const s = new Sculpture();
  const glow = new Sculpture();
  const { well, wagon, catapult } = layout;
  for (let k = 0; k < 14; k++) {
    const a = (k / 14) * Math.PI * 2;
    for (const row of [0, 1]) s.add(new BoxGeometry(5.2, 4.2, 4), { at: [well.x + Math.cos(a + row * 0.22) * 9.4, 1.8 + row * 4.2, well.z + Math.sin(a + row * 0.22) * 9.4], turn: [0, -a - row * 0.22 + Math.PI / 2, 0] }, { ...STONE, seed: k + row * 20 });
  }
  s.add(new CylinderGeometry(8, 8, 0.6, 18), { at: [well.x, 5, well.z] }, { color: '#2d5f74', vary: 0 });
  for (const side of [-1, 1]) s.add(new BoxGeometry(1.6, 26, 1.6), { at: [well.x + side * 10.5, 13, well.z] }, WOOD);
  s.add(new CylinderGeometry(1.1, 1.1, 21, 8).rotateZ(Math.PI / 2), { at: [well.x, 20, well.z] }, WOOD);
  for (const side of [-1, 1]) s.add(new BoxGeometry(27, 1, 11), { at: [well.x, 27.5, well.z + side * 4.4], turn: [side * 0.62, 0, 0] }, { color: RED[0], top: RED[1] });
  s.add(new CylinderGeometry(2.2, 1.7, 4, 10), { at: [well.x + 3, 12, well.z] }, WOOD);
  s.add(new CylinderGeometry(0.18, 0.18, 8, 4), { at: [well.x + 3, 17, well.z] }, { color: '#cdb98f' });

  const GOODS = [['#d64b34', '#f07a4e'], ['#e0a62f', '#f7d064'], ['#5b9a45', '#93c765']] as const;
  layout.stalls.forEach((spot, i) => {
    const base = placing({ at: [spot.x, -0.4, spot.z], turn: [0, spot.turn, 0] });
    for (const x of [-13, 13]) for (const z of [-8, 8]) s.add(new BoxGeometry(1.4, z < 0 ? 28 : 24, 1.4), { at: [x, z < 0 ? 14 : 12, z] }, WOOD, base);
    s.add(new BoxGeometry(27, 1.6, 12), { at: [0, 10, 5] }, WOOD, base);
    s.add(new BoxGeometry(27, 9, 1), { at: [0, 5, 10] }, { color: '#7d5638', top: '#a0744a' }, base);
    for (let k = 0; k < 8; k++) {
      const red = k % 2 === 0;
      const [low, high] = [RED, GOLD, ['#2f5a8c', '#5f8fc4'] as const][i]!;
      s.add(new BoxGeometry(3.9, 0.7, 24), { at: [-13.6 + k * 3.9, 27.5, 1.5], turn: [0.24, 0, 0] }, { color: red ? low : '#efe4cc', top: red ? high : '#fffaf0', vary: 0.02 }, base);
      s.add(new ConeGeometry(2.1, 4, 3), { at: [-13.6 + k * 3.9, 22.6, 13.2], turn: [Math.PI, 0, 0] }, { color: red ? low : '#efe4cc', vary: 0.02 }, base);
    }
    for (let c = 0; c < 3; c++) {
      const [low, high] = GOODS[(c + i) % 3]!;
      s.add(new BoxGeometry(7.4, 2.4, 8), { at: [-8.6 + c * 8.6, 11.8, 5] }, { color: '#a57c4f', top: '#c49a66' }, base);
      for (let k = 0; k < 9; k++) s.add(new IcosahedronGeometry(1.35, 1), { at: [-10.8 + c * 8.6 + (k % 3) * 2.2, 13.6 + (k === 4 ? 1.2 : 0), 2.7 + Math.floor(k / 3) * 2.3] }, { color: low, top: high }, base);
    }
    glow.add(new SphereGeometry(1.3, 8, 6), { at: [0, 21, 9] }, { color: '#ffd98a', vary: 0 }, base);
  });

  const cart = placing({ at: [wagon.x, -0.4, wagon.z], turn: [0, wagon.turn, 0] });
  s.add(new BoxGeometry(32, 1.6, 17), { at: [0, 8.6, 0] }, WOOD, cart);
  for (const z of [-8, 8]) for (const y of [11.4, 14.6]) s.add(new BoxGeometry(32, 1.6, 1), { at: [0, y, z] }, WOOD, cart);
  for (const z of [-10.4, 10.4]) for (const x of [-9.5, 9.5]) wheel(s, placing({ at: [x, 6.6, z] }, cart), 6);
  for (let k = 0; k < 8; k++) s.add(new IcosahedronGeometry(6, 1), { at: [-11 + (k % 4) * 7.3, 13.5 + (k > 3 ? 3 : 0), k > 3 ? 2 : -3], scale: [1.1, 0.75, 1] }, { color: '#c49a3c', top: '#efd27a', rough: 0.28, seed: k, vary: 0.12 }, cart);
  for (const z of [-4, 4]) s.add(new BoxGeometry(22, 1.2, 1.2), { at: [26, 6, z], turn: [0, 0, -0.2] }, WOOD, cart);

  const siege = placing({ at: [catapult.x, -0.4, catapult.z], turn: [0, catapult.turn, 0] });
  for (const x of [-9, 9]) {
    s.add(new BoxGeometry(2.6, 2.6, 42), { at: [x, 7, 0] }, WOOD, siege);
    s.add(new BoxGeometry(2.4, 26, 2.4), { at: [x, 19, 3], turn: [0.28, 0, 0] }, WOOD, siege);
    s.add(new BoxGeometry(2.4, 26, 2.4), { at: [x, 19, 9], turn: [-0.28, 0, 0] }, WOOD, siege);
    for (const z of [-15, 15]) wheel(s, placing({ at: [x * 1.36, 6, z], turn: [0, Math.PI / 2, 0] }, siege), 5.6);
  }
  s.add(new BoxGeometry(23, 2.8, 2.8), { at: [0, 31, 6] }, WOOD, siege);
  s.add(new BoxGeometry(2.4, 2.4, 50).translate(0, 0, -14), { at: [0, 30, 6], turn: [-0.42, 0, 0] }, WOOD, siege);
  s.add(new SphereGeometry(5, 12, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), { at: [0, 14.5, -28] }, { color: '#5b3d27' }, siege);
  s.add(new DodecahedronGeometry(4, 1), { at: [0, 14.6, -28] }, { color: '#7c776e', top: '#a7a195', rough: 0.1 }, siege);
  s.add(new BoxGeometry(14, 11, 11), { at: [0, 33, 16] }, { color: '#5b3d27', top: '#7b5535' }, siege);

  layout.banners.forEach((spot, i) => {
    const base = placing({ at: [spot.x, -0.4, spot.z], turn: [0, spot.turn, 0] });
    s.add(new CylinderGeometry(0.7, 0.9, 46, 7).translate(0, 23, 0), {}, { color: '#5a4030', top: '#7d5b3f' }, base);
    s.add(new SphereGeometry(1.6, 8, 6), { at: [0, 47, 0] }, { color: GOLD[0], top: GOLD[1] }, base);
    glow.add(new ConeGeometry(1.5, 4.4, 7), { at: [0, 17.6, 2.6] }, { color: i % 2 ? '#ff9d3c' : '#ffb95a', top: '#fff0a8', vary: 0 }, base);
    s.add(new ConeGeometry(1.7, 5, 7), { at: [0, 13.6, 2.4], turn: [Math.PI - 0.25, 0, 0] }, { color: '#3f3530' }, base);
  });
  layout.barrels.forEach((spot, i) => {
    const base = placing({ at: [spot.x, -0.4, spot.z], turn: [0, spot.turn, 0], scale: spot.scale });
    if (i % 3 === 0) {
      s.add(new BoxGeometry(7, 7, 7).translate(0, 3.5, 0), {}, { color: '#8a6240', top: '#b4875a' }, base);
      for (const y of [0.8, 6.2]) s.add(new BoxGeometry(7.5, 1.3, 7.5), { at: [0, y, 0] }, WOOD, base);
      return;
    }
    s.add(new CylinderGeometry(3, 3.6, 4.6, 11).translate(0, 6.9, 0), {}, { color: '#7a4f2e', top: '#a06f42' }, base);
    s.add(new CylinderGeometry(3.6, 3, 4.6, 11).translate(0, 2.3, 0), {}, { color: '#7a4f2e', top: '#a06f42' }, base);
    for (const y of [1.6, 7.6]) s.add(new CylinderGeometry(3.5, 3.5, 0.7, 11), { at: [0, y, 0] }, { color: '#4b4b50' }, base);
  });
  layout.hay.forEach((spot, i) => {
    s.add(new CylinderGeometry(6, 6, 9, 14, 2).rotateZ(Math.PI / 2), { at: [spot.x, 5.4 * spot.scale, spot.z], turn: [0, spot.turn, 0], scale: spot.scale }, { color: '#c2953a', top: '#ecd07a', rough: 0.05, seed: i, vary: 0.12 });
  });
  layout.trees.forEach((spot, i) => {
    const rand = random(520 + i);
    const base = placing({ at: [spot.x, -0.5, spot.z], turn: [0, spot.turn, 0], scale: spot.scale });
    s.add(new CylinderGeometry(2.2, 4.4, 34, 8, 3).translate(0, 17, 0), {}, { color: '#5a4030', top: '#83634a', rough: 0.08, seed: i }, base);
    for (let k = 0; k < 6; k++) {
      const a = k * 1.26;
      const r = k === 5 ? 0 : 11 + rand() * 4;
      s.add(new IcosahedronGeometry(k === 5 ? 17 : 11 + rand() * 4, 1), { at: [Math.cos(a) * r, 40 + (k === 5 ? 10 : rand() * 7), Math.sin(a) * r], scale: [1, 0.82, 1] }, { color: '#47752f', top: '#93b94c', rough: 0.2, seed: i * 7 + k }, base);
    }
  });
  layout.rocks.forEach((r, i) => s.add(new IcosahedronGeometry(4, 1), { at: [r.x, r.scale * 0.6, r.z], turn: [0, r.turn, 0], scale: [r.scale * 1.15, r.scale * 0.8, r.scale] }, { ...STONE, rough: 0.3, seed: i }));
  return { things: s.build(), glow: glow.build() };
}

function hills(): BufferGeometry {
  const s = new Sculpture();
  const rand = random(61);
  for (let i = 0; i < 150; i++) {
    const a = rand() * Math.PI * 2;
    const r = WALL + 110 + rand() * 620;
    if (Math.abs(Math.cos(a) * r) < 170 && Math.sin(a) < 0 && r < WALL + 290) continue;
    const size = 0.8 + rand();
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const t = Math.min(1, (r - WALL - 40) / 900);
    const y = t * t * (60 + 90 * (0.5 + 0.5 * noise2(x * 0.003, z * 0.003))) - 3;
    s.add(new IcosahedronGeometry(17 * size, 1), { at: [x, y + 26 * size, z], scale: [1, 1.05, 1] }, { color: '#35632c', top: '#79a147', rough: 0.2, seed: i });
    s.add(new CylinderGeometry(2.6, 3.6, 18, 6), { at: [x, y + 8, z] }, { color: '#5a4030' });
  }
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + rand() * 0.2;
    const r = 1900 + rand() * 500;
    const h = 380 + rand() * 420;
    s.add(new ConeGeometry(330 + rand() * 160, h, 7, 4), { at: [Math.cos(a) * r, h / 2 - 60, Math.sin(a) * r], turn: [0, rand() * 6, 0] }, { color: '#5f7a86', top: '#dfe8ee', rough: 0.12, seed: i, vary: 0.05 });
  }
  return s.build();
}

/** Hängt an der Stange und läuft nach außen, damit es im Wind wehen kann. */
const pennant = (low: string, high: string) => new Sculpture().add(new PlaneGeometry(15, 20, 8, 1).translate(7.5, 0, 0), {}, { color: low, top: high, vary: 0 }).build();

const PENNANTS = [RED, GOLD, ['#2f5a8c', '#5f8fc4'], ['#d9cdb4', '#f7efdf']] as const;

function Pennants({ spots }: { spots: readonly Spot[] }) {
  const material = useSwarmMaterial(true);
  const forms = useMemo(() => PENNANTS.map(([low, high]) => pennant(low, high)), []);
  useEffect(() => () => forms.forEach((form) => form.dispose()), [forms]);
  useFrame(() => {
    for (const form of forms) {
      const p = form.getAttribute('position');
      for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(clock.value * 2.4 - p.getX(i) * 0.42) * p.getX(i) * 0.11);
      p.needsUpdate = true;
    }
  });
  return (
    <>
      {spots.map((spot, i) => (
        <mesh key={i} geometry={forms[i % forms.length]} material={material} position={[spot.x, 35, spot.z]} rotation-y={0.5 + i * 0.1} />
      ))}
    </>
  );
}

const tuft = () => {
  const s = new Sculpture();
  for (let k = 0; k < 4; k++) s.add(new ConeGeometry(0.4, 4.6 + (k % 2) * 1.6, 3).translate(0, 2.3, 0), { at: [Math.cos(k * 1.6) * 0.7, -0.3, Math.sin(k * 1.6) * 0.7], turn: [Math.sin(k * 1.6) * 0.32, 0, -Math.cos(k * 1.6) * 0.32] }, { color: '#9a9a9a', top: '#ffffff' });
  return s.build();
};
const daisy = () => {
  const s = new Sculpture();
  s.add(new CylinderGeometry(0.12, 0.16, 3.6, 4).translate(0, 1.6, 0), {}, { color: '#6f8f4a' });
  for (let k = 0; k < 6; k++) s.add(new SphereGeometry(0.6, 5, 4), { at: [Math.cos(k * 1.047) * 0.85, 3.5, Math.sin(k * 1.047) * 0.85], scale: [1, 0.35, 1] }, { color: '#ffffff' });
  s.add(new SphereGeometry(0.5, 6, 4), { at: [0, 3.7, 0] }, { color: '#f3c23c' });
  return s.build();
};

export function CastleWorld({ size, night }: { size: PlotSize; night: boolean }) {
  const layout = layoutOf('burg', size);
  const inner = plotRadius(size);
  const land = useForm(() => yard(inner), inner);
  const floor = useForm(() => cobbles(inner), inner);
  const walls = useMemo(() => fortress(), []);
  const wallForm = useForm(() => walls.stone, walls);
  const windows = useForm(() => walls.glow, walls);
  const goods = useMemo(() => market(layout), [layout]);
  const things = useForm(() => goods.things, goods);
  const lights = useForm(() => goods.glow, goods);
  const land2 = useForm(hills);
  const grassForm = useForm(tuft);
  const flowerForm = useForm(daisy);
  const tone = night ? '#6f78b4' : '#dedcd2';
  return (
    <WorldTone.Provider value={tone}>
      <Sky look={night ? SKY.night : SKY.day} />
      <fog attach="fog" args={night ? ['#3c3a5c', 700, 3000] : ['#dbe6ea', 900, 3600]} />
      <hemisphereLight args={night ? ['#9aa6e8', '#4c4460', 0.6] : ['#f4f6ff', '#b3a283', 0.72]} />
      <mesh geometry={land}>
        <meshLambertMaterial color={tone} vertexColors />
      </mesh>
      <group position-y={-0.05}>
        <WorldTone.Provider value={night ? '#a9abd2' : '#ffffff'}>
          <Form geometry={floor} smooth />
        </WorldTone.Provider>
      </group>
      <Form geometry={wallForm} />
      <Form geometry={windows} glow={night ? 1.7 : 0.05} />
      <Form geometry={things} />
      <Form geometry={lights} glow={night ? 2 : 0.7} />
      <Form geometry={land2} />
      <Pennants spots={layout.banners} />
      <GroundShade spots={layout.stalls} size={26} color="#2a2016" />
      <GroundShade spots={[layout.wagon, layout.catapult, layout.well]} size={24} color="#2a2016" />
      <GroundShade spots={layout.trees} size={22} color="#2a2016" />
      <GroundShade spots={layout.barrels} size={6.4} color="#2a2016" opacity={0.42} />
      <GroundShade spots={layout.hay} size={10} color="#2a2016" opacity={0.42} />
      <Swarm geometry={grassForm} spots={layout.grass} colors={['#8fae55', '#a9c062', '#7b9c48', '#b9c874']} />
      <Swarm geometry={flowerForm} spots={layout.flowers} colors={['#ffffff', '#ffe9ee', '#fff6d0']} />
      <Motes count={night ? 200 : 110} area={WALL} height={70} size={night ? 1.1 : 0.7} color={night ? '#ffb45e' : '#fff3c8'} opacity={night ? 0.8 : 0.5} rise={night ? 7 : 0} blink={night} />
    </WorldTone.Provider>
  );
}
