import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { KaplaPlank } from '@/lib/kaplaConstants';
import { Room, type Peer, type RoomEvents } from '@/lib/together/room';
import { applyEntries, pack, SharedBuild, unpack } from '@/lib/together/shared';
import { createHash } from 'node:crypto';
import { sha256 } from '@/lib/together/sha256';
import { mergeResult } from '@/store/simulationActions';
import { createCode, readCode, type Wire } from '@/lib/together/wire';

const stone = (id: string, x = 0, color = '#E3C396'): KaplaPlank => ({ id, position: [x, 0.5, 0], rotationY: 0, tilt: [0, 0], orientation: 'flat', color, step: 1, layer: 1 });
const ids = (planks: readonly KaplaPlank[]) => planks.map((p) => p.id).sort();

describe('Abdruck', () => {
  it('rechnet wie die Fassung von Node', () => {
    for (const text of ['', 'abc', 'Grüße', 'x'.repeat(55), 'x'.repeat(64), 'y'.repeat(200)]) {
      expect(sha256(text)).toBe(createHash('sha256').update(text).digest('hex'));
    }
  });
});

describe('Gemeinsamer Stand', () => {
  it('behält beim Übernehmen der Simulation, was Mitbauer inzwischen gebaut haben', () => {
    const start = [stone('a'), stone('b', 4), stone('c', 8)];
    const moved = { ...stone('a'), position: [1, 0.5, 0] as [number, number, number] };
    const now = [stone('a'), stone('b', 4, '#C8453B'), stone('neu', 20)];
    const merged = mergeResult(now, start, [moved, start[1]!, start[2]!, stone('gefallen', 30)]);
    expect(merged.map((p) => [p.id, p.position[0], p.color])).toEqual([
      ['a', 1, '#E3C396'],
      ['b', 4, '#C8453B'],
      ['neu', 20, '#E3C396'],
      ['gefallen', 30, '#E3C396'],
    ]);
  });

  it('kommt bei jeder Reihenfolge zum selben Ergebnis', () => {
    const start = [stone('a'), stone('b'), stone('c')];
    const one = new SharedBuild('eins', start);
    const two = new SharedBuild('zwei');
    two.merge(one.all());
    const byOne = [...one.change([stone('a', 5), stone('c')]), ...one.change([stone('a', 6), stone('c'), stone('neu-1')])];
    const byTwo = [...two.change([stone('a', 9), stone('b', 3), stone('c')]), ...two.change([stone('a', 9), stone('b', 3)])];
    one.merge([...byTwo].reverse());
    two.merge(byOne);
    two.merge(byOne);
    expect(one.digest()).toBe(two.digest());
    expect(one.planks().sort((a, b) => a.id.localeCompare(b.id))).toEqual(two.planks().sort((a, b) => a.id.localeCompare(b.id)));
  });

  it('meldet eine neue Ebene nicht als Änderung', () => {
    const build = new SharedBuild('ich', [stone('a')]);
    expect(build.change([{ ...stone('a'), layer: 4 }])).toEqual([]);
  });

  it('verwirft Unfug von der Gegenseite', () => {
    const good = pack({ id: 'a', plank: stone('a', 2), version: 3, by: 'x' });
    expect(unpack([good])[0]).toMatchObject({ id: 'a', version: 3, plank: { position: [2, 0.5, 0] } });
    const bad = [null, 7, ['a'], ['a', -1, 'x'], ['a', 1e300, 'x'], ['a', 1, 'x', ['weit', 0, 0, 0, 0, 0, 0, '#fff', 1]], ['a', 1, 'x', [1e9, 0, 0, 0, 0, 0, 0, '#ffffff', 1]], ['a', 1, 'x', [0, 0, 0, 0, 0, 0, 9, '#ffffff', 1]]];
    expect(unpack(bad)).toEqual([]);
    expect(unpack('nichts')).toEqual([]);
  });

  it('ändert auch ältere Stände, damit Rückgängig nur Eigenes betrifft', () => {
    const past = [stone('meins'), stone('deins')];
    const next = applyEntries(past, [
      { id: 'deins', plank: stone('deins', 8), version: 2, by: 'du' },
      { id: 'neu', plank: stone('neu', 4), version: 2, by: 'du' },
    ]);
    expect(next.map((p) => [p.id, p.position[0]])).toEqual([['meins', 0], ['deins', 8], ['neu', 4]]);
  });
});

