'use client';

import { t } from '@/lib/i18n';
import { Check, Copy, LoaderCircle, Share2, Users, WifiOff, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { MAX_PEOPLE, PEER_COLORS } from '@/lib/together/room';
import { inviteLink } from '@/lib/together/wire';
import { leaveRoom, renameMe, savedName, saveName, startRoom, useTogether } from '@/store/together';
import { IconButton } from './controls';

export function Avatar({ name, color, size = 22 }: { name: string; color: number; size?: number }) {
  return (
    <span
      aria-hidden
      className="flex shrink-0 items-center justify-center rounded-full border-2 border-(--stage) font-bold text-white"
      style={{ backgroundColor: PEER_COLORS[color], width: size, height: size, fontSize: size * 0.45 }}
    >
      {(name.trim()[0] ?? '?').toUpperCase()}
    </span>
  );
}

/** Knopf in der oberen Leiste. Während des gemeinsamen Bauens zeigt er, wer da ist. */
export function TogetherButton() {
  const state = useTogether((s) => s.state);
  const peers = useTogether((s) => s.peers);
  const open = () => useTogether.setState({ dialogOpen: true });
  if (state === 'off') return <IconButton icon={Users} label={t('Zusammen bauen')} onClick={open} />;
  const builders = peers.filter((p) => !p.lobby);
  const label = builders.length === 0 ? t('Zusammen bauen: wartet auf Mitbauer') : t('Zusammen mit {namen}', { namen: builders.map((p) => p.name).join(', ') });
  return (
    <button type="button" onClick={open} aria-label={label} title={label} className="flex h-8 shrink-0 items-center rounded-lg bg-accent-soft px-1.5">
      {state === 'lost' ? <WifiOff size={16} aria-hidden /> : builders.length === 0 ? <Users size={16} aria-hidden /> : null}
      <span className="flex -space-x-1.5">
        {builders.slice(0, MAX_PEOPLE - 1).map((p) => (
          <Avatar key={p.id} name={p.name} color={p.color} />
        ))}
      </span>
    </button>
  );
}

/** Hinweis über dem Bauplatz, solange die Verbindung fehlt oder der Stand noch lädt. */
export function TogetherStatus() {
  const state = useTogether((s) => s.state);
  const ready = useTogether((s) => s.ready);
  if (state === 'off' || (state === 'open' && ready)) return null;
  return (
    <div role="status" className="glass rise pointer-events-none absolute inset-x-0 top-16 z-10 mx-auto flex w-fit max-w-[90vw] items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold">
      {state === 'lost' ? <WifiOff size={15} aria-hidden /> : <LoaderCircle size={15} aria-hidden className="animate-spin motion-reduce:animate-none" />}
      {state === 'lost' ? t('Verbindung unterbrochen. Du kannst weiterbauen, es gleicht sich danach ab.') : state === 'connecting' ? t('Verbindet …') : t('Holt das Bauwerk …')}
    </div>
  );
}

export function TogetherDialog() {
  const { state, code, peers, color } = useTogether();
  const dialog = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState(savedName);
  const [copied, setCopied] = useState(false);
  const close = () => useTogether.setState({ dialogOpen: false });
  const link = code ? inviteLink(code) : '';
  const active = state !== 'off';
  const builders = peers.filter((p) => !p.lobby);
  const looking = peers.length - builders.length;

  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
  }, []);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      // Ohne Zwischenablage lässt sich der markierte Link von Hand kopieren.
      dialog.current?.querySelector<HTMLInputElement>('input[readonly]')?.select();
    }
  };
  const share = () => void navigator.share({ title: t('Mitbauen bei KaplaStudio'), text: t('Bau mit mir zusammen!'), url: link }).catch(() => {});
  const wide = 'flex h-10 w-full items-center justify-center gap-2 rounded-lg text-sm font-semibold disabled:opacity-60';

  return (
    <dialog
      ref={dialog}
      onClose={close}
      onClick={(e) => e.target === e.currentTarget && close()}
      aria-labelledby="zusammen-titel"
      className="m-auto w-[min(440px,94vw)] rounded-2xl border border-line bg-(--stage) p-0 text-ink shadow-2xl backdrop:bg-black/45"
    >
      <div className="space-y-4 p-5">
        <div className="flex items-center justify-between">
          <h2 id="zusammen-titel" className="text-lg font-bold">
            {t('Zusammen bauen')}
          </h2>
          <IconButton icon={X} label={t('Schließen')} shortcut="Esc" onClick={close} />
        </div>
        <label className="block text-xs font-semibold">
          {t('Dein Name')}
          <input
            type="text"
            value={name}
            maxLength={20}
            placeholder={t('So sehen dich die anderen')}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => (active ? renameMe(name) : saveName(name))}
            className="mt-1 h-10 w-full rounded-lg border border-line bg-raised px-3 text-sm font-medium select-text focus:border-accent focus:outline-none"
          />
        </label>
        {!active ? (
          <>
            <p className="text-sm leading-relaxed text-muted">
              {t('Du bekommst einen Link. Wer ihn öffnet, baut sofort an diesem Bauwerk mit, ohne Konto. Bis zu vier Leute gleichzeitig.')}
            </p>
            <button
              type="button"
              className={`${wide} bg-accent text-accent-ink`}
              onClick={() => {
                saveName(name);
                void startRoom();
              }}
            >
              <Users size={16} aria-hidden />{' '}{t('Einladung erstellen')}
            </button>
          </>
        ) : (
          <>
            <div>
              <p className="mb-1 text-xs font-semibold">{t('Link zum Einladen')}</p>
              <div className="flex gap-2">
                <input readOnly aria-label={t('Link zum Einladen')} value={link} onFocus={(e) => e.currentTarget.select()} className="h-10 min-w-0 flex-1 rounded-lg border border-line bg-raised px-3 text-xs select-text" />
                <button type="button" onClick={() => void copy()} className="flex h-10 items-center gap-1.5 rounded-lg bg-accent px-3 text-sm font-semibold text-accent-ink">
                  {copied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />} {copied ? t('Kopiert') : t('Kopieren')}
                </button>
                {'share' in navigator && <IconButton icon={Share2} label={t('Link teilen')} onClick={share} />}
              </div>
              <p className="mt-1.5 text-xs text-muted">{t('Wer den Link hat, kann mitbauen und auch löschen. Dein Stand von vorher bleibt als Kopie bei deinen Bauwerken.')}</p>
            </div>
            <ul aria-label={t('Wer mitbaut')} className="space-y-1.5">
              <li className="flex items-center gap-2 text-sm font-semibold">
                <Avatar name={name || t('Gast')} color={color} size={26} /> {name || t('Gast')} <span className="font-medium text-muted">{t('(du)')}</span>
              </li>
              {builders.map((p) => (
                <li key={p.id} className="flex items-center gap-2 text-sm font-semibold">
                  <Avatar name={p.name} color={p.color} size={26} /> {p.name}
                </li>
              ))}
            </ul>
            <p role="status" className="text-xs text-muted">
              {state === 'connecting' ? t('Verbindet …') : state === 'lost' ? t('Verbindung unterbrochen, versucht es weiter …') : looking > 0 ? t('Jemand sieht sich gerade die Einladung an.') : builders.length === 0 ? t('Noch niemand da. Lass dieses Fenster offen, bis jemand kommt.') : t('Alles, was ihr baut, wird bei jedem gespeichert.')}
            </p>
            <button
              type="button"
              className={`${wide} bg-raised hover:bg-accent-soft`}
              onClick={() => {
                leaveRoom();
                close();
              }}
            >
              {t('Gemeinsames Bauen beenden')}
            </button>
          </>
        )}
      </div>
    </dialog>
  );
}
