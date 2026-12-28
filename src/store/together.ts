import { t } from '@/lib/i18n';
import { create } from 'zustand';
import { boxesCollide, cachedBox, type Box } from '@/lib/geometry';
import type { KaplaPlank } from '@/lib/kaplaConstants';
import { buildError } from '@/lib/buildFile';
import { createProject } from '@/lib/projects';
import { withLayers } from '@/lib/layers';
import { setLocks } from '@/lib/together/locks';
import { Room, type Hand, type Peer, type Seat, type Walk } from '@/lib/together/room';
import { applyEntries, samePlank, type Entry, type Memory } from '@/lib/together/shared';
import { createCode, openWire, type WireState } from '@/lib/together/wire';
import { flushProject, shareProject } from './projectSession';
import { useKaplaStore } from './useKaplaStore';

interface TogetherState {
  state: 'off' | WireState;
  code: string | null;
  name: string;
  /** Eigene Farbe, wie die anderen sie sehen */
  color: number;
  peers: Peer[];
  /** Der Stand der anderen ist angekommen */
  ready: boolean;
  dialogOpen: boolean;
}

export const useTogether = create<TogetherState>()(() => ({ state: 'off', code: null, name: '', color: 0, peers: [], ready: false, dialogOpen: false }));

const NAME_KEY = 'kaplastudio-name';
/** Je Fenster: Nach dem Neuladen geht es im selben Raum mit demselben Bauwerk weiter. */
const ROOM_KEY = 'kaplastudio-raum';

export function savedName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveName(name: string): void {
  try {
    localStorage.setItem(NAME_KEY, name.trim().slice(0, 20));
  } catch {
    // Dann fragt die App beim nächsten Mal wieder.
  }
}

interface Visit {
  code: string;
  seat: Seat;
  memory: Memory;
}

/** Kennung vor dem Neuladen. Nur einmal gültig, damit ein kopiertes Fenster niemanden verdrängt. */
const LAST_KEY = 'kaplastudio-raum-zuletzt';

function takeLastVisit(): Visit | null {
  try {
    const visit = JSON.parse(sessionStorage.getItem(LAST_KEY) ?? 'null') as Visit | null;
    sessionStorage.removeItem(LAST_KEY);
    return visit;
  } catch {
    return null;
  }
}

/** Projekt, mit dem dieses Fenster schon in diesem Raum war */
export function roomProject(code: string): string | null {
  try {
    const stored = JSON.parse(sessionStorage.getItem(ROOM_KEY) ?? 'null') as { code?: string; projectId?: string } | null;
    return stored?.code === code ? (stored.projectId ?? null) : null;
  } catch {
    return null;
  }
}

/** Auch im Speicher der Seite, falls der Browser nichts ablegen lässt */
let accepted: string | null = null;

/** Mit dem Klick auf „Mitbauen“ gibt der Gast seinen Namen frei. */
export function acceptRoom(code: string): void {
  accepted = code;
  if (roomProject(code) === null) rememberRoom(code, null);
}

/** Ein Link allein genügt nicht. Sonst träte man bei Fremden ein und verriete seinen Namen, ohne es zu wollen. */
export function roomAccepted(code: string): boolean {
  if (accepted === code) return true;
  try {
    return (JSON.parse(sessionStorage.getItem(ROOM_KEY) ?? 'null') as { code?: string } | null)?.code === code;
  } catch {
    return false;
  }
}

/** Auch nach dem Neuladen steht die versprochene Kopie noch aus. */
function copyPending(code: string): boolean {
  try {
    const stored = JSON.parse(sessionStorage.getItem(ROOM_KEY) ?? 'null') as { code?: string; copy?: boolean } | null;
    return stored?.code === code && stored.copy === true;
  } catch {
    return false;
  }
}

function rememberRoom(code: string | null, projectId: string | null) {
  try {
    if (code) sessionStorage.setItem(ROOM_KEY, JSON.stringify({ code, projectId, copy: copyWanted }));
    else sessionStorage.removeItem(ROOM_KEY);
  } catch {
    // Ohne Speicher beginnt das Fenster nach dem Neuladen mit dem Stand der anderen.
  }
}

/** Der eigene Stand ist noch zu sichern, bevor ein Gast etwas ändert. */
let copyWanted = false;
let room: Room | null = null;
let stopWatching = () => {};
/** Gerade kommt eine Änderung von außen. Sie darf nicht als eigene zurückgehen. */
let receiving = false;
/** Eben selbst gesetzte Steine mit Zeitpunkt */
const placed = new Map<string, number>();
const RACE = 2500;
/** So tief dürfen sich zwei Steine berühren, ohne dass sie als ineinander gelten. */
const INSET = 0.12;

