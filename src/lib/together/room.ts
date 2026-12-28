import type { KaplaPlank, PlankPose } from '../kaplaConstants';
import { cleanName } from '../projects';
import { sha256 } from './sha256';
import { pack, SharedBuild, unpack, type Entry, type Memory, type PackedEntry } from './shared';
import { createCode, type Wire } from './wire';

/** Stein in der Hand eines Mitbauers */
export interface Hand {
  poses: PlankPose[];
  color: string;
}

export type Walk = [x: number, y: number, z: number, yaw: number];

export interface Peer {
  id: string;
  name: string;
  /** Platz in der Farbliste */
  color: number;
  /** Steine, die er gerade trägt. Sie sind so lange gesperrt. */
  holding: string[];
  hand: Hand | null;
  /** Läuft gerade durch die Welt: x, y, z und Blickrichtung */
  walk: Walk | null;
  /** Schaut sich die Einladung erst an */
  lobby: boolean;
}

/** Kennung samt Geheimnis. Nur wer es kennt, darf diesen Platz räumen. */
export type Seat = [id: string, key: string];

type PackedTitle = [name: string, version: number, by: string];

type Message =
  | { t: 'hello'; from: string; name: string; lobby: boolean; was?: Seat }
  | { t: 'here'; from: string; name: string; lobby: boolean; digest: string; stones: number; holding: string[]; since: number; title: PackedTitle; seal: string }
  | { t: 'bye'; from: string; key: string }
  | { t: 'ops'; from: string; list: PackedEntry[] }
  | { t: 'ask'; from: string; to: string }
  | { t: 'state'; from: string; to: string; part: number; parts: number; list: PackedEntry[]; title: PackedTitle }
  | { t: 'title'; from: string; title: PackedTitle }
  | { t: 'hand'; from: string; hand: [number[], string] | null; holding: string[]; walk: Walk | null };

export interface RoomEvents {
  /** Neue Änderungen der anderen */
  changed(entries: Entry[]): void;
  titled(name: string): void;
  peers(peers: Peer[]): void;
  /** Der erste vollständige Stand ist da, oder es ist noch niemand sonst hier. */
  ready(alone: boolean): void;
  full(): void;
  /** Jemand flutet den Raum mit Daten. */
  flooded(): void;
}

export const MAX_PEOPLE = 4;
/** Farben der Mitbauer, gut zu unterscheiden auf Holz, hell und dunkel */
export const PEER_COLORS = ['#2f9be0', '#e0559b', '#3fae5a', '#8c5fe0'] as const;

const BEAT = 4000;
/** Fenster im Hintergrund melden sich nur etwa einmal in der Minute. */
const SILENT = 75_000;
/** Danach gilt niemand mehr als „hat etwas in der Hand“. */
const HANDS_FREE = 10_000;
/** Größe eines Pakets. Bleibt weit unter der Grenze des Dienstes. */
const PART = 250;
const ASK_AGAIN = 3500;
const JOIN_WAIT = 5000;
const HAND_PAUSE = 110;
/** So oft antwortet ein Fenster höchstens auf neue Gäste. Der nächste Takt meldet sich ohnehin. */
const GREETING = 250;
/** Mindestabstand zwischen zwei ganzen Ständen, egal wer fragt */
const ANSWER = 700;
/** Mehr Teile hat auch das größte Bauwerk nicht. */
const MAX_PARTS = 200;
/** Wer nur die Einladung ansieht, darf die Liste nicht füllen. */
const MAX_VISITORS = 8;
/** So viele Nachrichten je Sekunde liest ein Fenster. Der Rest fällt weg und gleicht sich später ab. */
const MAX_PER_SECOND = 400;
const MAX_ENTRIES_PER_SECOND = 25_000;

