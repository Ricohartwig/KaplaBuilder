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
  ShaderMaterial,
  SphereGeometry,
} from 'three';

const dummy = new Object3D();
const PAD = 52;
const FLOWER_COLORS = ['#f2d15b', '#f4f0e4', '#e48aa8', '#c9a0e0', '#f0a15a'];
const BUTTERFLY_COLORS = ['#f0c14a', '#f08a4b', '#f4efe4', '#d978c4', '#7eb6e8'];
const RIVER_SPAN = 6200;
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

function riverWidth(t: number) {
  return 9.4 + Math.sin(t * 11.2) * 1.7 + Math.sin(t * 4.1) * 0.9;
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

function riverRibbon(y: number, extra: number, segments: number) {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const x = -RIVER_SPAN + RIVER_SPAN * 2 * t;
    const z = riverZ(x);
    const ahead = riverZ(x + 1) - z;
    const len = Math.hypot(1, ahead);
    const nx = -ahead / len;
    const nz = 1 / len;
    const width = riverWidth(t) + extra;
    positions.push(x - nx * width, y, z - nz * width, x + nx * width, y, z + nz * width);
    normals.push(0, 1, 0, 0, 1, 0);
    uvs.push(t, 0, t, 1);
    if (i < segments) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs),
    indices: new Uint16Array(indices),
  };
}

