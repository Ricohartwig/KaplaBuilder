import '@fontsource-variable/figtree';
import '../globals.css';
import type { Metadata, Viewport } from 'next';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { AccountStarter } from '@/components/AccountStarter';
import { LanguageProvider } from '@/components/LanguageProvider';
import { isLang, languageOf, LANGS, translate } from '@/lang';

interface Props {
  params: Promise<{ lang: string }>;
}

export const dynamicParams = false;
export const generateStaticParams = () => LANGS.map((lang) => ({ lang }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang } = await params;
  return {
    title: 'KaplaStudio 3D',
    icons: { icon: '/icon.svg' },
    description: isLang(lang) ? translate(lang, 'Bauwerke aus Kapla-Steinen am Bildschirm bauen: Stein für Stein, exakt im Verhältnis 1 : 3 : 15.') : undefined,
  };
}

export const viewport: Viewport = { themeColor: '#1c1815' };

export default async function RootLayout({ children, params }: Props & { children: ReactNode }) {
  const { lang } = await params;
  if (!isLang(lang)) notFound();
  return (
    <html lang={lang} data-theme="dark" suppressHydrationWarning>
      <body>
        <LanguageProvider language={languageOf(lang)}>
          <AccountStarter />
          {children}
        </LanguageProvider>
      </body>
    </html>
  );
}
