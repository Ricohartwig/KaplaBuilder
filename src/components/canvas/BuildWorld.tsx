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
  Object3D,
  ShaderMaterial,
} from 'three';

const dummy = new Object3D();
const PAD = 52;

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
    if (avoidRiver && Math.abs(z - riverZ(x)) < 14) continue;
    items.push({ x, z, scale: 0.75 + hash(seed + i * 9.2) * 0.85, turn: hash(seed + i) * Math.PI * 2, tint: hash(seed + i * 4.2) });
  }
  return items;
}

function riverZ(x: number) {
  return Math.sin(x * 0.022) * 8 + Math.sin(x * 0.009) * 5 - 34;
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
            float wave = sin(vUv.x * 28.0 + uTime * 1.6) * 0.5 + sin(vUv.y * 18.0 - uTime * 1.1) * 0.5;
            float foam = smoothstep(0.35, 0.9, abs(vUv.y - 0.5) * 2.0);
            vec3 color = mix(uDeep, uShallow, 0.45 + wave * 0.18);
            color = mix(color, vec3(0.86, 0.94, 0.95), foam * 0.28);
            gl_FragColor = vec4(color, 0.92);
          }`,
      }),
    [dark],
  );

  const geometry = useMemo(() => {
    const segments = 80;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    for (let i = 0; i <= segments; i++) {
      const x = -180 + (360 * i) / segments;
      const z = riverZ(x);
        const width = 8 + Math.sin(i * 0.35) * 1.6;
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
  const group = useRef<Group>(null);
  const peaks = useMemo(
    () =>
      Array.from({ length: 16 }, (_, i) => ({
        x: -200 + i * 26 + hash(i) * 8,
        z: -92 - hash(i + 9) * 18,
        h: 56 + hash(i + 3) * 36,
        w: 26 + hash(i + 6) * 18,
        snow: hash(i + 12) > 0.45,
      })),
    [],
  );

  useFrame(({ camera }) => {
    if (!group.current) return;
    group.current.position.x = camera.position.x * 0.28;
    group.current.position.z = camera.position.z * 0.18;
  });

  return (
    <group ref={group}>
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
      <mesh position={[0, 10, -168]} receiveShadow>
        <planeGeometry args={[560, 36]} />
        <meshStandardMaterial color={dark ? '#314056' : '#8eaa86'} roughness={1} side={DoubleSide} />
      </mesh>
    </group>
  );
}

function Trees({ dark }: { dark: boolean }) {
  const trees = useMemo(() => scatter(36, 4, 40, 95, true), []);
  const trunks = useRef<InstancedMesh>(null);
  const crowns = useRef<InstancedMesh>(null);
  const trunkGeo = useMemo(() => new CylinderGeometry(0.55, 0.85, 5.4, 6), []);
  const crownGeo = useMemo(() => new ConeGeometry(3.6, 9.2, 7), []);

  useLayoutEffect(() => {
    place(trunks.current, trees, (item) => 2.7 * item.scale);
    place(crowns.current, trees, (item) => 8.6 * item.scale);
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

function Ground({ dark }: { dark: boolean }) {
  const meadow = dark ? '#2a4a30' : '#6f9a4c';
  const earth = dark ? '#5a4634' : '#a78458';
  const bank = dark ? '#4a3b2c' : '#8d6a42';
  const patches = useMemo(() => scatter(18, 30, 60, 170, false), []);

  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position-y={-0.08} receiveShadow>
        <circleGeometry args={[420, 72]} />
        <meshStandardMaterial color={meadow} roughness={0.96} />
      </mesh>
      {patches.map((patch, i) => (
        <mesh key={i} rotation-x={-Math.PI / 2} position={[patch.x, -0.05, patch.z]} receiveShadow>
          <circleGeometry args={[7 + patch.scale * 8, 18]} />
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

/** Wiese, Erde, Fluss, Bäume und eine Bergkulisse, die langsamer mitzieht als die Kamera. */
export function BuildWorld({ dark }: { dark: boolean }) {
  return (
    <group>
      <color attach="background" args={[dark ? '#1a2430' : '#b9d4ea']} />
      <fog attach="fog" args={[dark ? '#1c2834' : '#c5d8e6', 140, 380]} />
      <hemisphereLight args={[dark ? '#9eb6d4' : '#e7f3ff', dark ? '#24301f' : '#6d8a45', 0.72]} />
      <Ground dark={dark} />
      <River dark={dark} />
      <Trees dark={dark} />
      <Mountains dark={dark} />
      <KeepAlive />
    </group>
  );
}
