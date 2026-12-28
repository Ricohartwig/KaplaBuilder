import { formatNumber, t } from '@/lib/i18n';
import { cachedBox } from './geometry';
import { ORIENTATIONS, UNIT_MM, type KaplaPlank, type PlankPose } from './kaplaConstants';
import { colorLabel } from './stock';
import { groundAxes } from './viewAxes';

/** Lage in Worten: „Flach, 90 Grad gedreht“ */
export function describePose({ orientation, rotationY, tilt }: Pick<PlankPose, 'orientation' | 'rotationY' | 'tilt'>): string {
  const parts = [t(ORIENTATIONS.find((o) => o.id === orientation)?.label ?? '')];
  const turn = Math.round((((rotationY % 180) + 180) % 180) * 10) / 10;
  if (turn !== 0 && turn !== 180) parts.push(t('{n} Grad gedreht', { n: formatNumber(turn) }));
  if (tilt[0] !== 0 || tilt[1] !== 0) parts.push(t('{n} Grad gekippt', { n: formatNumber(Math.max(Math.abs(tilt[0]), Math.abs(tilt[1]))) }));
  return parts.join(', ');
}

/** Ort vom Betrachter aus: „3 rechts, 2 vorn“. Passt immer zu den Pfeiltasten. */
export function describePlace([x, , z]: readonly [number, number, number]): string {
  const { forward, right } = groundAxes();
  const across = x * right[0] + z * right[1];
  const depth = x * forward[0] + z * forward[1];
  const parts: string[] = [];
  if (Math.abs(across) >= 0.05) parts.push(t(across > 0 ? '{n} rechts' : '{n} links', { n: formatNumber(Math.abs(across)) }));
  if (Math.abs(depth) >= 0.05) parts.push(t(depth > 0 ? '{n} hinten' : '{n} vorn', { n: formatNumber(Math.abs(depth)) }));
  return parts.length > 0 ? parts.join(', ') : t('in der Mitte');
}

export function describeHeight(plank: PlankPose): string {
  const bottom = cachedBox(plank).min[1];
  return bottom < 0.05 ? t('auf dem Boden') : t('{n} Zentimeter hoch', { n: formatNumber((bottom * UNIT_MM) / 10) });
}

export function describePlank(plank: KaplaPlank): string {
  return `${describePose(plank)}, ${colorLabel(plank.color)}, ${t('Ebene {n}', { n: plank.layer })}, ${describePlace(plank.position)}`;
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
