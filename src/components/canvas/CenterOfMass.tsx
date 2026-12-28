'use client';

import { t } from '@/lib/i18n';
import { Html, Line } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import { useEffect, useState } from 'react';
import { formatCm } from '@/lib/kaplaConstants';
import { centerOfMass } from '@/lib/centerOfMass';
import { presentedPlanks } from '@/store/stageActions';
import { standingPlanks } from '@/store/editorActions';
import { useKaplaStore } from '@/store/useKaplaStore';

/** Zeigt den Schwerpunkt und das Lot auf den Boden, wenn der Knopf an ist. */
export function CenterOfMass() {
  const show = useKaplaStore((s) => s.showCenter);
  const stage = useKaplaStore((s) => s.stage);
  const planks = useKaplaStore((s) => (s.stage === 'steps' ? presentedPlanks(s) : standingPlanks(s)));
  const invalidate = useThree((s) => s.invalidate);
  const center = show && stage !== 'sim' ? centerOfMass(planks) : null;
  const cx = center?.[0];
  const cy = center?.[1];
  const cz = center?.[2];
  // Html hängt sich erst ein, wenn der Bauplatz schon steht. Beim Neuladen fehlt die Beschriftung sonst.
  const [labelReady, setLabelReady] = useState(false);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setLabelReady(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    invalidate();
  }, [cx, cy, cz, labelReady, invalidate]);

  if (!center) return null;

  return (
    <group>
      <mesh position={center}>
        <sphereGeometry args={[0.55, 16, 16]} />
        <meshBasicMaterial color="#e08a3c" depthTest={false} />
      </mesh>
      <Line points={[center, [center[0], 0.02, center[2]]]} color="#e08a3c" lineWidth={1.5} dashed dashSize={0.6} gapSize={0.4} />
      <mesh position={[center[0], 0.03, center[2]]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.7, 1.05, 24]} />
        <meshBasicMaterial color="#e08a3c" depthTest={false} />
      </mesh>
      {labelReady && (
        <Html position={[center[0], center[1] + 1.3, center[2]]} center style={{ pointerEvents: 'none' }} zIndexRange={[20, 0]}>
          <div className="rounded-lg bg-(--panel) px-2 py-1 text-xs font-semibold whitespace-nowrap text-ink shadow">
            {t('Schwerpunkt ·')}{' '}{formatCm(center[1])}{' '}{t('cm hoch')}
          </div>
        </Html>
      )}
    </group>
  );
}
