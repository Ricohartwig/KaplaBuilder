'use client';

import { t } from '@/lib/i18n';
import { ArrowLeft, Cloud, CloudOff } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { cloud, googleEnabled } from '@/lib/cloud/client';
import { authErrorText } from '@/lib/cloud/errors';
import { deleteAccount, signOut, syncNow, useAccount, type SyncState } from '@/store/account';
import { AccountStarter } from './AccountStarter';

const MIN_PASSWORD = 8;
const link = 'font-semibold text-[#f0a15a] underline underline-offset-2';
const primary = 'start-primary disabled:opacity-60';

type Mode = 'in' | 'up' | 'forgot';
type Message = { kind: 'error' | 'info'; text: string };

const TITLES: Record<Mode, { title: string; button: string }> = {
  in: { title: 'Anmelden', button: 'Anmelden' },
  up: { title: 'Konto anlegen', button: 'Konto anlegen' },
  forgot: { title: 'Passwort vergessen', button: 'Link schicken' },
};

/** Hierher führen Google und die Links aus den E-Mails zurück. */
const returnTo = () => `${window.location.origin}/konto`;

/** Was der Link aus einer E-Mail mitbringt. Gilt nur, wenn danach niemand angemeldet ist. */
function messageFromAddress(): Message | null {
  if (typeof window === 'undefined') return null;
  const query = new URLSearchParams(window.location.search);
  const hash = new URLSearchParams(window.location.hash.slice(1));
  const code = query.get('error_code') ?? hash.get('error_code') ?? query.get('error') ?? hash.get('error');
  if (code) return { kind: 'error', text: authErrorText({ code }) };
  // Der Link wurde in einem anderen Browser geöffnet als dem, der ihn angefordert hat.
  if (query.has('code')) {
    return {
      kind: 'info',
      text: 'Deine E-Mail-Adresse ist bestätigt. Melde dich jetzt mit deinem Passwort an. Wolltest du ein neues Passwort wählen? Dann öffne den Link in dem Browser, in dem du ihn angefordert hast.',
    };
  }
  return null;
}

function Field({ label, hint, ...input }: { label: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block text-sm font-semibold">
      {label}
      <input {...input} required className="start-field mt-1.5 font-normal" />
      {hint && <span className="mt-1 block text-xs font-normal text-[#cbbba8]">{hint}</span>}
    </label>
  );
}

function Notice({ message }: { message: Message | null }) {
  if (!message) return null;
  return (
    <p role={message.kind === 'error' ? 'alert' : 'status'} className={`text-sm font-semibold ${message.kind === 'error' ? 'text-red-300' : 'text-[#b7e0a5]'}`}>
      {t(message.text)}
    </p>
  );
}

/** Führt eine Aktion aus und zeigt, was dabei schiefging. */
function useAction() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const act = async (action: () => Promise<Message | null | void>) => {
    setBusy(true);
    setMessage(null);
    try {
      setMessage((await action()) ?? null);
    } catch (error) {
      setMessage({ kind: 'error', text: authErrorText(error) });
    }
    setBusy(false);
  };
  return { busy, message, setMessage, act };
}

