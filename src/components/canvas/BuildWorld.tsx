'use client';

import { useFrame, useThree } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import {
  Color,
  ConeGeometry,
  CylinderGeometry,
  DataTexture,
  DoubleSide,
  Group,
  InstancedMesh,
  Mesh,
  NearestFilter,
  Object3D,
  Points,
  RGBAFormat,
  SphereGeometry,
} from 'three';

const dummy = new Object3D();
const PAD = 160;
const FLOWER_COLORS = ['#f2d15b', '#f4f0e4', '#e48aa8', '#c9a0e0', '#f0a15a'];
const BUTTERFLY_COLORS = ['#f0c14a', '#f08a4b', '#f4efe4', '#d978c4', '#7eb6e8'];
const MEADOW = 9800;
const FOG_NEAR = 2600;
const FOG_FAR = 12400;

function hash(n: number) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

interface Plant {
  x: number;
  z: number;
  scale: number;
  turn: number;
  tint: number;
}

interface Peak {
  x: number;
  z: number;
  h: number;
  w: number;
  snow: boolean;
  turn: number;
}

function scatter(count: number, seed: number, minR: number, maxR: number): Plant[] {
  const items: Plant[] = [];
  let i = 0;
  while (items.length < count && i < count * 8) {
    const a = hash(seed + i * 3.1) * Math.PI * 2;
    const r = minR + hash(seed + i * 5.7) * (maxR - minR);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    i += 1;
    items.push({ x, z, scale: 0.85 + hash(seed + i * 9.2) * 0.7, turn: hash(seed + i) * Math.PI * 2, tint: hash(seed + i * 4.2) });
  }
  return items;
}

