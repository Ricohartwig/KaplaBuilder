import type { KaplaPlank, Vec3 } from './kaplaConstants';

/** Alle Steine sind gleich schwer. Der Schwerpunkt ist deshalb der Mittelwert ihrer Mittelpunkte. */
export function centerOfMass(planks: readonly KaplaPlank[]): Vec3 | null {
  if (planks.length === 0) return null;
  let x = 0;
  let y = 0;
  let z = 0;
  for (const plank of planks) {
    x += plank.position[0];
    y += plank.position[1];
    z += plank.position[2];
  }
  const n = planks.length;
  return [x / n, y / n, z / n];
}