/** Netz im Speicher, das auf Wunsch Nachrichten verliert oder ganz ausfällt. */
class Net {
  readonly ends = new Set<{ handle: (m: unknown) => void; greet: () => void; up: boolean }>();
  loss = 0;
  private seed = 7;
  private random() {
    this.seed = (this.seed * 1103515245 + 12345) % 2147483648;
    return this.seed / 2147483648;
  }
  join(): { wire: Wire; cut: () => void; restore: () => void } {
    const end = { handle: (() => {}) as (m: unknown) => void, greet: () => {}, up: true };
    this.ends.add(end);
    queueMicrotask(() => end.greet());
    return {
      wire: {
        send: (message) => {
          if (!end.up) return;
          const text = JSON.stringify(message);
          for (const other of this.ends) {
            if (other === end || !other.up || this.random() < this.loss) continue;
            setTimeout(() => other.up && other.handle(JSON.parse(text)), 20 + this.random() * 80);
          }
        },
        listen: (h) => (end.handle = h),
        connected: (h) => (end.greet = h),
        close: () => void this.ends.delete(end),
      },
      cut: () => (end.up = false),
      restore: () => {
        end.up = true;
        end.greet();
      },
    };
  }
}

/** Ein Editor mit eigenem Bauwerk */
function person(net: Net, id: string, options: ConstructorParameters<typeof Room>[4] = {}) {
  const line = net.join();
  const state = { planks: [...(options.planks ?? [])], title: options.title ?? '', peers: [] as Peer[], ready: null as boolean | null, full: false, flooded: false };
  const events: RoomEvents = {
    changed: (entries) => (state.planks = applyEntries(state.planks, entries)),
    titled: (name) => (state.title = name),
    peers: (peers) => (state.peers = peers),
    ready: (alone) => (state.ready = alone),
    full: () => (state.full = true),
    flooded: () => (state.flooded = true),
  };
  const room = new Room(line.wire, id, id.toUpperCase(), events, options);
  const build = (planks: KaplaPlank[]) => {
    state.planks = planks;
    room.update(planks);
  };
  return { ...line, room, state, build };
}

