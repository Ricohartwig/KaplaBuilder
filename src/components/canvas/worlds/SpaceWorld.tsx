'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import {
  BoxGeometry,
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
  OctahedronGeometry,
  RingGeometry,
  ShaderMaterial,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  type BufferGeometry,
} from 'three';
import { noise2, placing, Sculpture, terrain } from '@/lib/three/sculpt';
import { layoutOf, plotRadius, random, type Layout, type PlotSize } from '@/lib/worlds';
import { clock, Form, GroundShade, Motes, Sky, Swarm, useForm, WorldTone, type SkyLook } from './parts';

/** Ohne Lufthülle ist der Himmel auch am Tag voller Sterne. */
const SKY: Record<'day' | 'night', SkyLook> = {
  day: { top: '#120d33', middle: '#4a3470', bottom: '#2b2147', orb: { color: '#fff3d6', size: 0.0011, halo: 0.55, at: [0.55, 0.42, 0.45] }, stars: 1.1 },
  night: { top: '#05040f', middle: '#17214a', bottom: '#0c1024', orb: { color: '#bcd4ff', size: 0.0005, halo: 0.18, at: [0.6, 0.3, 0.5] }, stars: 1.7 },
};

const TMP = new Color();
const HULL = { color: '#a9b0bd', top: '#f2f4f7', vary: 0.04 } as const;
const DARK = { color: '#3b414d', top: '#5c6472', vary: 0.05 } as const;
const ORANGE = { color: '#d2602a', top: '#f68f4a', vary: 0.03 } as const;

function moon(inner: number, craters: Layout<'weltraum'>['craters']): BufferGeometry {
  const far = random(131);
  const big = Array.from({ length: 26 }, () => {
    const a = far() * 6.28;
    const r = 760 + far() * 560;
    return { x: Math.cos(a) * r, z: Math.sin(a) * r, r: 45 + far() * 100 };
  });
  return terrain(
    1500,
    86,
    132,
    (x, z, r) => {
      if (r < 625) return -0.3;
      const t = Math.min(1, (r - 625) / 420);
      let y = -0.3 + t * t * (3 - 2 * t) * (30 + 30 * noise2(x * 0.005, z * 0.005)) + t * 6 * noise2(x * 0.03, z * 0.03);
      for (const c of big) {
        const d = Math.hypot(x - c.x, z - c.z) / c.r;
        if (d < 1.5) y += t * c.r * (d < 1 ? -0.34 * (1 - d * d) + 0.16 * d ** 6 : 0.16 * Math.max(0, 1 - (d - 1) * 2) ** 2);
      }
      return y;
    },
    (x, z, r, out) => {
      const n = noise2(x * 0.016, z * 0.016) * 0.5 + noise2(x * 0.07, z * 0.07) * 0.35;
      out.set('#7d7496').lerp(TMP.set('#b3a7bd'), Math.max(0, Math.min(1, 0.5 + n)));
      for (const c of craters) {
        const d = Math.hypot(x - c.x, z - c.z) / (15 * c.scale);
        if (d < 1) out.lerp(TMP.set('#5b5377'), 0.7 * (1 - d * d * 0.6));
      }
      const dust = Math.max(0, 1 - Math.abs(r - inner - 10) / 22);
      out.lerp(TMP.set('#8f86a2'), dust * 0.6);
    },
  );
}

