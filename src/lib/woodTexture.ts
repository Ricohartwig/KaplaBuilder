import { CanvasTexture, ClampToEdgeWrapping, SRGBColorSpace, type Texture } from 'three';

/**
 * Atlas mit acht Zeilen. Zeile 0–6: Bretter, deren Maserung einmal um den Stein läuft
 * (Oberseite 3, Seite 1, Unterseite 3, Seite 1 = 8 Units). Zeile 7: vier Hirnholz-Kacheln.
 * Helligkeit nahe Weiß, damit die Steinfarbe multipliziert werden kann.
 */
export const WOOD_ROWS = 8;
export const WOOD_STRIPS = WOOD_ROWS - 1;
export const WOOD_ENDS = 4;

const SIZE = 2048;
const ROW = SIZE / WOOD_ROWS;

function random(seed: number) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function drawStrip(ctx: CanvasRenderingContext2D, row: number, rnd: () => number) {
  const top = row * ROW;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, top, SIZE, ROW);
  ctx.clip();
  ctx.fillStyle = '#fbf5ea';
  ctx.fillRect(0, top, SIZE, ROW);

  // Breite, weiche Farbzonen
  for (let i = 0; i < 7; i++) {
    const y = top + rnd() * ROW;
    const h = 14 + rnd() * 50;
    const band = ctx.createLinearGradient(0, y - h, 0, y + h);
    band.addColorStop(0, 'rgba(216,178,130,0)');
    band.addColorStop(0.5, `rgba(216,178,130,${0.06 + rnd() * 0.12})`);
    band.addColorStop(1, 'rgba(216,178,130,0)');
    ctx.fillStyle = band;
    ctx.fillRect(0, y - h, SIZE, h * 2);
  }

  // Jahresringe: gemeinsame Wellenform, an ein bis zwei Stellen als "Kathedrale" aufgewölbt
  const phase = rnd() * Math.PI * 2;
  const wave = 3 + rnd() * 6;
  const cathedral = { x: SIZE * (0.15 + rnd() * 0.7), y: top + ROW * (0.1 + rnd() * 0.3), w: SIZE * (0.16 + rnd() * 0.16) };
  let y = top - 40;
  while (y < top + ROW + 40) {
    const dark = rnd();
    ctx.strokeStyle = `rgba(${158 + dark * 30},${108 + dark * 26},${64 + dark * 20},${0.08 + rnd() * 0.22})`;
    ctx.lineWidth = 0.8 + rnd() * 2.4;
    ctx.beginPath();
    const jitter = rnd() * 10;
    for (let x = 0; x <= SIZE; x += 32) {
      const d = (x - cathedral.x) / cathedral.w;
      const bulge = Math.exp(-d * d) * (y - cathedral.y) * 0.55 * (Math.abs(y - cathedral.y) < ROW * 0.4 ? 1 : 0.35);
      const py = y + bulge + Math.sin(x * 0.0028 + phase) * wave + Math.sin(x * 0.011 + jitter) * 0.9;
      if (x === 0) ctx.moveTo(x, py);
      else ctx.lineTo(x, py);
    }
    ctx.stroke();
    y += 5 + rnd() * 11;
  }

  // Feine Fasern
  for (let i = 0; i < 1500; i++) {
    const light = rnd() > 0.55;
    ctx.fillStyle = light ? `rgba(255,252,244,${rnd() * 0.3})` : `rgba(150,96,48,${rnd() * 0.1})`;
    ctx.fillRect(rnd() * SIZE, top + rnd() * ROW, 40 + rnd() * 260, 0.7 + rnd() * 0.8);
  }

  // Gelegentlich ein kleiner Ast
  if (row % 3 === 1) {
    const kx = SIZE * (0.2 + rnd() * 0.6);
    const ky = top + ROW * (0.08 + rnd() * 0.2);
    for (let r = 13; r > 0; r -= 2) {
      ctx.fillStyle = `rgba(132,76,34,${0.1 + (13 - r) * 0.012})`;
      ctx.beginPath();
      ctx.ellipse(kx, ky, r * 1.9, r * 0.8, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawEnd(ctx: CanvasRenderingContext2D, index: number, rnd: () => number) {
  const w = SIZE / WOOD_ENDS;
  const x = index * w;
  const y = WOOD_STRIPS * ROW;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, ROW);
  ctx.clip();
  ctx.fillStyle = '#efdfc6';
  ctx.fillRect(x, y, w, ROW);
  const cx = x + w * (0.1 + rnd() * 0.8);
  const cy = y + ROW * (1.6 + rnd() * 1.2);
  for (let r = 40; r < 1100; r += 13 + rnd() * 16) {
    ctx.strokeStyle = `rgba(146,86,40,${0.18 + rnd() * 0.26})`;
    ctx.lineWidth = 2 + rnd() * 5;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = `rgba(120,72,34,${rnd() * 0.16})`;
    ctx.fillRect(x + rnd() * w, y + rnd() * ROW, 2, 2);
  }
  ctx.restore();
}

let cached: Texture | null = null;

export function getWoodTexture(): Texture {
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext('2d')!;
  const rnd = random(20260);
  for (let row = 0; row < WOOD_STRIPS; row++) drawStrip(ctx, row, rnd);
  for (let i = 0; i < WOOD_ENDS; i++) drawEnd(ctx, i, rnd);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = ClampToEdgeWrapping;
  texture.wrapT = ClampToEdgeWrapping;
  texture.flipY = false;
  texture.anisotropy = 8;
  cached = texture;
  return texture;
}

/** Stabiler Hash einer Stein-ID im Bereich 0–1, pro Kanal unabhängig. */
export function idNoise(id: string, channel: number): number {
  let h = 2166136261 ^ (channel * 374761393);
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
