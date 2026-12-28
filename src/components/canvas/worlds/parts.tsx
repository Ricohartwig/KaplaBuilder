'use client';

import { useFrame, useThree } from '@react-three/fiber';
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  Color,
  DoubleSide,
  InstancedMesh,
  MeshLambertMaterial,
  NormalBlending,
  Object3D,
  ShaderMaterial,
  type Material,
  type Mesh,
} from 'three';
import { random, type Spot } from '@/lib/worlds';
import { useKaplaStore } from '@/store/useKaplaStore';

/** Eine Uhr für alle Bewegungen der Welt. Wer weniger Bewegung eingestellt hat, sieht sie sehr langsam. */
export const clock = { value: 0 };
/** Bildhöhe in Pixeln, damit schwebende Punkte in jeder Fenstergröße gleich groß wirken. */
const pixels = { value: 1000 };

export function WorldClock() {
  const invalidate = useThree((s) => s.invalidate);
  const height = useThree((s) => s.size.height * s.viewport.dpr);
  const calm = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches, []);
  useFrame((_, dt) => {
    pixels.value = height / 2;
    clock.value += Math.min(dt, 0.1) * (calm ? 0.12 : 1);
    invalidate();
  });
  return null;
}

/** Farbton der Umgebung. Nachts wird sie kühl und dunkel, die Steine auf dem Platz bleiben gut zu sehen. */
export const WorldTone = createContext('#ffffff');

