'use client';

import { useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import { Color, ShaderMaterial } from 'three';
import { PLANK_LENGTH, UNIT_CM } from '@/lib/kaplaConstants';
import { HELPER_LAYER } from '@/lib/three/GhostVisual';
import type { SymmetryMode } from '@/lib/symmetry';
import type { FloorGrid } from '@/store/useKaplaStore';

const FLOOR_SIZE = 900;

export interface FloorColors {
  line: string;
  pool: string;
  poolStrength: number;
  lineStrength: number;
}

const SYMMETRY_LINES: Record<SymmetryMode, number[]> = {
  none: [],
  x: [0],
  z: [90],
  radial4: [0, 90],
  radial6: [0, 60, 120],
  radial8: [0, 45, 90, 135],
};

export function StudioFloor({
  grid,
  colors,
  symmetry,
  plot = 0,
}: {
  grid: FloorGrid;
  colors: FloorColors;
  symmetry: SymmetryMode;
  /** Halbe Seitenlänge des Baufelds. 0 heißt: Raster ohne Rand. */
  plot?: number;
}) {
  const invalidate = useThree((s) => s.invalidate);
  const material = useMemo(
    () =>
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: {
          uLine: { value: new Color(colors.line) },
          uPool: { value: new Color(colors.pool) },
          uPoolStrength: { value: colors.poolStrength },
          uLineStrength: { value: grid === 'none' ? 0 : colors.lineStrength },
          uMinor: { value: grid === 'cm' ? 1 / UNIT_CM : 1 },
          uPlot: { value: plot },
          uMajor: { value: grid === 'cm' ? 10 / UNIT_CM : PLANK_LENGTH },
        },
        vertexShader: /* glsl */ `
          varying vec2 vPlane;
          void main() {
            vPlane = position.xy;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uLine;
          uniform vec3 uPool;
          uniform float uPoolStrength;
          uniform float uLineStrength;
          uniform float uMinor;
          uniform float uMajor;
          uniform float uPlot;
          varying vec2 vPlane;

          float lines(float spacing, float width) {
            vec2 p = vPlane / spacing;
            vec2 w = fwidth(p);
            vec2 d = abs(fract(p - 0.5) - 0.5) / max(w, vec2(1e-5));
            vec2 line = clamp(width - d + 0.5, 0.0, 1.0);
            // Wird das Raster feiner als wenige Pixel, blendet es aus statt zu flimmern.
            vec2 fade = 1.0 - smoothstep(0.1, 0.35, w);
            return max(line.x * fade.x, line.y * fade.y);
          }

          void main() {
            float r = length(vPlane);
            float edge = max(abs(vPlane.x), abs(vPlane.y));
            float gridFade = uPlot > 0.0 ? step(edge, uPlot) : 1.0 - smoothstep(170.0, 320.0, r);
            float line = max(lines(uMinor, 0.5) * 0.32, lines(uMajor, 0.8)) * gridFade * uLineStrength;
            if (uPlot > 0.0) {
              float border = clamp(0.9 - abs(edge - uPlot) / max(fwidth(edge), 0.35) * 0.55, 0.0, 1.0);
              line = max(line, border * 0.9);
            }
            float pool = exp(-r * r / 9000.0) * uPoolStrength;
            float alpha = line + pool * (1.0 - line);
            gl_FragColor = vec4(mix(uPool, uLine, alpha > 0.0 ? line / alpha : 0.0), alpha);
            #include <colorspace_fragment>
          }`,
      }),
    [grid, colors, plot],
  );

  useEffect(() => {
    invalidate();
    return () => material.dispose();
  }, [material, invalidate]);

  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position-y={-0.02} renderOrder={-3} material={material} layers={HELPER_LAYER}>
        <planeGeometry args={[FLOOR_SIZE, FLOOR_SIZE]} />
      </mesh>
      {SYMMETRY_LINES[symmetry].map((deg) => (
        <mesh
          key={deg}
          rotation={[-Math.PI / 2, 0, (deg * Math.PI) / 180]}
          position-y={0.01}
          renderOrder={-1}
          layers={HELPER_LAYER}
        >
          <planeGeometry args={[plot > 0 ? plot * 2 : 360, 0.18]} />
          <meshBasicMaterial color="#d9793a" transparent opacity={0.85} depthWrite={false} toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}
