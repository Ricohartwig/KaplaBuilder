import type { KaplaPlank } from '../kaplaConstants';
import { sanitizePlanks } from '../persistence';

/**
 * Gemeinsamer Stand eines Bauwerks. Jeder Stein trägt eine Versionsnummer und wer ihn zuletzt geändert hat.
 * Die höhere Nummer gewinnt, bei Gleichstand der größere Absender. So kommen alle zum selben Ergebnis, egal in
 * welcher Reihenfolge Nachrichten eintreffen, doppelt kommen oder verloren gehen.
 */
export interface Entry {
  id: string;
  /** null: gelöscht */
  plank: KaplaPlank | null;
  version: number;
  by: string;
}

/** So geht ein Eintrag über die Leitung: kurz, denn beim Beitreten sind es Tausende. */
export type PackedEntry = [id: string, version: number, by: string, stone?: [number, number, number, number, number, number, 0 | 1 | 2, string, number]];

const ORIENTATIONS = ['flat', 'edge', 'upright'] as const;
/** Mehr gibt es in keinem Bauwerk. Schützt vor einer Gegenseite, die den Speicher füllen will. */
const MAX_ENTRIES = 40_000;
const MAX_VERSION = 2 ** 50;
/** Größter Sprung auf einmal. Sonst triebe eine einzige Nachricht den Zähler ans Ende, und niemand könnte mehr bauen. */
const MAX_JUMP = 1_000_000;

export function pack({ id, plank, version, by }: Entry): PackedEntry {
  if (!plank) return [id, version, by];
  const { position, rotationY, tilt, orientation, color, step } = plank;
  return [id, version, by, [...position, rotationY, ...tilt, ORIENTATIONS.indexOf(orientation) as 0 | 1 | 2, color, step]];
}

/** Liest fremde Einträge. Alles, was nicht stimmt, fällt weg. */
export function unpack(input: unknown): Entry[] {
  if (!Array.isArray(input)) return [];
  return input.flatMap((raw: unknown): Entry[] => {
    if (!Array.isArray(raw)) return [];
    const [id, version, by, stone] = raw as unknown[];
    if (typeof id !== 'string' || id.length === 0 || id.length > 64 || typeof by !== 'string' || by.length > 24) return [];
    if (!Number.isSafeInteger(version) || (version as number) < 0 || (version as number) > MAX_VERSION) return [];
    if (stone === undefined || stone === null) return [{ id, version: version as number, by, plank: null }];
    if (!Array.isArray(stone)) return [];
    const [x, y, z, rotationY, pitch, roll, orientation, color, step] = stone as unknown[];
    const [plank] = sanitizePlanks([{ id, position: [x, y, z], rotationY, tilt: [pitch, roll], orientation: ORIENTATIONS[orientation as number], color, step, layer: 1 }]);
    return plank ? [{ id, version: version as number, by, plank }] : [];
  });
}

/** Gleich bis auf die Ebene, die jeder für sich berechnet. */
export function samePlank(a: KaplaPlank, b: KaplaPlank): boolean {
  return (
    a === b ||
    (a.rotationY === b.rotationY &&
      a.orientation === b.orientation &&
      a.color === b.color &&
      a.step === b.step &&
      a.tilt[0] === b.tilt[0] &&
      a.tilt[1] === b.tilt[1] &&
      a.position[0] === b.position[0] &&
      a.position[1] === b.position[1] &&
      a.position[2] === b.position[2])
  );
}

const wins = (a: Pick<Entry, 'version' | 'by'>, b: Pick<Entry, 'version' | 'by'>) => a.version > b.version || (a.version === b.version && a.by > b.by);

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Was ein Fenster über das Neuladen hinweg behält: je Stein Version und Prüfsumme, 0 heißt gelöscht. */
export type Memory = [id: string, version: number, by: string, mark: number][];

const markOf = (plank: KaplaPlank) => hash(JSON.stringify(pack({ id: '', plank, version: 0, by: '' })[3])) || 1;

export class SharedBuild {
  private readonly entries = new Map<string, Entry>();
  private clock = 0;
  private mix = 0;