/** Ändert das Bauwerk samt Verlauf, ohne einen eigenen Schritt zum Rückgängigmachen anzulegen. */
function applyQuietly(entries: readonly Entry[]) {
  const { temporal, getState, setState } = useKaplaStore;
  const { planks, selection, carry } = getState();
  const gone = new Set(entries.filter((e) => !e.plank).map((e) => e.id));
  receiving = true;
  temporal.getState().pause();
  const lost = carry?.kind === 'move' && carry.planks.some((p) => gone.has(p.id));
  setState({
    planks: withLayers(applyEntries(planks, entries)),
    ...(gone.size > 0 && { selection: selection.filter((id) => !gone.has(id)) }),
    ...(lost && { carry: null }),
  });
  temporal.getState().resume();
  // Auch frühere Stände kennen jetzt die Steine der anderen. Rückgängig nimmt so nur Eigenes zurück.
  const rebase = (states: Partial<{ planks: KaplaPlank[] }>[]) => states.map((s) => ({ ...s, planks: applyEntries(s.planks ?? [], entries) }));
  const { pastStates, futureStates } = temporal.getState();
  temporal.setState({ pastStates: rebase(pastStates), futureStates: rebase(futureStates) });
  receiving = false;
}

const shrink = (box: Box): Box => ({ ...box, h: [box.h[0] - INSET, box.h[1] - INSET, box.h[2] - INSET] });

/** Setzen beide im selben Moment an dieselbe Stelle, weicht der spätere Stein. Beide Seiten entscheiden gleich. */
function settleRaces(entries: readonly Entry[]) {
  if (!room) return;
  const now = Date.now();
  for (const [id, at] of placed) if (now - at > RACE) placed.delete(id);
  // Nach dem Einfügen ganzer Gruppen wäre der Vergleich zu teuer.
  if (placed.size === 0 || placed.size > 100) return;
  const losers: Entry[] = [];
  for (const id of placed.keys()) {
    const mine = room.build.get(id);
    if (!mine?.plank) continue;
    const box = shrink(cachedBox(mine.plank));
    const beaten = entries.some((e) => e.plank && e.by !== mine.by && (e.version < mine.version || (e.version === mine.version && e.by < mine.by)) && boxesCollide(box, shrink(cachedBox(e.plank))));
    if (beaten) losers.push({ ...mine, plank: null });
  }
  if (losers.length === 0) return;
  losers.forEach((e) => placed.delete(e.id));
  applyQuietly(losers);
  room.update(useKaplaStore.getState().planks);
  useKaplaStore.getState().notify(t('Da war jemand schneller'), true);
}

function cutOff() {
  pending = [];
  leaveRoom();
  useKaplaStore.getState().notify(t('Verbindung getrennt: Die Daten waren nicht in Ordnung'), true);
}

/** Beim gemeinsamen Bauen wird nach jeder Änderung neu gerechnet. Deshalb gilt eine engere Grenze als für Dateien. */
const LIVE_SHARE = 0.2;
/** Mehr füllte den Speicher des Browsers, in dem auch die eigenen Bauwerke der Gäste liegen. */
const LIVE_PLANKS = 8000;
let unchecked = 0;
/** Angekommene Änderungen, die noch nicht im Editor stehen */
let pending: Entry[] = [];
let flushTimer: ReturnType<typeof setTimeout> | undefined;
let flushed = { at: 0, cost: 0 };

/** Fasst zusammen, was kurz nacheinander kommt. Je länger das Übernehmen dauert, desto größer wird der Abstand. */
function receive(entries: Entry[]) {
  pending.push(...entries);
  if (flushTimer !== undefined) return;
  const wait = flushed.at + Math.max(30, flushed.cost * 4) - performance.now();
  if (wait <= 0) flush();
  else flushTimer = setTimeout(flush, wait);
}

function flush() {
  clearTimeout(flushTimer);
  flushTimer = undefined;
  if (pending.length === 0 || !keepCopy()) return;
  const start = performance.now();
  const entries = pending;
  pending = [];
  // Auch viele kleine Pakete ergeben zusammen ein zu großes Bauwerk.
  unchecked += entries.length;
  if (unchecked > 40) {
    unchecked = 0;
    if (buildError(applyEntries(useKaplaStore.getState().planks, entries), LIVE_SHARE, LIVE_PLANKS)) {
      cutOff();
      return;
    }
  }
  applyQuietly(entries);
  settleRaces(entries);
  flushed = { at: performance.now(), cost: performance.now() - start };
}

