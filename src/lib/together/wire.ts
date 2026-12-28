/** Leitung zwischen den Mitbauern. Eine Schnittstelle, damit sich alles ohne Netz testen lässt. */
export interface Wire {
  send(message: object): void;
  listen(handler: (message: unknown) => void): void;
  /** Bei jeder neuen Verbindung, auch nach einer Unterbrechung */
  connected(handler: () => void): void;
  close(): void;
}

export type WireState = 'connecting' | 'open' | 'lost';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export const togetherAvailable = Boolean(url && key);

/** Ohne Zeichen, die man leicht verwechselt */
const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';
const CODE_LENGTH = 18;

/** Der Code ist das Geheimnis des Raums. Mit rund 89 Bit lässt er sich nicht erraten. */
export function createCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH * 2));
  // Nur gleich verteilte Werte nehmen, sonst kämen manche Zeichen öfter vor.
  const picked = [...bytes].filter((b) => b < 248).map((b) => LETTERS[b % LETTERS.length]!);
  return picked.length >= CODE_LENGTH ? picked.slice(0, CODE_LENGTH).join('') : createCode();
}

export function readCode(hash: string): string | null {
  const code = hash.replace(/^#/, '').replace(/^zusammen=/, '');
  return code.length === CODE_LENGTH && [...code].every((c) => LETTERS.includes(c)) ? code : null;
}

/** Der Code steht hinter dem #. So landet er nie in Protokollen eines Servers. */
export const inviteLink = (code: string): string => `${window.location.origin}/zusammen#${code}`;

/** Verbindet über den Nachrichtendienst von Supabase. Gespeichert wird dort nichts. */
export async function openWire(code: string, onState: (state: WireState) => void): Promise<Wire> {
  if (!url || !key) throw new Error('Gemeinsames Bauen ist nicht eingerichtet');
  const { RealtimeClient } = await import('@supabase/supabase-js');
  const client = new RealtimeClient(`${url.replace(/^http/, 'ws')}/realtime/v1`, { params: { apikey: key } });
  const channel = client.channel(`bau:${code}`, { config: { broadcast: { self: false, ack: false } } });
  let handle: (message: unknown) => void = () => {};
  let greet: () => void = () => {};
  let open = false;
  let closed = false;
  channel.on('broadcast', { event: 'm' }, ({ payload }) => handle(payload));
  onState('connecting');
  // Erst verbinden, wenn die Zuhörer gesetzt sind.
  queueMicrotask(() => {
    channel.subscribe((status) => {
      if (closed) return;
      const now = String(status) === 'SUBSCRIBED';
      if (now === open && now) return;
      open = now;
      onState(now ? 'open' : 'lost');
      if (now) greet();
    });
  });
  return {
    // Ohne Verbindung verwerfen: Nach dem Wiederverbinden gleichen sich die Stände ohnehin ab.
    send: (message) => void (open && channel.send({ type: 'broadcast', event: 'm', payload: message })),
    listen: (handler) => (handle = handler),
    connected: (handler) => (greet = handler),
    close: () => {
      closed = true;
      // Der Abschiedsgruß soll noch hinaus.
      setTimeout(() => {
        void client.removeAllChannels();
        client.disconnect();
      }, 250);
    },
  };
}
