'use client';

import { useEffect } from 'react';
import type { StabilityAnswer, StabilityQuestion } from '@/lib/stability.worker';
import { useKaplaStore } from '@/store/useKaplaStore';

/** Erst prüfen, wenn kurz niemand baut. */
const PAUSE = 350;
/** Größere Bauwerke bräuchten zu lange, dafür gibt es „Stabilität testen“. */
export const MAX_WATCHED = 1500;

/** Prüft beim Bauen im Hintergrund, welche Steine wackeln. */
export function StabilityWatch() {
  const on = useKaplaStore((s) => s.showWobble && s.stage === 'edit');

  useEffect(() => {
    const { getState, setState, subscribe } = useKaplaStore;
    if (!on || typeof Worker === 'undefined') {
      setState({ stability: null });
      return;
    }
    const worker = new Worker(new URL('../lib/stability.worker.ts', import.meta.url), { type: 'module' });
    let id = 0;
    let timer = 0;
    const ask = () => {
      window.clearTimeout(timer);
      id++;
      const { planks, carry } = getState();
      if (planks.length === 0 || planks.length > MAX_WATCHED) {
        setState({ stability: null });
        return;
      }
      // Mit Steinen in der Hand fehlt gerade etwas. Das Urteil kommt nach dem Absetzen.
      if (carry) return;
      timer = window.setTimeout(() => worker.postMessage({ id, planks } satisfies StabilityQuestion), PAUSE);
    };
    worker.onmessage = (e: MessageEvent<StabilityAnswer>) => {
      if (e.data.id === id) setState({ stability: { planks: getState().planks, moved: e.data.moved } });
    };
    worker.onerror = (e) => {
      console.warn('KaplaStudio: Die Prüfung im Hintergrund ist ausgefallen.', e.message);
      setState({ stability: null });
    };
    ask();
    const stop = subscribe((s, before) => {
      if (s.planks !== before.planks || (s.carry === null && before.carry !== null)) ask();
    });
    return () => {
      stop();
      window.clearTimeout(timer);
      worker.terminate();
    };
  }, [on]);

  return null;
}
