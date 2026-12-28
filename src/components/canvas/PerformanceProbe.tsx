'use client';

import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { Vector3 } from 'three';
import { useKaplaStore } from '@/store/useKaplaStore';

export interface PerformanceReport {
  frames: number;
  averageFps: number;
  medianMs: number;
  p95Ms: number;
  submitMs: number;
  drawCalls: number;
  triangles: number;
  renderer: string;
}

declare global {
  interface Window {
    kaplaMessung?: (seconds?: number) => Promise<PerformanceReport>;
    /** Bildschirmposition eines Punktes im Modell. Wie `kaplaStore` für automatisierte Browser-Tests */
    kaplaPunkt?: (x: number, y: number, z: number) => [number, number];
    kaplaStore?: typeof useKaplaStore;
  }
}

const UP = new Vector3(0, 1, 0);

/** Nur mit `?debug` geladen: dreht die Kamera einige Sekunden und misst jedes Bild. */
export function PerformanceProbe({ onReport }: { onReport: (report: PerformanceReport) => void }) {
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  const get = useThree((s) => s.get);
  const run = useRef<{ until: number; last: number; times: number[]; submit: number[]; done: (r: PerformanceReport) => void } | null>(null);
  const started = useRef(0);

  useEffect(() => {
    window.kaplaMessung = (seconds = 5) =>
      new Promise((resolve) => {
        const now = performance.now();
        run.current = { until: now + seconds * 1000, last: now, times: [], submit: [], done: resolve };
        invalidate();
      });
    window.kaplaPunkt = (x, y, z) => {
      const { camera } = get();
      const rect = gl.domElement.getBoundingClientRect();
      const p = new Vector3(x, y, z).project(camera);
      return [rect.left + ((p.x + 1) / 2) * rect.width, rect.top + ((1 - p.y) / 2) * rect.height];
    };
    window.kaplaStore = useKaplaStore;
    return () => {
      delete window.kaplaStore;
      delete window.kaplaMessung;
      delete window.kaplaPunkt;
    };
  }, [gl, get, invalidate]);

  useFrame(({ camera, controls }) => {
    started.current = performance.now();
    if (!run.current) return;
    const target = (controls as { target?: Vector3 } | null)?.target ?? new Vector3();
    camera.position.sub(target).applyAxisAngle(UP, 0.012).add(target);
    camera.lookAt(target);
  }, -3);

  // Positive Priorität übernimmt das Rendern, dadurch lässt sich die reine CPU-Zeit eines Bildes messen.
  useFrame(({ scene, camera }) => {
    gl.render(scene, camera);
    const r = run.current;
    if (!r) return;
    const now = performance.now();
    r.times.push(now - r.last);
    r.submit.push(now - started.current);
    r.last = now;
    if (now < r.until) {
      invalidate();
      return;
    }
    run.current = null;
    const times = r.times.slice(2).sort((a, b) => a - b);
    const total = times.reduce((a, b) => a + b, 0);
    const info = gl.getContext().getExtension('WEBGL_debug_renderer_info');
    const report: PerformanceReport = {
      frames: times.length,
      averageFps: (times.length / total) * 1000,
      medianMs: times[Math.floor(times.length / 2)] ?? 0,
      p95Ms: times[Math.floor(times.length * 0.95)] ?? 0,
      submitMs: r.submit.reduce((a, b) => a + b, 0) / r.submit.length,
      drawCalls: gl.info.render.calls,
      triangles: gl.info.render.triangles,
      renderer: info ? String(gl.getContext().getParameter(info.UNMASKED_RENDERER_WEBGL)) : 'unbekannt',
    };
    onReport(report);
    r.done(report);
  }, 1);

  return null;
}
