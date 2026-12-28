import '@fontsource-variable/figtree';
import './globals.css';
import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { AccountStarter } from '@/components/AccountStarter';

export const metadata: Metadata = {
  title: 'KaplaStudio 3D',
  icons: { icon: '/icon.svg' },
  description: 'Bauwerke aus Kapla-Steinen am Bildschirm bauen: Stein für Stein, exakt im Verhältnis 1 : 3 : 15.',
};

export const viewport: Viewport = { themeColor: '#1c1815' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="de" data-theme="dark" suppressHydrationWarning>
      <body>
        <AccountStarter />
        {children}
      </body>
    </html>
  );
}
