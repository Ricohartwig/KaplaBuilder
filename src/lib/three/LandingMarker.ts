import { BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Mesh, MeshBasicMaterial } from 'three';
import { CONTACT_EPS, clipConvex, footprint, polygonArea, type Box, type Vec2 } from '../geometry';

const MAX_VERTICES = 30000;
const LINE_WIDTH = 0.16;

const VALID = new Color('#2f9e5b');
const BLOCKED = new Color('#d8402f');
const SHADE = new Color('#1c120a');

/** Zeigt auf der Auflagefläche, wo der Stein landet: Umriss, Kontaktflächen und Lot auf den Boden. */
export class LandingMarker extends Mesh<BufferGeometry, MeshBasicMaterial> {
  private readonly points = new Float32Array(MAX_VERTICES * 3);
  private readonly colors = new Float32Array(MAX_VERTICES * 4);
  private used = 0;

  constructor() {
    super(
      new BufferGeometry(),
      new MeshBasicMaterial({ vertexColors: true, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }),
    );
    this.geometry.setAttribute('position', new BufferAttribute(this.points, 3).setUsage(DynamicDrawUsage));
    this.geometry.setAttribute('color', new BufferAttribute(this.colors, 4).setUsage(DynamicDrawUsage));
    this.frustumCulled = false;
    this.renderOrder = 5;
  }

  private vertex(p: Vec2, y: number, color: Color, alpha: number) {
    if (this.used >= MAX_VERTICES) return;
    this.points.set([p[0], y, p[1]], this.used * 3);
    this.colors.set([color.r, color.g, color.b, alpha], this.used * 4);
    this.used++;
  }

  private fill(polygon: Vec2[], y: number, color: Color, alpha: number) {
    for (let i = 1; i + 1 < polygon.length; i++) {
      this.vertex(polygon[0]!, y, color, alpha);
      this.vertex(polygon[i + 1]!, y, color, alpha);
      this.vertex(polygon[i]!, y, color, alpha);
    }
  }

  private outline(polygon: Vec2[], y: number, color: Color, alpha: number) {
    const n = polygon.length;
    const outer = polygon.map((p, i): Vec2 => {
      const prev = polygon[(i + n - 1) % n]!;
      const next = polygon[(i + 1) % n]!;
      const e1: Vec2 = [p[0] - prev[0], p[1] - prev[1]];
      const e2: Vec2 = [next[0] - p[0], next[1] - p[1]];
      const l1 = Math.hypot(...e1) || 1;
      const l2 = Math.hypot(...e2) || 1;
      const nx = e1[1] / l1 + e2[1] / l2;
      const nz = -e1[0] / l1 - e2[0] / l2;
      const k = (2 * LINE_WIDTH) / Math.max(0.4, nx * nx + nz * nz);
      return [p[0] + nx * k, p[1] + nz * k];
    });
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      this.vertex(polygon[i]!, y, color, alpha);
      this.vertex(polygon[j]!, y, color, alpha);
      this.vertex(outer[i]!, y, color, alpha);
      this.vertex(outer[i]!, y, color, alpha);
      this.vertex(polygon[j]!, y, color, alpha);
      this.vertex(outer[j]!, y, color, alpha);
    }
  }

  update(boxes: readonly Box[], world: readonly Box[], blocked: boolean) {
    this.used = 0;
    const color = blocked ? BLOCKED : VALID;
    const lowest = Math.min(...boxes.map((b) => b.min[1]));
    for (const box of boxes) {
      const level = box.min[1];
      if (level > lowest + 0.5) continue;
      const print = footprint(box);
      if (level > CONTACT_EPS) this.fill(print, 0.02, SHADE, 0.12);
      this.fill(print, level + 0.02, color, 0.16);
      this.outline(print, level + 0.02, color, 0.95);
      if (level <= CONTACT_EPS || !box.straight) continue;
      for (const other of world) {
        if (!other.straight || Math.abs(other.max[1] - level) > CONTACT_EPS) continue;
        if (other.max[0] < box.min[0] || other.min[0] > box.max[0] || other.max[2] < box.min[2] || other.min[2] > box.max[2]) continue;
        const patch = clipConvex(print, footprint(other));
        if (polygonArea(patch) > CONTACT_EPS) this.fill(patch, level + 0.03, color, 0.42);
      }
    }
    this.geometry.setDrawRange(0, this.used);
    this.geometry.getAttribute('position').needsUpdate = true;
    this.geometry.getAttribute('color').needsUpdate = true;
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}
