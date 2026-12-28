'use client';

import { useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo } from 'react';
import type { KaplaPlank } from '@/lib/kaplaConstants';
import { PlankBatch, type BatchStyle } from '@/lib/three/PlankBatch';
import { HELPER_LAYER } from '@/lib/three/GhostVisual';

const MIN_CAPACITY = 256;

interface Props {
  planks: readonly KaplaPlank[];
  /** Muss eine stabile Referenz sein: Ein neuer Stil baut Material und Puffer neu auf. */
  style: BatchStyle;
  helper?: boolean;
}

/** Alle übergebenen Steine als Instanzen: ein Draw Call für die Flächen, einer für die Kanten. */
export function PlankInstances({ planks, style, helper = false }: Props) {
  const invalidate = useThree((s) => s.invalidate);
  const capacity = Math.max(MIN_CAPACITY, 2 ** Math.ceil(Math.log2(planks.length || 1)));

  const batch = useMemo(() => {
    const created = new PlankBatch(capacity, style);
    if (helper) created.traverse((o) => o.layers.set(HELPER_LAYER));
    return created;
  }, [capacity, style, helper]);

  useLayoutEffect(() => {
    batch.setPlanks(planks);
    invalidate();
  }, [batch, planks, invalidate]);

  useEffect(() => () => batch.dispose(), [batch]);

  return <primitive object={batch} />;
}
