'use client';

import { useMemo } from 'react';
import { previewFaces } from '@/lib/templatePreview';
import type { KaplaPlank } from '@/lib/kaplaConstants';

export function TemplatePreview({ planks, title }: { planks: readonly KaplaPlank[]; title: string }) {
  const faces = useMemo(() => previewFaces(planks, 220, 132), [planks]);
  return (
    <svg viewBox="0 0 220 132" role="img" aria-label={`Vorschau ${title}`} className="h-[132px] w-full">
      <rect width="220" height="132" rx="14" className="fill-[rgb(120_84_48_/_0.08)]" />
      {faces.map((face, i) => (
        <polygon key={i} points={face.points} fill={face.fill} stroke="rgb(70 42 16 / 0.28)" strokeWidth="0.4" />
      ))}
    </svg>
  );
}
