'use client';

import { useEffect } from 'react';
import { useKaplaStore } from '@/store/useKaplaStore';

export function Toast() {
  const toast = useKaplaStore((s) => s.toast);
  useEffect(() => {
    if (!toast) return;
    // Lange Sätze brauchen länger zum Lesen.
    const timer = setTimeout(() => useKaplaStore.getState().set({ toast: null }), 2000 + toast.text.length * 45);
    return () => clearTimeout(timer);
  }, [toast]);
  return (
    <div role="status" className="pointer-events-none absolute inset-x-0 bottom-16 z-20 flex justify-center pl-72">
      {toast && (
        <div key={toast.nonce} className="rise rounded-full bg-ink px-4 py-2 text-xs font-semibold text-(--stage) shadow-lg">
          {toast.text}
        </div>
      )}
    </div>
  );
}
