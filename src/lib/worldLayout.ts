/** Feste Streuung der 3D-Welt. Dieselben Stellen gelten fürs Bild und fürs Laufen. */

export function hash(n: number) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

export interface Plant {
  x: number;
  z: number;
  scale: number;
  turn: number;
  tint: number;
}

export function scatter(count: number, seed: number, minR: number, maxR: number): Plant[] {
  const items: Plant[] = [];
  let i = 0;
  while (items.length < count && i < count * 8) {
    const a = hash(seed + i * 3.1) * Math.PI * 2;
    const r = minR + hash(seed + i * 5.7) * (maxR - minR);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    i += 1;
    items.push({ x, z, scale: 0.85 + hash(seed + i * 9.2) * 0.7, turn: hash(seed + i) * Math.PI * 2, tint: hash(seed + i * 4.2) });
  }
  return items;
}

export const WORLD_TREES = scatter(168, 4, 176, 980);
export const WORLD_ROCKS = scatter(36, 55, 174, 560);

/** Stammradius, passend zum dickeren Ende des gezeichneten Stamms. */
export function trunkRadius(scale: number): number {
  return 0.85 * scale;
}

export function trunkHeight(scale: number): number {
  return 5.4 * scale;
}

/** Stein als Kugel, etwas kleiner als die gezeichnete Form, damit man nah heranlaufen kann. */
export function rockRadius(scale: number): number {
  return 1.15 * scale;
}

export function rockCenterY(scale: number): number {
  return 0.35 * scale;
}
