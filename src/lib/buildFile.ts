import { t } from '@/lib/i18n';
import { sanitizePlanks } from './persistence';
import { cleanName } from './projects';
import type { KaplaPlank } from './kaplaConstants';
import { isOvercrowded, withoutStepGaps } from './stepPlanner';

export const BUILD_FORMAT = 'kaplastudio';
export const BUILD_VERSION = 1;
/** Große Türme bleiben weit darunter. Darüber ist die Datei kein Bauwerk mehr. */
const MAX_BYTES = 20_000_000;
const MAX_PLANKS = 20_000;
/** Der Bauplan zeichnet für jede Farbe eigene Symbole. */
const MAX_COLORS = 200;

export interface BuildFile {
  name: string;
  planks: KaplaPlank[];
}

export type BuildRead = { ok: true; build: BuildFile } | { ok: false; error: string };

/** Schreibt Name und Steine als Datei, die ein anderes Gerät wieder öffnen kann. */
export function serializeBuild(name: string, planks: readonly KaplaPlank[]): string {
  return `${JSON.stringify({ format: BUILD_FORMAT, version: BUILD_VERSION, name: cleanName(name), planks }, null, 2)}\n`;
}

export function buildFileName(name: string): string {
  const base = cleanName(name)
    .replace(/[^\p{L}\p{N} _-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  return `${base || t('Bauwerk')}.json`;
}

/** Was an Steinen von außen nicht geht, weil die App daran hängen bliebe */
export function buildError(planks: readonly KaplaPlank[], share = 1, most = MAX_PLANKS): string | null {
  if (planks.length > most) return t('Das Bauwerk hat zu viele Steine.');
  if (new Set(planks.map((p) => p.color)).size > MAX_COLORS) return t('Das Bauwerk hat zu viele verschiedene Farben.');
  if (isOvercrowded(planks, share)) return t('In diesem Bauwerk stecken zu viele Steine ineinander.');
  return null;
}

/** Liest eine Bauwerksdatei. Kaputte Steine fallen weg, eine Datei ohne Steine wird abgelehnt. */
export function parseBuildFile(text: string): BuildRead {
  if (text.length > MAX_BYTES) return { ok: false, error: t('Die Datei ist zu groß für ein Bauwerk.') };
  let data: unknown;
  try {
    data = JSON.parse(text) as unknown;
  } catch {
    return { ok: false, error: t('Die Datei lässt sich nicht lesen.') };
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    return { ok: false, error: t('Das ist kein Bauwerk von KaplaStudio.') };
  }
  const record = data as Record<string, unknown>;
  if (record.format !== undefined && record.format !== BUILD_FORMAT) {
    return { ok: false, error: t('Das ist kein Bauwerk von KaplaStudio.') };
  }
  const planks = sanitizePlanks(record.planks);
  if (planks.length === 0) return { ok: false, error: t('In der Datei sind keine Steine.') };
  const error = buildError(planks);
  if (error) return { ok: false, error };
  return { ok: true, build: { name: cleanName(record.name), planks: withoutStepGaps(planks) } };
}

export function downloadBuild(name: string, planks: readonly KaplaPlank[]): void {
  const blob = new Blob([serializeBuild(name, planks)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = buildFileName(name);
  link.click();
  URL.revokeObjectURL(url);
}