  /** `start` sind Steine, die schon da waren. Sie weichen jedem Stand, den andere kennen. */
  constructor(
    readonly me: string,
    start: readonly KaplaPlank[] = [],
    firstVersion = 1,
    memory: Memory = [],
  ) {
    const planks = new Map(start.map((p) => [p.id, p]));
    for (const plank of start) this.put({ id: plank.id, plank, version: firstVersion, by: me });
    this.clock = firstVersion;
    for (const [id, version, by, mark] of memory) {
      const plank = planks.get(id);
      // Nur wenn der gespeicherte Stein noch derselbe ist, gilt auch seine Version.
      if (mark === 0 ? plank !== undefined : plank === undefined || markOf(plank) !== mark) continue;
      this.put({ id, version, by, plank: plank ?? null });
      this.clock = Math.max(this.clock, version);
    }
  }

  memory(): Memory {
    return this.all().map(({ id, version, by, plank }) => [id, version, by, plank ? markOf(plank) : 0]);
  }

  /** Führt den Fingerabdruck gleich mit, damit er auch bei Tausenden Steinen nichts kostet. */
  private put(entry: Entry) {
    const mark = ({ id, version, by }: Entry) => hash(`${id}|${version}|${by}`);
    const known = this.entries.get(entry.id);
    if (known) this.mix ^= mark(known);
    this.mix ^= mark(entry);
    this.entries.set(entry.id, entry);
  }

  /** Vergleicht mit dem Editor und liefert, was die anderen erfahren müssen. */
  change(planks: readonly KaplaPlank[]): Entry[] {
    const changed: Entry[] = [];
    const present = new Set<string>();
    const version = this.clock + 1;
    for (const plank of planks) {
      present.add(plank.id);
      const known = this.entries.get(plank.id)?.plank;
      if (!known || !samePlank(known, plank)) changed.push({ id: plank.id, plank, version, by: this.me });
    }
    for (const { id, plank } of this.entries.values()) if (plank && !present.has(id)) changed.push({ id, plank: null, version, by: this.me });
    if (changed.length > 0) this.clock = version;
    for (const entry of changed) this.put(entry);
    return changed;
  }

  /** Übernimmt fremde Einträge und liefert die, die hier neu waren. */
  merge(incoming: readonly Entry[]): Entry[] {
    const highest = this.clock + MAX_JUMP;
    const fresh = incoming.filter((entry) => {
      if (entry.version > highest) return false;
      const known = this.entries.get(entry.id);
      if (known ? !wins(entry, known) : this.entries.size >= MAX_ENTRIES) return false;
      this.put(entry);
      return true;
    });
    for (const { version } of fresh) this.clock = Math.max(this.clock, version);
    return fresh;
  }

  get(id: string): Entry | undefined {
    return this.entries.get(id);
  }

  all(): Entry[] {
    return [...this.entries.values()];
  }

  planks(): KaplaPlank[] {
    return this.all().flatMap(({ plank }) => (plank ? [plank] : []));
  }

  /** So viele Einträge entstehen nicht beim Bauen, sondern nur durch jemanden, der stören will. */
  get flooded(): boolean {
    return this.entries.size >= MAX_ENTRIES;
  }

  get size(): number {
    return this.entries.size;
  }

  /** Kurzer Fingerabdruck. Zwei gleiche Stände haben denselben. */
  digest(): string {
    return `${this.entries.size}:${(this.mix >>> 0).toString(36)}`;
  }
}

/** Wendet fremde Änderungen auf eine Steinliste an, auch auf ältere aus dem Rückgängig-Verlauf. */
export function applyEntries(planks: readonly KaplaPlank[], entries: readonly Entry[]): KaplaPlank[] {
  const byId = new Map(entries.map((e) => [e.id, e.plank]));
  const result = planks.flatMap((p) => {
    if (!byId.has(p.id)) return [p];
    const next = byId.get(p.id);
    byId.delete(p.id);
    return next ? [next] : [];
  });
  for (const plank of byId.values()) if (plank) result.push(plank);
  return result;
}