/** Bevor der erste Gast etwas ändern kann, bleibt der eigene Stand als Kopie liegen. */
function keepCopy(): boolean {
  if (!copyWanted) return true;
  copyWanted = false;
  const { planks, projectName, activeStep, projectId } = useKaplaStore.getState();
  rememberRoom(useTogether.getState().code, projectId);
  if (planks.length === 0) return true;
  try {
    createProject(t('{name} (vor dem Mitbauen)', { name: projectName.slice(0, 40) }), planks, activeStep);
    return true;
  } catch (error) {
    console.warn('KaplaStudio: Für die Kopie war kein Platz im Browser.', error);
    pending = [];
    leaveRoom();
    useKaplaStore.getState().notify(t('Im Browser ist kein Platz für die Sicherungskopie. Lösche ein altes Projekt und lade dann neu ein'), true);
    return false;
  }
}

let lastNotice = 0;

function showPeers(peers: Peer[]) {
  const before = useTogether.getState().peers;
  setLocks(new Map(peers.flatMap((p) => p.holding.map((id) => [id, p.name] as const))));
  useTogether.setState({ peers, color: room?.color ?? 0 });
  const { notify } = useKaplaStore.getState();
  const builders = (list: Peer[]) => list.filter((p) => !p.lobby);
  const known = new Set(builders(before).map((p) => p.id));
  const now = new Set(builders(peers).map((p) => p.id));
  const arrived = builders(peers).find((p) => !known.has(p.id));
  const left = builders(before).find((p) => !now.has(p.id));
  if (arrived && !keepCopy()) return;
  // Wer ständig kommt und geht, soll nicht mit Meldungen nerven.
  if ((!arrived && !left) || Date.now() - lastNotice < 1500) return;
  lastNotice = Date.now();
  if (arrived) notify(t('{name} baut mit', { name: arrived.name }));
  else if (left) notify(t('{name} ist gegangen', { name: left.name }));
}

/** Zählt die Versuche. Ein überholter darf nichts mehr öffnen und nichts mehr teilen. */
let runs = 0;

async function enter(code: string, host: boolean) {
  const copy = host || copyPending(code);
  const returning = roomProject(code) !== null;
  leaveRoom();
  const name = savedName();
  useTogether.setState({ state: 'connecting', code, name, peers: [], ready: host });
  // Schon beim Verbinden: Wer jetzt ein anderes Bauwerk öffnet oder sich abmeldet, teilt es nicht aus Versehen.
  const run = ++runs;
  shareProject(() => leaveRoom());
  const wire = await openWire(code, (state) => {
    if (run === runs) useTogether.setState({ state });
  }).catch((error: unknown) => {
    if (run === runs) throw error;
    return null;
  });
  if (!wire) return;
  // Währenddessen kann schon jemand abgebrochen haben.
  if (run !== runs) {
    wire.close();
    return;
  }
  const { planks, projectName, projectId } = useKaplaStore.getState();
  const me = createCode().slice(0, 10);
  copyWanted = copy;
  const visit = takeLastVisit();
  room = new Room(
    wire,
    me,
    name || t('Gast'),
    {
      changed: receive,
      titled: (projectName) => {
        receiving = true;
        useKaplaStore.setState({ projectName });
        receiving = false;
      },
      peers: showPeers,
      ready: (alone) => {
        flush();
        useTogether.setState({ ready: true });
        if (!host && alone) useKaplaStore.getState().notify(t('Noch niemand da. Du kannst schon anfangen'));
        if (!host && !alone) useKaplaStore.getState().view('focus');
      },
      flooded: cutOff,
      full: () => {
        leaveRoom();
        useKaplaStore.getState().notify(t('Hier bauen schon vier zusammen, mehr passen nicht'), true);
      },
    },
    { planks, title: host || returning ? projectName : '', host, was: visit?.seat, memory: visit?.code === code ? visit.memory : undefined },
  );
  window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#zusammen=${code}`);
  accepted = code;
  rememberRoom(code, projectId);

  const stopStore = useKaplaStore.subscribe((s, before) => {
    if (s.projectId !== before.projectId) rememberRoom(code, s.projectId);
    if (receiving || !room) return;
    if (s.planks !== before.planks) {
      const old = new Set(before.planks.map((p) => p.id));
      if (s.planks.length > before.planks.length) for (const p of s.planks) if (!old.has(p.id)) placed.set(p.id, Date.now());
      if (pending.length > 0) {
        // Was hier eben geändert wurde, ist neuer als das, was noch wartet.
        const was = new Map(before.planks.map((p) => [p.id, p]));
        const is = new Map(s.planks.map((p) => [p.id, p]));
        pending = pending.filter(({ id }) => {
          const [a, b] = [was.get(id), is.get(id)];
          return a === b || (a !== undefined && b !== undefined && samePlank(a, b));
        });
      }
      // Was noch nicht im Editor steht, fehlt dort nur scheinbar und ist nicht gelöscht.
      room.update(pending.length > 0 ? applyEntries(s.planks, pending) : s.planks);
      // Nach Rückgängig können Ebenen von einem älteren Stand stammen.
      const layered = withLayers(s.planks);
      if (layered.some((p, i) => p !== s.planks[i])) applyLayers(layered);
    }
    if (s.projectName !== before.projectName && s.projectName.trim()) room.rename(s.projectName);
    if (s.carry !== before.carry) shareHand();
  });
  const bye = () => {
    flush();
    flushProject();
    if (!room) return;
    // Mit den Versionen zählt nach dem Neuladen auch, was ohne Verbindung gebaut wurde.
    const visit: Visit = { code, seat: room.seat, memory: room.build.memory() };
    room.leave();
    try {
      sessionStorage.setItem(LAST_KEY, JSON.stringify(visit));
    } catch {
      // Dann verschwindet der alte Platz nach gut einer Minute von selbst.
    }
  };
  // Aus dem Verlauf zurückgeholt: Die alte Verbindung ist zu, also neu verbinden.
  const back = (e: PageTransitionEvent) => {
    if (e.persisted) void joinRoom(code);
  };
  window.addEventListener('pagehide', bye);
  window.addEventListener('pageshow', back);
  stopWatching = () => {
    stopStore();
    window.removeEventListener('pagehide', bye);
    window.removeEventListener('pageshow', back);
  };
}

