'use client';

import { useFrame, useThree } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import {
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  Mesh,
  Object3D,
  Points,
  ShaderMaterial,
  SphereGeometry,
} from 'three';

const dummy = new Object3D();
const PAD = 52;
const FLOWER_COLORS = ['#f2d15b', '#f4f0e4', '#e48aa8', '#c9a0e0', '#f0a15a'];
const BUTTERFLY_COLORS = ['#f0c14a', '#f08a4b', '#f4efe4', '#d978c4', '#7eb6e8'];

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

function scatter(count: number, seed: number, minR: number, maxR: number, avoidRiver: boolean): Plant[] {
  const items: Plant[] = [];
  let i = 0;
  while (items.length < count && i < count * 8) {
    const a = hash(seed + i * 3.1) * Math.PI * 2;
    const r = minR + hash(seed + i * 5.7) * (maxR - minR);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    i += 1;
    if (avoidRiver && Math.abs(z - riverZ(x)) < 16) continue;
    items.push({ x, z, scale: 0.85 + hash(seed + i * 9.2) * 0.7, turn: hash(seed + i) * Math.PI * 2, tint: hash(seed + i * 4.2) });
  }
  return items;
}

function riverZ(x: number) {
  return Math.sin(x * 0.016) * 12 + Math.sin(x * 0.007) * 7 - 42;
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

function River({ dark }: { dark: boolean }) {
  const materialRef = useRef<ShaderMaterial>(null);
  const material = useMemo(
    () =>
      new ShaderMaterial({
        transparent: true,
        uniforms: {
          uTime: { value: 0 },
          uDeep: { value: new Color(dark ? '#16384a' : '#2f7f9a') },
          uShallow: { value: new Color(dark ? '#3f8aa0' : '#7ec8d4') },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform vec3 uDeep;
          uniform vec3 uShallow;
          varying vec2 vUv;
          void main() {
            float wave = sin(vUv.x * 36.0 + uTime * 1.6) * 0.5 + sin(vUv.y * 18.0 - uTime * 1.1) * 0.5;
            float foam = smoothstep(0.35, 0.9, abs(vUv.y - 0.5) * 2.0);
            vec3 color = mix(uDeep, uShallow, 0.45 + wave * 0.18);
            color = mix(color, vec3(0.86, 0.94, 0.95), foam * 0.28);
            gl_FragColor = vec4(color, 0.92);
          }`,
      }),
    [dark],
  );

  const geometry = useMemo(() => {
    const segments = 120;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    for (let i = 0; i <= segments; i++) {
      const x = -340 + (680 * i) / segments;
      const z = riverZ(x);
      const width = 9 + Math.sin(i * 0.35) * 1.8;
      positions.push(x, 0.04, z - width, x, 0.04, z + width);
      uvs.push(i / segments, 0, i / segments, 1);
      if (i < segments) {
        const a = i * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    return { positions: new Float32Array(positions), uvs: new Float32Array(uvs), indices: new Uint16Array(indices) };
  }, []);

  useFrame(({ clock }) => {
    if (materialRef.current) materialRef.current.uniforms.uTime!.value = clock.elapsedTime;
  });
  useLayoutEffect(() => {
    materialRef.current = material;
    return () => material.dispose();
  }, [material]);

  return (
    <mesh material={material} renderOrder={-1}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[geometry.positions, 3]} />
        <bufferAttribute attach="attributes-uv" args={[geometry.uvs, 2]} />
        <bufferAttribute attach="index" args={[geometry.indices, 1]} />
      </bufferGeometry>
    </mesh>
  );
}

function Mountains({ dark }: { dark: boolean }) {
  const peaks = useMemo(
    () =>
      Array.from({ length: 22 }, (_, i) => ({
        x: -280 + i * 26 + hash(i) * 10,
        z: -168 - hash(i + 9) * 28,
        h: 72 + hash(i + 3) * 48,
        w: 32 + hash(i + 6) * 22,
        snow: hash(i + 12) > 0.4,
      })),
    [],
  );
  const far = useMemo(
    () =>
      Array.from({ length: 14 }, (_, i) => ({
        x: -260 + i * 40 + hash(i + 20) * 12,
        z: -230 - hash(i + 4) * 24,
        h: 90 + hash(i + 8) * 40,
        w: 40 + hash(i + 11) * 18,
      })),
    [],
  );

  return (
    <group>
      {far.map((peak, i) => (
        <mesh key={`far-${i}`} position={[peak.x, peak.h * 0.38, peak.z]} receiveShadow>
          <coneGeometry args={[peak.w, peak.h, 5]} />
          <meshStandardMaterial color={dark ? '#3a4558' : '#8aa0a4'} roughness={1} />
        </mesh>
      ))}
      {peaks.map((peak, i) => (
        <group key={i} position={[peak.x, 0, peak.z]}>
          <mesh position-y={peak.h * 0.42} castShadow receiveShadow>
            <coneGeometry args={[peak.w, peak.h, 6]} />
            <meshStandardMaterial color={dark ? '#4a5568' : '#6d7f86'} roughness={0.92} />
          </mesh>
          {peak.snow && (
            <mesh position-y={peak.h * 0.78}>
              <coneGeometry args={[peak.w * 0.38, peak.h * 0.28, 6]} />
              <meshStandardMaterial color={dark ? '#d5deea' : '#f4f7fb'} roughness={0.7} />
            </mesh>
          )}
        </group>
      ))}
      <mesh position={[0, 8, -280]} receiveShadow>
        <planeGeometry args={[900, 48]} />
        <meshStandardMaterial color={dark ? '#314056' : '#8eaa86'} roughness={1} side={DoubleSide} />
      </mesh>
    </group>
  );
}

function Trees({ dark }: { dark: boolean }) {
  const trees = useMemo(() => scatter(64, 4, 60, 168, true), []);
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
  const flowers = useMemo(() => scatter(90, 18, 56, 150, true), []);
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

function Reeds({ dark }: { dark: boolean }) {
  const reeds = useMemo(() => {
    const items: Plant[] = [];
    for (let i = 0; i < 48; i++) {
      const x = -220 + hash(40 + i) * 440;
      const side = hash(70 + i) > 0.5 ? 1 : -1;
      items.push({
        x,
        z: riverZ(x) + side * (11 + hash(90 + i) * 3),
        scale: 0.8 + hash(110 + i) * 0.6,
        turn: hash(130 + i) * Math.PI,
        tint: hash(150 + i),
      });
    }
    return items;
  }, []);
  const mesh = useRef<InstancedMesh>(null);
  const geo = useMemo(() => new ConeGeometry(0.18, 2.4, 4), []);

  useLayoutEffect(() => {
    place(mesh.current, reeds, (item) => 1.2 * item.scale);
  }, [reeds]);
  useLayoutEffect(() => () => geo.dispose(), [geo]);

  return (
    <instancedMesh ref={mesh} args={[geo, undefined, reeds.length]} castShadow>
      <meshStandardMaterial color={dark ? '#3d5a34' : '#5d8a42'} roughness={0.85} />
    </instancedMesh>
  );
}

function Rocks({ dark }: { dark: boolean }) {
  const rocks = useMemo(() => scatter(16, 55, 62, 140, true), []);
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
        x: (hash(200 + i) - 0.5) * 220,
        y: 1.2 + hash(240 + i) * 10,
        z: (hash(280 + i) - 0.5) * 220,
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

function Clouds({ dark }: { dark: boolean }) {
  const group = useRef<Group>(null);
  const clouds = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) => ({
        x: -180 + i * 58 + hash(400 + i) * 20,
        y: 48 + hash(420 + i) * 16,
        z: -90 - hash(440 + i) * 70,
        s: 8 + hash(460 + i) * 7,
      })),
    [],
  );

  useFrame(({ clock }) => {
    if (!group.current) return;
    group.current.position.x = ((clock.elapsedTime * 1.4) % 80) - 40;
  });

  return (
    <group ref={group}>
      {clouds.map((cloud, i) => (
        <group key={i} position={[cloud.x, cloud.y, cloud.z]} scale={cloud.s}>
          <mesh>
            <sphereGeometry args={[1, 8, 6]} />
            <meshStandardMaterial color={dark ? '#8ea0b4' : '#f7fbff'} roughness={1} />
          </mesh>
          <mesh position={[0.8, -0.1, 0.2]} scale={0.7}>
            <sphereGeometry args={[1, 8, 6]} />
            <meshStandardMaterial color={dark ? '#8ea0b4' : '#f7fbff'} roughness={1} />
          </mesh>
          <mesh position={[-0.7, -0.15, -0.1]} scale={0.62}>
            <sphereGeometry args={[1, 8, 6]} />
            <meshStandardMaterial color={dark ? '#8ea0b4' : '#f7fbff'} roughness={1} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function Ground({ dark }: { dark: boolean }) {
  const meadow = dark ? '#2a4a30' : '#6f9a4c';
  const earth = dark ? '#5a4634' : '#a78458';
  const bank = dark ? '#4a3b2c' : '#8d6a42';
  const patches = useMemo(() => scatter(28, 30, 64, 260, false), []);

  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position-y={-0.08} receiveShadow>
        <circleGeometry args={[780, 80]} />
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

/** Große feste Landschaft: Wiese, Erde, Fluss, Bäume, Blumen, Berge, Wolken und kleine Tiere. */
export function BuildWorld({ dark }: { dark: boolean }) {
  return (
    <group>
      <color attach="background" args={[dark ? '#1a2430' : '#b9d4ea']} />
      <fog attach="fog" args={[dark ? '#1c2834' : '#c5d8e6', 210, 640]} />
      <hemisphereLight args={[dark ? '#9eb6d4' : '#e7f3ff', dark ? '#24301f' : '#6d8a45', 0.72]} />
      <Ground dark={dark} />
      <River dark={dark} />
      <Reeds dark={dark} />
      <Trees dark={dark} />
      <Flowers dark={dark} />
      <Rocks dark={dark} />
      <Mountains dark={dark} />
      <Clouds dark={dark} />
      {Array.from({ length: 9 }, (_, i) => (
        <Butterfly key={i} seed={i + 1} />
      ))}
      <Pollen dark={dark} />
      <KeepAlive />
    </group>
  );
}
