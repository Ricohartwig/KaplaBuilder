import {
  Color,
  DoubleSide,
  MeshStandardMaterial,
  ShaderMaterial,
  Vector2,
  type ColorRepresentation,
} from 'three';
import { WOOD_ENDS, WOOD_ROWS, getWoodTexture } from '../woodTexture';

/** Holz mit eigenem Atlas-Ausschnitt pro Instanz (`aGrain`: Zeile, Spiegelung längs, Spiegelung quer, Hirnholz). */
export function createWoodMaterial(options: { opacity?: number; glow?: number; solid?: boolean } = {}): MeshStandardMaterial {
  const { opacity = 1, glow = 0, solid = opacity >= 1 } = options;
  const material = new MeshStandardMaterial({
    map: getWoodTexture(),
    roughness: 0.62,
    metalness: 0,
    transparent: opacity < 1,
    opacity,
    depthWrite: solid,
  });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aEnd;\nattribute vec4 aGrain;')
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
        {
          vec2 g = mix(uv, 1.0 - uv, aGrain.yz);
          g = clamp(g, 0.004, 0.996);
          vMapUv = aEnd > 0.5
            ? vec2((aGrain.w + g.x) / ${WOOD_ENDS}.0, (${WOOD_ROWS - 1}.0 + g.y) / ${WOOD_ROWS}.0)
            : vec2(g.x, (aGrain.x + g.y) / ${WOOD_ROWS}.0);
        }`,
      );
    if (glow > 0) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * ${glow.toFixed(3)};`,
      );
    }
  };
  material.customProgramCacheKey = () => `wood-${glow}`;
  return material;
}

/** Flächig-technische Darstellung: jede Seite hat einen festen Tonwert, unabhängig vom Licht. */
export function createFlatMaterial(options: { opacity?: number } = {}): ShaderMaterial {
  const { opacity = 1 } = options;
  return new ShaderMaterial({
    transparent: opacity < 1,
    depthWrite: opacity >= 1,
    uniforms: { uOpacity: { value: opacity } },
    vertexShader: /* glsl */ `
      varying vec3 vNormalW;
      varying vec3 vTint;
      void main() {
        vNormalW = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
        #ifdef USE_INSTANCING_COLOR
          vTint = instanceColor;
        #else
          vTint = vec3(1.0);
        #endif
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      varying vec3 vNormalW;
      varying vec3 vTint;
      void main() {
        vec3 n = normalize(vNormalW);
        float tone = 0.8 + 0.2 * n.y + 0.07 * abs(n.x) - 0.07 * abs(n.z);
        gl_FragColor = vec4(vTint * tone, uOpacity);
        #include <colorspace_fragment>
      }`,
  });
}

/** Gemeinsame Auflösung aller Linien-Materialien in Gerätepixeln. */
export const lineResolution = { value: new Vector2(1, 1) };
export const linePixelRatio = { value: 1 };

export interface EdgeStyle {
  color: ColorRepresentation;
  width: number;
  opacity?: number;
  depthTest?: boolean;
}

export function createEdgeMaterial(style: EdgeStyle): ShaderMaterial {
  const opacity = style.opacity ?? 1;
  return new ShaderMaterial({
    transparent: opacity < 1,
    depthWrite: opacity >= 1,
    depthTest: style.depthTest ?? true,
    side: DoubleSide,
    uniforms: {
      uColor: { value: new Color(style.color) },
      uOpacity: { value: opacity },
      uWidth: { value: style.width },
      uResolution: lineResolution,
      uPixelRatio: linePixelRatio,
    },
    vertexShader: /* glsl */ `
      attribute vec3 aOther;
      attribute vec2 aCorner;
      uniform float uWidth;
      uniform float uPixelRatio;
      uniform vec2 uResolution;

      // Holt die Kante minimal zur Kamera, damit sie nicht mit den Flächen flimmert.
      vec4 toView(vec3 p) {
        vec4 v = modelViewMatrix * instanceMatrix * vec4(p, 1.0);
        if (projectionMatrix[3][3] == 1.0) v.z += 0.06;
        else v.xyz *= 0.9988;
        return v;
      }

      void main() {
        vec4 self = toView(position);
        vec4 far = toView(aOther);
        if (projectionMatrix[3][3] != 1.0) {
          const float near = -0.5;
          if (self.z > near && far.z < near) self.xyz = mix(far.xyz, self.xyz, (near - far.z) / (self.z - far.z));
          if (far.z > near && self.z < near) far.xyz = mix(self.xyz, far.xyz, (near - self.z) / (far.z - self.z));
        }
        vec4 a = projectionMatrix * self;
        vec4 b = projectionMatrix * far;
        vec2 dir = (b.xy / b.w - a.xy / a.w) * uResolution;
        dir = length(dir) > 1e-4 ? normalize(dir) : vec2(1.0, 0.0);
        if (aCorner.y > 0.5) dir = -dir;
        vec2 normal = vec2(-dir.y, dir.x);
        float along = aCorner.y > 0.5 ? 1.0 : -1.0;
        vec2 offset = (normal * aCorner.x + dir * along) * uWidth * uPixelRatio;
        a.xy += offset / uResolution * a.w;
        gl_Position = a;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      void main() {
        gl_FragColor = vec4(uColor, uOpacity);
        #include <colorspace_fragment>
      }`,
  });
}