function SignIn() {
  const [mode, setMode] = useState<Mode>('in');
  const [google, setGoogle] = useState(false);
  const { busy, message, setMessage, act } = useAction();

  useEffect(() => {
    let active = true;
    void googleEnabled().then((on) => active && setGoogle(on));
    return () => {
      active = false;
    };
  }, []);

  const change = (next: Mode) => {
    setMode(next);
    setMessage(null);
  };

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const email = String(form.get('email')).trim();
    const password = String(form.get('password') ?? '');
    void act(async () => {
      const { auth } = await cloud();
      if (mode === 'forgot') {
        const { error } = await auth.resetPasswordForEmail(email, { redirectTo: returnTo() });
        if (error) throw error;
        return { kind: 'info', text: 'Wenn es zu dieser Adresse ein Konto gibt, ist jetzt eine E-Mail mit einem Link unterwegs.' };
      }
      if (mode === 'in') {
        const { error } = await auth.signInWithPassword({ email, password });
        if (error) throw error;
        return null;
      }
      const { data, error } = await auth.signUp({ email, password, options: { emailRedirectTo: returnTo() } });
      if (error) throw error;
      if (data.session) return null;
      return { kind: 'info', text: 'Fast fertig: Öffne die E-Mail, die wir dir geschickt haben, und bestätige deine Adresse. Keine bekommen? Dann gibt es vielleicht schon ein Konto.' };
    });
  };

  const withGoogle = () =>
    void act(async () => {
      const { auth } = await cloud();
      const { error } = await auth.signInWithOAuth({ provider: 'google', options: { redirectTo: returnTo() } });
      if (error) throw error;
    });

  return (
    <>
      <h1>{t(TITLES[mode].title)}</h1>
      <p className="mt-3 text-sm leading-relaxed text-[#d5c4b2]">
        {mode === 'forgot'
          ? t('Gib deine E-Mail-Adresse ein. Über den Link in der E-Mail wählst du ein neues Passwort.')
          : t('Mit einem Konto hast du deine Bauwerke auf allen Geräten. Was schon in diesem Browser liegt, kommt mit.')}
      </p>
      {google && mode !== 'forgot' && (
        <>
          <button type="button" disabled={busy} onClick={withGoogle} className="start-secondary mt-5 w-full disabled:opacity-60">
            {t('Weiter mit Google')}
          </button>
          <p className="mt-4 flex items-center gap-3 text-xs text-[#cbbba8] before:h-px before:flex-1 before:bg-white/15 after:h-px after:flex-1 after:bg-white/15">
            {t('oder mit E-Mail')}
          </p>
        </>
      )}
      <form key={mode} onSubmit={submit} className="mt-4 space-y-4">
        <Field label={t('E-Mail')} name="email" type="email" autoComplete="email" maxLength={254} />
        {mode !== 'forgot' && (
          <Field
            label={t('Passwort')}
            name="password"
            type="password"
            autoComplete={mode === 'up' ? 'new-password' : 'current-password'}
            minLength={mode === 'up' ? MIN_PASSWORD : undefined}
            maxLength={72}
            hint={mode === 'up' ? t('Mindestens {n} Zeichen', { n: MIN_PASSWORD }) : undefined}
          />
        )}
        <Notice message={message} />
        <button type="submit" disabled={busy} className={primary}>
          {busy ? t('Einen Moment …') : t(TITLES[mode].button)}
        </button>
      </form>
      <div className="mt-5 flex flex-wrap justify-between gap-x-4 gap-y-2 text-sm">
        {mode === 'in' ? (
          <>
            <button type="button" className={link} onClick={() => change('up')}>
              {t('Neues Konto anlegen')}
            </button>
            <button type="button" className={link} onClick={() => change('forgot')}>
              {t('Passwort vergessen?')}
            </button>
          </>
        ) : (
          <button type="button" className={link} onClick={() => change('in')}>
            {t('Zurück zum Anmelden')}
          </button>
        )}
      </div>
    </>
  );
}

function ChoosePassword() {
  const { busy, message, act } = useAction();
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const password = String(new FormData(e.currentTarget).get('password'));
    void act(async () => {
      const { auth } = await cloud();
      const { error } = await auth.updateUser({ password });
      if (error) throw error;
      useAccount.setState({ choosePassword: false });
    });
  };
  return (
    <>
      <h1>{t('Neues Passwort')}</h1>
      <form onSubmit={submit} className="mt-5 space-y-4">
        <Field label={t('Neues Passwort')} name="password" type="password" autoComplete="new-password" minLength={MIN_PASSWORD} maxLength={72} hint={t('Mindestens {n} Zeichen', { n: MIN_PASSWORD })} />
        <Notice message={message} />
        <button type="submit" disabled={busy} className={primary}>
          {busy ? t('Einen Moment …') : t('Passwort speichern')}
        </button>
      </form>
    </>
  );
}

