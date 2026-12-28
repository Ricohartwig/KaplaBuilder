import { CONTACT_EPS, cachedBox } from './geometry';
import type { KaplaPlank } from './kaplaConstants';

/** Vergibt `layer` nach der Höhe der Unterkante (1 = Boden). Unveränderte Steine behalten ihre Identität. */
export function withLayers(planks: KaplaPlank[]): KaplaPlank[] {
  const bottoms = planks.map((p) => cachedBox(p).min[1]).sort((a, b) => a - b);
  const levels: number[] = [];
  for (const y of bottoms) {
    if (levels.length === 0 || y - levels[levels.length - 1]! > CONTACT_EPS) levels.push(y);
  }
  return planks.map((p) => {
    const y = cachedBox(p).min[1];
    let lo = 0;
    let hi = levels.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (levels[mid]! <= y + CONTACT_EPS) lo = mid;
      else hi = mid - 1;
    }
    return p.layer === lo + 1 ? p : { ...p, layer: lo + 1 };
  });
}
