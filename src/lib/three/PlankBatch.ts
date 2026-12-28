import {
  Color,
  DynamicDrawUsage,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  type BufferGeometry,
  type Material,
} from 'three';
import { cachedBox, type Box } from '../geometry';
import type { KaplaPlank, PlankOrientation } from '../kaplaConstants';
import { WOOD_ENDS, WOOD_STRIPS, idNoise } from '../woodTexture';
import { createEdgeGeometry, createPlankGeometry } from './plankGeometry';
import { createEdgeMaterial, createFlatMaterial, createWoodMaterial, type EdgeStyle } from './plankMaterials';

export interface BatchStyle {
  surface: 'wood' | 'flat' | 'none';
  opacity?: number;
  /** Verdeckt trotz Transparenz, was dahinter liegt (Stein in der Hand) */
  solid?: boolean;
  /** Eigenleuchten 0–1, für den aktiven Bauschritt */
  glow?: number;
  edges?: EdgeStyle | null;
  shadows?: boolean;
}

/**
 * Schreibt die Instanzmatrix einer Box. Die Grundgeometrie ist ein liegender Stein
 * (x = Breite, y = Dicke, z = Länge), die Achsen werden je nach Ausrichtung umsortiert.
 */
export function writeMatrix(out: Float32Array, i: number, box: Box, orientation: PlankOrientation) {
  const [a, b, c] = box.ax;
  const o = i * 16;
  const width = orientation === 'edge' ? b : a;
  const length = orientation === 'upright' ? b : c;
  const thick = orientation === 'flat' ? b : orientation === 'edge' ? a : c;
  const sign = orientation === 'flat' ? 1 : -1;
  for (let k = 0; k < 3; k++) {
    out[o + k] = width[k]!;
    out[o + 4 + k] = sign * thick[k]!;
    out[o + 8 + k] = length[k]!;
    out[o + 12 + k] = box.c[k]!;
  }
  out[o + 3] = 0;
  out[o + 7] = 0;
  out[o + 11] = 0;
  out[o + 15] = 1;
}

const tint = new Color();
const hsl = { h: 0, s: 0, l: 0 };

/** Natürliche Streuung: jeder Stein weicht ein wenig in Ton und Helligkeit ab. */
export function plankTint(plank: KaplaPlank, amount: number): Color {
  tint.set(plank.color).getHSL(hsl);
  return tint.setHSL(
    hsl.h + (idNoise(plank.id, 1) - 0.5) * 0.014 * amount,
    Math.min(1, hsl.s * (1 + (idNoise(plank.id, 2) - 0.5) * 0.24 * amount)),
    Math.min(1, hsl.l * (1 + (idNoise(plank.id, 3) - 0.5) * 0.15 * amount)),
  );
}

let plankGeometry: BufferGeometry | null = null;
let edgeGeometry: BufferGeometry | null = null;

/**
 * Zeichnet beliebig viele Steine mit höchstens zwei Draw Calls (Flächen und Kanten).
 * Ohne React nutzbar, damit spätere Export-Renderings dieselbe Darstellung verwenden.
 */
export class PlankBatch extends Group {
  readonly matrices: { array: Float32Array; attribute: InstancedBufferAttribute };
  private surface: InstancedMesh | null = null;
  private edges: InstancedMesh | null = null;

  constructor(
    readonly capacity: number,
    readonly style: BatchStyle,
  ) {
    super();
    plankGeometry ??= createPlankGeometry();
    edgeGeometry ??= createEdgeGeometry();
    const array = new Float32Array(capacity * 16);
    const attribute = new InstancedBufferAttribute(array, 16).setUsage(DynamicDrawUsage);
    this.matrices = { array, attribute };

    if (style.surface !== 'none') {
      const material =
        style.surface === 'wood'
          ? createWoodMaterial({ opacity: style.opacity, glow: style.glow, solid: style.solid })
          : createFlatMaterial({ opacity: style.opacity });
      this.surface = this.createMesh(plankGeometry, material);
      this.surface.geometry.setAttribute('aGrain', new InstancedBufferAttribute(new Float32Array(capacity * 4), 4));
      this.surface.instanceColor = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
      this.surface.castShadow = style.shadows ?? false;
      this.surface.receiveShadow = style.shadows ?? false;
      this.add(this.surface);
    }
    if (style.edges) {
      this.edges = this.createMesh(edgeGeometry, createEdgeMaterial(style.edges));
      this.edges.renderOrder = 1;
      this.add(this.edges);
    }
  }

  private createMesh(base: BufferGeometry, material: Material): InstancedMesh {
    // Echte Kopie statt geteilter Attribute: dispose() eines Batches gibt sonst die GPU-Puffer aller anderen frei.
    const mesh = new InstancedMesh(base.clone(), material, 0);
    mesh.instanceMatrix = this.matrices.attribute;
    mesh.frustumCulled = false;
    return mesh;
  }

  setPlanks(planks: readonly KaplaPlank[]) {
    const count = Math.min(planks.length, this.capacity);
    const { array, attribute } = this.matrices;
    const grain = this.surface?.geometry.getAttribute('aGrain');
    const amount = this.style.surface === 'wood' ? 1 : 0;
    for (let i = 0; i < count; i++) {
      const plank = planks[i]!;
      writeMatrix(array, i, cachedBox(plank), plank.orientation);
      if (this.surface && grain) {
        plankTint(plank, amount).toArray(this.surface.instanceColor!.array, i * 3);
        grain.setXYZW(
          i,
          Math.floor(idNoise(plank.id, 4) * WOOD_STRIPS),
          idNoise(plank.id, 5) > 0.5 ? 1 : 0,
          idNoise(plank.id, 6) > 0.5 ? 1 : 0,
          Math.floor(idNoise(plank.id, 7) * WOOD_ENDS),
        );
      }
    }
    attribute.needsUpdate = true;
    if (this.surface && grain) {
      grain.needsUpdate = true;
      this.surface.instanceColor!.needsUpdate = true;
    }
    this.setCount(count);
  }

  setCount(count: number) {
    if (this.surface) this.surface.count = count;
    if (this.edges) this.edges.count = count;
    this.visible = count > 0;
  }

  /** Meldet direkt in `matrices.array` geschriebene Werte an die GPU. */
  commitMatrices() {
    this.matrices.attribute.needsUpdate = true;
  }

  setEdgeColor(color: string) {
    const material = this.edges?.material;
    if (material && 'uniforms' in material) (material.uniforms as { uColor: { value: Color } }).uColor.value.set(color);
  }

  dispose() {
    for (const mesh of [this.surface, this.edges]) {
      if (!mesh) continue;
      mesh.geometry.dispose();
      (mesh.material as Material).dispose();
      mesh.dispose();
    }
  }
}