/** Landeplatz aus sechseckigen Platten mit Markierung. */
function pad(inner: number): { floor: BufferGeometry; glow: BufferGeometry } {
  const s = new Sculpture();
  const glow = new Sculpture();
  const rand = random(43);
  s.add(new CircleGeometry(inner, 96).rotateX(-Math.PI / 2), { at: [0, -0.012, 0] }, { color: '#5b616e', vary: 0 });
  const R = 13;
  const w = R * Math.sqrt(3);
  const rows = Math.ceil(inner / (R * 1.5)) + 1;
  for (let row = -rows; row <= rows; row++) {
    for (let col = -rows; col <= rows; col++) {
      const x = (col + (row % 2 !== 0 ? 0.5 : 0)) * w;
      const z = row * R * 1.5;
      if (Math.hypot(x, z) > inner - R - 3) continue;
      const tone = ['#8b929f', '#959cab', '#828997', '#9ca3b0'][Math.floor(rand() * 4)]!;
      s.add(new CircleGeometry(R - 0.5, 6, Math.PI / 6).rotateX(-Math.PI / 2), { at: [x, 0.01, z] }, { color: tone, vary: 0.015, seed: row * 31 + col });
    }
  }
  const mark = Math.min(inner * 0.62, 118);
  s.add(new RingGeometry(mark, mark + 3.4, 96).rotateX(-Math.PI / 2), { at: [0, 0.03, 0] }, { color: '#e3a13c', vary: 0 });
  for (let k = 0; k < 4; k++) s.add(new BoxGeometry(3.4, 0.01, mark * 0.24).translate(0, 0.036, mark * 0.86), { turn: [0, (k * Math.PI) / 2 + Math.PI / 4, 0] }, { color: '#e3a13c', vary: 0 });
  for (let k = 0; k < 48; k++) s.add(new RingGeometry(inner - 7, inner - 1.4, 3, 1, (k / 48) * Math.PI * 2, Math.PI / 48).rotateX(-Math.PI / 2), { at: [0, 0.03, 0] }, { color: '#d9a03f', vary: 0 });
  glow.add(new RingGeometry(inner - 10, inner - 8.8, 120).rotateX(-Math.PI / 2), { at: [0, 0.04, 0] }, { color: '#57e0f2', vary: 0 });
  return { floor: s.build(), glow: glow.build() };
}

