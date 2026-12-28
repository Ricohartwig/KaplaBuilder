import { boxFromPose, cosDeg, sinDeg } from './geometry';
import { NATURAL_COLOR, PLANK_COLORS, type KaplaPlank, type PlankOrientation, type Tilt, type Vec3 } from './kaplaConstants';
import { withLayers } from './layers';
import { cleanCoord } from './snapping';
import { planSteps } from './stepPlanner';

export const DARK = PLANK_COLORS[1]!.value;
export const RED = PLANK_COLORS[2]!.value;
export const BLUE = PLANK_COLORS[3]!.value;
export const GREEN = PLANK_COLORS[4]!.value;
export const YELLOW = PLANK_COLORS[5]!.value;

/** Sammelt Steine und vergibt stabile IDs, Schritte und Ebenen. */
export class Yard {
  readonly planks: KaplaPlank[] = [];
  private readonly sections: { from: number; atOnce: boolean }[] = [{ from: 0, atOnce: false }];

  /** Was danach kommt, wird erst nach allem Bisherigen gebaut. Mit `atOnce` in einem einzigen Schritt, etwa samt Gegengewicht. */
  section(atOnce = false) {
    this.sections.push({ from: this.planks.length, atOnce });
  }

  add(
    x: number,
    y: number,
    z: number,
    orientation: PlankOrientation = 'flat',
    rotationY = 0,
    tilt: Tilt = [0, 0],
    color = NATURAL_COLOR,
  ) {
    const position: Vec3 = [cleanCoord(x), cleanCoord(y), cleanCoord(z)];
    this.planks.push({
      id: `v${this.planks.length}`,
      position,
      rotationY: cleanCoord(rotationY),
      tilt: [cleanCoord(tilt[0]), cleanCoord(tilt[1])],
      orientation,
      color,
      step: 1,
      layer: 1,
    });
    return this;
  }

  /** Wie `add`, aber `floor` ist die Höhe, auf der der tiefste Punkt des geneigten Steins aufliegt. */
  lean(x: number, floor: number, z: number, orientation: PlankOrientation, rotationY: number, tilt: Tilt, color = NATURAL_COLOR) {
    const { min } = boxFromPose({ position: [0, 0, 0], rotationY, tilt, orientation });
    return this.add(x, floor - min[1], z, orientation, rotationY, tilt, color);
  }

  done(): KaplaPlank[] {
    const layered = withLayers(this.planks);
    let before = 0;
    return this.sections.flatMap(({ from, atOnce }, i) => {
      const part = layered.slice(from, this.sections[i + 1]?.from);
      const planned = new Map(atOnce ? [] : planSteps(part, 8).map((p) => [p.id, p.step]));
      const offset = before;
      return part.map((p) => {
        const step = offset + (planned.get(p.id) ?? 1);
        before = Math.max(before, step);
        return p.step === step ? p : { ...p, step };
      });
    });
  }
}

export function crossTower(b: Yard, layers: number, cx: number, cz: number, orientation: 'flat' | 'edge' = 'flat', y0 = 0, color = NATURAL_COLOR) {
  const h = orientation === 'flat' ? 1 : 3;
  const d = orientation === 'flat' ? 6 : 7;
  for (let l = 0; l < layers; l++) {
    for (const s of [-d, d]) {
      if (l % 2) b.add(cx, y0 + (l + 0.5) * h, cz + s, orientation, 90, [0, 0], color);
      else b.add(cx + s, y0 + (l + 0.5) * h, cz, orientation, 0, [0, 0], color);
    }
  }
  return y0 + layers * h;
}

export function roof(b: Yard, angle: number, cx: number, y: number, z: number, color = NATURAL_COLOR) {
  const s = sinDeg(angle);
  const c = cosDeg(angle);
  const reach = 7.5 * c + 0.5 * s;
  const height = y + 7.5 * s + 0.5 * c;
  b.add(cx - reach, height, z, 'flat', 90, [-angle, 0], color);
  b.add(cx + reach, height, z, 'flat', 90, [angle, 0], color);
}

