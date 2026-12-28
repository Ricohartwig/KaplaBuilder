export type Lang = 'de' | 'en';
export type Dictionary = Readonly<Record<string, string>>;
export interface Language {
  lang: Lang;
  /** Deutscher Text → Übersetzung. Auf Deutsch leer, dann gilt der Text im Code. */
  texts: Dictionary;
}

export const GERMAN_TEXTS: Dictionary = {};
export const LANG_COOKIE = 'sprache';
export const isLang = (value: unknown): value is Lang => value === 'de' || value === 'en';

/** Erste Sprache aus der Browsereinstellung, die es hier gibt. Wer beide nicht nennt, bekommt Englisch. */
export function preferredLang(header: string | null): Lang {
  if (!header) return 'de';
  const wanted = header
    .split(',')
    .map((part) => {
      const [tag = '', ...rest] = part.trim().toLowerCase().split(';');
      const weight = rest.map((r) => r.trim()).find((r) => r.startsWith('q='));
      return { lang: tag.split('-')[0], weight: weight ? Number(weight.slice(2)) || 0 : 1 };
    })
    .filter((w) => w.weight > 0)
    .sort((a, b) => b.weight - a.weight);
  return wanted.find((w) => w.lang === 'de' || w.lang === 'en')?.lang === 'de' ? 'de' : 'en';
}