function station(layout: Layout<'weltraum'>, inner: number): { things: BufferGeometry; glow: BufferGeometry; glass: BufferGeometry } {
  const s = new Sculpture();
  const glow = new Sculpture();
  const glass = new Sculpture();
  const { rocket, rover, dish } = layout;

  s.add(new TorusGeometry(inner, 2.6, 6, 120).rotateX(Math.PI / 2), { at: [0, -0.6, 0], scale: [1, 0.9, 1] }, DARK);
  layout.lamps.forEach((l, i) => {
    s.add(new CylinderGeometry(1.4, 2, 4, 8).translate(0, 2, 0), { at: [l.x, -0.4, l.z] }, DARK);
    glow.add(new SphereGeometry(1.5, 8, 6), { at: [l.x, 4.2, l.z] }, { color: i % 4 === 0 ? '#ff7a4a' : '#7df0ff', vary: 0 });
  });

  // Rakete
  const ship = placing({ at: [rocket.x, -0.4, rocket.z], turn: [0, 0.5, 0] });
  const body = new LatheGeometry([[13, 0], [17, 14], [19.5, 45], [19, 80], [14.5, 112], [7.5, 136], [0, 150]].map(([x, y]) => new Vector2(x!, y!)), 28);
  s.add(body, { at: [0, 26, 0] }, { color: '#cdd3dc', top: '#ffffff', vary: 0.015 }, ship);
  s.add(new LatheGeometry([[15.6, 0], [8.2, 23], [0, 38]].map(([x, y]) => new Vector2(x!, y!)), 28), { at: [0, 138.2, 0] }, ORANGE, ship);
  for (const y of [58, 92]) s.add(new CylinderGeometry(y === 58 ? 19.9 : 19.3, y === 58 ? 19.9 : 19.9, 5, 28), { at: [0, y, 0] }, ORANGE, ship);
  for (let k = 0; k < 4; k++) {
    const fin = placing({ turn: [0, (k * Math.PI) / 2 + 0.4, 0] }, ship);
    s.add(new BoxGeometry(2.4, 44, 25, 1, 3, 3), { at: [0, 27, 24], turn: [0.44, 0, 0] }, ORANGE, fin);
    s.add(new CylinderGeometry(4.6, 5.4, 4, 12), { at: [0, 1.6, 34] }, DARK, fin);
    s.add(new CylinderGeometry(1.4, 1.4, 22, 8), { at: [0, 11, 33] }, DARK, fin);
  }
  s.add(new CylinderGeometry(8, 13, 14, 18, 1, true), { at: [0, 19, 0] }, { ...DARK }, ship);
  glow.add(new CylinderGeometry(7, 11, 2, 18), { at: [0, 13, 0] }, { color: '#ffb05c', vary: 0 }, ship);
  for (const [y, r] of [[104, 17.4], [80, 19.4]] as const) {
    const port = placing({ at: [0, y, r], turn: [y === 104 ? -0.14 : 0, 0, 0] }, ship);
    s.add(new TorusGeometry(5.6, 1.2, 8, 22), {}, DARK, port);
    glow.add(new CircleGeometry(5.2, 22), { at: [0, 0, 0.3] }, { color: '#8be9ff', vary: 0 }, port);
  }
  for (let k = 0; k < 15; k++) s.add(new BoxGeometry(9, 0.8, 1.2), { at: [23, 3 + k * 3.7, 0] }, DARK, ship);
  for (const z of [-4.6, 4.6]) s.add(new BoxGeometry(1, 56, 1), { at: [23, 28, z] }, DARK, ship);

  // Wohnkuppeln, verbunden durch Röhren
  layout.domes.forEach((d, i) => {
    const r = [28, 18, 24][i]!;
    const base = placing({ at: [d.x, -0.4, d.z], turn: [0, d.turn, 0] });
    s.add(new CylinderGeometry(r + 2, r + 4, 8, 28).translate(0, 4, 0), {}, HULL, base);
    s.add(new TorusGeometry(r + 1, 1.2, 6, 36).rotateX(Math.PI / 2), { at: [0, 8.4, 0] }, ORANGE, base);
    glass.add(new SphereGeometry(r, 26, 12, 0, Math.PI * 2, 0, Math.PI / 2), { at: [0, 8, 0], scale: [1, 0.86, 1] }, { color: '#9adfec', top: '#dff9ff', vary: 0 }, base);
    for (let k = 0; k < 6; k++) s.add(new TorusGeometry(r + 0.2, 0.55, 5, 24, Math.PI), { at: [0, 8, 0], turn: [0, (k * Math.PI) / 6, 0], scale: [1, 0.86, 1] }, HULL, base);
    s.add(new BoxGeometry(11, 14, 10), { at: [0, 6.6, r + 4] }, HULL, base);
    s.add(new BoxGeometry(7, 10, 1), { at: [0, 5.4, r + 9.3] }, DARK, base);
    glow.add(new BoxGeometry(8.6, 1, 0.8), { at: [0, 11.6, r + 9.4] }, { color: '#7df0ff', vary: 0 }, base);
    // Pflanzen im Inneren
    const rand = random(210 + i);
    s.add(new CylinderGeometry(r - 2, r - 2, 1, 24), { at: [0, 8.4, 0] }, { color: '#5d4a35' }, base);
    for (let k = 0; k < 13; k++) {
      const a = rand() * 6.28;
      const q = rand() * (r - 8);
      const h = 5 + rand() * (r - q) * 0.42;
      s.add(new CylinderGeometry(0.4, 0.6, h, 5), { at: [Math.cos(a) * q, 8 + h / 2, Math.sin(a) * q] }, { color: '#6c5138' }, base);
      s.add(new IcosahedronGeometry(2.6 + rand() * 1.6, 1), { at: [Math.cos(a) * q, 8 + h, Math.sin(a) * q] }, { color: '#2f8a4c', top: '#8ad06a', rough: 0.2, seed: k }, base);
    }
    glow.add(new SphereGeometry(1.8, 8, 6), { at: [0, 8 + r * 0.7, 0] }, { color: '#fff0c0', vary: 0 }, base);
  });
  for (const [a, b] of [[0, 1]] as const) {
    const [p, q] = [layout.domes[a]!, layout.domes[b]!];
    const length = Math.hypot(q.x - p.x, q.z - p.z);
    s.add(new CylinderGeometry(5, 5, length, 12).rotateX(Math.PI / 2), { at: [(p.x + q.x) / 2, 5, (p.z + q.z) / 2], turn: [0, Math.atan2(q.x - p.x, q.z - p.z), 0] }, HULL);
  }

  // Rover
  const car = placing({ at: [rover.x, -0.4, rover.z], turn: [0, rover.turn, 0] });
  for (const x of [-9.6, 0, 9.6]) {
    for (const z of [-8, 8]) {
      s.add(new CylinderGeometry(3.6, 3.6, 3.4, 14).rotateX(Math.PI / 2), { at: [x, 3.4, z] }, DARK, car);
      s.add(new CylinderGeometry(1.6, 1.6, 3.8, 10).rotateX(Math.PI / 2), { at: [x, 3.4, z] }, HULL, car);
    }
  }
  s.add(new BoxGeometry(26, 3, 12), { at: [0, 6.8, 0] }, HULL, car);
  s.add(new CapsuleGeometry(5, 6, 4, 14).rotateZ(Math.PI / 2), { at: [4, 11.4, 0] }, ORANGE, car);
  glass.add(new SphereGeometry(4.6, 14, 8), { at: [8.6, 12, 0] }, { color: '#9adfec', top: '#dff9ff', vary: 0 }, car);
  s.add(new BoxGeometry(9, 4, 10), { at: [-8, 10, 0] }, DARK, car);
  s.add(new CylinderGeometry(0.3, 0.3, 14, 5), { at: [-9, 18, 3] }, DARK, car);
  glow.add(new SphereGeometry(0.9, 6, 5), { at: [-9, 25.4, 3] }, { color: '#ff6a4a', vary: 0 }, car);
  for (const z of [-4, 4]) glow.add(new SphereGeometry(1.1, 8, 6), { at: [13.4, 7.6, z] }, { color: '#fff3c4', vary: 0 }, car);

  // Antennenschüssel
  const mast = placing({ at: [dish.x, -0.4, dish.z], turn: [0, dish.turn, 0] });
  s.add(new CylinderGeometry(3, 6, 28, 10).translate(0, 14, 0), {}, HULL, mast);
  const bowl = placing({ at: [0, 36, 0], turn: [0.72, 0, 0] }, mast);
  s.add(new LatheGeometry([[0, 0], [9, 1.6], [16, 5.4], [21, 11], [20.4, 11.4], [15.4, 6.2], [8.6, 2.4], [0, 0.9]].map(([x, y]) => new Vector2(x!, y!)), 28), {}, HULL, bowl);
  for (let k = 0; k < 3; k++) s.add(new CylinderGeometry(0.35, 0.35, 22, 5), { at: [Math.cos(k * 2.09) * 8.6, 13, Math.sin(k * 2.09) * 8.6], turn: [Math.sin(k * 2.09) * -0.82, 0, Math.cos(k * 2.09) * 0.82] }, DARK, bowl);
  glow.add(new SphereGeometry(1.7, 8, 6), { at: [0, 20.6, 0] }, { color: '#ff7a4a', vary: 0 }, bowl);

  layout.panels.forEach((p) => {
    const base = placing({ at: [p.x, -0.4, p.z], turn: [0, p.turn, 0] });
    s.add(new CylinderGeometry(0.9, 1.4, 10, 7).translate(0, 5, 0), {}, DARK, base);
    const board = placing({ at: [0, 12, 0], turn: [0.7, 0, 0] }, base);
    s.add(new BoxGeometry(25, 1, 15), {}, HULL, board);
    for (let x = 0; x < 5; x++) for (let z = 0; z < 3; z++) s.add(new BoxGeometry(4.4, 0.3, 4.4), { at: [-9.6 + x * 4.8, 0.6, -4.8 + z * 4.8] }, { color: '#1d3f86', top: '#3b74cf', vary: 0.06, seed: x + z }, board);
  });

  // Fahne in der Nähe des Eingangs
  const pole = placing({ at: [inner * 0.3 + 40, -0.4, inner + 24] });
  s.add(new CylinderGeometry(0.4, 0.5, 34, 6).translate(0, 17, 0), {}, HULL, pole);
  s.add(new BoxGeometry(17, 10, 0.4, 6, 1, 1), { at: [8.6, 28.6, 0] }, ORANGE, pole);
  s.add(new IcosahedronGeometry(2.6, 1), { at: [8.6, 28.6, 0.4], scale: [1, 1, 0.12] }, { color: '#ffffff' }, pole);

  layout.rocks.forEach((r, i) => s.add(new DodecahedronGeometry(4, 1), { at: [r.x, r.scale * 0.6, r.z], turn: [0, r.turn, 0], scale: [r.scale * 1.15, r.scale * 0.85, r.scale] }, { color: '#655c80', top: '#aa9fb8', rough: 0.24, seed: i }));
  layout.craters.forEach((c, i) => {
    const radius = 15 * c.scale;
    const count = Math.round(radius * 1.2);
    for (let k = 0; k < count; k++) {
      const a = (k / count) * Math.PI * 2;
      s.add(new IcosahedronGeometry(1, 0), { at: [c.x + Math.cos(a) * radius, -0.5, c.z + Math.sin(a) * radius], turn: [0, -a, 0], scale: [2.8 * c.scale, 1.5 * c.scale, 3.6] }, { color: '#756c8c', top: '#b5a9bf', rough: 0.3, seed: i * 40 + k });
    }
  });
  return { things: s.build(), glow: glow.build(), glass: glass.build() };
}

