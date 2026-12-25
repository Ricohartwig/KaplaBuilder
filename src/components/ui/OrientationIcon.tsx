import type { PlankOrientation } from '@/lib/kaplaConstants';

const FACES: Record<PlankOrientation, { top: string; left: string; right: string }> = {
  flat: { top: '4,17 26,6 36,11 14,22', left: '4,17 14,22 14,26 4,21', right: '14,22 36,11 36,15 14,26' },
  edge: { top: '6,14 29,3 33,5 10,16', left: '6,14 10,16 10,27 6,25', right: '10,16 33,5 33,16 10,27' },
  upright: { top: '14,4 18,2 28,7 24,9', left: '14,4 24,9 24,30 14,25', right: '24,9 28,7 28,28 24,30' },
};

/** Kleine isometrische Zeichnung des Steins in seiner Ausrichtung. */
export function OrientationIcon({ orientation, width = 40 }: { orientation: PlankOrientation; width?: number }) {
  const f = FACES[orientation];
  return (
    <svg width={width} viewBox="0 0 40 32" aria-hidden stroke="currentColor" strokeWidth={1.1} strokeLinejoin="round">
      <polygon points={f.top} fill="#f3dcb4" />
      <polygon points={f.left} fill="#c99a63" />
      <polygon points={f.right} fill="#e0b981" />
    </svg>
  );
}