function River({ dark }: { dark: boolean }) {
  const materialRef = useRef<ShaderMaterial>(null);
  const material = useMemo(
    () =>
      new ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uDeep: { value: new Color(dark ? '#0f3348' : '#165e7a') },
          uMid: { value: new Color(dark ? '#2a6f86' : '#2f93a8') },
          uShallow: { value: new Color(dark ? '#4ea0ae' : '#7dccc8') },
          uFoam: { value: new Color(dark ? '#e4eef0' : '#f7fcfc') },
          uSky: { value: new Color(dark ? '#9bb4cc' : '#d8f1fa') },
          uFog: { value: new Color(dark ? '#1c2834' : '#c5d8e6') },
          uFogNear: { value: FOG_NEAR },
          uFogFar: { value: FOG_FAR },
        },
        vertexShader: /* glsl */ `
          uniform float uTime;
          varying vec2 vUv;
          varying vec3 vWorld;
          varying vec3 vNormalW;
          void main() {
            vUv = uv;
            vec3 p = position;
            float along = p.x * 0.055 + uTime * 1.05;
            float cross = p.z * 0.09 + uTime * 0.72;
            p.y += sin(along) * 0.012 + sin(cross) * 0.007 + sin(p.x * 0.14 + p.z * 0.1 + uTime * 1.35) * 0.005;
            vec4 world = modelMatrix * vec4(p, 1.0);
            vWorld = world.xyz;
            vNormalW = normalize(vec3(-cos(along) * 0.045, 1.0, -cos(cross) * 0.03));
            gl_Position = projectionMatrix * viewMatrix * world;
          }`,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform vec3 uDeep;
          uniform vec3 uMid;
          uniform vec3 uShallow;
          uniform vec3 uFoam;
          uniform vec3 uSky;
          uniform vec3 uFog;
          uniform float uFogNear;
          uniform float uFogFar;
          varying vec2 vUv;
          varying vec3 vWorld;
          varying vec3 vNormalW;

          float hash21(vec2 p) {
            return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
          }
          float noise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            float a = hash21(i);
            float b = hash21(i + vec2(1.0, 0.0));
            float c = hash21(i + vec2(0.0, 1.0));
            float d = hash21(i + vec2(1.0, 1.0));
            vec2 u = f * f * (3.0 - 2.0 * f);
            return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
          }

          void main() {
            float across = abs(vUv.y - 0.5) * 2.0;
            vec2 flowUv = vec2(vUv.x * 46.0 - uTime * 0.74, vUv.y * 6.2);
            float n = noise(flowUv) * 0.5 + noise(flowUv * 2.3 + 4.0) * 0.32 + noise(flowUv * 5.6) * 0.18;
            float current = sin((vUv.x * 38.0 - uTime * 1.7) + n * 6.0 + vUv.y * 3.4);
            float ripple = current * 0.5 + 0.5;
            float depth = smoothstep(0.04, 0.9, 1.0 - across);
            vec3 color = mix(uShallow, uMid, depth);
            color = mix(color, uDeep, depth * depth * 0.95);
            color = mix(color, uShallow, (1.0 - depth) * 0.22);
            color += (n - 0.5) * 0.07;
            color = mix(color, uMid, ripple * 0.16);
            float streak = smoothstep(0.62, 0.92, ripple) * (0.35 + n * 0.4);
            color = mix(color, uShallow, streak * 0.28);

            vec3 nrm = normalize(vNormalW);
            vec3 view = normalize(cameraPosition - vWorld);
            vec3 light = normalize(vec3(0.42, 0.78, 0.36));
            vec3 halfV = normalize(light + view);
            float spec = pow(max(dot(nrm, halfV), 0.0), 42.0);
            spec = smoothstep(0.34, 0.68, spec);
            float fresnel = pow(1.0 - max(dot(nrm, view), 0.0), 2.4);
            color = mix(color, uSky, fresnel * 0.28);
            color += vec3(spec * 0.46);

            float foamNoise = noise(vec2(vUv.x * 56.0 - uTime * 0.95, vUv.y * 11.0));
            float bank = smoothstep(0.54, 0.94, across);
            float foam = bank * (0.62 + foamNoise * 0.38);
            foam += smoothstep(0.7, 0.96, ripple) * (1.0 - across * 0.5) * 0.28;
            foam = smoothstep(0.24, 0.58, foam);
            color = mix(color, uFoam, clamp(foam, 0.0, 0.92));
            color = mix(color, floor(color * 6.0 + 0.5) / 6.0, 0.24);

            float dist = length(cameraPosition - vWorld);
            float fog = smoothstep(uFogNear, uFogFar, dist);
            color = mix(color, uFog, fog);
            gl_FragColor = vec4(color, 1.0);
            #include <colorspace_fragment>
          }`,
      }),
    [dark],
  );

  const water = useMemo(() => riverRibbon(0.08, 0, 720), []);
  const bank = useMemo(() => riverRibbon(-0.01, 6.4, 720), []);
  const shore = useMemo(() => riverRibbon(0.02, 2.4, 720), []);

  useFrame(({ clock }) => {
    if (materialRef.current) materialRef.current.uniforms.uTime!.value = clock.elapsedTime;
  });
  useLayoutEffect(() => {
    materialRef.current = material;
    return () => material.dispose();
  }, [material]);

  return (
    <group>
      <mesh renderOrder={-3} receiveShadow>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[bank.positions, 3]} />
          <bufferAttribute attach="attributes-normal" args={[bank.normals, 3]} />
          <bufferAttribute attach="attributes-uv" args={[bank.uvs, 2]} />
          <bufferAttribute attach="index" args={[bank.indices, 1]} />
        </bufferGeometry>
        <meshToonMaterial color={dark ? '#3f3428' : '#8a6840'} />
      </mesh>
      <mesh renderOrder={-2} receiveShadow>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[shore.positions, 3]} />
          <bufferAttribute attach="attributes-normal" args={[shore.normals, 3]} />
          <bufferAttribute attach="attributes-uv" args={[shore.uvs, 2]} />
          <bufferAttribute attach="index" args={[shore.indices, 1]} />
        </bufferGeometry>
        <meshToonMaterial color={dark ? '#5a4a34' : '#c4a06a'} />
      </mesh>
      <mesh material={material} renderOrder={-1}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[water.positions, 3]} />
          <bufferAttribute attach="attributes-normal" args={[water.normals, 3]} />
          <bufferAttribute attach="attributes-uv" args={[water.uvs, 2]} />
          <bufferAttribute attach="index" args={[water.indices, 1]} />
        </bufferGeometry>
      </mesh>
    </group>
  );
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
  const trees = useMemo(() => scatter(168, 4, 60, 860, true), []);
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
  const flowers = useMemo(() => scatter(180, 18, 56, 470, true), []);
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
    for (let i = 0; i < 120; i++) {
      const x = -3600 + hash(40 + i) * 7200;
      const side = hash(70 + i) > 0.5 ? 1 : -1;
      items.push({
        x,
        z: riverZ(x) + side * (12 + hash(90 + i) * 3.4),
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
  const rocks = useMemo(() => scatter(36, 55, 62, 480, true), []);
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
  const patches = useMemo(() => scatter(80, 30, 64, 1500, false), []);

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

/** Feste Tallandschaft: weite Wiese, Fluss, Bäume, Blumen und ein ferner Bergring ringsherum. */
export function BuildWorld({ dark }: { dark: boolean }) {
  return (
    <group>
      <color attach="background" args={[dark ? '#1a2430' : '#b9d4ea']} />
      <fog attach="fog" args={[dark ? '#1c2834' : '#c5d8e6', FOG_NEAR, FOG_FAR]} />
      <hemisphereLight args={[dark ? '#9eb6d4' : '#e7f3ff', dark ? '#24301f' : '#6d8a45', 0.72]} />
      <Ground dark={dark} />
      <River dark={dark} />
      <Reeds dark={dark} />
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
