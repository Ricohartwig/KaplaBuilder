import type RapierModule from '@dimforge/rapier3d-compat';
import { Euler, MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import { cachedBox, castRay, normalizeDeg, signedDeg, type Box, type Ray } from './geometry';
import type { KaplaPlank, Vec3 } from './kaplaConstants';
import { cleanCoord } from './snapping';
import { findProblems, lastStep } from './stepPlanner';

type Rapier = typeof RapierModule;
type Body = InstanceType<Rapier['RigidBody']>;

/**
 * An 14 Bauwerken erprobt: Mit echter Erdbeschleunigung zittern hohe Türme durch Rechenfehler um.
 * Weniger Schwerkraft und etwas Dämpfung ändern nicht, was kippt, sondern nur, wie schnell.
 */
const GRAVITY = -19.6;
const DAMPING = 2;
const ITERATIONS = 16;
const CONTACT_FREQUENCY = 120;
export const TICK = 1 / 60;
const FRICTION = 0.65;
const RESTITUTION = 0.05;

/** Ab hier gilt ein Stein als bewegt. Setzen durch das Eigengewicht hoher Türme zählt nicht. */
const MOVED_ANGLE = MathUtils.degToRad(1.5);
const MOVED_SIDEWAYS = 0.3;
/** Tempoverlust, ab dem ein Aufprall zu hören ist, und der, ab dem er voll klingt */
const IMPACT = 0.7;
const HARD_IMPACT = 6;
const sinkLimit = (y: number) => 0.3 + y * 0.006;

let rapier: Promise<Rapier> | null = null;
export function loadRapier(): Promise<Rapier> {
  rapier ??= import('@dimforge/rapier3d-compat').then(async (m) => {
    await m.default.init();
    return m.default;
  });
  return rapier;
}

interface Stone {
  plank: KaplaPlank;
  body: Body;
  start: Quaternion;
  /** Tempo bei der letzten Abfrage der Aufpralle */
  speed: number;
}

const q = new Quaternion();
const m = new Matrix4();
const v = new Vector3();
const axes: [Vector3, Vector3, Vector3] = [new Vector3(), new Vector3(), new Vector3()];

export class Simulation {
  readonly stones: Stone[] = [];
  /** Steine in der Reihenfolge, in der sie sich zuerst bewegt haben */
  readonly moved: string[] = [];
  time = 0;
  private readonly world: InstanceType<Rapier['World']>;
  private held: { stone: Stone; distance: number; target: Vector3; grip: Vector3 } | null = null;

  constructor(
    private readonly rapier: Rapier,
    planks: readonly KaplaPlank[],
  ) {
    this.world = new rapier.World({ x: 0, y: GRAVITY, z: 0 });
    this.world.timestep = TICK;
    this.world.numSolverIterations = ITERATIONS;
    this.world.integrationParameters.contact_natural_frequency = CONTACT_FREQUENCY;
    this.world.createCollider(rapier.ColliderDesc.cuboid(1000, 5, 1000).setTranslation(0, -5, 0).setFriction(FRICTION));
    for (const plank of planks) this.add(plank);
  }

  add(plank: KaplaPlank) {
    const box = cachedBox(plank);
    const start = new Quaternion().setFromRotationMatrix(
      m.makeBasis(axes[0].set(...box.ax[0]), axes[1].set(...box.ax[1]), axes[2].set(...box.ax[2])),
    );
    const { RigidBodyDesc, ColliderDesc } = this.rapier;
    const body = this.world.createRigidBody(
      RigidBodyDesc.dynamic()
        .setTranslation(...box.c)
        .setRotation(start)
        .setLinearDamping(DAMPING)
        .setAngularDamping(DAMPING),
    );
    this.world.createCollider(ColliderDesc.cuboid(...box.h).setFriction(FRICTION).setRestitution(RESTITUTION), body);
    this.stones.push({ plank, body, start, speed: 0 });
  }

  remove(index: number) {
    const [stone] = this.stones.splice(index, 1);
    if (!stone) return;
    this.release();
    for (const other of this.stones) other.body.wakeUp();
    this.world.removeRigidBody(stone.body);
  }

  step() {
    if (this.held) {
      const { stone, target, grip } = this.held;
      const at = stone.body.translation();
      v.set(target.x - grip.x - at.x, Math.max(target.y - grip.y, 0.4) - at.y, target.z - grip.z - at.z).multiplyScalar(12).clampLength(0, 60);
      stone.body.setLinvel(v, true);
      stone.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }
    this.world.step();
    this.time += TICK;
    for (const stone of this.stones) {
      if (!stone.body.isSleeping() && this.hasMoved(stone) && !this.moved.includes(stone.plank.id)) this.moved.push(stone.plank.id);
    }
  }

  /** Aufpralle seit der letzten Abfrage: Wo ein Stein plötzlich langsamer wurde. `strength` von 0 bis 1. */
  impacts(): { strength: number; at: Vec3 }[] {
    const result: { strength: number; at: Vec3 }[] = [];
    for (const stone of this.stones) {
      const { x, y, z } = stone.body.isSleeping() ? { x: 0, y: 0, z: 0 } : stone.body.linvel();
      const speed = Math.hypot(x, y, z);
      const lost = stone.speed - speed;
      stone.speed = speed;
      if (lost < IMPACT || stone === this.held?.stone) continue;
      const at = stone.body.translation();
      result.push({ strength: Math.min(1, lost / HARD_IMPACT), at: [at.x, at.y, at.z] });
    }
    return result.sort((a, b) => b.strength - a.strength);
  }

  private hasMoved({ plank, body, start }: Stone): boolean {
    const p = body.translation();
    const [x, y, z] = plank.position;
    if (Math.hypot(p.x - x, p.z - z) > MOVED_SIDEWAYS || Math.abs(p.y - y) > sinkLimit(y)) return true;
    return start.angleTo(q.copy(body.rotation() as Quaternion)) > MOVED_ANGLE;
  }

  get resting(): boolean {
    return this.stones.every((s) => s.body.isSleeping());
  }

  box(index: number): Box {
    const { plank, body } = this.stones[index]!;
    const { h } = cachedBox(plank);
    m.makeRotationFromQuaternion(q.copy(body.rotation() as Quaternion)).extractBasis(...axes);
    const c = body.translation();
    const reach = Math.hypot(...h);
    return {
      c: [c.x, c.y, c.z],
      h,
      ax: [axes[0].toArray(), axes[1].toArray(), axes[2].toArray()],
      yaw: 0,
      straight: false,
      min: [c.x - reach, c.y - reach, c.z - reach],
      max: [c.x + reach, c.y + reach, c.z + reach],
    };
  }

  hit(ray: Ray) {
    return castRay(ray, this.stones.map((_, i) => this.box(i)));
  }

  push(index: number, ray: Ray, distance: number) {
    const { body } = this.stones[index]!;
    const strength = body.mass() * 9;
    const [x, y, z] = ray.dir;
    const flat = Math.hypot(x, z) || 1;
    body.applyImpulseAtPoint(
      { x: (x / flat) * strength, y: Math.max(y, -0.1) * strength, z: (z / flat) * strength },
      { x: ray.origin[0] + x * distance, y: ray.origin[1] + y * distance, z: ray.origin[2] + z * distance },
      true,
    );
  }

  grab(index: number, ray: Ray, distance: number) {
    const stone = this.stones[index]!;
    const target = new Vector3(...ray.origin).addScaledVector(v.set(...ray.dir), distance);
    this.held = { stone, distance, target, grip: target.clone().sub(stone.body.translation() as Vector3) };
  }

  drag(ray: Ray) {
    this.held?.target.set(...ray.origin).addScaledVector(v.set(...ray.dir), this.held.distance);
  }

  release() {
    this.held = null;
  }

  /**
   * Aktueller Zustand als Steine. Was sich nicht bewegt hat, behält seine exakte Lage, außer sie
   * überschneidet sich dadurch mit einem gekippten Nachbarn.
   */
  toPlanks(): KaplaPlank[] {
    const euler = new Euler();
    const angle = (rad: number) => {
      const deg = Math.round(MathUtils.radToDeg(rad) * 100) / 100;
      return Math.abs(deg) < 0.3 ? 0 : deg;
    };
    const current = (stone: Stone): KaplaPlank => {
      euler.setFromQuaternion(q.copy(stone.body.rotation() as Quaternion), 'YXZ');
      const c = stone.body.translation();
      const position: Vec3 = [cleanCoord(c.x), cleanCoord(c.y), cleanCoord(c.z)];
      const tilted: KaplaPlank = {
        ...stone.plank,
        position,
        rotationY: normalizeDeg(angle(euler.y)),
        tilt: [signedDeg(angle(euler.x)), signedDeg(angle(euler.z))],
      };
      const below = Math.min(0, cachedBox(tilted).min[1]);
      return below === 0 ? tilted : { ...tilted, position: [position[0], cleanCoord(position[1] - below), position[2]] };
    };
    const result = this.stones.map((stone) => (this.hasMoved(stone) ? current(stone) : stone.plank));
    for (let changed = true; changed; ) {
      changed = false;
      const colliding = new Set(findProblems(result).colliding);
      this.stones.forEach((stone, i) => {
        if (result[i] !== stone.plank || !colliding.has(stone.plank.id)) return;
        result[i] = current(stone);
        changed = true;
      });
    }
    return result;
  }

  dispose() {
    this.world.free();
  }
}

/** Lässt die Schwerkraft wirken, bis alles ruht. Liefert die Steine, die sich dabei bewegen. */
export function settle(rapierModule: Rapier, planks: readonly KaplaPlank[], seconds = 4): string[] {
  const simulation = new Simulation(rapierModule, planks);
  while (simulation.time < seconds && !simulation.resting) simulation.step();
  const { moved } = simulation;
  simulation.dispose();
  return moved;
}

/** Prüft jeden Zwischenstand. Ergebnis: Schritt → Steine, die dabei wackeln oder fallen. */
export async function checkSteps(
  planks: readonly KaplaPlank[],
  onProgress: (done: number, total: number) => boolean,
): Promise<Map<number, string[]> | null> {
  const rapierModule = await loadRapier();
  const total = lastStep(planks);
  const result = new Map<number, string[]>();
  for (let step = 1; step <= total; step++) {
    if (!onProgress(step - 1, total)) return null;
    await new Promise((resolve) => setTimeout(resolve));
    const moved = settle(rapierModule, planks.filter((p) => p.step <= step));
    if (moved.length > 0) result.set(step, moved);
  }
  return onProgress(total, total) ? result : null;
}
