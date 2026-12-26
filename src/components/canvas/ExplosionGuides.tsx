'use client';

import { useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import { BufferGeometry, Float32BufferAttribute, LineDashedMaterial, LineSegments } from 'three';
import { cachedBox } from '@/lib/geometry';
import type { KaplaPlank } from '@/lib/kaplaConstants';
import { explosionGap } from '@/store/stageActions';
import { useKaplaStore } from '@/store/useKaplaStore';

/** Gestrichelte Linien von jedem Stein hinunter zu der Stelle, an der er aufsetzt. */
export function ExplosionGuides({ planks }: { planks: readonly KaplaPlank[] }) {
  const invalidate = useThree((s) => s.invalidate);
  const guides = useKaplaStore((s) => s.guides);
  const explosion = useKaplaStore((s) => s.explosion);
  const all = useKaplaStore((s) => s.planks);

  const lines = useMemo(() => {
    const gap = explosionGap(all, explosion);
    const points: number[] = [];
    if (guides && gap > 0.2) {
      for (const p of planks) {
        if (p.layer === 1) continue;
        const { c, min } = cachedBox(p);
        points.push(c[0], min[1], c[2], c[0], min[1] - gap, c[2]);
      }
    }
    const geometry = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(points, 3));
    const material = new LineDashedMaterial({ color: '#8a5a30', dashSize: 0.7, gapSize: 0.5, transparent: true, opacity: 0.75 });
    const object = new LineSegments(geometry, material);
    object.computeLineDistances();
    object.visible = points.length > 0;
    return object;
  }, [planks, all, guides, explosion]);

  useEffect(() => {
    invalidate();
    return () => {
      lines.geometry.dispose();
      lines.material.dispose();
    };
  }, [lines, invalidate]);

  return <primitive object={lines} />;
}