function crystalForm(spots: Layout<'weltraum'>['crystals']): BufferGeometry {
  const s = new Sculpture();
  const TONES = [['#2a7fb8', '#9df3ff'], ['#7a3fc0', '#e2b0ff'], ['#1f9a7a', '#a5ffd2']] as const;
  spots.forEach((spot, i) => {
    const rand = random(330 + i);
    const [low, high] = TONES[Math.floor(spot.tint * 3)]!;
    const base = placing({ at: [spot.x, -1, spot.z], turn: [0, spot.turn, 0], scale: spot.scale });
    for (let k = 0; k < 6; k++) {
      const h = k === 0 ? 21 : 7 + rand() * 9;
      const lean = k === 0 ? 0.08 : 0.35 + rand() * 0.35;
      const a = k * 1.25;
      s.add(new OctahedronGeometry(1, 0).translate(0, 0.86, 0), { at: [Math.cos(a) * (k ? 2.6 : 0), 0, Math.sin(a) * (k ? 2.6 : 0)], turn: [Math.sin(a) * lean, a, -Math.cos(a) * lean], scale: [k ? 1.7 : 2.7, h * 0.54, k ? 1.7 : 2.7] }, { color: low, top: high, vary: 0.12, seed: k }, base);
    }
  });
  return s.build();
}

