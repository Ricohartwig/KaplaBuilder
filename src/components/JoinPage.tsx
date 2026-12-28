'use client';

import { t } from '@/lib/i18n';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { MAX_PEOPLE, Room, type Peer } from '@/lib/together/room';
import { createCode, openWire, readCode, type WireState } from '@/lib/together/wire';
import { acceptRoom, savedName, saveName } from '@/store/together';
import { Avatar } from './ui/Together';

const onHash = (listener: () => void) => {
  window.addEventListener('hashchange', listener);
  return () => window.removeEventListener('hashchange', listener);
};

/** Seite hinter dem Einladungslink: zeigt, wer schon baut, und fragt nach dem Namen. */
export function JoinPage() {
  const router = useRouter();
  const code = useSyncExternalStore(onHash, () => readCode(window.location.hash), () => undefined);
  const [state, setState] = useState<WireState>('connecting');
  const [peers, setPeers] = useState<Peer[]>([]);
  const [name, setName] = useState('');

  useEffect(() => {
    document.documentElement.dataset.theme = 'dark';
    // eslint-disable-next-line react-hooks/set-state-in-effect -- der Name liegt nur im Browser, nicht auf dem Server
    setName(savedName());
  }, []);

  useEffect(() => {
    if (!code) return;
    let room: Room | null = null;
    let active = true;
    openWire(code, (next) => active && setState(next))
      .then((wire) => {
        if (!active) return wire.close();
        const nothing = () => {};
        // Der eigene Name geht erst mit „Mitbauen“ hinaus.
        room = new Room(wire, createCode().slice(0, 10), 'Gast', { changed: nothing, titled: nothing, ready: nothing, full: nothing, flooded: nothing, peers: setPeers }, { lobby: true });
      })
      .catch(() => active && setState('lost'));
    return () => {
      active = false;
      room?.leave();
    };
  }, [code]);

  const builders = peers.filter((p) => !p.lobby);
  const full = builders.length >= MAX_PEOPLE;
  const names = builders.map((p) => p.name);
  const who = names.length > 1 ? t('{namen} und {letzter} bauen gerade.', { namen: names.slice(0, -1).join(', '), letzter: names.at(-1)! }) : names.length === 1 ? t('{name} baut gerade.', { name: names[0]! }) : null;

  return (
    <main data-theme="dark" className="start-page flex min-h-dvh items-center justify-center p-5 text-[#f6efe6]">
      <section className="start-hero-card w-full max-w-md">
        <Link href="/" className="start-brand">
          {/* eslint-disable-next-line @next/next/no-img-element -- statisches SVG */}
          <img src="/logo-mark.svg" alt="" width={26} height={30} />
          <span>KAPLASTUDIO</span>
        </Link>
        {code === null ? (
          <>
            <h1 className="mt-5">{t('Der Link ist unvollständig')}</h1>
            <p className="mt-3 text-sm leading-relaxed text-[#d5c4b2]">{t('Lass dir die Einladung noch einmal schicken und öffne den ganzen Link.')}</p>
            <Link href="/" className="start-primary">
              {t('Zur Startseite')}
            </Link>
          </>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!code || full) return;
              saveName(name);
              acceptRoom(code);
              router.push(`/bauen#zusammen=${code}`);
            }}
          >
            <h1 className="mt-5">{t('Bau mit!')}</h1>
            <div role="status" className="mt-3 flex min-h-8 items-center gap-2 text-sm text-[#d5c4b2]">
              {builders.length > 0 && (
                <span className="flex -space-x-1.5">
                  {builders.map((p) => (
                    <Avatar key={p.id} name={p.name} color={p.color} size={28} />
                  ))}
                </span>
              )}
              <span>
                {full
                  ? t('Hier bauen schon vier zusammen. Versuche es später noch einmal.')
                  : who
                    ? who
                    : state === 'connecting'
                      ? t('Verbindet …')
                      : state === 'lost'
                        ? t('Keine Verbindung. Prüfe dein Internet.')
                        : t('Gerade ist niemand da. Du kannst trotzdem schon anfangen.')}
              </span>
            </div>
            <label className="mt-4 block text-sm font-semibold">
              {t('Wie heißt du?')}
              <input
                type="text"
                value={name}
                maxLength={20}
                autoComplete="given-name"
                placeholder={t('So sehen dich die anderen')}
                onChange={(e) => setName(e.target.value)}
                className="mt-1.5 h-12 w-full rounded-xl border border-[#4a3d32] bg-black/30 px-3.5 text-base focus:border-[#e08a3c] focus:outline-none"
              />
            </label>
            <button type="submit" disabled={full} className="start-primary w-full disabled:opacity-50">
              {t('Mitbauen')}
            </button>
            <p className="mt-3 text-xs leading-relaxed text-[#cbbba8]">{t('Du brauchst kein Konto. Das Bauwerk bleibt danach auch in deinem Browser gespeichert.')}</p>
          </form>
        )}
      </section>
    </main>
  );
}
