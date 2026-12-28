import type { SupabaseClient } from '@supabase/supabase-js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

/**
 * Konten gibt es erst, wenn sie eingeschaltet sind. Dieselben Zugangsdaten braucht auch das gemeinsame Bauen,
 * und das geht ganz ohne Konto.
 */
export const cloudAvailable = Boolean(url && key && process.env.NEXT_PUBLIC_KONTO === '1');

export const SESSION_KEY = 'kaplastudio-anmeldung';

let client: Promise<SupabaseClient> | null = null;

/** Lädt die Bibliothek erst, wenn jemand ein Konto nutzt. */
export function cloud(): Promise<SupabaseClient> {
  if (!url || !key) return Promise.reject(new Error('Cloud ist nicht eingerichtet'));
  client ??= import('@supabase/supabase-js').then(({ createClient }) =>
    createClient(url, key, {
      // PKCE: Ein Anmeldelink gilt nur in dem Browser, der ihn angefordert hat. Sonst könnte ein fremder Link
      // unbemerkt in ein anderes Konto anmelden, und die Bauwerke dieses Browsers wanderten dorthin.
      auth: { storageKey: SESSION_KEY, flowType: 'pkce' },
    }),
  );
  return client;
}

/** Der Google-Knopf erscheint erst, wenn Google in Supabase eingerichtet ist. */
export async function googleEnabled(): Promise<boolean> {
  if (!url || !key) return false;
  try {
    const response = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key } });
    const settings = (await response.json()) as { external?: { google?: boolean } };
    return settings.external?.google === true;
  } catch {
    return false;
  }
}
