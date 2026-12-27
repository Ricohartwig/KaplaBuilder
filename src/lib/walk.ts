import { cachedBox, rayBox, type Box } from './geometry';
import { PLANK_LENGTH, type KaplaPlank, type Vec3 } from './kaplaConstants';
import { rockCenterY, rockRadius, trunkHeight, trunkRadius, WORLD_ROCKS, WORLD_TREES } from './worldLayout';

/** Ein stehender Stein ist so hoch wie die Figur. */
export const FIGURE_HEIGHT = PLANK_LENGTH;
export const FIGURE_RADIUS = 1.35;
export const EYE_HEIGHT = 13.6;
/** So viele flache Steine hintereinander vom Zentrum bis zur Grenze. */
export const WALK_STONES = 40;
export const WALK_RADIUS = WALK_STONES * PLANK_LENGTH;
export const STEP_HEIGHT = 3.4;
export const WALK_SPEED = 22;
export const RUN_SPEED = 38;
export const JUMP_SPEED = 24;
export const GRAVITY = 52;
export const SPAWN = { x: 0, z: 72, yaw: 0 };

const SKIN = 0.04;

export interface WalkBody {
  x: number;
  y: number;
  z: number;
  vy: number;
  yaw: number;
  pitch: number;
  grounded: boolean;
}

export interface WalkInput {
  forward: number;
  strafe: number;
  jump: boolean;
  run: boolean;
}

export interface WalkRock {
  x: number;
  y: number;
  z: number;
  r: number;
}

export interface WalkTrunk {
  x: number;
  z: number;
  r: number;
  h: number;
}

export interface WalkSolids {
  boxes: readonly Box[];
  trunks: readonly WalkTrunk[];
  rocks: readonly WalkRock[];
}

export function spawnBody(): WalkBody {
  return { x: SPAWN.x, y: 0, z: SPAWN.z, vy: 0, yaw: SPAWN.yaw, pitch: 0, grounded: true };
}

export function worldSolids(planks: readonly KaplaPlank[]): WalkSolids {
  return {
    boxes: planks.map(cachedBox),
    trunks: WORLD_TREES.map((tree) => ({ x: tree.x, z: tree.z, r: trunkRadius(tree.scale), h: trunkHeight(tree.scale) })),
    rocks: WORLD_ROCKS.map((rock) => ({
      x: rock.x,
      y: rockCenterY(rock.scale),
      z: rock.z,
      r: rockRadius(rock.scale),
    })),
  };
}

function closestOnBox(box: Box, p: Vec3): Vec3 {
  const d: Vec3 = [p[0] - box.c[0], p[1] - box.c[1], p[2] - box.c[2]];
  const q: Vec3 = [box.c[0], box.c[1], box.c[2]];
  for (let i = 0; i < 3; i++) {
    const axis = box.ax[i]!;
    const t = Math.max(-box.h[i]!, Math.min(box.h[i]!, d[0] * axis[0] + d[1] * axis[1] + d[2] * axis[2]));
    q[0] += axis[0] * t;
    q[1] += axis[1] * t;
    q[2] += axis[2] * t;
  }
  return q;
}

function supportAt(x: number, z: number, solids: WalkSolids, limit: number): number {
  let ground = 0;
  // Nur Flächen bis zur Stufenhöhe über den Füßen. Eine Decke weiter oben ist kein Boden.
  const top = Math.max(limit, 0.05);
  for (const box of solids.boxes) {
    if (x < box.min[0] - 0.2 || x > box.max[0] + 0.2 || z < box.min[2] - 0.2 || z > box.max[2] + 0.2) continue;
    const hit = rayBox({ origin: [x, top, z], dir: [0, -1, 0] }, box);
    if (hit === null) continue;
    const y = top - hit;
    if (y > ground && y <= limit + 0.02) ground = y;
  }
  for (const rock of solids.rocks) {
    const dx = x - rock.x;
    const dz = z - rock.z;
    const flat = dx * dx + dz * dz;
    if (flat >= rock.r * rock.r) continue;
    const y = rock.y + Math.sqrt(rock.r * rock.r - flat);
    if (y > ground && y <= limit + 0.02) ground = y;
  }
  return ground;
}

