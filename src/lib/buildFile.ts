import { sanitizePlanks } from './persistence';
import type { KaplaPlank } from './kaplaConstants';

export const BUILD_FORMAT = 'kaplastudio';
export const BUILD_VERSION = 1;
/** Große Türme bleiben weit darunter. Darüber ist die Datei kein Bauwerk mehr. */
const MAX_BYTES = 20_000_000;

export interface BuildFile {
  name: string;
  planks: KaplaPlank[];
}

export type BuildRead = { ok: true; build: BuildFile } | { ok: false; error: string };

function cleanName(value: unknown): string {
  if (typeof value !== 'string') return 'Mein Bauwerk';
  const name = value.trim().slice(0, 60);
  return name || 'Mein Bauwerk';
}

/** Schreibt Name und Steine als Datei, die ein anderes Gerät wieder öffnen kann. */
export function serializeBuild(name: string, planks: readonly KaplaPlank[]): string {
  return `${JSON.stringify({ format: BUILD_FORMAT, version: BUILD_VERSION, name: cleanName(name), planks }, null, 2)}\n`;
}

export function buildFileName(name: string): string {
  const base = cleanName(name)
    .replace(/[^\p{L}\p{N} _-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  return `${base || 'Bauwerk'}.json`;
}

/** Liest eine Bauwerksdatei. Kaputte Steine fallen weg, eine Datei ohne Steine wird abgelehnt. */
export function parseBuildFile(text: string): BuildRead {
  if (text.length > MAX_BYTES) return { ok: false, error: 'Die Datei ist zu groß für ein Bauwerk.' };
  let data: unknown;
  try {
    data = JSON.parse(text) as unknown;
  } catch {
    return { ok: false, error: 'Die Datei lässt sich nicht lesen.' };
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    return { ok: false, error: 'Das ist kein Bauwerk von KaplaStudio.' };
  }
  const record = data as Record<string, unknown>;
  if (record.format !== undefined && record.format !== BUILD_FORMAT) {
    return { ok: false, error: 'Das ist kein Bauwerk von KaplaStudio.' };
  }
  const planks = sanitizePlanks(record.planks);
  if (planks.length === 0) return { ok: false, error: 'In der Datei sind keine Steine.' };
  return { ok: true, build: { name: cleanName(record.name), planks } };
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