const cleanPerson = (value: unknown) => (typeof value === 'string' && value.replace(/\s+/g, ' ').trim().slice(0, 20)) || 'Gast';
const cleanIds = (value: unknown): string[] => (Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string' && v.length <= 64).slice(0, 500) : []);

/**
 * Ein gemeinsamer Bauplatz. Es gibt keinen Server, der den Stand kennt: Jeder hält ihn ganz und gleicht ihn mit
 * den anderen ab. Alle paar Sekunden vergleichen sie Fingerabdrücke, dadurch schaden verlorene Nachrichten nicht.
 */
export class Room {
  readonly build: SharedBuild;
  private title: { name: string; version: number; by: string };
  private readonly people = new Map<string, Peer & { seen: number; digest: string; stones: number; since: number; seal: string }>();
  private readonly timers: ReturnType<typeof setInterval>[] = [];
  private readonly since = Date.now() + Math.random();
  private parts: { from: string; got: Set<number>; parts: number; known: Map<string, Entry> } | null = null;
  private readonly answered = new Map<string, number>();
  private lastAnswer = 0;
  private lastGreeting = 0;
  private second = { at: 0, count: 0, entries: 0 };
  private telling: ReturnType<typeof setTimeout> | undefined;
  private asked: { to: string; at: number } | null = null;
  private ready = false;
  /** Nur in den ersten Sekunden. Sonst könnte jemand, der sein Alter fälscht, alle anderen hinausdrängen. */
  private mayBeFull: boolean;
  private greeted = false;
  private closed = false;
  private holding: string[] = [];
  private lastHand: { at: number; text: string; message: Message | null } = { at: 0, text: '', message: null };
  private pendingHand: ReturnType<typeof setTimeout> | undefined;
  private lastChange = 0;

  constructor(
    private readonly wire: Wire,
    readonly me: string,
    public name: string,
    private readonly events: RoomEvents,
    options: { planks?: readonly KaplaPlank[]; title?: string; lobby?: boolean; host?: boolean; was?: Seat; memory?: Memory } = {},
  ) {
    const { planks = [], title = '', lobby = false, host = false } = options;
    this.lobby = lobby;
    this.was = options.was;
    // Wer den Raum eröffnet, bestimmt den ersten Stand. Wer zurückkommt, richtet sich nach den anderen.
    this.build = new SharedBuild(me, planks, host ? 1 : 0, options.memory);
    this.title = { name: title, version: host ? 1 : title ? 0 : -1, by: me };
    wire.listen((data) => this.receive(data));
    wire.connected(() => this.greet());
    this.mayBeFull = !host;
    this.timers.push(setInterval(() => this.beat(), BEAT));
    this.timers.push(setTimeout(() => this.settle(), JOIN_WAIT) as ReturnType<typeof setInterval>);
  }

  private readonly lobby: boolean;
  /** Kennung vor dem Neuladen. Der Abschied kommt dabei oft nicht mehr an. */
  private readonly was: Seat | undefined;
  /** Alle kennen nur den Abdruck. Das Geheimnis selbst geht erst mit dem Abschied hinaus. */
  private readonly key = createCode();

  get peers(): Peer[] {
    return [...this.people.values()].sort((a, b) => a.since - b.since);
  }

  private send(message: Message) {
    if (!this.closed) this.wire.send(message);
  }

  /** Auch nach jeder Unterbrechung: Die Antworten zeigen, ob hier etwas fehlt. */
  private greet() {
    if (!this.greeted) {
      // Erst ab der ersten Verbindung zählen, sie kann lange dauern.
      this.greeted = true;
      this.timers.push(setTimeout(() => (this.mayBeFull = false), 2 * JOIN_WAIT) as ReturnType<typeof setInterval>);
    }
    this.send({ t: 'hello', from: this.me, name: this.name, lobby: this.lobby, ...(this.was && { was: this.was }) });
    this.here();
  }

  private here() {
    const { me, name, lobby, holding, since } = this;
    this.send({ t: 'here', from: me, name, lobby, digest: this.build.digest(), stones: this.build.size, holding, since, title: this.packedTitle(), seal: sha256(this.key) });
  }

  private beat() {
    this.here();
    // Ging die letzte Meldung verloren, bliebe sonst ein Stein in der Luft hängen.
    if (this.lastHand.message && this.people.size > 0) this.send(this.lastHand.message);
    const now = Date.now();
    let gone = false;
    for (const [id, peer] of this.people) {
      if (now - peer.seen > HANDS_FREE && (peer.hand || peer.walk || peer.holding.length > 0)) {
        Object.assign(peer, { hand: null, walk: null, holding: [] });
        gone = true;
      }
      if (now - peer.seen <= SILENT) continue;
      this.people.delete(id);
      gone = true;
    }
    if (gone) this.tellPeers();
  }

  /** Kurz sammeln: Drei Mitbauer melden zusammen fast dreißigmal in der Sekunde, wo ihr Stein ist. */
  private tellPeers() {
    this.telling ??= setTimeout(() => {
      this.telling = undefined;
      this.tellNow();
    }, 40);
  }

  private tellNow() {
    // Farben nach Ankunft, damit jeder jeden in derselben Farbe sieht.
    const order = [...this.people.values()].filter((p) => !p.lobby).sort((a, b) => a.since - b.since);
    const mine = this.since;
    const before = order.filter((p) => p.since < mine).length;
    order.forEach((p, i) => (p.color = (i < before ? i : i + 1) % PEER_COLORS.length));
    this.events.peers(this.peers.map(({ id, name, color, holding, hand, walk, lobby }) => ({ id, name, color, holding, hand, walk, lobby })));
  }

  /** Eigene Farbe in der Liste */
  get color(): number {
    return [...this.people.values()].filter((p) => !p.lobby && p.since < this.since).length % PEER_COLORS.length;
  }

  private settle(alone = [...this.people.values()].every((p) => p.lobby)) {
    if (this.ready || this.closed) return;
    this.ready = true;
    this.events.ready(alone);
  }

  private receive(raw: unknown) {
    if (this.closed || typeof raw !== 'object' || raw === null) return;
    const message = raw as Record<string, unknown> & { t?: string };
    const now = Date.now();
    if (now - this.second.at > 1000) this.second = { at: now, count: 0, entries: 0 };
    if (Array.isArray(message.list)) this.second.entries += message.list.length;
    if (++this.second.count > MAX_PER_SECOND || this.second.entries > MAX_ENTRIES_PER_SECOND) return;
    const { t, from } = message;
    if (typeof from !== 'string' || from.length > 24 || from === this.me) return;
    if ('to' in message && message.to !== this.me) return;

    const person = this.people.get(from);
    if (person) person.seen = now;
    // Bauen darf nur, wer hier einen Platz hat.
    const builder = person !== undefined && !person.lobby;
    switch (t) {
      case 'hello':
        if (Array.isArray(message.was)) this.vacate(message.was[0], message.was[1]);
        if (now - this.lastGreeting < GREETING) return;
        this.lastGreeting = now;
        this.here();
        return;
      case 'here':
        return this.meet(from, message);
      case 'bye':
        return this.vacate(from, message.key);
      case 'ops':
        return builder && Array.isArray(message.list) && message.list.length <= PART ? this.take(unpack(message.list)) : undefined;
      case 'ask':
        return builder ? this.sendState(from) : undefined;
      case 'state':
        return builder ? this.collect(from, message) : undefined;
      case 'title':
        return builder ? this.takeTitle(message.title) : undefined;
      case 'hand':
        // Wer nur zuschaut, hat nichts in der Hand und sperrt nichts.
        if (!person || !builder) return;
        person.hand = readHand(message.hand);
        person.holding = cleanIds(message.holding);
        person.walk = readWalk(message.walk);
        this.tellPeers();
        return;
    }
  }

  /** Räumt einen Platz, wenn das Geheimnis zum Abdruck passt. Sonst könnte jeder jeden hinauswerfen. */
  private vacate(id: unknown, key: unknown) {
    const person = typeof id === 'string' ? this.people.get(id) : undefined;
    if (!person || typeof key !== 'string' || key.length > 64 || sha256(key) !== person.seal) return;
    this.people.delete(person.id);
    this.tellPeers();
  }

  private meet(id: string, message: Record<string, unknown>) {
    const known = this.people.get(id);
    const seal = typeof message.seal === 'string' ? message.seal.slice(0, 64) : '';
    // Unter fremder Kennung meldet sich jemand anders.
    if (known && known.seal !== seal) return;
    const lobby = message.lobby === true;
    const since = typeof message.since === 'number' && Number.isFinite(message.since) ? message.since : Date.now();
    // Auch wer vom Zuschauen zum Bauen wechselt, braucht einen freien Platz.
    if (known?.lobby !== lobby) {
      const others = [...this.people.values()].filter((p) => p.id !== id && p.lobby === lobby);
      if (others.length >= (lobby ? MAX_VISITORS : this.lobby ? MAX_PEOPLE : MAX_PEOPLE - 1)) {
        // Voll ist es nur für die, die zuletzt kamen.
        if (!lobby && !this.lobby && this.mayBeFull && [...others, { since }].filter((p) => p.since < this.since).length >= MAX_PEOPLE) this.events.full();
        return;
      }
    }
    const peer = {
      id,
      name: cleanPerson(message.name),
      color: known?.color ?? 0,
      holding: lobby ? [] : cleanIds(message.holding),
      hand: known?.hand ?? null,
      walk: known?.walk ?? null,
      lobby,
      since,
      seen: Date.now(),
      digest: typeof message.digest === 'string' ? message.digest.slice(0, 40) : '',
      stones: Number(message.stones) || 0,
      seal,
    };
    this.people.set(id, peer);
    this.tellPeers();
    if (this.lobby || lobby) return;
    this.takeTitle(message.title);
    if (peer.digest === this.build.digest()) return this.settle();
    // Direkt nach einer Änderung sind die Nachrichten vielleicht noch unterwegs.
    if (this.ready && Date.now() - this.lastChange < 1500) return;
    this.ask(id);
  }

  private ask(to: string) {
    const now = Date.now();
    if (this.asked && now - this.asked.at < ASK_AGAIN) return;
    this.asked = { to, at: now };
    this.send({ t: 'ask', from: this.me, to });
  }

  private sendState(to: string) {
    // Eine Frage ist kurz, die Antwort lang. Deshalb nur alle paar Sekunden eine.
    const now = Date.now();
    if (this.lobby || now - this.lastAnswer < ANSWER || now - (this.answered.get(to) ?? 0) < ASK_AGAIN - 500) return;
    for (const id of this.answered.keys()) if (!this.people.has(id)) this.answered.delete(id);
    this.answered.set(to, now);
    this.lastAnswer = now;
    const list = this.build.all().map(pack);
    const parts = Math.max(1, Math.ceil(list.length / PART));
    for (let part = 0; part < parts; part++) {
      this.send({ t: 'state', from: this.me, to, part, parts, list: list.slice(part * PART, (part + 1) * PART), title: this.packedTitle() });
    }
  }

  private collect(from: string, message: Record<string, unknown>) {
    const { part, parts } = message as { part: number; parts: number };
    if (!Number.isInteger(part) || !Number.isInteger(parts) || part < 0 || part >= parts || parts > MAX_PARTS) return;
    if (!Array.isArray(message.list) || message.list.length > PART) return;
    // Nur wer gefragt wurde, bekommt die Gegenliste. Sonst ließe sich jedes Fenster zum Dauersenden bringen.
    if (this.asked?.to !== from) return this.take(unpack(message.list));
    if (!this.parts || this.parts.from !== from || this.parts.parts !== parts) this.parts = { from, got: new Set(), parts, known: new Map() };
    const { got, known } = this.parts;
    got.add(part);
    // Jedes Teil zählt sofort. Fehlt eines, holt es der nächste Anlauf, und nichts war umsonst.
    const theirs = unpack(message.list);
    for (const entry of theirs) known.set(entry.id, entry);
    this.takeTitle(message.title);
    this.take(theirs);
    if (got.size < parts) return;
    this.parts = null;
    this.asked = null;
    // Was nur hier bekannt ist, braucht die andere Seite auch.
    this.sendOps(
      this.build.all().filter((mine) => {
        const other = known.get(mine.id);
        return !other || other.version !== mine.version || other.by !== mine.by;
      }),
    );
    this.settle(false);
  }

  private take(entries: readonly Entry[]) {
    const fresh = this.build.merge(entries);
    if (this.build.flooded) return this.events.flooded();
    if (fresh.length > 0) {
      this.lastChange = Date.now();
      this.events.changed(fresh);
    }
  }

  private packedTitle(): PackedTitle {
    return [this.title.name, this.title.version, this.title.by];
  }

  private takeTitle(raw: unknown) {
    if (!Array.isArray(raw)) return;
    const [name, version, by] = raw as unknown[];
    if (typeof name !== 'string' || !Number.isSafeInteger(version) || typeof by !== 'string' || by.length > 24) return;
    const { title } = this;
    if ((version as number) > Math.max(0, title.version) + 1_000_000) return;
    if ((version as number) < title.version || ((version as number) === title.version && by <= title.by)) return;
    this.title = { name: cleanName(name), version: version as number, by };
    this.events.titled(this.title.name);
  }

  private sendOps(entries: readonly Entry[]) {
    for (let i = 0; i < entries.length; i += PART) this.send({ t: 'ops', from: this.me, list: entries.slice(i, i + PART).map(pack) });
  }

  /** Der Editor hat sich geändert. */
  update(planks: readonly KaplaPlank[]) {
    const changed = this.build.change(planks);
    if (changed.length === 0) return;
    this.lastChange = Date.now();
    this.sendOps(changed);
  }

  rename(name: string) {
    if (name === this.title.name) return;
    this.title = { name, version: this.title.version + 1, by: this.me };
    this.send({ t: 'title', from: this.me, title: this.packedTitle() });
  }

  /** Zeigt den anderen, was hier gerade in der Hand liegt. Höchstens rund neunmal in der Sekunde. */
  show(hand: Hand | null, holding: string[], walk: Walk | null = null) {
    const packed: [number[], string] | null = hand && [hand.poses.slice(0, 40).flatMap((p) => [...p.position, p.rotationY, ...p.tilt, ['flat', 'edge', 'upright'].indexOf(p.orientation)]), hand.color];
    const text = JSON.stringify([packed, holding, walk]);
    if (text === this.lastHand.text) return;
    const send = () => {
      this.pendingHand = undefined;
      this.holding = holding;
      const message: Message = { t: 'hand', from: this.me, hand: packed, holding, walk };
      this.lastHand = { at: Date.now(), text, message };
      // Allein nur merken. Kommt jemand dazu, meldet es der nächste Takt.
      if (this.people.size > 0) this.send(message);
    };
    clearTimeout(this.pendingHand);
    const wait = this.lastHand.at + HAND_PAUSE - Date.now();
    if (wait <= 0) send();
    else this.pendingHand = setTimeout(send, wait);
  }

  /** Damit derselbe Platz nach dem Neuladen wieder frei wird */
  get seat(): Seat {
    return [this.me, this.key];
  }

  introduce(name: string) {
    this.name = name;
    this.here();
  }

  leave() {
    if (this.closed) return;
    this.send({ t: 'bye', from: this.me, key: this.key });
    this.closed = true;
    this.timers.forEach(clearInterval);
    clearTimeout(this.pendingHand);
    clearTimeout(this.telling);
    this.wire.close();
  }
}

function readWalk(raw: unknown): Walk | null {
  return Array.isArray(raw) && raw.length === 4 && raw.every((n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) < 10_000) ? (raw as Walk) : null;
}

function readHand(raw: unknown): Hand | null {
  if (!Array.isArray(raw)) return null;
  const [numbers, color] = raw as unknown[];
  if (!Array.isArray(numbers) || numbers.length > 40 * 7 || numbers.length % 7 !== 0 || typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color)) return null;
  if (!numbers.every((n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) < 10_000)) return null;
  const values = numbers as number[];
  const poses = Array.from({ length: values.length / 7 }, (_, i): PlankPose => {
    const [x, y, z, rotationY, pitch, roll, orientation] = values.slice(i * 7, i * 7 + 7) as [number, number, number, number, number, number, number];
    return { position: [x, y, z], rotationY, tilt: [pitch, roll], orientation: (['flat', 'edge', 'upright'] as const)[orientation] ?? 'flat' };
  });
  return poses.length > 0 ? { poses, color } : null;
}