/** Höchste begehbare Stelle unter den Füßen, höchstens eine Stufe über `feet`. */
export function groundHeight(x: number, z: number, solids: WalkSolids, feet = 0): number {
  const reach = FIGURE_RADIUS * 0.72;
  const limit = feet + STEP_HEIGHT;
  return Math.max(
    supportAt(x, z, solids, limit),
    supportAt(x + reach, z, solids, limit),
    supportAt(x - reach, z, solids, limit),
    supportAt(x, z + reach, solids, limit),
    supportAt(x, z - reach, solids, limit),
  );
}

function pushCircle(body: WalkBody, x: number, z: number, radius: number) {
  const dx = body.x - x;
  const dz = body.z - z;
  const dist = Math.hypot(dx, dz);
  const need = FIGURE_RADIUS + radius + SKIN;
  if (dist >= need) return;
  if (dist < 1e-5) {
    body.x += need;
    return;
  }
  const push = need - dist;
  body.x += (dx / dist) * push;
  body.z += (dz / dist) * push;
}

function pushBox(body: WalkBody, box: Box) {
  const low = body.y + FIGURE_RADIUS;
  const high = body.y + FIGURE_HEIGHT - FIGURE_RADIUS * 0.35;
  const sampleY = Math.max(low, Math.min(high, box.c[1]));
  const sample: Vec3 = [body.x, sampleY, body.z];
  const closest = closestOnBox(box, sample);
  let dx = sample[0] - closest[0];
  let dy = sample[1] - closest[1];
  let dz = sample[2] - closest[2];
  let dist = Math.hypot(dx, dy, dz);
  if (dist < 1e-5) {
    dx = body.x - box.c[0];
    dz = body.z - box.c[2];
    dy = 0;
    dist = Math.hypot(dx, dz);
    if (dist < 1e-5) {
      body.x += FIGURE_RADIUS + SKIN;
      return;
    }
  }
  if (dist >= FIGURE_RADIUS + SKIN) return;
  // Flache und niedrige Steine sind Stufen. Die Figur steigt hinauf, statt davor stehen zu bleiben.
  if (box.max[1] <= body.y + STEP_HEIGHT + 0.05) return;
  // Auf einer begehbaren Oberseite schiebt der Boden, nicht die Wand.
  if (dy > Math.hypot(dx, dz) && closest[1] <= body.y + STEP_HEIGHT + 0.15) return;
  const flat = Math.hypot(dx, dz);
  if (flat < 1e-5) return;
  const push = FIGURE_RADIUS + SKIN - dist;
  body.x += (dx / flat) * push;
  body.z += (dz / flat) * push;
}

function clampBoundary(body: WalkBody) {
  const limit = WALK_RADIUS - FIGURE_RADIUS;
  const dist = Math.hypot(body.x, body.z);
  if (dist <= limit || dist < 1e-6) return;
  const scale = limit / dist;
  body.x *= scale;
  body.z *= scale;
}

function resolve(body: WalkBody, solids: WalkSolids) {
  for (let pass = 0; pass < 5; pass++) {
    for (const box of solids.boxes) pushBox(body, box);
    for (const trunk of solids.trunks) {
      if (body.y >= trunk.h) continue;
      pushCircle(body, trunk.x, trunk.z, trunk.r);
    }
    for (const rock of solids.rocks) {
      const dx = body.x - rock.x;
      const dy = body.y + FIGURE_RADIUS - rock.y;
      const dz = body.z - rock.z;
      const dist = Math.hypot(dx, dy, dz);
      const need = FIGURE_RADIUS + rock.r + SKIN;
      if (dist >= need || dist < 1e-5) continue;
      // Oben auf dem Stein trägt der Boden.
      if (dy > rock.r * 0.35 && body.y + STEP_HEIGHT >= rock.y) continue;
      const flat = Math.hypot(dx, dz) || 1;
      const push = need - dist;
      body.x += (dx / flat) * push;
      body.z += (dz / flat) * push;
    }
    clampBoundary(body);
  }
}

function blocked(body: WalkBody, solids: WalkSolids): boolean {
  const probe = { ...body };
  resolve(probe, solids);
  return Math.hypot(probe.x - body.x, probe.z - body.z) > 0.08;
}

