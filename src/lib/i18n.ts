import { createContext, use } from 'react';
import { GERMAN_TEXTS, LANG_COOKIE, type Lang, type Language } from '@/lang/types';

export type { Lang, Language };

export const GERMAN: Language = { lang: 'de', texts: GERMAN_TEXTS };
export const LanguageContext = createContext<Language>(GERMAN);

/** Im Browser gibt es nur eine Sprache je Seite. Ein Wechsel lädt neu. */
let current = GERMAN;
/** Der Server zeichnet beide Sprachen nebeneinander, dort gilt die des jeweiligen Seitenbaums. */
let onServer = false;

export function setLanguage(next: Language): void {
  if (typeof window === 'undefined') onServer = true;
  else current = next;
}

function language(): Language {
  if (!onServer) return current;
  try {
    // `use` darf anders als andere Hooks auch bedingt und in Hilfsfunktionen stehen, solange gerade gezeichnet wird.
    // eslint-disable-next-line react-hooks/rules-of-hooks
    return use(LanguageContext);
  } catch {
    // Außerhalb des Zeichnens gibt es keinen Seitenbaum.
    return GERMAN;
  }
}

type Values = Readonly<Record<string, string | number>>;

export function fill(text: string, values?: Values): string {
  return values ? text.replace(/\{(\w+)\}/g, (all, key: string) => (key in values ? String(values[key]) : all)) : text;
}

/** Übersetzt. Der deutsche Text ist zugleich der Schlüssel, Fehlendes erscheint auf Deutsch. */
export const t = (text: string, values?: Values): string => fill(language().texts[text] ?? text, values);

export const lang = (): Lang => language().lang;
/** Britisches Englisch, denn dort rechnet man in Zentimetern und druckt auf A4. */
export const locale = (): string => (lang() === 'en' ? 'en-GB' : 'de-DE');

const formats = new Map<string, Intl.NumberFormat>();

export function formatNumber(value: number, digits = 1, fixed = false): string {
  const key = `${locale()}|${digits}|${fixed}`;
  let format = formats.get(key);
  if (!format) {
    format = new Intl.NumberFormat(locale(), { maximumFractionDigits: digits, minimumFractionDigits: fixed ? digits : 0 });
    formats.set(key, format);
  }
  return format.format(value);
}

/** Zahl mit Wort: „1 Stein“, „1.200 Steine“ */
export const count = (n: number, one: string, many: string): string => t(`{n} ${n === 1 ? one : many}`, { n: formatNumber(n) });
export const stones = (n: number): string => count(n, 'Stein', 'Steine');

export function chooseLanguage(next: Lang): void {
  document.cookie = `${LANG_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
  window.location.reload();
}
