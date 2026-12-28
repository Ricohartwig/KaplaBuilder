import { BufferAttribute, BufferGeometry, LineBasicMaterial, LineSegments } from 'three';
import type { Strength } from '../forces';
import { boundsOf, cachedBox } from '../geometry';
import type { KaplaPlank } from '../kaplaConstants';
import { HELPER_LAYER } from './GhostVisual';

const COUNT = 70;
const SPEED: Record<Strength, number> = { 1: 26, 2: 52, 3: 95 };
/** Platz um das Bauwerk herum, in dem Streifen fliegen */
const MARGIN = 24;

/** Helle Streifen, die zeigen, woher und wie stark der Wind weht. */
export class WindStreaks extends LineSegments<BufferGeometry, LineBasicMaterial> {
  private readonly spots = Array.from({ length: COUNT }, () => ({ along: Math.random(), side: Math.random(), up: Math.random(), pace: 0.7 + Math.random() * 0.6 }));
  private readonly centre: [number, number];
  private readonly reach: number;
  private readonly height: number;
  private wind: { x: number; z: number; speed: number } | null = null;

  constructor(planks: readonly KaplaPlank[]) {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(COUNT * 6), 3));
    super(geometry, new LineBasicMaterial({ color: '#dfeaf2', transparent: true, opacity: 0.5, depthWrite: false }));
    const bounds = boundsOf(planks.map(cachedBox)) ?? { min: [-10, 0, -10], max: [10, 10, 10] };
    this.centre = [(bounds.min[0] + bounds.max[0]) / 2, (bounds.min[2] + bounds.max[2]) / 2];
    this.reach = Math.hypot(bounds.max[0] - bounds.min[0], bounds.max[2] - bounds.min[2]) / 2 + MARGIN;
    this.height = bounds.max[1] + 10;
    this.frustumCulled = false;
    this.visible = false;
    this.layers.set(HELPER_LAYER);
  }

  blow(strength: Strength | null, x: number, z: number) {
    const length = Math.hypot(x, z) || 1;
    this.wind = strength && { x: x / length, z: z / length, speed: SPEED[strength] };
    this.visible = this.wind !== null;
  }

  move(delta: number) {
    const { wind, reach } = this;
    if (!wind) return;
    const position = this.geometry.getAttribute('position');
    this.spots.forEach((spot, i) => {
      spot.along += (delta * wind.speed * spot.pace) / (2 * reach);
      if (spot.along > 1) {
        spot.along %= 1;
        spot.side = Math.random();
        spot.up = Math.random();
      }
      const side = (spot.side * 2 - 1) * reach;
      const y = 1 + spot.up * this.height;
      for (const end of [0, 1]) {
        const along = (spot.along * 2 - 1) * reach - end * wind.speed * 0.07 * spot.pace;
        position.setXYZ(i * 2 + end, this.centre[0] + wind.x * along - wind.z * side, y, this.centre[1] + wind.z * along + wind.x * side);
      }
    });
    position.needsUpdate = true;
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}