const SYNC_TEXT: Record<SyncState, string> = {
  waiting: 'Änderungen werden gleich übertragen.',
  syncing: 'Bauwerke werden abgeglichen …',
  synced: 'Alle Bauwerke sind in deinem Konto.',
  offline: 'Das Konto ist gerade nicht erreichbar. Deine Bauwerke sind in diesem Browser gespeichert und werden später übertragen.',
  full: 'Dein Konto ist voll. Weitere Bauwerke bleiben nur in diesem Browser, bis du alte löschst.',
};

function Overview() {
  const user = useAccount((s) => s.user);
  const sync = useAccount((s) => s.sync);
  const [asking, setAsking] = useState(false);
  const { busy, message, act } = useAction();
  const Glyph = sync === 'offline' || sync === 'full' ? CloudOff : Cloud;
  return (
    <>
      <h1>{t('Dein Konto')}</h1>
      {user && (
        <p className="mt-3 text-sm break-words text-[#d5c4b2]">
          {t('Angemeldet als')}{' '}<strong className="text-[#f6efe6]">{user.name || user.email}</strong>
          {user.name && ` (${user.email})`}
        </p>
      )}
      <p role="status" data-testid="abgleich" data-sync={sync} className="mt-4 flex items-start gap-2.5 rounded-xl bg-white/5 p-3 text-sm">
        <Glyph size={18} aria-hidden className="mt-px shrink-0 text-[#f0a15a]" />
        {t(SYNC_TEXT[sync])}
      </p>
      <Link href="/#projekte" className="start-primary">
        {t('Zu meinen Projekten')}
      </Link>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <button type="button" disabled={busy} className="start-secondary disabled:opacity-60" onClick={() => void act(syncNow)}>
          {t('Jetzt abgleichen')}
        </button>
        <button type="button" disabled={busy} className="start-secondary disabled:opacity-60" onClick={() => void act(signOut)}>
          {t('Abmelden')}
        </button>
      </div>
      <div className="mt-3 space-y-3">
        <Notice message={message} />
        {asking ? (
          <div className="rounded-xl border border-[#c2271c] p-3">
            <p className="text-sm font-bold">{t('Konto endgültig löschen?')}</p>
            <p className="mt-1 text-xs leading-relaxed text-[#d5c4b2]">
              {t('Dein Konto und alle Bauwerke darin werden sofort gelöscht. Was in diesem Browser liegt, bleibt hier.')}
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button type="button" className="start-secondary" onClick={() => setAsking(false)}>
                {t('Abbrechen')}
              </button>
              <button type="button" disabled={busy} className="rounded-xl bg-[#c2271c] text-sm font-bold text-white disabled:opacity-60" onClick={() => void act(deleteAccount)}>
                {t('Konto löschen')}
              </button>
            </div>
          </div>
        ) : (
          <button type="button" className="text-xs text-[#cbbba8] underline underline-offset-2" onClick={() => setAsking(true)}>
            {t('Konto löschen')}
          </button>
        )}
      </div>
    </>
  );
}

export function AccountPage() {
  const status = useAccount((s) => s.status);
  const choosePassword = useAccount((s) => s.choosePassword);
  const [arrival, setArrival] = useState<Message | null>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = 'dark';
    const message = messageFromAddress();
    if (message) setTimeout(() => setArrival(message));
  }, []);

  let content: ReactNode;
  if (status === 'loading') content = <p className="text-sm text-[#d5c4b2]">{t('Einen Moment …')}</p>;
  else if (status === 'out') content = <SignIn />;
  else if (choosePassword) content = <ChoosePassword />;
  else content = <Overview />;

  return (
    <main data-theme="dark" className="start-page flex min-h-dvh flex-col items-center px-4 py-8 text-[#f6efe6]">
      <AccountStarter force />
      <div className="w-full max-w-md">
        <Link href="/" className="mb-5 inline-flex min-h-9 items-center gap-2 text-sm font-semibold text-[#e7d8c8] hover:text-white">
          <ArrowLeft size={16} aria-hidden />{' '}{t('Zur Startseite')}
        </Link>
        {arrival && status === 'out' && (
          <div className="mb-4">
            <Notice message={arrival} />
          </div>
        )}
        <section className="start-hero-card">{content}</section>
      </div>
    </main>
  );
}
