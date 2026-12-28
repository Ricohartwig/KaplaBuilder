import { cachedBox, rayBox, type Box } from './geometry';
import { PLANK_LENGTH, type KaplaPlank, type Vec3 } from './kaplaConstants';
import { layoutOf, plotHalf, walkRadius, type PlotSize, type WorldId } from './worlds';

/** Ein stehender Stein ist so hoch wie die Figur. */
export const FIGURE_HEIGHT = PLANK_LENGTH;
export const FIGURE_RADIUS = 1.35;
export const EYE_HEIGHT = 13.6;
export const CROUCH_HEIGHT = 8.6;
export const CROUCH_EYE = 7.5;
/** So viele flache Steine hintereinander vom Zentrum bis zur Grenze. */
export const WALK_STONES = 40;
export const WALK_RADIUS = WALK_STONES * PLANK_LENGTH;
export const STEP_HEIGHT = 3.4;
export const WALK_SPEED = 22;
export const RUN_SPEED = 38;
export const CROUCH_SPEED = 11;
export const JUMP_SPEED = 24;
export const GRAVITY = 52;
/** Auf dem Mond schwebt man fast. Weniger wäre echter, aber man käme kaum wieder herunter. */
export const MOON_GRAVITY = 15;
export const SPAWN = { x: 0, z: 72, yaw: 0 };

const SKIN = 0.04;
const GROUND_ACCEL = 120;
const AIR_ACCEL = 22;
const GROUND_DRAG = 64;
const COYOTE = 0.12;
const CELL = 28;

export interface WalkBody {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  grounded: boolean;
  /** 0 steht, 1 duckt sich. */
  crouch: number;
  coyote: number;
}

export interface WalkInput {
  forward: number;
  strafe: number;
  jump: boolean;
  run: boolean;
  crouch: boolean;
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
  /** Grenze der Welt. Ohne Angabe 40 flache Steine vom Zentrum. */
  radius?: number;
}

/** Die Figur startet am Rand des Bauplatzes und schaut auf das Bauwerk. */
export function spawnBody(size?: PlotSize): WalkBody {
  return {
    x: SPAWN.x,
    y: 0,
    z: size ? plotHalf(size) + 12 : SPAWN.z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: SPAWN.yaw,
    pitch: 0,
    grounded: true,
    crouch: 0,
    coyote: COYOTE,
  };
}

export function bodyHeight(body: WalkBody): number {
  return FIGURE_HEIGHT + (CROUCH_HEIGHT - FIGURE_HEIGHT) * body.crouch;
}

export function eyeHeight(body: WalkBody): number {
  return EYE_HEIGHT + (CROUCH_EYE - EYE_HEIGHT) * body.crouch;
}

