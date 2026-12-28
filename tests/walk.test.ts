import { describe, expect, it } from 'vitest';
import { boxFromPose } from '@/lib/geometry';
import { walkRadius, WORLDS } from '@/lib/worlds';
import { NATURAL_COLOR, PLANK_LENGTH, type KaplaPlank } from '@/lib/kaplaConstants';
import {
  FIGURE_HEIGHT,
  groundHeight,
  spawnBody,
  MOON_GRAVITY,
  stepWalk,
  WALK_RADIUS,
  WALK_STONES,
  worldSolids,
  type WalkInput,
  type WalkSolids,
} from '@/lib/walk';

const idle: WalkInput = { forward: 0, strafe: 0, jump: false, run: false, crouch: false };

const stone = (position: KaplaPlank['position'], orientation: KaplaPlank['orientation']): KaplaPlank => ({
  id: position.join(':'),
  position,
  rotationY: 0,
  tilt: [0, 0],
  orientation,
  color: NATURAL_COLOR,
  step: 1,
  layer: 1,
});

const empty: WalkSolids = { boxes: [], trunks: [], rocks: [] };

function solidsOf(...planks: KaplaPlank[]): WalkSolids {
  return { boxes: planks.map(boxFromPose), trunks: [], rocks: [] };
}

describe('Laufen', () => {
  it('macht die Figur so groß wie einen Stein', () => {
    expect(FIGURE_HEIGHT).toBe(PLANK_LENGTH);
  });

  it('setzt die Grenze 40 flache Steine vom Zentrum entfernt', () => {
    expect(WALK_STONES).toBe(40);
    expect(WALK_RADIUS).toBe(40 * PLANK_LENGTH);
  });

  it('läuft vorwärts und bleibt auf dem Boden', () => {
    let body = spawnBody();
    for (let i = 0; i < 45; i++) body = stepWalk(body, { ...idle, forward: 1 }, 1 / 60, empty);
    expect(body.z).toBeLessThan(spawnBody().z - 4);
    expect(body.y).toBe(0);
    expect(body.grounded).toBe(true);
  });

  it('bleibt vor einem stehenden Stein stehen', () => {
    const wall = stone([0, PLANK_LENGTH / 2, 60], 'upright');
    let body = { ...spawnBody(), z: 68 };
    for (let i = 0; i < 90; i++) body = stepWalk(body, { ...idle, forward: 1 }, 1 / 60, solidsOf(wall));
    expect(body.z).toBeGreaterThan(60);
    expect(body.y).toBeLessThan(1);
  });

  it('steigt auf einen flachen Stein', () => {
    const slab = stone([0, 0.5, 64], 'flat');
    let body = { ...spawnBody(), z: 74 };
    let peak = 0;
    for (let i = 0; i < 40; i++) {
      body = stepWalk(body, { ...idle, forward: 1 }, 1 / 60, solidsOf(slab));
      peak = Math.max(peak, body.y);
    }
    expect(groundHeight(0, 64, solidsOf(slab))).toBeCloseTo(1, 5);
    expect(peak).toBeGreaterThan(0.8);
    expect(body.z).toBeLessThan(68);
  });

  it('springt und landet wieder', () => {
    let body = spawnBody();
    body = stepWalk(body, { ...idle, jump: true }, 1 / 60, empty);
    expect(body.grounded).toBe(false);
    let peak = body.y;
    for (let i = 0; i < 90; i++) {
      body = stepWalk(body, idle, 1 / 60, empty);
      peak = Math.max(peak, body.y);
    }
    expect(peak).toBeGreaterThan(3);
    expect(body.y).toBe(0);
    expect(body.grounded).toBe(true);
  });

  it('hält an der Grenze von 40 flachen Steinen', () => {
    let body = { ...spawnBody(), x: 0, z: WALK_RADIUS - 8, yaw: Math.PI };
    for (let i = 0; i < 80; i++) body = stepWalk(body, { ...idle, forward: 1 }, 1 / 60, empty);
    expect(Math.hypot(body.x, body.z)).toBeLessThanOrEqual(WALK_RADIUS);
    expect(Math.hypot(body.x, body.z)).toBeGreaterThan(WALK_RADIUS - 3);
  });

  it('bleibt unter einer Decke auf dem Boden', () => {
    const roof = stone([0, 16, 64], 'flat');
    let body = { ...spawnBody(), z: 70 };
    for (let i = 0; i < 30; i++) body = stepWalk(body, { ...idle, forward: 1 }, 1 / 60, solidsOf(roof));
    expect(groundHeight(0, 64, solidsOf(roof), 0)).toBe(0);
    expect(body.y).toBeLessThan(1);
    expect(body.z).toBeLessThan(66);
  });

  it('läuft bei großen Schritten nicht durch einen stehenden Stein', () => {
    const wall = stone([0, PLANK_LENGTH / 2, 60], 'upright');
    let body = { ...spawnBody(), z: 64 };
    for (let i = 0; i < 30; i++) body = stepWalk(body, { ...idle, forward: 1, run: true }, 0.05, solidsOf(wall));
    expect(body.z).toBeGreaterThan(61);
    expect(body.y).toBeLessThan(1);
  });

  it('bleibt neben einer Wand aufrecht', () => {
    const wall = stone([4, PLANK_LENGTH / 2, 60], 'upright');
    let body = { ...spawnBody(), x: 1.2, z: 60 };
    for (let i = 0; i < 20; i++) body = stepWalk(body, idle, 1 / 60, solidsOf(wall));
    expect(body.crouch).toBeLessThan(0.05);
  });

  it('duckt sich unter eine niedrige Decke', () => {
    const roof = stone([0, 11, 64], 'flat');
    let body = { ...spawnBody(), z: 70 };
    for (let i = 0; i < 50; i++) body = stepWalk(body, { ...idle, forward: 1, crouch: true }, 1 / 60, solidsOf(roof));
    expect(body.crouch).toBeGreaterThan(0.8);
    expect(body.y).toBeLessThan(1);
    expect(body.z).toBeLessThan(62);
  });

  it('hält in jeder Welt die Hindernisse und die Grenze ein', () => {
    for (const { id } of WORLDS) {
      const solids = worldSolids([], id, 'mittel');
      expect(solids.trunks.length).toBeGreaterThan(40);
      let body = { ...spawnBody('mittel'), yaw: Math.PI };
      for (let i = 0; i < 2400; i++) body = stepWalk(body, { ...idle, forward: 1, strafe: i % 300 < 40 ? 1 : 0, run: true }, 1 / 60, solids);
      expect(Math.hypot(body.x, body.z)).toBeLessThanOrEqual(walkRadius(id));
      for (const t of solids.trunks) if (body.y < t.h) expect(Math.hypot(body.x - t.x, body.z - t.z)).toBeGreaterThan(t.r);
    }
  });
});

describe('Springen auf dem Mond', () => {
  it('trägt mehr als doppelt so hoch und landet trotzdem wieder', () => {
    const leap = (gravity?: number) => {
      let body = spawnBody('klein');
      let top = 0;
      body = stepWalk(body, { ...idle, jump: true }, 1 / 60, empty, gravity);
      for (let i = 0; i < 400 && !body.grounded; i++) {
        body = stepWalk(body, idle, 1 / 60, empty, gravity);
        top = Math.max(top, body.y);
      }
      expect(body.grounded).toBe(true);
      return top;
    };
    expect(leap(MOON_GRAVITY)).toBeGreaterThan(leap() * 2);
  });
});
