/** Reales Verhältnis 1 : 3 : 15. Eine Unit entspricht der Steindicke von 7,8 mm. */
export const UNIT_MM = 7.8;
export const UNIT_CM = UNIT_MM / 10;

export const PLANK_THICKNESS = 1;
export const PLANK_WIDTH = 3;
export const PLANK_LENGTH = 15;

export type Vec3 = [number, number, number];
export type PlankOrientation = 'flat' | 'edge' | 'upright';

/**
 * Neigung in Grad: [Nicken um die lokale X-Achse, Rollen um die lokale Z-Achse].
 * Gesamtdrehung: R = Ry(rotationY) · Rx(tilt[0]) · Rz(tilt[1]) (Euler-Reihenfolge YXZ).
 * Damit ist jede Lage im Raum darstellbar, auch das Ergebnis einer Physik-Simulation.
 */
export type Tilt = [number, number];

export interface PlankPose {
  /** Mittelpunkt in World-Units */
  position: Vec3;
  /** Grad um Y */
  rotationY: number;
  tilt: Tilt;
  orientation: PlankOrientation;
}

export interface KaplaPlank extends PlankPose {
  id: string;
  color: string;
  step: number;
  layer: number;
}

/** Abmessungen [x, y, z] im ungedrehten Zustand. */
export const ORIENTATION_SIZE: Record<PlankOrientation, Vec3> = {
  flat: [PLANK_WIDTH, PLANK_THICKNESS, PLANK_LENGTH],
  edge: [PLANK_THICKNESS, PLANK_WIDTH, PLANK_LENGTH],
  upright: [PLANK_WIDTH, PLANK_LENGTH, PLANK_THICKNESS],
};

export const ORIENTATIONS: { id: PlankOrientation; label: string; key: string }[] = [
  { id: 'flat', label: 'Flach', key: '1' },
  { id: 'edge', label: 'Hochkant', key: '2' },
  { id: 'upright', label: 'Stehend', key: '3' },
];

export const NATURAL_COLOR = '#E3C396';

export const PLANK_COLORS: { value: string; label: string }[] = [
  { value: NATURAL_COLOR, label: 'Natur' },
  { value: '#A9754A', label: 'Natur-Dunkel' },
  { value: '#C8453B', label: 'Rot' },
  { value: '#3B74B4', label: 'Blau' },
  { value: '#4F9558', label: 'Grün' },
  { value: '#EDB93B', label: 'Gelb' },
];

export const BOX_SIZES = [1000, 200, 100] as const;

/** Kleinste Kombination handelsüblicher Boxen, die für `count` Steine reicht. */
export function boxesNeeded(count: number): { size: number; count: number }[] {
  const smallest = BOX_SIZES[BOX_SIZES.length - 1]!;
  let rest = Math.ceil(count / smallest) * smallest;
  const result: { size: number; count: number }[] = [];
  for (const size of BOX_SIZES) {
    const n = Math.floor(rest / size);
    if (n > 0) result.push({ size, count: n });
    rest -= n * size;
  }
  return result;
}

const cmFormat = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export function formatCm(units: number): string {
  return cmFormat.format(units * UNIT_CM);
}
