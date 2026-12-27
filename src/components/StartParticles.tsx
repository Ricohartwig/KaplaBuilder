import type { CSSProperties } from 'react';

/** Feste Werte, damit Server und Browser dieselben Partikel zeigen. */
const PARTICLES = Array.from({ length: 48 }, (_, i) => {
  const n = (i * 47) % 100;
  return {
    left: `${(i * 17 + 6) % 100}%`,
    size: 2 + (i % 5),
    duration: `${12 + (i % 9) * 2}s`,
    delay: `${-((i * 1.7) % 18)}s`,
    drift: `${(n - 50) * 1.8}px`,
    glow: i % 3 === 0,
  };
});

/** Warme Staubpunkte, die langsam durch den dunklen Hintergrund fliegen. */
export function StartParticles() {
  return (
    <div className="start-motes" aria-hidden>
      {PARTICLES.map((particle, i) => (
        <span
          key={i}
          className={particle.glow ? 'start-mote start-mote-glow' : 'start-mote'}
          style={
            {
              left: particle.left,
              width: particle.size,
              height: particle.size,
              '--duration': particle.duration,
              '--delay': particle.delay,
              '--drift': particle.drift,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}
