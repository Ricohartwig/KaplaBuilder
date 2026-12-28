'use client';

import type { ReactNode } from 'react';
import { LanguageContext, setLanguage, type Language } from '@/lib/i18n';

/** Reicht die Sprache der Seite an alle Texte weiter, auch an die außerhalb von React. */
export function LanguageProvider({ language, children }: { language: Language; children: ReactNode }) {
  setLanguage(language);
  return <LanguageContext value={language}>{children}</LanguageContext>;
}