function asteroidForm(spots: Layout<'weltraum'>['asteroids']): BufferGeometry {
  const s = new Sculpture();
  spots.forEach((a, i) => s.add(new IcosahedronGeometry(1, 2), { at: [a.x, a.y, a.z], turn: [a.turn, a.turn * 2, 0], scale: [a.scale * 1.3, a.scale * 0.9, a.scale] }, { color: '#4f4868', top: '#a397b4', rough: 0.34, seed: i }));
  return s.build();
}

/** Großer Planet mit Wolkenbändern und Ring, dazu ein kleiner blauer in der Ferne. */
function Planets() {
  const group = useRef<Group>(null);
  const planet = useMemo(
    () =>
      new ShaderMaterial({
        depthWrite: true,
        uniforms: { uTime: clock, uLight: { value: [0.62, 0.42, 0.66] } },
        vertexShader: 'varying vec3 vN; varying vec3 vP; void main() { vN = normalize(mat3(modelMatrix) * normal); vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: /* glsl */ `
          uniform float uTime; uniform vec3 uLight; varying vec3 vN; varying vec3 vP;
          void main() {
            float turn = atan(vP.z, vP.x) + uTime * 0.01;
            float swirl = sin(turn * 5.0 + vP.y * 14.0) * 0.03 + sin(turn * 11.0 - vP.y * 31.0) * 0.012;
            float band = 0.5 + 0.5 * sin((vP.y + swirl) * 23.0);
            float fine = 0.5 + 0.5 * sin((vP.y + swirl * 1.6) * 67.0);
            vec3 c = mix(vec3(0.78, 0.42, 0.24), vec3(0.98, 0.83, 0.6), band);
            c = mix(c, vec3(0.9, 0.58, 0.42), fine * 0.28);
            vec2 spot = vec2(mod(turn, 6.2832) - 3.6, (vP.y + 0.28) * 2.6);
            c = mix(c, vec3(0.72, 0.24, 0.16), smoothstep(0.34, 0.2, length(spot)));
            float lit = smoothstep(-0.18, 0.75, dot(normalize(vN), normalize(uLight)));
            gl_FragColor = vec4(c * (0.06 + 0.94 * lit), 1.0);
            #include <colorspace_fragment>
          }`,
      }),
    [],
  );
  const ring = useMemo(
    () =>
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        vertexShader: 'varying float vR; void main() { vR = length(position.xy); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: /* glsl */ `
          varying float vR;
          void main() {
            float t = (vR - 1.32) / 0.98;
            float grooves = 0.55 + 0.45 * sin(t * 70.0) * sin(t * 23.0 + 1.0);
            float gap = 1.0 - smoothstep(0.02, 0.0, abs(t - 0.62) - 0.02);
            float ends = smoothstep(0.0, 0.05, t) * smoothstep(1.0, 0.9, t);
            gl_FragColor = vec4(mix(vec3(0.95, 0.8, 0.6), vec3(0.75, 0.62, 0.75), t), ends * (0.35 + 0.5 * grooves) * mix(0.12, 1.0, gap));
            #include <colorspace_fragment>
          }`,
      }),
    [],
  );
  useEffect(
    () => () => {
      planet.dispose();
      ring.dispose();
    },
    [planet, ring],
  );
  // Weit weg: Sie wandern mit der Kamera, sonst rückten sie beim Laufen näher.
  useFrame(({ camera }) => group.current?.position.set(camera.position.x, 0, camera.position.z));
  return (
    <group ref={group}>
      <group position={[-1500, 610, -1750]} rotation={[0.32, 0, 0.38]} scale={470}>
        <mesh material={planet}>
          <sphereGeometry args={[1, 64, 40]} />
        </mesh>
        <mesh material={ring} rotation-x={Math.PI / 2}>
          <ringGeometry args={[1.32, 2.3, 128, 1]} />
        </mesh>
      </group>
      <mesh position={[1850, 760, -1150]}>
        <sphereGeometry args={[125, 36, 24]} />
        <meshStandardMaterial color="#5d9fd8" roughness={0.8} emissive="#16304f" emissiveIntensity={0.6} fog={false} />
      </mesh>
    </group>
  );
}

/** Kleines Raumschiff, das über der Station seine Kreise zieht. */
function Shuttle({ inner }: { inner: number }) {
  const form = useForm(() => {
    const s = new Sculpture();
    s.add(new CapsuleGeometry(4, 15, 4, 14).rotateX(Math.PI / 2), {}, HULL);
    s.add(new ConeGeometry(16, 13, 3).rotateX(Math.PI / 2), { at: [0, -1, -4], scale: [1, 0.12, 1] }, ORANGE);
    s.add(new BoxGeometry(1, 8, 7), { at: [0, 6, -8], turn: [-0.4, 0, 0] }, ORANGE);
    s.add(new SphereGeometry(3, 12, 8), { at: [0, 2.6, 6], scale: [0.9, 0.7, 1.3] }, { color: '#4fb7d0', top: '#c5f6ff' });
    for (const x of [-4, 4]) s.add(new CylinderGeometry(2, 2.6, 7, 10).rotateX(Math.PI / 2), { at: [x, 0, -12] }, DARK);
    return s.build();
  });
  const ship = useRef<Group>(null);
  useFrame(() => {
    const a = clock.value * 0.11;
    const r = inner + 260;
    ship.current?.position.set(Math.cos(a) * r, 150 + Math.sin(a * 2) * 26, Math.sin(a) * r);
    ship.current?.rotation.set(0, -a, -0.32);
  });
  return (
    <group ref={ship} scale={1.5}>
      <Form geometry={form} />
      {[-4, 4].map((x) => (
        <mesh key={x} position={[x, 0, -19]} rotation-x={-Math.PI / 2}>
          <coneGeometry args={[2, 13, 10, 1, true]} />
          <meshBasicMaterial color="#8fe8ff" transparent opacity={0.6} depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
}

const pebble = () => new Sculpture().add(new DodecahedronGeometry(1, 0), { at: [0, -0.1, 0], scale: [1.2, 0.8, 1] }, { color: '#9a9a9a', top: '#ffffff', rough: 0.2 }).build();

export function SpaceWorld({ size, night }: { size: PlotSize; night: boolean }) {
  const layout = layoutOf('weltraum', size);
  const inner = plotRadius(size);
  const land = useForm(() => moon(inner, layout.craters), layout);
  const platform = useMemo(() => pad(inner), [inner]);
  const floor = useForm(() => platform.floor, platform);
  const stripe = useForm(() => platform.glow, platform);
  const built = useMemo(() => station(layout, inner), [layout, inner]);
  const things = useForm(() => built.things, built);
  const lights = useForm(() => built.glow, built);
  const glass = useForm(() => built.glass, built);
  const crystals = useForm(() => crystalForm(layout.crystals), layout);
  const rocks = useForm(() => asteroidForm(layout.asteroids), layout);
  const pebbleForm = useForm(pebble);
  const tone = night ? '#7f86c4' : '#e3dbe6';
  return (
    <WorldTone.Provider value={tone}>
      <Sky look={night ? SKY.night : SKY.day} />
      <Planets />
      <fog attach="fog" args={night ? ['#141b3e', 900, 3600] : ['#43305f', 1100, 4200]} />
      <hemisphereLight args={night ? ['#8fa8ff', '#3a2f66', 0.62] : ['#fff0dc', '#6a5590', 0.7]} />
      <mesh geometry={land}>
        <meshLambertMaterial color={tone} vertexColors />
      </mesh>
      <group position-y={-0.05}>
        <WorldTone.Provider value={night ? '#a3aedb' : '#ffffff'}>
          <Form geometry={floor} smooth />
        </WorldTone.Provider>
        <Form geometry={stripe} glow={1.2} smooth />
      </group>
      <Form geometry={things} />
      <Form geometry={lights} glow={night ? 2 : 1.3} />
      <Form geometry={crystals} glow={night ? 0.95 : 0.3} />
      <Form geometry={rocks} />
      <mesh geometry={glass}>
        <meshStandardMaterial color="#bfefff" transparent opacity={0.24} roughness={0.08} metalness={0.1} depthWrite={false} side={DoubleSide} />
      </mesh>
      <Shuttle inner={inner} />
      <GroundShade spots={layout.domes} size={40} color="#150f2b" opacity={0.45} />
      <GroundShade spots={[layout.rocket]} size={46} color="#150f2b" opacity={0.5} />
      <GroundShade spots={[layout.rover, layout.dish]} size={19} color="#150f2b" opacity={0.45} />
      <GroundShade spots={layout.crystals} size={9} color="#150f2b" />
      <GroundShade spots={layout.rocks} size={7} color="#150f2b" opacity={0.42} />
      <Swarm geometry={pebbleForm} spots={layout.pebbles} colors={['#9b90ae', '#847a9c', '#b8acc4', '#746a8d']} />
      <Motes count={150} area={520} height={150} size={0.8} color={night ? '#9fe8ff' : '#ffe6c8'} opacity={0.6} blink />
    </WorldTone.Provider>
  );
}
