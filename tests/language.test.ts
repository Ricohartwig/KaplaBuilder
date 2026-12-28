import { describe, expect, it } from 'vitest';
import { en } from '@/lang/en';
import { preferredLang } from '@/lang/types';
import { shownTexts } from './texts';

const texts = shownTexts();
const wanted = new Set(texts.filter((t) => t.wrapped).map((t) => t.text));
const holes = (text: string) => [...text.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort();
/** Eigennamen und Einheiten, die in jeder Sprache gleich sind */
const PLAIN = new Set(['KAPLASTUDIO', 'KaplaStudio 3D', 'MB)']);
/** Werte, die nur im Code vorkommen */
const INTERNAL = new Set(['build', 'select', 'selected', 'delete', 'pick', 'measure', 'carry']);

describe('Englisch', () => {
  it('kennt jeden Text, der auf dem Bildschirm steht', () => {
    const missing = texts.filter((t) => t.wrapped && !(t.text in en) && !INTERNAL.has(t.text)).map((t) => `${t.where} ${t.text}`);
    expect(missing).toEqual([]);
  });

  it('findet keinen Text, der an der Übersetzung vorbeigeht', () => {
    expect(texts.filter((t) => !t.wrapped && !PLAIN.has(t.text)).map((t) => `${t.where} ${t.text}`)).toEqual([]);
  });

  it('enthält nichts Überflüssiges und keine verlorenen Platzhalter', () => {
    expect(Object.keys(en).filter((key) => !wanted.has(key))).toEqual([]);
    expect(Object.entries(en).filter(([de, english]) => holes(de).join() !== holes(english).join())).toEqual([]);
    expect(Object.entries(en).filter(([, english]) => /[äöüßÄÖÜ„]/.test(english))).toEqual([]);
  });

  it('richtet sich nach der Sprache des Browsers', () => {
    expect(preferredLang('de-DE,de;q=0.9,en;q=0.8')).toBe('de');
    expect(preferredLang('en-US,en;q=0.9,de;q=0.8')).toBe('en');
    expect(preferredLang('fr-FR,de;q=0.5,en;q=0.7')).toBe('en');
    expect(preferredLang('de-AT')).toBe('de');
    expect(preferredLang('ja')).toBe('en');
    // Suchmaschinen nennen keine Sprache und sehen weiter die deutsche Seite.
    expect(preferredLang(null)).toBe('de');
  });
});