function applyLayers(planks: KaplaPlank[]) {
  const { temporal, setState } = useKaplaStore;
  receiving = true;
  temporal.getState().pause();
  setState({ planks });
  temporal.getState().resume();
  receiving = false;
}

let hand: Hand | null = null;
let walk: Walk | null = null;

function shareHand() {
  if (!room) return;
  const { carry } = useKaplaStore.getState();
  room.show(hand, carry?.kind === 'move' ? carry.planks.map((p) => p.id) : [], walk);
}

/** Was gerade über dem Bauplatz schwebt. Kostet nichts, solange niemand mitbaut. */
export function showHand(next: Hand | null): void {
  hand = next;
  if (room) shareHand();
}

export function showWalk(next: Walk | null): void {
  walk = next && (next.map((n) => Math.round(n * 100) / 100) as Walk);
  if (room) shareHand();
}

export async function startRoom(): Promise<void> {
  const { planks, notify } = useKaplaStore.getState();
  if (planks.length > LIVE_PLANKS) {
    notify(t('Zum gemeinsamen Bauen ist das Bauwerk zu groß'), true);
    return;
  }
  await attempt(enter(createCode(), true));
}
export const joinRoom = (code: string): Promise<void> => attempt(enter(code, false));

async function attempt(work: Promise<void>): Promise<void> {
  try {
    await work;
  } catch (error) {
    console.warn('KaplaStudio: Gemeinsames Bauen ließ sich nicht starten.', error);
    leaveRoom();
    useKaplaStore.getState().notify(t('Die Verbindung klappt gerade nicht. Versuche es später noch einmal'), true);
  }
}

/** Beendet das gemeinsame Bauen. Das Bauwerk bleibt bei allen. */
export function leaveRoom(): void {
  if (useTogether.getState().state === 'off') return;
  flush();
  if (useTogether.getState().state === 'off') return;
  runs++;
  shareProject(null);
  stopWatching();
  stopWatching = () => {};
  room?.leave();
  room = null;
  placed.clear();
  setLocks(new Map());
  accepted = null;
  rememberRoom(null, null);
  useTogether.setState({ state: 'off', code: null, peers: [], ready: false });
  if (typeof window !== 'undefined' && window.location.hash.startsWith('#zusammen=')) window.history.replaceState(null, '', window.location.pathname + window.location.search);
}

export function renameMe(name: string): void {
  saveName(name);
  useTogether.setState({ name: savedName() });
  room?.introduce(savedName() || t('Gast'));
}
