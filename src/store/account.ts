import type { AuthChangeEvent, Session } from '@supabase/supabase-js';
import { create } from 'zustand';
import { cloud, cloudAvailable, SESSION_KEY } from '@/lib/cloud/client';
import { AccountFullError, supabaseRemote } from '@/lib/cloud/remote';
import { hasUnsynced, syncProjects } from '@/lib/cloud/sync';
import { currentAccount, forgetSyncedProjects, listDeletions, releaseProjects, setCurrentAccount, subscribeProjects } from '@/lib/projects';
import { continueInCopy, detachProject, flushProject, showNewerVersion } from './projectSession';

/** waiting: Änderungen liegen erst hier, offline: Cloud gerade nicht erreichbar, full: Höchstzahl erreicht */
export type SyncState = 'waiting' | 'syncing' | 'synced' | 'offline' | 'full';

interface AccountState {
  status: 'loading' | 'out' | 'in';
  user: { id: string; email: string; name: string } | null;
  sync: SyncState;
  /** Nach dem Link aus der E-Mail „Passwort vergessen“ */
  choosePassword: boolean;
}

export const useAccount = create<AccountState>()(() => ({
  status: 'loading',
  user: null,
  sync: 'waiting',
  choosePassword: false,
}));

/** Bündelt schnelles Bauen, statt jeden Stein einzeln zu übertragen. */
const UPLOAD_DELAY = 3000;
const RETRY_DELAY = 30_000;

let timer: ReturnType<typeof setTimeout> | undefined;
let running: Promise<void> | null = null;

function schedule(delay: number) {
  clearTimeout(timer);
  timer = setTimeout(() => void syncNow(), delay);
}

async function run(userId: string): Promise<void> {
  useAccount.setState({ sync: 'syncing' });
  try {
    await syncProjects(supabaseRemote(await cloud(), userId), userId, {
      flush: flushProject,
      replaced: showNewerVersion,
      copied: continueInCopy,
      removed: detachProject,
    });
    const open = hasUnsynced(userId);
    useAccount.setState({ sync: open ? 'waiting' : 'synced' });
    if (open) schedule(UPLOAD_DELAY);
  } catch (error) {
    if (error instanceof AccountFullError) {
      useAccount.setState({ sync: 'full' });
      return;
    }
    console.warn('KaplaStudio: Abgleich mit der Cloud fehlgeschlagen.', error);
    useAccount.setState({ sync: 'offline' });
    schedule(RETRY_DELAY);
  }
}

/** Gleicht ab, in allen Fenstern zusammen immer nur einmal zur selben Zeit. */
export function syncNow(): Promise<void> {
  const { user } = useAccount.getState();
  if (!user) return Promise.resolve();
  clearTimeout(timer);
  if (running) return running;
  const work = async () => {
    try {
      if (navigator.locks) await navigator.locks.request('kaplastudio-abgleich', () => run(user.id));
      else await run(user.id);
    } finally {
      running = null;
    }
  };
  running = work();
  return running;
}

function onAuth(event: AuthChangeEvent, session: Session | null) {
  if (event === 'PASSWORD_RECOVERY') useAccount.setState({ choosePassword: true });
  const { user } = useAccount.getState();
  if (session) {
    const { id, email = '', user_metadata: meta } = session.user;
    const name = typeof meta.full_name === 'string' ? meta.full_name : '';
    setCurrentAccount(id);
    useAccount.setState({ status: 'in', user: { id, email, name } });
    if (user?.id !== id) schedule(0);
    return;
  }
  // Ohne Netz kommt keine Sitzung zurück, obwohl man angemeldet ist. Dann bleibt alles sichtbar.
  if (event !== 'SIGNED_OUT' && localStorage.getItem(SESSION_KEY)) {
    useAccount.setState({ status: 'in', user: null, sync: 'offline' });
    return;
  }
  clearTimeout(timer);
  setCurrentAccount(null);
  useAccount.setState({ status: 'out', user: null, sync: 'waiting' });
}

let started = false;

/** Stellt die Anmeldung wieder her. Ohne Konto wird dafür nichts geladen, außer `force` verlangt es. */
export function startAccount(force = false): void {
  if (started || !cloudAvailable) return;
  let known = false;
  try {
    known = localStorage.getItem(SESSION_KEY) !== null;
  } catch {
    // Gesperrter Speicher: dann gibt es auch keine Anmeldung.
  }
  if (!known && !force) {
    setCurrentAccount(null);
    useAccount.setState({ status: 'out' });
    return;
  }
  started = true;
  void cloud()
    .then((client) => {
      // Der Rückruf darf die Bibliothek nicht selbst aufrufen, deshalb der kleine Umweg.
      client.auth.onAuthStateChange((event, session) => setTimeout(() => onAuth(event, session)));
    })
    .catch(() => {
      started = false;
      useAccount.setState({ status: 'out' });
    });
  subscribeProjects(() => {
    const { user, sync } = useAccount.getState();
    if (!user || running || !hasUnsynced(user.id)) return;
    // Ein volles Konto nimmt nichts mehr an, aber Löschen schafft wieder Platz.
    if (sync === 'full' && listDeletions(user.id).length === 0) return;
    if (sync !== 'waiting') useAccount.setState({ sync: 'waiting' });
    schedule(UPLOAD_DELAY);
  });
  window.addEventListener('online', () => schedule(0));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') schedule(500);
  });
}

/** Meldet ab. Übertragene Bauwerke verschwinden aus diesem Browser und bleiben im Konto. */
export async function signOut(): Promise<void> {
  const { user } = useAccount.getState();
  const client = await cloud();
  await syncNow();
  const { error } = await client.auth.signOut({ scope: 'local' });
  if (error) throw error;
  // Erst abmelden, dann aufräumen: Ein Abgleich in einem anderen Fenster holt sonst alles gleich wieder.
  setCurrentAccount(null);
  if (user) forgetSyncedProjects(user.id);
}

/** Löscht das Konto samt allem in der Cloud. Die Bauwerke in diesem Browser bleiben. */
export async function deleteAccount(): Promise<void> {
  const id = useAccount.getState().user?.id ?? currentAccount();
  if (!id) return;
  const client = await cloud();
  await running;
  clearTimeout(timer);
  const { error } = await client.rpc('delete_account');
  if (error) throw error;
  useAccount.setState({ user: null });
  releaseProjects(id);
  await client.auth.signOut({ scope: 'local' });
}
