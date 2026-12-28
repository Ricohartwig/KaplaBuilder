import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AccountPage } from '@/components/AccountPage';
import { isLang, translate } from '@/lang';
import { cloudAvailable } from '@/lib/cloud/client';

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: `${isLang(lang) ? translate(lang, 'Konto') : 'Konto'} · KaplaStudio 3D` };
}

export default function Page() {
  if (!cloudAvailable) notFound();
  return <AccountPage />;
}
