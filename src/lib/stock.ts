import { t } from '@/lib/i18n';
import { PLANK_COLORS, type KaplaPlank } from './kaplaConstants';

export type Stock = Readonly<Record<string, number>>;

const labels = new Map(PLANK_COLORS.map((c) => [c.value, c.label]));

/** Wie viele Steine gerade in jeder Farbe im Bauwerk liegen. */
export function countByColor(planks: readonly Pick<KaplaPlank, 'color'>[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const p of planks) counts.set(p.color, (counts.get(p.color) ?? 0) + 1);
  return counts;
}

/** Farben, von denen mehr gebraucht werden als da sind. Ohne Eintrag gilt der Vorrat als unbegrenzt. */
export function missingStones(planks: readonly Pick<KaplaPlank, 'color'>[], stock: Stock): { color: string; missing: number }[] {
  const needed = countByColor(planks);
  return [...needed].flatMap(([color, n]) => {
    const have = stock[color];
    return have !== undefined && have < n ? [{ color, missing: n - have }] : [];
  });
}

/** Noch freie Steine dieser Farbe. null heißt: kein Vorrat eingetragen. */
export function remainingOf(planks: readonly Pick<KaplaPlank, 'color'>[], stock: Stock, color: string): number | null {
  const have = stock[color];
  if (have === undefined) return null;
  return have - (countByColor(planks).get(color) ?? 0);
}

export function colorLabel(color: string): string {
  return t(labels.get(color) ?? color);
}

const ADJECTIVE: Record<string, string> = {
  Natur: 'Steine in Natur',
  'Natur-Dunkel': 'dunklen Natursteine',
  Rot: 'roten Steine',
  Blau: 'blauen Steine',
  Grün: 'grünen Steine',
  Gelb: 'gelben Steine',
};

export function stonesOf(color: string): string {
  const known = ADJECTIVE[labels.get(color) ?? ''];
  return known ? t(known) : t('Steine in {farbe}', { farbe: color });
}

export function exhaustedText(color: string): string {
  return t('Die {steine} sind aufgebraucht.', { steine: stonesOf(color) });
}

/**
 * Prüft, ob der Wechsel von `before` nach `after` mehr Steine einer Farbe verbraucht,
 * als der Vorrat hergibt. Schon vorhandene Überschüsse blockieren nur, wenn sie wachsen.
 */
export function stockNotice(
  before: readonly Pick<KaplaPlank, 'color'>[],
  after: readonly Pick<KaplaPlank, 'color'>[],
  stock: Stock,
): string | null {
  const was = countByColor(before);
  const now = countByColor(after);
  const lines: string[] = [];
  for (const [color, n] of now) {
    const have = stock[color];
    if (have === undefined || n <= have || n <= (was.get(color) ?? 0)) continue;
    const left = have - (was.get(color) ?? 0);
    if (left <= 0) lines.push(exhaustedText(color));
    else lines.push(t(left === 1 ? 'Für diesen Zug reichen die {steine} nicht. Es bleibt noch {n}.' : 'Für diesen Zug reichen die {steine} nicht. Es bleiben noch {n}.', { steine: stonesOf(color), n: left }));
  }
  return lines.length > 0 ? lines.join(' ') : null;
}

/** Leeres Feld löscht den Eintrag, sonst gilt eine ganze Zahl ab null. */
export function readStockInput(raw: string): number | undefined {
  if (raw.trim() === '') return undefined;
  const n = Number(raw);
  if (!Number.isFinite(n)) return undefined;
  return Math.max(0, Math.round(n));
}

export function withStock(stock: Stock, color: string, value: number | undefined): Record<string, number> {
  const next = { ...stock };
  if (value === undefined) delete next[color];
  else next[color] = value;
  return next;
}

/** Nimmt nur bekannte Farben und ganze Zahlen ab null. */
export function sanitizeStock(value: unknown): Record<string, number> {
  if (!value || typeof value !== 'object') return {};
  const known = new Set(PLANK_COLORS.map((c) => c.value));
  const stock: Record<string, number> = {};
  for (const [color, n] of Object.entries(value as Record<string, unknown>)) {
    if (!known.has(color) || typeof n !== 'number' || !Number.isFinite(n)) continue;
    stock[color] = Math.max(0, Math.round(n));
  }
  return stock;
}
