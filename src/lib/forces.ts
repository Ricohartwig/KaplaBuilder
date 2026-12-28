import type { Box } from './geometry';

/** 1 leicht, 2 mittel, 3 stark */
export type Strength = 1 | 2 | 3;

export const QUAKE_SECONDS = 5;
/** Beschleunigung des Bodens im Verhältnis zur Schwerkraft, an den Vorlagen geeicht */
const QUAKE_PULL: Record<Strength, number> = { 1: 0.15, 2: 0.36, 3: 0.75 };
/** Schwingungen je Sekunde und ihr Anteil. Mehrere zusammen wirken unregelmäßig wie ein echtes Beben. */
const WAVES = [
  { rate: 1.3, share: 0.6, x: 1, z: 0.35 },
  { rate: 2.1, share: 0.3, x: 0.4, z: -1 },
  { rate: 3.4, share: 0.2, x: -0.8, z: 0.7 },
];

/** Verschiebung des Bodens zum Zeitpunkt `t`. Beginnt und endet in der Ausgangslage. */
export function quakeShift(t: number, strength: Strength, gravity: number): [x: number, z: number] {
  if (t <= 0 || t >= QUAKE_SECONDS) return [0, 0];
  const swell = Math.min(1, t / 0.8, (QUAKE_SECONDS - t) / 1.2);
  let x = 0;
  let z = 0;
  for (const w of WAVES) {
    const turn = 2 * Math.PI * w.rate;
    const amount = ((QUAKE_PULL[strength] * gravity * w.share) / (turn * turn)) * Math.sin(turn * t) * swell;
    x += amount * w.x;
    z += amount * w.z;
  }
  return [x, z];
}

/** Winddruck je Fläche, an den Vorlagen geeicht */
export const WIND_PRESSURE: Record<Strength, number> = { 1: 0.6, 2: 2.6, 3: 9 };

/** Böen: Der Wind schwankt um seine mittlere Stärke. */
export const gust = (t: number): number => 1 + 0.3 * Math.sin(t * 1.9) + 0.18 * Math.sin(t * 4.7 + 1);

/**
 * Vom Wind getroffene Fläche je Stein. Wer hinter anderen steht, ist geschützt: Von vorn nach hinten
 * wird jede Rasterzelle nur einmal vergeben.
 */
export function windAreas(boxes: readonly Box[], dirX: number, dirZ: number): number[] {
  const areas = new Array<number>(boxes.length).fill(0);
  const taken = new Set<number>();
  const depth = boxes.map((b) => b.c[0] * dirX + b.c[2] * dirZ);
  const order = boxes.map((_, i) => i).sort((a, b) => depth[a]! - depth[b]!);
  for (const i of order) {
    const box = boxes[i]!;
    const side = box.c[2] * dirX - box.c[0] * dirZ;
    let halfSide = 0;
    let halfUp = 0;
    let face = 0;
    for (let k = 0; k < 3; k++) {
      const [x, y, z] = box.ax[k]!;
      halfSide += Math.abs(z * dirX - x * dirZ) * box.h[k]!;
      halfUp += Math.abs(y) * box.h[k]!;
      face += (Math.abs(x * dirX + z * dirZ) * 4 * box.h[0]! * box.h[1]! * box.h[2]!) / box.h[k]!;
    }
    let free = 0;
    let all = 0;
    for (let u = Math.floor(side - halfSide + 0.5); u < side + halfSide; u++) {
      for (let v = Math.floor(box.c[1] - halfUp + 0.5); v < box.c[1] + halfUp; v++) {
        all++;
        const cell = (u + 50_000) * 100_000 + v + 50_000;
        if (taken.has(cell)) continue;
        taken.add(cell);
        free++;
      }
    }
    areas[i] = all > 0 ? (face * free) / all : 0;
  }
  return areas;
}
