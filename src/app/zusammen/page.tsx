import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { JoinPage } from '@/components/JoinPage';
import { togetherAvailable } from '@/lib/together/wire';

const title = 'Bau mit! · KaplaStudio 3D';
const description = 'Du bist eingeladen, gemeinsam an einem Bauwerk aus Holzsteinen zu bauen.';

export const metadata: Metadata = { title, description, openGraph: { title, description, locale: 'de_DE', type: 'website' }, robots: { index: false } };

export default function Page() {
  if (!togetherAvailable) notFound();
  return <JoinPage />;
}