export function worldSolids(planks: readonly KaplaPlank[], world: WorldId, size: PlotSize): WalkSolids {
  return {
    boxes: planks.map(cachedBox),
    trunks: layoutOf(world, size).colliders,
    rocks: [],
    radius: walkRadius(world),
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
  const height = bodyHeight(body);
  const low = body.y + FIGURE_RADIUS;
  const high = body.y + height - FIGURE_RADIUS * 0.35;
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

function clampBoundary(body: WalkBody, radius = WALK_RADIUS) {
  const limit = radius - FIGURE_RADIUS;
  const dist = Math.hypot(body.x, body.z);
  if (dist <= limit || dist < 1e-6) return;
  const scale = limit / dist;
  body.x *= scale;
  body.z *= scale;
}

function cellKey(ix: number, iz: number) {
  return ix * 73856093 + iz * 19349663;
}

function indexBoxes(boxes: readonly Box[]) {
  if (boxes.length < 48) return null;
  const grid = new Map<number, Box[]>();
  for (const box of boxes) {
    const x0 = Math.floor(box.min[0] / CELL);
    const x1 = Math.floor(box.max[0] / CELL);
    const z0 = Math.floor(box.min[2] / CELL);
    const z1 = Math.floor(box.max[2] / CELL);
    for (let ix = x0; ix <= x1; ix++) {
      for (let iz = z0; iz <= z1; iz++) {
        const key = cellKey(ix, iz);
        const list = grid.get(key);
        if (list) list.push(box);
        else grid.set(key, [box]);
      }
    }
  }
  return grid;
}

function nearbyBoxes(body: WalkBody, solids: WalkSolids, grid: Map<number, Box[]> | null): readonly Box[] {
  if (!grid) return solids.boxes;
  const reach = FIGURE_RADIUS + 2;
  const x0 = Math.floor((body.x - reach) / CELL);
  const x1 = Math.floor((body.x + reach) / CELL);
  const z0 = Math.floor((body.z - reach) / CELL);
  const z1 = Math.floor((body.z + reach) / CELL);
  const seen = new Set<Box>();
  const found: Box[] = [];
  for (let ix = x0; ix <= x1; ix++) {
    for (let iz = z0; iz <= z1; iz++) {
      const list = grid.get(cellKey(ix, iz));
      if (!list) continue;
      for (const box of list) {
        if (seen.has(box)) continue;
        seen.add(box);
        found.push(box);
      }
    }
  }
  return found;
}

function resolve(body: WalkBody, solids: WalkSolids, grid: Map<number, Box[]> | null) {
  for (let pass = 0; pass < 5; pass++) {
    for (const box of nearbyBoxes(body, solids, grid)) pushBox(body, box);
    for (const trunk of solids.trunks) {
      if (body.y >= trunk.h) continue;
      if (Math.abs(body.x - trunk.x) > trunk.r + FIGURE_RADIUS + 2) continue;
      if (Math.abs(body.z - trunk.z) > trunk.r + FIGURE_RADIUS + 2) continue;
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
    clampBoundary(body, solids.radius);
  }
}

function blocked(body: WalkBody, solids: WalkSolids, grid: Map<number, Box[]> | null): boolean {
  const probe = { ...body };
  resolve(probe, solids, grid);
  return Math.hypot(probe.x - body.x, probe.z - body.z) > 0.08;
}

function approach(current: number, target: number, rate: number, dt: number) {
  const delta = target - current;
  const max = rate * dt;
  if (Math.abs(delta) <= max) return target;
  return current + Math.sign(delta) * max;
}

function headroom(body: WalkBody, solids: WalkSolids, grid: Map<number, Box[]> | null, height: number) {
  const head = body.y + height;
  for (const box of nearbyBoxes(body, solids, grid)) {
    if (body.x < box.min[0] - FIGURE_RADIUS || body.x > box.max[0] + FIGURE_RADIUS) continue;
    if (body.z < box.min[2] - FIGURE_RADIUS || body.z > box.max[2] + FIGURE_RADIUS) continue;
    // Nur eine Decke über dem Kopf hält die Figur geduckt, keine Wand daneben.
    if (box.min[1] > body.y + CROUCH_HEIGHT - 0.4 && box.min[1] < head - 0.05) return false;
  }
  return true;
}

/** Kürzer als die halbe Steindicke, damit ein Schritt nicht durch einen Stein springt. */
const MAX_SLICE = 0.4;

function stepOnce(
  body: WalkBody,
  input: WalkInput,
  step: number,
  solids: WalkSolids,
  grid: Map<number, Box[]> | null,
  gravity: number,
): WalkBody {
  const next: WalkBody = { ...body };
  const wantCrouch = input.crouch || !headroom({ ...next, crouch: 0 }, solids, grid, FIGURE_HEIGHT);
  next.crouch = approach(next.crouch, wantCrouch ? 1 : 0, 14, step);

  const speed = next.crouch > 0.45 ? CROUCH_SPEED : input.run ? RUN_SPEED : WALK_SPEED;
  const sin = Math.sin(next.yaw);
  const cos = Math.cos(next.yaw);
  // yaw 0 schaut nach −Z, wie die Kamera.
  const wishX = -sin * input.forward + cos * input.strafe;
  const wishZ = -cos * input.forward - sin * input.strafe;
  const wishLen = Math.hypot(wishX, wishZ);
  const dirX = wishLen > 1 ? wishX / wishLen : wishX;
  const dirZ = wishLen > 1 ? wishZ / wishLen : wishZ;
  const targetX = dirX * speed;
  const targetZ = dirZ * speed;
  const accel = next.grounded ? (wishLen > 0.01 ? GROUND_ACCEL : GROUND_DRAG) : AIR_ACCEL;
  next.vx = approach(next.vx, targetX, accel, step);
  next.vz = approach(next.vz, targetZ, accel, step);

  const moveX = next.vx * step;
  const moveZ = next.vz * step;
  const before = { ...next };
  next.x += moveX;
  next.z += moveZ;
  resolve(next, solids, grid);

  if (next.grounded && blocked(next, solids, grid)) {
    const raised = { ...before, y: before.y + STEP_HEIGHT };
    raised.x += moveX;
    raised.z += moveZ;
    resolve(raised, solids, grid);
    const land = groundHeight(raised.x, raised.z, solids, before.y);
    if (!blocked(raised, solids, grid) && land <= before.y + STEP_HEIGHT + 0.05 && land >= before.y - 0.2) {
      next.x = raised.x;
      next.z = raised.z;
      next.y = land;
    }
  }

  // An der Wand die Geschwindigkeit in die Wand nehmen, entlang der Wand weiterlaufen.
  const slippedX = next.x - before.x;
  const slippedZ = next.z - before.z;
  if (Math.hypot(slippedX - moveX, slippedZ - moveZ) > 0.02 && step > 0) {
    next.vx = slippedX / step;
    next.vz = slippedZ / step;
  }

  if (next.grounded) next.coyote = COYOTE;
  else next.coyote = Math.max(0, next.coyote - step);

  if (input.jump && next.coyote > 0 && next.crouch < 0.4) {
    next.vy = JUMP_SPEED;
    next.grounded = false;
    next.coyote = 0;
  }

  next.vy -= gravity * step;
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
  const head = next.y + bodyHeight(next);
  for (const box of nearbyBoxes(next, solids, grid)) {
    if (next.x < box.min[0] - FIGURE_RADIUS || next.x > box.max[0] + FIGURE_RADIUS) continue;
    if (next.z < box.min[2] - FIGURE_RADIUS || next.z > box.max[2] + FIGURE_RADIUS) continue;
    if (box.min[1] > next.y + STEP_HEIGHT && box.min[1] < head && next.vy > 0) {
      next.y = Math.min(next.y, box.min[1] - bodyHeight(next));
      next.vy = 0;
    }
  }

  resolve(next, solids, grid);
  return next;
}

/** Ein Simulationsschritt. Die Steine bleiben stehen, die Figur weicht ihnen aus. */
export function stepWalk(body: WalkBody, input: WalkInput, dt: number, solids: WalkSolids, gravity = GRAVITY): WalkBody {
  const total = Math.min(Math.max(dt, 0), 0.05);
  if (total === 0) return { ...body };
  const grid = indexBoxes(solids.boxes);
  const speed = Math.max(Math.hypot(body.vx, body.vz), input.run ? RUN_SPEED : WALK_SPEED);
  const travel = Math.max(speed * total, Math.abs(body.vy) * total + 0.5 * gravity * total * total);
  const slices = Math.max(1, Math.ceil(travel / MAX_SLICE));
  const slice = total / slices;
  let next = body;
  for (let i = 0; i < slices; i++) {
    next = stepOnce(next, i === 0 ? input : { ...input, jump: false }, slice, solids, grid, gravity);
  }
  return next;
}

export function lookBy(body: WalkBody, dx: number, dy: number): WalkBody {
  const pitch = Math.max(-1.35, Math.min(1.35, body.pitch - dy * 0.0022));
  return { ...body, yaw: body.yaw - dx * 0.0022, pitch };
}