/** Baut eine Form einmal je `key` und gibt sie beim Verlassen der Welt wieder frei. */
export function useForm(build: () => BufferGeometry, key?: unknown): BufferGeometry {
  // eslint-disable-next-line react-hooks/exhaustive-deps -- bei gleichem `key` baut `build` dieselbe Form
  const geometry = useMemo(() => build(), [key]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return geometry;
}

/** Halbmesser des Platzes, auf den der Blick frei bleiben soll. 0 beim Laufen, dann verdeckt die Welt ganz normal. */
const open = { value: 0 };

export function OpenView({ radius }: { radius: number }) {
  const walking = useKaplaStore((s) => s.walkMode);
  useFrame(() => {
    open.value = walking ? 0 : radius;
  });
  return null;
}

interface Look {
  glow?: number;
  sway?: number;
}

/**
 * Ergänzt ein Material um Leuchten, Schwingen und freie Sicht: Was zwischen Kamera und Bauplatz steht,
 * löst sich auf, damit beim Drehen nie ein Baum vor dem Bauwerk hängt.
 */
function enchant<M extends Material>(material: M, { glow = 0, sway = 0 }: Look = {}): M {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = clock;
    shader.uniforms.uOpen = open;
    shader.vertexShader = `uniform float uTime;\nvarying vec3 vPlace;\n${shader.vertexShader}`
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float bend = max(0.0, transformed.y) * ${sway.toFixed(3)};
        transformed.x += sin(uTime * 0.9 + position.x * 0.021 + position.y * 0.045) * bend;
        transformed.z += cos(uTime * 0.7 + position.z * 0.027 + position.y * 0.04) * bend * 0.7;`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vec4 place = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          place = instanceMatrix * place;
        #endif
        vPlace = (modelMatrix * place).xyz;`,
      );
    shader.fragmentShader = `uniform float uOpen;\nvarying vec3 vPlace;\n${shader.fragmentShader}`
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
        if (uOpen > 0.0) {
          vec3 line = vec3(0.0, 14.0, 0.0) - cameraPosition;
          vec3 here = vPlace - cameraPosition;
          float along = dot(here, line) / dot(line, line);
          float beside = length(here - along * line) / max(1.0, uOpen * along);
          float before = smoothstep(1.0, 0.94, along + uOpen * 0.8 / length(line));
          float hide = before * smoothstep(1.1, 0.8, beside) * smoothstep(0.6, 2.0, vPlace.y);
          // Punktmuster statt Durchsichtigkeit: braucht keine Sortierung und flimmert nicht.
          float grain = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))));
          if (hide > grain) discard;
        }`,
      )
      .replace('#include <emissivemap_fragment>', glow > 0 ? `totalEmissiveRadiance += vColor.rgb * ${glow.toFixed(2)};` : '#include <emissivemap_fragment>');
  };
  material.customProgramCacheKey = () => `welt-${glow}-${sway}`;
  return material;
}

/** Matte Form mit den Farben ihrer Flächen. */
export function Form({ geometry, glow = 0, smooth = false, sway = 0 }: { geometry: BufferGeometry; smooth?: boolean } & Look) {
  const tone = useContext(WorldTone);
  const material = useMemo(
    () => enchant(new MeshLambertMaterial({ color: tone, vertexColors: true, flatShading: !smooth, side: sway ? DoubleSide : undefined }), { glow, sway }),
    [glow, smooth, sway, tone],
  );
  useEffect(() => () => material.dispose(), [material]);
  return <mesh geometry={geometry} material={material} />;
}

/** Material für Schwärme, die sich selbst bewegen, etwa Fische. */
export function useSwarmMaterial(bothSides = false): MeshLambertMaterial {
  const tone = useContext(WorldTone);
  const material = useMemo(() => enchant(new MeshLambertMaterial({ color: bothSides ? tone : '#ffffff', vertexColors: true, side: bothSides ? DoubleSide : undefined })), [bothSides, tone]);
  useEffect(() => () => material.dispose(), [material]);
  return material;
}

const dummy = new Object3D();
const tint = new Color();

/** Viele gleiche kleine Dinge, zum Beispiel Gras. Jedes bekommt eine Farbe aus der Liste. */
export function Swarm({ geometry, spots, colors, glow = 0 }: { geometry: BufferGeometry; spots: readonly Spot[]; colors: readonly string[]; glow?: number }) {
  const tone = useContext(WorldTone);
  const mesh = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = mesh.current;
    if (!m) return;
    spots.forEach((spot, i) => {
      dummy.position.set(spot.x, 0, spot.z);
      dummy.rotation.set(0, spot.turn, 0);
      dummy.scale.setScalar(spot.scale);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
      m.setColorAt(i, tint.set(colors[Math.floor(spot.tint * colors.length)] ?? colors[0]!));
    });
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.computeBoundingSphere();
  }, [spots, colors]);
  return (
    <instancedMesh key={spots.length} ref={mesh} args={[geometry, undefined, spots.length]}>
      {glow > 0 ? <meshBasicMaterial vertexColors side={DoubleSide} /> : <meshLambertMaterial color={tone} vertexColors flatShading side={DoubleSide} />}
    </instancedMesh>
  );
}

/** Weiche Schatten unter den Dingen. Sie kosten nichts und stellen alles fest auf den Boden. */
export function GroundShade({ spots, size, color = '#000000', opacity = 0.34, y = 0.02 }: { spots: readonly Spot[]; size: number; color?: string; opacity?: number; y?: number }) {
  const mesh = useRef<InstancedMesh>(null);
  const geometry = useForm(() => new CircleGeometry(1, 20).rotateX(-Math.PI / 2));
  const material = useMemo(
    () =>
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { uColor: { value: new Color(color) }, uOpacity: { value: opacity } },
        vertexShader: 'varying vec2 vAt; void main() { vAt = position.xz; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
        fragmentShader: 'uniform vec3 uColor; uniform float uOpacity; varying vec2 vAt; void main() { float d = 1.0 - smoothstep(0.15, 1.0, length(vAt)); gl_FragColor = vec4(uColor, d * d * uOpacity); }',
      }),
    [color, opacity],
  );
  useEffect(() => () => material.dispose(), [material]);
  useLayoutEffect(() => {
    const m = mesh.current;
    if (!m) return;
    spots.forEach((spot, i) => {
      dummy.position.set(spot.x, y, spot.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(spot.scale * size);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
  }, [spots, size, y]);
  return <instancedMesh key={spots.length} ref={mesh} args={[geometry, material, spots.length]} renderOrder={-4} />;
}

export interface SkyLook {
  top: string;
  middle: string;
  bottom: string;
  /** Sonne oder Mond. Ohne Angabe bleibt der Himmel leer, etwa unter Wasser. */
  orb?: { color: string; size: number; halo: number; at: [number, number, number] };
  stars?: number;
}

/** Himmelskuppel mit weichem Verlauf. Sie wandert mit der Kamera mit. */
export function Sky({ look }: { look: SkyLook }) {
  const mesh = useRef<Mesh>(null);
  const material = useMemo(() => {
    const orb = look.orb;
    return new ShaderMaterial({
      side: BackSide,
      depthWrite: false,
      depthTest: false,
      uniforms: {
        uTop: { value: new Color(look.top) },
        uMiddle: { value: new Color(look.middle) },
        uBottom: { value: new Color(look.bottom) },
        uOrb: { value: new Color(orb?.color ?? '#000000') },
        uAt: { value: orb?.at ?? [0, 1, 0] },
        uSize: { value: orb?.size ?? 0 },
        uHalo: { value: orb?.halo ?? 0 },
        uStars: { value: look.stars ?? 0 },
      },
      vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform vec3 uTop, uMiddle, uBottom, uOrb, uAt;
        uniform float uSize, uHalo, uStars;
        varying vec3 vDir;
        float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
        void main() {
          vec3 d = normalize(vDir);
          vec3 c = d.y > 0.0 ? mix(uMiddle, uTop, pow(smoothstep(0.0, 0.62, d.y), 0.75)) : mix(uMiddle, uBottom, smoothstep(0.0, -0.3, d.y));
          float near = dot(d, normalize(uAt));
          if (uSize > 0.0) {
            c += uOrb * pow(max(near, 0.0), 18.0) * uHalo;
            c = mix(c, uOrb * 1.25, smoothstep(1.0 - uSize, 1.0 - uSize * 0.86, near));
          }
          if (uStars > 0.0 && d.y > 0.02) {
            vec3 cell = floor(d * 130.0);
            float h = hash(cell);
            float star = smoothstep(0.42, 0.0, length(fract(d * 130.0) - 0.5)) * step(0.9925, h);
            c += star * uStars * smoothstep(0.02, 0.3, d.y) * (0.4 + 0.6 * fract(h * 917.0));
          }
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    });
  }, [look]);
  useEffect(() => () => material.dispose(), [material]);
  useFrame(({ camera }) => mesh.current?.position.copy(camera.position));
  return (
    <mesh ref={mesh} material={material} renderOrder={-10} frustumCulled={false}>
      <sphereGeometry args={[100, 32, 24]} />
    </mesh>
  );
}

/** Schwebende Punkte: Glühwürmchen, Blütenstaub oder Luftblasen. Die Bewegung rechnet die Grafikkarte. */
export function Motes({
  count,
  area,
  height,
  size,
  color,
  opacity,
  rise = 0,
  blink = false,
  soft = false,
}: {
  count: number;
  area: number;
  height: number;
  size: number;
  color: string;
  opacity: number;
  /** Geschwindigkeit nach oben, negativ nach unten. 0 heißt: schwebt an Ort und Stelle. */
  rise?: number;
  blink?: boolean;
  /** Deckend statt leuchtend, etwa Schneeflocken vor hellem Himmel */
  soft?: boolean;
}) {
  const geometry = useForm(() => {
    const rand = random(91);
    const g = new BufferGeometry();
    const points = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const a = rand() * Math.PI * 2;
      const r = Math.sqrt(rand()) * area;
      points.set([Math.cos(a) * r, rand() * height, Math.sin(a) * r], i * 3);
    }
    g.setAttribute('position', new BufferAttribute(points, 3));
    return g;
  }, `${count}-${area}-${height}`);
  const material = useMemo(
    () =>
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: soft ? NormalBlending : AdditiveBlending,
        uniforms: {
          uTime: clock,
          uColor: { value: new Color(color) },
          uOpacity: { value: opacity },
          uSize: { value: size },
          uPixels: pixels,
          uHeight: { value: height },
          uRise: { value: rise },
          uBlink: { value: blink ? 1 : 0 },
        },
        vertexShader: /* glsl */ `
          uniform float uTime, uSize, uPixels, uHeight, uRise;
          varying float vPhase;
          void main() {
            vPhase = fract(position.x * 0.137 + position.z * 0.071) * 6.283;
            vec3 p = position;
            p.y = uRise != 0.0 ? mod(position.y + uTime * uRise * (0.6 + 0.4 * sin(vPhase)), uHeight) : position.y + sin(uTime * 0.6 + vPhase) * 2.0;
            p.x += sin(uTime * 0.35 + vPhase * 2.0) * 3.0;
            p.z += cos(uTime * 0.28 + vPhase * 3.0) * 3.0;
            vec4 view = modelViewMatrix * vec4(p, 1.0);
            gl_Position = projectionMatrix * view;
            float w = projectionMatrix[3][3] == 1.0 ? 1.0 : -view.z;
            gl_PointSize = clamp(uSize * uPixels * projectionMatrix[1][1] / w, 1.0, 40.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uColor;
          uniform float uOpacity, uTime, uBlink;
          varying float vPhase;
          void main() {
            float d = length(gl_PointCoord - 0.5) * 2.0;
            float glow = pow(max(0.0, 1.0 - d), 1.6);
            float pulse = mix(1.0, 0.25 + 0.75 * pow(0.5 + 0.5 * sin(uTime * 1.4 + vPhase * 4.0), 2.0), uBlink);
            gl_FragColor = vec4(uColor, glow * uOpacity * pulse);
            #include <colorspace_fragment>
          }`,
      }),
    [color, opacity, size, height, rise, blink, soft],
  );
  useEffect(() => () => material.dispose(), [material]);
  return <points geometry={geometry} material={material} frustumCulled={false} />;
}

/** Lichtbahnen, die schräg von oben einfallen. */
export function LightShafts({ color, opacity, radius, tilt = 0.35 }: { color: string; opacity: number; radius: number; tilt?: number }) {
  const material = useMemo(
    () =>
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        blending: AdditiveBlending,
        uniforms: { uTime: clock, uColor: { value: new Color(color) }, uOpacity: { value: opacity } },
        vertexShader: 'varying vec2 vUv; varying float vId; void main() { vUv = uv; vId = float(gl_InstanceID); gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
        fragmentShader: /* glsl */ `
          uniform float uTime, uOpacity; uniform vec3 uColor; varying vec2 vUv; varying float vId;
          void main() {
            float across = smoothstep(0.0, 0.5, vUv.x) * smoothstep(1.0, 0.5, vUv.x);
            float along = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.6, vUv.y);
            float slow = 0.55 + 0.45 * sin(uTime * 0.3 + vId * 2.1);
            gl_FragColor = vec4(uColor, across * across * along * slow * uOpacity);
            #include <colorspace_fragment>
          }`,
      }),
    [color, opacity],
  );
  useEffect(() => () => material.dispose(), [material]);
  const mesh = useRef<InstancedMesh>(null);
  const count = 11;
  useLayoutEffect(() => {
    const m = mesh.current;
    if (!m) return;
    const rand = random(5);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + rand() * 0.4;
      const r = radius * (0.9 + rand() * 1.3);
      dummy.position.set(Math.cos(a) * r, 190, Math.sin(a) * r);
      dummy.rotation.set(0, 0.8 + rand() * 0.3, tilt);
      dummy.scale.set(40 + rand() * 60, 440, 1);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  }, [radius, tilt]);
  return (
    <instancedMesh ref={mesh} args={[undefined, material, count]} frustumCulled={false}>
      <planeGeometry args={[1, 1]} />
    </instancedMesh>
  );
}
