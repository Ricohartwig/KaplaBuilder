import '@fontsource-variable/figtree';
import './globals.css';
import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'KaplaStudio 3D',
  icons: { icon: '/icon.svg' },
  description: 'Bauwerke aus Kapla-Steinen am Bildschirm bauen: Stein für Stein, exakt im Verhältnis 1 : 3 : 15.',
};

export const viewport: Viewport = { themeColor: '#e6dccd' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="de" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
