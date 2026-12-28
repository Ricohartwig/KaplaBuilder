import { Group, Matrix4, Quaternion, Vector3 } from 'three';
import { cachedBox, type Box } from '../geometry';
import type { KaplaPlank } from '../kaplaConstants';
import { LandingMarker } from './LandingMarker';
import { PlankBatch, writeMatrix } from './PlankBatch';

/** Hilfsobjekte liegen auf eigener Ebene, damit der Bodenschatten-Pass sie nicht mitzeichnet. */
export const HELPER_LAYER = 1;

const BLOCKED_COLOR = '#DB4437';
const EDGE_OK = '#1f7a45';
const EDGE_BLOCKED = '#8e1b12';

/** Der Stein schwebt sichtbar knapp über der Auflage, das Ziel bleibt exakt. */
const HOVER = 0.3;
const MOVE_TAU = 0.024;
const TURN_TAU = 0.05;

interface Motion {
  position: Vector3;
  rotation: Quaternion;
  targetPosition: Vector3;
  targetRotation: Quaternion;
}

const HALF_TURNS = [
  new Quaternion(0, 0, 0, 1),
  new Quaternion(1, 0, 0, 0),
  new Quaternion(0, 1, 0, 0),
  new Quaternion(0, 0, 1, 0),
];

const matrix = new Matrix4();
const scale = new Vector3(1, 1, 1);
const unused = new Vector3();
const candidate = new Quaternion();
const best = new Quaternion();
const scratch = new Float32Array(16);

/** Der Stein in der Hand: Hologramm mit kurzer weicher Bewegung plus Landemarke am exakten Ziel. */
export class GhostVisual extends Group {
  private batch: PlankBatch;
  private readonly marker = new LandingMarker();
  private motions: Motion[] = [];

  constructor() {
    super();
    this.batch = this.createBatch(16);
    this.add(this.batch, this.marker);
    this.visible = false;
    this.applyLayer();
  }

  private createBatch(capacity: number) {
    return new PlankBatch(capacity, {
      surface: 'wood',
      opacity: 0.8,
      solid: true,
      glow: 0.12,
      edges: { color: EDGE_OK, width: 2 },
    });
  }

  private applyLayer() {
    this.traverse((o) => o.layers.set(HELPER_LAYER));
  }

  hide() {
    this.visible = false;
    this.motions = [];
  }

  show(planks: readonly KaplaPlank[], world: readonly Box[], blocked: boolean) {
    if (planks.length > this.batch.capacity) {
      this.remove(this.batch);
      this.batch.dispose();
      this.batch = this.createBatch(Math.ceil(planks.length / 256) * 256);
      this.add(this.batch);
      this.applyLayer();
    }
    this.batch.setPlanks(blocked ? planks.map((p) => ({ ...p, color: BLOCKED_COLOR })) : planks);
    this.batch.setEdgeColor(blocked ? EDGE_BLOCKED : EDGE_OK);
    this.marker.update(planks.map(cachedBox), world, blocked);

    const jump = !this.visible || this.motions.length !== planks.length;
    if (jump) this.motions = [];
    planks.forEach((plank, i) => {
      writeMatrix(scratch, 0, cachedBox(plank), plank.orientation);
      const motion = (this.motions[i] ??= {
        position: new Vector3(),
        rotation: new Quaternion(),
        targetPosition: new Vector3(),
        targetRotation: new Quaternion(),
      });
      matrix.fromArray(scratch).decompose(motion.targetPosition, motion.targetRotation, unused);
      motion.targetPosition.y += HOVER;
      if (jump) {
        motion.position.copy(motion.targetPosition);
        motion.rotation.copy(motion.targetRotation);
        return;
      }
      // Ein Stein sieht nach halben Drehungen gleich aus: den kürzesten Weg nehmen.
      let closest = -1;
      for (const half of HALF_TURNS) {
        candidate.copy(motion.targetRotation).multiply(half);
        const d = Math.abs(candidate.dot(motion.rotation));
        if (d > closest + 1e-6) {
          closest = d;
          best.copy(candidate);
        }
      }
      motion.targetRotation.copy(best);
    });
    this.visible = true;
    this.write();
  }

  /** Bewegt den sichtbaren Stein zum Ziel. Liefert true, solange noch Bewegung nötig ist. */
  advance(dt: number): boolean {
    if (!this.visible) return false;
    const move = 1 - Math.exp(-dt / MOVE_TAU);
    const turn = 1 - Math.exp(-dt / TURN_TAU);
    let moving = false;
    for (const m of this.motions) {
      if (m.position.distanceToSquared(m.targetPosition) > 1e-5) {
        m.position.lerp(m.targetPosition, move);
        moving = true;
      } else m.position.copy(m.targetPosition);
      if (Math.abs(m.rotation.dot(m.targetRotation)) < 1 - 1e-6) {
        m.rotation.slerp(m.targetRotation, turn);
        moving = true;
      } else m.rotation.copy(m.targetRotation);
    }
    this.write();
    return moving;
  }

  private write() {
    this.motions.forEach((m, i) => {
      matrix.compose(m.position, m.rotation, scale).toArray(this.batch.matrices.array, i * 16);
    });
    this.batch.commitMatrices();
  }

  dispose() {
    this.batch.dispose();
    this.marker.dispose();
  }
}