describe('Raum', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

  it('gibt dem Gast das ganze Bauwerk samt Namen, auch wenn es groß ist', async () => {
    const net = new Net();
    const host = person(net, 'anna', { host: true, title: 'Burg', planks: Array.from({ length: 1200 }, (_, i) => stone(`s${i}`, i)) });
    await wait(6000);
    expect(host.state.ready).toBe(true);
    const guest = person(net, 'ben');
    await wait(1500);
    expect(guest.state).toMatchObject({ title: 'Burg', ready: false });
    expect(ids(guest.state.planks)).toEqual(ids(host.state.planks));
    expect(host.state.peers.map((p) => p.name)).toEqual(['BEN']);
    expect(guest.state.peers[0]!.color).not.toBe(guest.room.color);
  });

  it('überträgt Setzen, Verschieben und Löschen in beide Richtungen', async () => {
    const net = new Net();
    const a = person(net, 'anna', { host: true, planks: [stone('a')] });
    const b = person(net, 'ben');
    await wait(1000);
    b.build([...b.state.planks, stone('b', 4)]);
    a.build([stone('a', 7)]);
    await wait(300);
    a.build(a.state.planks.filter((p) => p.id !== 'b'));
    await wait(300);
    expect(ids(a.state.planks)).toEqual(['a']);
    expect(b.state.planks).toEqual(a.state.planks);
    expect(b.state.planks[0]!.position[0]).toBe(7);
  });

  it('gleicht sich auch bei einer schlechten Leitung an', async () => {
    const net = new Net();
    net.loss = 0.35;
    const people = [person(net, 'anna', { host: true, planks: [stone('a')] }), person(net, 'ben'), person(net, 'carl')];
    for (let i = 0; i < 60; i++) {
      await wait(400);
      const p = people[i % 3]!;
      p.build(i % 7 === 6 ? p.state.planks.slice(1) : [...p.state.planks, stone(`${p.room.me}-${i}`, i)]);
    }
    await wait(60_000);
    expect(new Set(people.map((p) => p.room.build.digest())).size).toBe(1);
    for (const p of people) expect(ids(p.state.planks)).toEqual(ids(people[0]!.state.planks));
  });

  it('führt nach einer Unterbrechung zusammen, was beide inzwischen gebaut haben', async () => {
    const net = new Net();
    const a = person(net, 'anna', { host: true, planks: [stone('a')] });
    const b = person(net, 'ben');
    await wait(1000);
    b.cut();
    await wait(90_000);
    expect(a.state.peers).toEqual([]);
    a.build([...a.state.planks, stone('von-anna', 4)]);
    b.build([...b.state.planks, stone('von-ben', 8)]);
    b.restore();
    await wait(12_000);
    expect(ids(a.state.planks)).toEqual(['a', 'von-anna', 'von-ben']);
    expect(ids(b.state.planks)).toEqual(ids(a.state.planks));
  });

  it('behält beim Zurückkommen Eigenes und stellt nichts wieder her, was der andere gelöscht hat', async () => {
    const net = new Net();
    const a = person(net, 'anna', { host: true, planks: [stone('a'), stone('b', 4)] });
    const first = person(net, 'ben');
    await wait(1000);
    const saved = first.state.planks;
    first.room.leave();
    a.build([stone('a')]);
    const again = person(net, 'ben-neu', { planks: [...saved, stone('zuhause', 9)] });
    await wait(9000);
    expect(ids(a.state.planks)).toEqual(['a', 'zuhause']);
    expect(ids(again.state.planks)).toEqual(['a', 'zuhause']);
  });

  it('zeigt den Stein in der Hand und sperrt getragene Steine', async () => {
    const net = new Net();
    const a = person(net, 'anna', { host: true, planks: [stone('a')] });
    const b = person(net, 'ben');
    await wait(1000);
    a.room.show({ poses: [stone('x', 12)], color: '#3B74B4' }, ['a']);
    await wait(300);
    expect(b.state.peers[0]).toMatchObject({ holding: ['a'], hand: { color: '#3B74B4', poses: [{ position: [12, 0.5, 0] }] } });
    a.room.show(null, []);
    await wait(300);
    expect(b.state.peers[0]).toMatchObject({ holding: [], hand: null });
  });

  it('verabschiedet, wer geht, und weist ab, wenn es voll ist', async () => {
    const net = new Net();
    const crowd: ReturnType<typeof person>[] = [];
    for (const name of ['a', 'b', 'c', 'd', 'e']) {
      crowd.push(person(net, name, { host: name === 'a' }));
      await wait(400);
    }
    await wait(5000);
    expect(crowd.map((p) => p.state.full)).toEqual([false, false, false, false, true]);
    crowd[1]!.room.leave();
    await wait(300);
    expect(crowd[0]!.state.peers.map((p) => p.id)).not.toContain('b');
  });

  it('übernimmt nach dem Neuladen den alten Platz, auch wenn der Abschied verloren ging', async () => {
    const net = new Net();
    const a = person(net, 'a', { planks: [stone('a')], host: true });
    const b = person(net, 'b');
    await wait(1000);
    b.cut();
    const again = person(net, 'b2', { was: b.room.seat });
    await wait(1000);
    expect(a.state.peers.map((p) => p.id)).toEqual(['b2']);
    expect(ids(again.state.planks)).toEqual(['a']);
  });

  it('behält nach dem Neuladen, was ohne Verbindung geändert wurde', async () => {
    const net = new Net();
    const a = person(net, 'a', { planks: [stone('a'), stone('b', 4), stone('c', 8)], host: true });
    const b = person(net, 'b');
    await wait(1000);
    b.cut();
    b.build([stone('a', 30), stone('c', 8), stone('neu', 40)]);
    a.build([...a.state.planks.filter((p) => p.id !== 'c'), stone('von-a', 50)]);
    const again = person(net, 'b2', { planks: b.state.planks, was: b.room.seat, memory: b.room.build.memory() });
    await wait(12_000);
    for (const p of [a, again]) {
      expect(ids(p.state.planks)).toEqual(['a', 'neu', 'von-a']);
      expect(p.state.planks.find((s) => s.id === 'a')?.position[0]).toBe(30);
    }
  });

  it('traut dem Gedächtnis nur, wenn der Stein noch derselbe ist', () => {
    const before = new SharedBuild('ich', [stone('a'), stone('b')]);
    before.change([stone('a', 5)]);
    const back = new SharedBuild('neu', [stone('a', 9), stone('b')], 0, before.memory());
    expect(back.get('a')).toMatchObject({ version: 0, by: 'neu' });
    expect(back.get('b')).toMatchObject({ version: 0, plank: { id: 'b' } });
  });

  it('zeigt auch dem, der später kommt, was schon in der Hand liegt', async () => {
    const net = new Net();
    const a = person(net, 'a', { host: true });
    a.room.show(null, [], [1, 0, 2, 0.5]);
    const b = person(net, 'b');
    await wait(5000);
    expect(b.state.peers[0]?.walk).toEqual([1, 0, 2, 0.5]);
  });

  it('holt einen verpassten Namen beim nächsten Abgleich nach', async () => {
    const net = new Net();
    const a = person(net, 'a', { title: 'Alt', host: true });
    const b = person(net, 'b');
    await wait(1000);
    b.cut();
    a.room.rename('Neu');
    b.restore();
    await wait(9000);
    expect(b.state.title).toBe('Neu');
  });

  it('bringt auch bei starkem Verlust ein großes Bauwerk ganz an', async () => {
    const net = new Net();
    net.loss = 0.5;
    const many = Array.from({ length: 5000 }, (_, i) => stone(`s${i}`, i));
    const a = person(net, 'a', { planks: many, host: true });
    const b = person(net, 'b');
    await wait(240_000);
    expect(b.state.planks).toHaveLength(5000);
    expect(a.room.build.digest()).toBe(b.room.build.digest());
  });

  it('lässt Störer weder den Zähler sprengen noch ohne Platz bauen', async () => {
    const net = new Net();
    const a = person(net, 'a', { planks: [stone('a')], host: true });
    const b = person(net, 'b');
    await wait(1000);
    const stranger = net.join();
    const ops = (version: number) => ({ t: 'ops', from: 'x', list: [pack({ id: 'fremd', plank: stone('fremd', 40), version, by: 'x' })] });
    stranger.wire.send(ops(5));
    await wait(300);
    expect(ids(a.state.planks)).toEqual(['a']);
    stranger.wire.send({ t: 'here', from: 'x', name: 'X', lobby: false, digest: '', stones: 0, holding: [], since: Date.now() });
    await wait(300);
    stranger.wire.send(ops(2 ** 50));
    await wait(300);
    expect(ids(a.state.planks)).toEqual(['a']);
    a.build([stone('a'), stone('neu', 20)]);
    await wait(300);
    expect(ids(b.state.planks)).toEqual(['a', 'neu']);
  });

  it('zählt auch, wer erst zuschaut und dann bauen will', async () => {
    const net = new Net();
    const a = person(net, 'a', { host: true });
    const stranger = net.join();
    for (let i = 0; i < 30; i++) {
      for (const lobby of [true, false]) stranger.wire.send({ t: 'here', from: `x${i}`, name: 'X', lobby, digest: '', stones: 0, holding: [], since: Date.now() });
      await wait(200);
    }
    expect(a.state.peers.filter((p) => !p.lobby).length).toBeLessThanOrEqual(3);
    expect(a.state.peers.length).toBeLessThanOrEqual(11);
  });

  it('trägt keine überlangen Angaben weiter', async () => {
    const net = new Net();
    const a = person(net, 'a', { title: 'Turm', host: true });
    const stranger = net.join();
    let longest = 0;
    stranger.wire.listen((m) => (longest = Math.max(longest, JSON.stringify(m).length)));
    const long = 'z'.repeat(50_000);
    stranger.wire.send({ t: 'here', from: 'x', name: long, lobby: false, digest: long, stones: 0, holding: [long], since: 1, seal: long, title: ['Fremd', 5, long] });
    await wait(300);
    stranger.wire.send({ t: 'title', from: 'x', title: [long, 5, long] });
    await wait(9000);
    expect(a.state.title).toBe('Turm');
    expect(a.state.peers[0]!.name).toHaveLength(20);
    expect(longest).toBeLessThan(1000);
  });

  it('lässt niemanden von anderen hinauswerfen', async () => {
    const net = new Net();
    const a = person(net, 'a', { planks: [stone('a')], host: true });
    const b = person(net, 'b');
    await wait(1000);
    const stranger = net.join();
    const say = (from: string, more: object) => stranger.wire.send({ from, ...more });
    say('b', { t: 'bye', key: 'geraten' });
    say('b', { t: 'bye' });
    say('x', { t: 'hello', name: 'X', lobby: false, was: ['b', 'geraten'] });
    say('b', { t: 'here', name: 'Falsch', lobby: false, digest: '', stones: 0, holding: ['a'], since: 0, seal: 'falsch' });
    // Wer behauptet, schon immer da gewesen zu sein, verdrängt den Gastgeber trotzdem nicht.
    for (let i = 0; i < 6; i++) say(`f${i}`, { t: 'here', name: 'F', lobby: false, digest: '', stones: 0, holding: [], since: i });
    await wait(500);
    expect(a.state.peers.find((p) => p.id === 'b')).toMatchObject({ name: 'B', holding: [] });
    expect(a.state.full).toBe(false);
    b.room.leave();
    await wait(300);
    expect(a.state.peers.map((p) => p.id)).not.toContain('b');
  });

  it('lässt Zuschauer keine Steine sperren', async () => {
    const net = new Net();
    const a = person(net, 'a', { planks: [stone('a')], host: true });
    const visitor = net.join();
    visitor.wire.send({ t: 'here', from: 'x', name: 'X', lobby: true, digest: '', stones: 0, holding: ['a'], since: Date.now() });
    visitor.wire.send({ t: 'hand', from: 'x', hand: null, holding: ['a'], walk: null });
    await wait(500);
    expect(a.state.peers[0]).toMatchObject({ lobby: true, holding: [] });
  });

  it('meldet eine Flut gelöschter Steine und begrenzt die Liste beim Zuschauen', async () => {
    const net = new Net();
    const a = person(net, 'a', { host: true });
    const visitor = person(net, 'v', { lobby: true });
    const stranger = net.join();
    const say = (from: string, more: object) => stranger.wire.send({ from, ...more });
    say('x0', { t: 'here', name: 'X', lobby: false, digest: '', stones: 0, holding: [], since: Date.now() });
    await wait(200);
    for (let i = 1; i < 30; i++) say(`x${i}`, { t: 'here', name: 'X', lobby: false, digest: '', stones: 0, holding: [], since: Date.now() });
    await wait(500);
    expect(visitor.state.peers.length).toBeLessThanOrEqual(4);
    for (let i = 0; i < 200; i++) {
      say('x0', { t: 'ops', list: Array.from({ length: 250 }, (_, k) => [`weg-${i}-${k}`, 1, 'x0']) });
      await wait(20);
    }
    await wait(300);
    expect(a.state.flooded).toBe(true);
  });

  it('schickt auf unverlangte Stände nicht das ganze Bauwerk hinaus', async () => {
    const net = new Net();
    person(net, 'a', { planks: Array.from({ length: 300 }, (_, i) => stone(`s${i}`, i)), host: true });
    const stranger = net.join();
    let ops = 0;
    stranger.wire.listen((m) => void ((m as { t: string }).t === 'ops' && ops++));
    const say = (more: object) => stranger.wire.send({ from: 'x', ...more });
    say({ t: 'here', name: 'X', lobby: false, digest: '', stones: 0, holding: [], since: Date.now() });
    await wait(6000);
    ops = 0;
    for (let i = 0; i < 50; i++) say({ t: 'state', to: 'a', part: 0, parts: 1, list: [], title: ['', 0, 'x'] });
    await wait(500);
    expect(ops).toBeLessThanOrEqual(4);
  });

  it('zeigt vor dem Beitreten, wer da ist, ohne schon mitzubauen', async () => {
    const net = new Net();
    const a = person(net, 'anna', { host: true, planks: [stone('a')] });
    const visitor = person(net, 'ben', { lobby: true });
    await wait(1000);
    expect(visitor.state.peers.map((p) => p.name)).toEqual(['ANNA']);
    expect(visitor.state.planks).toEqual([]);
    expect(a.state.peers[0]).toMatchObject({ lobby: true });
  });
});

describe('Einladung', () => {
  it('hat einen langen, zufälligen Code und liest ihn wieder', () => {
    const codes = new Set(Array.from({ length: 200 }, createCode));
    expect(codes.size).toBe(200);
    for (const code of codes) {
      expect(code).toHaveLength(18);
      expect(readCode(`#${code}`)).toBe(code);
      expect(readCode(`#zusammen=${code}`)).toBe(code);
    }
    for (const wrong of ['', '#', '#kurz', '#OOOOOOOOOOOOOOOOOO', `#${'a'.repeat(19)}`]) expect(readCode(wrong)).toBeNull();
  });
});
