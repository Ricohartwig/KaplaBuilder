import type { PersistStorage, StorageValue } from 'zustand/middleware';
import type { KaplaPlank, PlankOrientation, Tilt, Vec3 } from './kaplaConstants';
import { NATURAL_COLOR } from './kaplaConstants';

const WRITE_DELAY = 250;

/** Schreibt gebündelt, damit schnelles Bauen nicht bei jedem Stein alles serialisiert. */
export function createDebouncedStorage<S>(): PersistStorage<S> {
  let pending: { name: string; value: StorageValue<S> } | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const flush = () => {
    clearTimeout(timer);
    if (!pending) return;
    const { name, value } = pending;
    pending = null;
    try {
      localStorage.setItem(name, JSON.stringify(value));
    } catch (error) {
      console.warn('KaplaStudio: Speichern im Browser fehlgeschlagen.', error);
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flush();
    });
  }

  return {
    getItem: (name) => {
      try {
        const text = localStorage.getItem(name);
        return text ? (JSON.parse(text) as StorageValue<S>) : null;
      } catch {
        return null;
      }
    },
    setItem: (name, value) => {
      pending = { name, value };
      clearTimeout(timer);
      timer = setTimeout(flush, WRITE_DELAY);
    },
    removeItem: (name) => {
      pending = null;
      localStorage.removeItem(name);
    },
  };
}

/** Weit außerhalb jedes Bauplatzes. Größere Werte aus fremden Dateien würden Schleifen über das Raster sprengen. */
const MAX_COORD = 10_000;

/** Mehr Schritte hat kein Bauwerk. Die Datenbank zieht dieselbe Grenze. */
const MAX_STEP = 100_000;

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function numbers(v: unknown, length: number): number[] | null {
  return Array.isArray(v) && v.length === length && v.every(isNumber) ? (v as number[]) : null;
}

/** Liest Steine aus fremden oder älteren Daten. Unlesbare Einträge entfallen, fehlende Neigung wird 0. */
export function sanitizePlanks(input: unknown): KaplaPlank[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const result: KaplaPlank[] = [];
  for (const entry of input as Record<string, unknown>[]) {
    if (typeof entry !== 'object' || entry === null) continue;
    const position = numbers(entry.position, 3);
    const { id, orientation, rotationY } = entry;
    if (!position?.every((v) => Math.abs(v) <= MAX_COORD) || typeof id !== 'string' || seen.has(id) || !isNumber(rotationY)) continue;
    if (orientation !== 'flat' && orientation !== 'edge' && orientation !== 'upright') continue;
    seen.add(id);
    result.push({
      id,
      position: position as Vec3,
      rotationY,
      tilt: (numbers(entry.tilt, 2) ?? [0, 0]) as Tilt,
      orientation: orientation as PlankOrientation,
      color: typeof entry.color === 'string' && /^#[0-9a-f]{6}$/i.test(entry.color) ? entry.color : NATURAL_COLOR,
      step: isNumber(entry.step) ? Math.min(MAX_STEP, Math.max(1, Math.round(entry.step))) : 1,
      layer: isNumber(entry.layer) ? Math.min(MAX_STEP, Math.max(1, Math.round(entry.layer))) : 1,
    });
  }
  return result;
}
