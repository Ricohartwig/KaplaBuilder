import { cachedBox } from './geometry';
import { ORIENTATIONS, UNIT_MM, type KaplaPlank, type PlankPose } from './kaplaConstants';
import { colorLabel } from './stock';
import { groundAxes } from './viewAxes';

const number = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 1 });

export const stones = (count: number): string => (count === 1 ? '1 Stein' : `${number.format(count)} Steine`);

/** Lage in Worten: „Flach, 90 Grad gedreht“ */
export function describePose({ orientation, rotationY, tilt }: Pick<PlankPose, 'orientation' | 'rotationY' | 'tilt'>): string {
  const parts = [ORIENTATIONS.find((o) => o.id === orientation)?.label ?? ''];
  const turn = Math.round((((rotationY % 180) + 180) % 180) * 10) / 10;
  if (turn !== 0 && turn !== 180) parts.push(`${number.format(turn)} Grad gedreht`);
  if (tilt[0] !== 0 || tilt[1] !== 0) parts.push(`${number.format(Math.max(Math.abs(tilt[0]), Math.abs(tilt[1])))} Grad gekippt`);
  return parts.join(', ');
}

/** Ort vom Betrachter aus: „3 rechts, 2 vorn“. Passt immer zu den Pfeiltasten. */
export function describePlace([x, , z]: readonly [number, number, number]): string {
  const { forward, right } = groundAxes();
  const across = x * right[0] + z * right[1];
  const depth = x * forward[0] + z * forward[1];
  const parts: string[] = [];
  if (Math.abs(across) >= 0.05) parts.push(`${number.format(Math.abs(across))} ${across > 0 ? 'rechts' : 'links'}`);
  if (Math.abs(depth) >= 0.05) parts.push(`${number.format(Math.abs(depth))} ${depth > 0 ? 'hinten' : 'vorn'}`);
  return parts.length > 0 ? parts.join(', ') : 'in der Mitte';
}

export function describeHeight(plank: PlankPose): string {
  const bottom = cachedBox(plank).min[1];
  return bottom < 0.05 ? 'auf dem Boden' : `${number.format((bottom * UNIT_MM) / 10)} Zentimeter hoch`;
}

export function describePlank(plank: KaplaPlank): string {
  return `${describePose(plank)}, ${colorLabel(plank.color)}, Ebene ${plank.layer}, ${describePlace(plank.position)}`;
}

/** Von unten nach oben, dann von hinten nach vorn: So führen N und Umschalt+N durch das Bauwerk. */
export function readingOrder(planks: readonly KaplaPlank[]): KaplaPlank[] {
  const { forward, right } = groundAxes();
  const key = ({ position: [x, , z] }: KaplaPlank) => [-(x * forward[0] + z * forward[1]), x * right[0] + z * right[1]] as const;
  return [...planks].sort((a, b) => {
    const [da, aa] = key(a);
    const [db, ab] = key(b);
    return a.layer - b.layer || da - db || aa - ab || (a.id < b.id ? -1 : 1);
  });
}
