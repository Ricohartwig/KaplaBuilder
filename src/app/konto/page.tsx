import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AccountPage } from '@/components/AccountPage';
import { cloudAvailable } from '@/lib/cloud/client';

export const metadata: Metadata = { title: 'Konto · KaplaStudio 3D' };

export default function Page() {
  if (!cloudAvailable) notFound();
  return <AccountPage />;
}
