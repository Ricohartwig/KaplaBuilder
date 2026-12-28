import { PLANK_COLORS, type KaplaPlank } from './kaplaConstants';
import { withLayers } from './layers';

/** Kollisionsfreie Testszene für Leistungsmessungen: Kreuztürme und Drehsäulen auf einem Raster. */
export function createTestScene(count: number): KaplaPlank[] {
  const planks: KaplaPlank[] = [];
  const perSide = Math.max(2, Math.ceil(Math.sqrt(count / 60)));
  const layers = Math.ceil(count / (perSide * perSide * 2));
  for (let gx = 0; gx < perSide && planks.length < count; gx++) {
    for (let gz = 0; gz < perSide && planks.length < count; gz++) {
      const cx = (gx - (perSide - 1) / 2) * 20;
      const cz = (gz - (perSide - 1) / 2) * 20;
      const color = PLANK_COLORS[(gx * 3 + gz) % PLANK_COLORS.length]!.value;
      for (let l = 0; l < layers * 2 && planks.length < count; l++) {
        const base = { tilt: [0, 0] as [number, number], orientation: 'flat' as const, color, step: l + 1, layer: 1 };
        const id = `test-${gx}-${gz}-${l}`;
        if ((gx + gz) % 2 === 0) {
          planks.push({ ...base, id, position: [cx, l + 0.5, cz], rotationY: (l * 5) % 360 });
          continue;
        }
        if (l >= layers) break;
        for (const side of [-6, 6]) {
          if (planks.length >= count) break;
          planks.push({
            ...base,
            id: `${id}${side}`,
            position: l % 2 ? [cx, l + 0.5, cz + side] : [cx + side, l + 0.5, cz],
            rotationY: l % 2 ? 90 : 0,
          });
        }
      }
    }
  }
  return withLayers(planks);
}