function place(mesh: InstancedMesh | null, items: Plant[], y: (item: Plant) => number) {
  if (!mesh) return;
  items.forEach((item, i) => {
    dummy.position.set(item.x, y(item), item.z);
    dummy.rotation.set(0, item.turn, 0);
    dummy.scale.setScalar(item.scale);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
}

function toonRamp() {
  const data = new Uint8Array([72, 72, 72, 255, 148, 148, 148, 255, 214, 214, 214, 255, 255, 255, 255, 255]);
  const texture = new DataTexture(data, 4, 1, RGBAFormat);
  texture.minFilter = NearestFilter;
  texture.magFilter = NearestFilter;
  texture.needsUpdate = true;
  return texture;
}

function ringPeaks(
  count: number,
  seed: number,
  minR: number,
  maxR: number,
  minH: number,
  maxH: number,
  minW: number,
  maxW: number,
): Peak[] {
  return Array.from({ length: count }, (_, i) => {
    const a = (i / count) * Math.PI * 2 + (hash(seed + i) - 0.5) * 0.08;
    const r = minR + hash(seed + i * 3.7) * (maxR - minR);
    return {
      x: Math.cos(a) * r,
      z: Math.sin(a) * r,
      h: minH + hash(seed + i * 5.1) * (maxH - minH),
      w: minW + hash(seed + i * 7.3) * (maxW - minW),
      snow: hash(seed + i * 9.4) > 0.38,
      turn: hash(seed + i * 2.2) * Math.PI,
    };
  });
}

function PeakRing({
  peaks,
  color,
  ramp,
  sides,
  yFactor,
  widthFactor = 1,
  heightFactor = 1,
}: {
  peaks: Peak[];
  color: string;
  ramp: DataTexture;
  sides: number;
  yFactor: number;
  widthFactor?: number;
  heightFactor?: number;
}) {
  const mesh = useRef<InstancedMesh>(null);
  const geo = useMemo(() => new ConeGeometry(1, 1, sides), [sides]);

  useLayoutEffect(() => {
    peaks.forEach((peak, i) => {
      dummy.position.set(peak.x, peak.h * yFactor, peak.z);
      dummy.rotation.set(0, peak.turn, 0);
      dummy.scale.set(peak.w * widthFactor, peak.h * heightFactor, peak.w * widthFactor);
      dummy.updateMatrix();
      mesh.current?.setMatrixAt(i, dummy.matrix);
    });
    if (mesh.current) mesh.current.instanceMatrix.needsUpdate = true;
  }, [peaks, yFactor, widthFactor, heightFactor]);

  useLayoutEffect(() => () => geo.dispose(), [geo]);

  return (
    <instancedMesh ref={mesh} args={[geo, undefined, peaks.length]} receiveShadow>
      <meshToonMaterial color={color} gradientMap={ramp} />
    </instancedMesh>
  );
}

function Mountains({ dark }: { dark: boolean }) {
  const ramp = useMemo(() => toonRamp(), []);
  const far = useMemo(() => ringPeaks(108, 11, 8680, 9320, 640, 920, 300, 410), []);
  const near = useMemo(() => ringPeaks(136, 29, 7680, 8420, 480, 740, 240, 330), []);
  const snow = useMemo(() => [...near, ...far].filter((peak) => peak.snow), [near, far]);

  useLayoutEffect(() => () => ramp.dispose(), [ramp]);

  return (
    <group>
      <PeakRing peaks={far} color={dark ? '#7b8da4' : '#c5d2d4'} ramp={ramp} sides={5} yFactor={0.38} />
      <PeakRing peaks={near} color={dark ? '#6e8198' : '#8aa0a4'} ramp={ramp} sides={6} yFactor={0.4} />
      <PeakRing peaks={snow} color={dark ? '#e4ebf3' : '#f5f8fc'} ramp={ramp} sides={6} yFactor={0.76} widthFactor={0.34} heightFactor={0.24} />
    </group>
  );
}

function Trees({ dark }: { dark: boolean }) {
  const trees = useMemo(() => scatter(168, 4, 176, 980), []);
  const trunks = useRef<InstancedMesh>(null);
  const crowns = useRef<InstancedMesh>(null);
  const trunkGeo = useMemo(() => new CylinderGeometry(0.55, 0.85, 5.4, 6), []);
  const crownGeo = useMemo(() => new ConeGeometry(3.4, 8.8, 7), []);

  useLayoutEffect(() => {
    place(trunks.current, trees, (item) => 2.7 * item.scale);
    place(crowns.current, trees, (item) => 8.4 * item.scale);
    trees.forEach((item, i) => {
      crowns.current?.setColorAt(i, new Color(dark ? '#1d5c3c' : '#2f7d45').offsetHSL(0, 0, (item.tint - 0.5) * 0.1));
    });
    if (crowns.current?.instanceColor) crowns.current.instanceColor.needsUpdate = true;
  }, [trees, dark]);

  useLayoutEffect(
    () => () => {
      trunkGeo.dispose();
      crownGeo.dispose();
    },
    [trunkGeo, crownGeo],
  );

  return (
    <group>
      <instancedMesh ref={trunks} args={[trunkGeo, undefined, trees.length]} castShadow receiveShadow>
        <meshStandardMaterial color={dark ? '#4a3424' : '#6f4a2c'} roughness={0.9} />
      </instancedMesh>
      <instancedMesh ref={crowns} args={[crownGeo, undefined, trees.length]} castShadow receiveShadow>
        <meshStandardMaterial color="#ffffff" roughness={0.8} />
      </instancedMesh>
    </group>
  );
}

function Flowers({ dark }: { dark: boolean }) {
  const flowers = useMemo(() => scatter(180, 18, 172, 560), []);
  const stems = useRef<InstancedMesh>(null);
  const heads = useRef<InstancedMesh>(null);
  const stemGeo = useMemo(() => new CylinderGeometry(0.06, 0.08, 1.1, 4), []);
  const headGeo = useMemo(() => new SphereGeometry(0.28, 6, 5), []);

  useLayoutEffect(() => {
    place(stems.current, flowers, (item) => 0.55 * item.scale);
    place(heads.current, flowers, (item) => 1.15 * item.scale);
    flowers.forEach((item, i) => {
      const color = FLOWER_COLORS[Math.floor(item.tint * FLOWER_COLORS.length)] ?? FLOWER_COLORS[0]!;
      heads.current?.setColorAt(i, new Color(dark ? color : color).offsetHSL(0, dark ? -0.08 : 0, dark ? -0.12 : 0));
    });
    if (heads.current?.instanceColor) heads.current.instanceColor.needsUpdate = true;
  }, [flowers, dark]);

  useLayoutEffect(
    () => () => {
      stemGeo.dispose();
      headGeo.dispose();
    },
    [stemGeo, headGeo],
  );

  return (
    <group>
      <instancedMesh ref={stems} args={[stemGeo, undefined, flowers.length]}>
        <meshStandardMaterial color={dark ? '#2f5a32' : '#3f7a3a'} roughness={0.9} />
      </instancedMesh>
      <instancedMesh ref={heads} args={[headGeo, undefined, flowers.length]}>
        <meshStandardMaterial color="#ffffff" roughness={0.7} />
      </instancedMesh>
    </group>
  );
}

function Rocks({ dark }: { dark: boolean }) {
  const rocks = useMemo(() => scatter(36, 55, 174, 560), []);
  return (
    <group>
      {rocks.map((rock, i) => (
        <mesh
          key={i}
          position={[rock.x, 0.35 * rock.scale, rock.z]}
          rotation={[rock.tint, rock.turn, rock.tint * 0.4]}
          scale={[rock.scale * 1.4, rock.scale * 0.7, rock.scale]}
          castShadow
          receiveShadow
        >
          <dodecahedronGeometry args={[1.1, 0]} />
          <meshStandardMaterial color={dark ? '#5c6168' : '#8d8680'} roughness={0.95} />
        </mesh>
      ))}
    </group>
  );
}

function Butterfly({ seed }: { seed: number }) {
  const group = useRef<Group>(null);
  const left = useRef<Mesh>(null);
  const right = useRef<Mesh>(null);
  const color = BUTTERFLY_COLORS[seed % BUTTERFLY_COLORS.length]!;
  const radius = 34 + hash(seed + 3) * 46;
  const height = 3.6 + hash(seed + 5) * 2.4;
  const speed = 0.28 + hash(seed + 7) * 0.22;
  const phase = hash(seed + 9) * Math.PI * 2;

  useFrame(({ clock }) => {
    const t = clock.elapsedTime * speed + phase;
    if (group.current) {
      group.current.position.set(Math.cos(t) * radius, height + Math.sin(t * 2.4) * 0.8, Math.sin(t * 0.85) * radius * 0.72 - 6);
      group.current.rotation.y = t + Math.PI / 2;
    }
    const flap = Math.sin(clock.elapsedTime * 16 + seed) * 0.85;
    if (left.current) left.current.rotation.z = 0.35 + flap;
    if (right.current) right.current.rotation.z = -0.35 - flap;
  });

  return (
    <group ref={group}>
      <mesh>
        <sphereGeometry args={[0.12, 6, 5]} />
        <meshStandardMaterial color="#3a2a22" roughness={0.7} />
      </mesh>
      <mesh ref={left} position={[-0.08, 0, 0]}>
        <circleGeometry args={[0.55, 8]} />
        <meshStandardMaterial color={color} roughness={0.55} side={DoubleSide} />
      </mesh>
      <mesh ref={right} position={[0.08, 0, 0]}>
        <circleGeometry args={[0.55, 8]} />
        <meshStandardMaterial color={color} roughness={0.55} side={DoubleSide} />
      </mesh>
    </group>
  );
}

function Pollen({ dark }: { dark: boolean }) {
  const points = useRef<Points>(null);
  const seeds = useMemo(
    () =>
      Array.from({ length: 140 }, (_, i) => ({
        x: (hash(200 + i) - 0.5) * 420,
        y: 1.2 + hash(240 + i) * 10,
        z: (hash(280 + i) - 0.5) * 420,
        drift: 0.15 + hash(320 + i) * 0.35,
        phase: hash(360 + i) * Math.PI * 2,
      })),
    [],
  );
  const positions = useMemo(() => new Float32Array(seeds.length * 3), [seeds.length]);

  useFrame(({ clock }) => {
    const attr = points.current?.geometry.getAttribute('position');
    if (!attr) return;
    seeds.forEach((seed, i) => {
      const t = clock.elapsedTime * seed.drift + seed.phase;
      attr.setXYZ(i, seed.x + Math.sin(t) * 1.6, seed.y + Math.sin(t * 1.7) * 0.7, seed.z + Math.cos(t * 0.8) * 1.6);
    });
    attr.needsUpdate = true;
  });

  return (
    <points ref={points}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial
        color={dark ? '#f0d78a' : '#fff6d2'}
        size={dark ? 0.55 : 0.38}
        transparent
        opacity={dark ? 0.85 : 0.7}
        depthWrite={false}
        sizeAttenuation
      />
    </points>
  );
}

function Ground({ dark }: { dark: boolean }) {
  const meadow = dark ? '#2a4a30' : '#6f9a4c';
  const earth = dark ? '#5a4634' : '#a78458';
  const bank = dark ? '#4a3b2c' : '#8d6a42';
  const patches = useMemo(() => scatter(80, 30, 176, 1500), []);

  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position-y={-0.08} receiveShadow>
        <circleGeometry args={[MEADOW, 96]} />
        <meshStandardMaterial color={meadow} roughness={0.96} />
      </mesh>
      {patches.map((patch, i) => (
        <mesh key={i} rotation-x={-Math.PI / 2} position={[patch.x, -0.05, patch.z]} receiveShadow>
          <circleGeometry args={[8 + patch.scale * 10, 18]} />
          <meshStandardMaterial color={earth} roughness={1} />
        </mesh>
      ))}
      <mesh rotation-x={-Math.PI / 2} position-y={-0.03} receiveShadow>
        <circleGeometry args={[PAD, 48]} />
        <meshStandardMaterial color={earth} roughness={0.94} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position-y={-0.015}>
        <ringGeometry args={[PAD - 1.2, PAD + 1.6, 56]} />
        <meshStandardMaterial color={bank} roughness={0.9} />
      </mesh>
    </group>
  );
}

function KeepAlive() {
  const invalidate = useThree((s) => s.invalidate);
  useFrame(() => invalidate());
  return null;
}

/** Feste Tallandschaft: weite Wiese, Bäume, Blumen und ein ferner Bergring ringsherum. */
export function BuildWorld({ dark }: { dark: boolean }) {
  return (
    <group>
      <color attach="background" args={[dark ? '#1a2430' : '#b9d4ea']} />
      <fog attach="fog" args={[dark ? '#1c2834' : '#c5d8e6', FOG_NEAR, FOG_FAR]} />
      <hemisphereLight args={[dark ? '#9eb6d4' : '#e7f3ff', dark ? '#24301f' : '#6d8a45', 0.72]} />
      <Ground dark={dark} />
      <Trees dark={dark} />
      <Flowers dark={dark} />
      <Rocks dark={dark} />
      <Mountains dark={dark} />
      {Array.from({ length: 9 }, (_, i) => (
        <Butterfly key={i} seed={i + 1} />
      ))}
      <Pollen dark={dark} />
      <KeepAlive />
    </group>
  );
}