/** Kürzer als die halbe Steindicke, damit ein Schritt nicht durch einen Stein springt. */
const MAX_SLICE = 0.4;

function stepOnce(body: WalkBody, input: WalkInput, step: number, solids: WalkSolids): WalkBody {
  const next: WalkBody = { ...body };
  const speed = input.run ? RUN_SPEED : WALK_SPEED;
  const sin = Math.sin(next.yaw);
  const cos = Math.cos(next.yaw);
  // yaw 0 schaut nach −Z, wie die Kamera.
  const wishX = -sin * input.forward + cos * input.strafe;
  const wishZ = -cos * input.forward - sin * input.strafe;
  const wishLen = Math.hypot(wishX, wishZ);
  const moveX = wishLen > 1 ? (wishX / wishLen) * speed * step : wishX * speed * step;
  const moveZ = wishLen > 1 ? (wishZ / wishLen) * speed * step : wishZ * speed * step;

  const before = { ...next };
  next.x += moveX;
  next.z += moveZ;
  resolve(next, solids);

  if (next.grounded && blocked(next, solids)) {
    const raised = { ...before, y: before.y + STEP_HEIGHT };
    raised.x += moveX;
    raised.z += moveZ;
    resolve(raised, solids);
    const land = groundHeight(raised.x, raised.z, solids, before.y);
    if (!blocked(raised, solids) && land <= before.y + STEP_HEIGHT + 0.05 && land >= before.y - 0.2) {
      next.x = raised.x;
      next.z = raised.z;
      next.y = land;
    }
  }

  if (input.jump && next.grounded) {
    next.vy = JUMP_SPEED;
    next.grounded = false;
  }

  next.vy -= GRAVITY * step;
  next.y += next.vy * step;

  const ground = groundHeight(next.x, next.z, solids, next.y);
  if (next.y <= ground + 0.02 && next.vy <= 0) {
    next.y = ground;
    next.vy = 0;
    next.grounded = true;
  } else if (next.grounded && ground > next.y && ground <= next.y + STEP_HEIGHT) {
    next.y = ground;
    next.vy = 0;
  } else if (next.grounded && ground >= next.y - STEP_HEIGHT && ground <= next.y + 0.05) {
    next.y = ground;
    next.vy = 0;
  } else {
    next.grounded = false;
  }

  // Kopf stößt an, der Sprung endet.
  const head = next.y + FIGURE_HEIGHT;
  for (const box of solids.boxes) {
    if (next.x < box.min[0] - FIGURE_RADIUS || next.x > box.max[0] + FIGURE_RADIUS) continue;
    if (next.z < box.min[2] - FIGURE_RADIUS || next.z > box.max[2] + FIGURE_RADIUS) continue;
    if (box.min[1] > next.y + STEP_HEIGHT && box.min[1] < head && next.vy > 0) {
      next.y = Math.min(next.y, box.min[1] - FIGURE_HEIGHT);
      next.vy = 0;
    }
  }

  resolve(next, solids);
  return next;
}

/** Ein Simulationsschritt. Die Steine bleiben stehen, die Figur weicht ihnen aus. */
export function stepWalk(body: WalkBody, input: WalkInput, dt: number, solids: WalkSolids): WalkBody {
  const total = Math.min(Math.max(dt, 0), 0.05);
  if (total === 0) return { ...body };
  const speed = input.run ? RUN_SPEED : WALK_SPEED;
  const travel = Math.max(speed * total, Math.abs(body.vy) * total + 0.5 * GRAVITY * total * total);
  const slices = Math.max(1, Math.ceil(travel / MAX_SLICE));
  const slice = total / slices;
  let next = body;
  for (let i = 0; i < slices; i++) {
    next = stepOnce(next, i === 0 ? input : { ...input, jump: false }, slice, solids);
  }
  return next;
}

export function lookBy(body: WalkBody, dx: number, dy: number): WalkBody {
  const pitch = Math.max(-1.35, Math.min(1.35, body.pitch - dy * 0.0022));
  return { ...body, yaw: body.yaw - dx * 0.0022, pitch };
}
