import { GERMAN_TEXTS, type Lang, type Language } from './types';
import { en } from './en';

export const LANGS: readonly Lang[] = ['de', 'en'];
export { isLang } from './types';

/** Nur für den Server. Wer Deutsch liest, lädt so keine einzige Übersetzung. */
export const languageOf = (lang: Lang): Language => ({ lang, texts: lang === 'en' ? en : GERMAN_TEXTS });

/** Für Seitentitel und Vorschautexte */
export const translate = (lang: Lang, text: string): string => (lang === 'en' ? (en[text] ?? text) : text);
