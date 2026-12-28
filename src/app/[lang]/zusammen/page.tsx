import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { JoinPage } from '@/components/JoinPage';
import { isLang, translate } from '@/lang';
import { togetherAvailable } from '@/lib/together/wire';

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang: param } = await params;
  const lang = isLang(param) ? param : 'de';
  const title = `${translate(lang, 'Bau mit!')} · KaplaStudio 3D`;
  const description = translate(lang, 'Du bist eingeladen, gemeinsam an einem Bauwerk aus Holzsteinen zu bauen.');
  return { title, description, openGraph: { title, description, locale: lang === 'en' ? 'en_GB' : 'de_DE', type: 'website' }, robots: { index: false } };
}

export default function Page() {
  if (!togetherAvailable) notFound();
  return <JoinPage />;
}
