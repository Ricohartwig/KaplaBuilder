'use client';

import { Html, Line } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import { useEffect, useRef, useState } from 'react';
import { Raycaster, Vector2 } from 'three';
import { cachedBox, type Box, type Ray } from '@/lib/geometry';
import { formatCm, type Vec3 } from '@/lib/kaplaConstants';
import { measurePoint, measureSpan } from '@/lib/measure';
import { standingPlanks } from '@/store/editorActions';
import { useKaplaStore } from '@/store/useKaplaStore';

function Marker({ point }: { point: Vec3 }) {
  return (
    <mesh position={point}>
      <sphereGeometry args={[0.35, 12, 12]} />
      <meshBasicMaterial color="#e08a3c" depthTest={false} />
    </mesh>
  );
}

/** Zwei Klicks messen den Abstand, bevor ein Balken dazwischenkommt. */
export function MeasureTape() {
  const tool = useKaplaStore((s) => s.tool);
  const measure = useKaplaStore((s) => s.measure);
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  const connected = useThree((s) => s.events.connected) as HTMLElement | undefined;
  const invalidate = useThree((s) => s.invalidate);
  const [hover, setHover] = useState<Vec3 | null>(null);
  const pointer = useRef({ x: 0, y: 0, alt: false });

  useEffect(() => {
    if (tool !== 'measure') return;
    const element = connected ?? gl.domElement;
    const raycaster = new Raycaster();
    const ndc = new Vector2();

    const ray = (): Ray => {
      const rect = element.getBoundingClientRect();
      ndc.set(((pointer.current.x - rect.left) / rect.width) * 2 - 1, 1 - ((pointer.current.y - rect.top) / rect.height) * 2);
      raycaster.setFromCamera(ndc, camera);
      return { origin: raycaster.ray.origin.toArray(), dir: raycaster.ray.direction.toArray() };
    };

    const point = (): Vec3 | null => {
      const s = useKaplaStore.getState();
      const boxes: Box[] = standingPlanks(s).map(cachedBox);
      return measurePoint(ray(), boxes, s.grid, pointer.current.alt);
    };

    const onMove = (e: PointerEvent) => {
      pointer.current = { x: e.clientX, y: e.clientY, alt: e.altKey };
      if (!(e.target instanceof Node) || !element.contains(e.target)) {
        setHover(null);
        return;
      }
      setHover(point());
      invalidate();
    };

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0 || e.buttons !== 1) return;
      if (e.ctrlKey && /Mac/.test(navigator.userAgent)) return;
      pointer.current = { x: e.clientX, y: e.clientY, alt: e.altKey };
      const next = point();
      if (!next) return;
      const s = useKaplaStore.getState();
      if (!s.measure.a || s.measure.b) s.set({ measure: { a: next, b: null } });
      else s.set({ measure: { a: s.measure.a, b: next } });
      invalidate();
    };

    element.addEventListener('pointermove', onMove);
    element.addEventListener('pointerdown', onDown);
    return () => {
      element.removeEventListener('pointermove', onMove);
      element.removeEventListener('pointerdown', onDown);
    };
  }, [tool, camera, gl, connected, invalidate]);

  if (tool !== 'measure') return null;
  const end = measure.b ?? (measure.a && tool === 'measure' ? hover : null);
  const span = measure.a && end ? measureSpan(measure.a, end) : null;
  const mid: Vec3 | null =
    measure.a && end ? [(measure.a[0] + end[0]) / 2, (measure.a[1] + end[1]) / 2 + 1.2, (measure.a[2] + end[2]) / 2] : null;

  return (
    <>
      {measure.a && <Marker point={measure.a} />}
      {measure.b && <Marker point={measure.b} />}
      {measure.a && end && <Line points={[measure.a, end]} color="#e08a3c" lineWidth={2} depthTest={false} />}
      {span && mid && (
        <Html position={mid} center style={{ pointerEvents: 'none' }}>
          <div className="rounded-lg bg-(--panel) px-2 py-1 text-xs font-semibold whitespace-nowrap text-ink shadow">
            {formatCm(span.flat)} cm waagerecht
            {Math.abs(span.rise) > 0.05 ? ` · ${formatCm(span.straight)} cm direkt` : ''}
          </div>
        </Html>
      )}
    </>
  );
}
