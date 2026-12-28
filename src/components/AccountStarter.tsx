'use client';

import { useEffect } from 'react';
import { startAccount } from '@/store/account';

/** Stellt auf jeder Seite die Anmeldung wieder her und hält die Bauwerke mit der Cloud gleich. */
export function AccountStarter({ force = false }: { force?: boolean }) {
  useEffect(() => startAccount(force), [force]);
  return null;
}
