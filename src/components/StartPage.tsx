'use client';

import Link from 'next/link';
import { useEffect, type CSSProperties } from 'react';
import { STORAGE_KEY } from '@/store/useKaplaStore';

const WOOD = ['#e8c89a', '#d7ae78', '#c99662', '#efd3a6', '#e2c396'] as const;
const PAINT = ['#c8453b', '#3b74b4', '#edb93b'] as const;

/** Feste Lagen, damit Server und Browser dieselben Steine zeichnen. */
const STONES = Array.from({ length: 28 }, (_, i) => {
  const depth = 0.35 + ((i * 17) % 65) / 100;
  return {
    left: `${(i * 37 + 8) % 100}%`,
    delay: `${-((i * 1.7) % 18)}s`,
    duration: `${16 + (i % 7) * 2.4}s`,
    drift: `${((i % 5) - 2) * 18}px`,
    spin: `${(i * 23) % 50 - 25}deg`,
    tilt: `${12 + (i % 4) * 8}deg`,
    length: Math.round(54 + depth * 78),
    color: i % 6 === 0 ? PAINT[(i / 6) % PAINT.length]! : WOOD[i % WOOD.length]!,
    depth,
  };
});

const MOTES = Array.from({ length: 22 }, (_, i) => ({
  left: `${(i * 19 + 4) % 100}%`,
  delay: `${-((i * 0.9) % 12)}s`,
  duration: `${9 + (i % 5)}s`,
  size: 2 + (i % 3),
}));

function savedTheme(): 'light' | 'dark' {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const theme = raw ? (JSON.parse(raw) as { state?: { theme?: string } }).state?.theme : undefined;
    return theme === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function StartPage() {
  useEffect(() => {
    document.documentElement.dataset.theme = savedTheme();
  }, []);

  return (
    <main className="start-page relative flex h-dvh flex-col items-center justify-center overflow-hidden px-6 text-center">
      <div className="start-glow" aria-hidden />
      <div className="start-stones" aria-hidden>
        {STONES.map((stone, i) => (
          <span
            key={i}
            className="start-stone"
            style={
              {
                left: stone.left,
                '--delay': stone.delay,
                '--duration': stone.duration,
                '--drift': stone.drift,
                '--spin': stone.spin,
                '--tilt': stone.tilt,
                '--length': `${stone.length}px`,
                '--color': stone.color,
                '--depth': stone.depth,
              } as CSSProperties
            }
          />
        ))}
      </div>
      <div className="start-motes" aria-hidden>
        {MOTES.map((mote, i) => (
          <span
            key={i}
            className="start-mote"
            style={
              {
                left: mote.left,
                width: mote.size,
                height: mote.size,
                '--delay': mote.delay,
                '--duration': mote.duration,
              } as CSSProperties
            }
          />
        ))}
      </div>

      <div className="start-card glass relative z-10 flex w-full max-w-md flex-col items-center gap-5 rounded-3xl px-8 py-10">
        {/* eslint-disable-next-line @next/next/no-img-element -- statisches SVG, Bildoptimierung bringt nichts */}
        <img src="/icon.svg" alt="" width={64} height={64} />
        <div>
          <p className="text-xs font-semibold tracking-[0.22em] text-accent uppercase">KaplaStudio</p>
          <h1 className="mt-2 text-4xl font-bold tracking-tight text-balance">Bauwerke aus Holzsteinen</h1>
          <p className="mt-3 text-sm leading-relaxed text-muted">Stein für Stein, genau wie in der Hand. Danach kannst du prüfen, ob es hält, und einen Bauplan drucken.</p>
        </div>
        <Link
          href="/bauen"
          className="flex h-12 w-full items-center justify-center rounded-2xl bg-accent text-base font-bold text-accent-ink shadow-lg transition-transform hover:scale-[1.02] active:scale-[0.99]"
        >
          Bauwerk starten
        </Link>
      </div>
    </main>
  );
}
