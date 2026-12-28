import type { KaplaState } from '@/store/useKaplaStore';
import { playEffect, SILENCE, type EffectName, type Scene } from './audio';
import type { KaplaPlank } from './kaplaConstants';
import type { WorldId } from './worlds';

/** Was beim Bauen zu hören ist. `count` ist die Zahl der Steine, die aufeinandertreffen. */
export type BuildSound = { kind: 'place'; count: number } | { kind: 'take' | 'remove' | 'crash' | 'refuse' | 'turn' | 'cheer' };

type Heard = Pick<KaplaState, 'planks' | 'carry' | 'held' | 'toast' | 'stage' | 'shownStep' | 'simStatus'>;

/** Ab so vielen Steinen klingt das Abräumen nach einem umfallenden Bauwerk. */
const CRASH = 12;

function relaid(planks: readonly KaplaPlank[], before: readonly KaplaPlank[]): number {
  const old = new Map(before.map((p) => [p.id, p]));
  return planks.filter((p) => {
    const was = old.get(p.id);
    return (
      !was ||
      was.rotationY !== p.rotationY ||
      was.orientation !== p.orientation ||
      was.tilt.some((v, i) => v !== p.tilt[i]) ||
      was.position.some((v, i) => v !== p.position[i])
    );
  }).length;
}

/** Vergleicht zwei Zustände des Editors. So klingen auch Rückgängig, Tasten und Menüs richtig. */
export function buildSound(now: Heard, before: Heard): BuildSound | null {
  if (now.toast !== before.toast && now.toast?.refused) return { kind: 'refuse' };
  if (now.planks !== before.planks) {
    const change = now.planks.length - before.planks.length;
    if (change < 0) return { kind: change <= -CRASH ? 'crash' : 'remove' };
    const count = relaid(now.planks, before.planks);
    return count > 0 ? { kind: 'place', count } : null;
  }
  if (now.carry !== before.carry) {
    if (!now.carry) return null;
    return { kind: before.carry ? 'turn' : 'take' };
  }
  if (now.held !== before.held) return { kind: 'turn' };
  if (now.stage === 'steps' && before.stage === 'steps' && now.shownStep !== before.shownStep) {
    return now.shownStep > before.shownStep ? { kind: 'place', count: 1 } : { kind: 'take' };
  }
  if (now.stage === 'sim' && now.simStatus.resting && !before.simStatus.resting && now.simStatus.moved.length === 0) return { kind: 'cheer' };
  return null;
}

const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]!;
const vary = (amount: number) => 1 + (Math.random() * 2 - 1) * amount;

const KNOCKS = ['setzen-1', 'setzen-2', 'setzen-3', 'setzen-4'] as const;
const CRASHES = ['poltern-1', 'poltern-2', 'poltern-3'] as const;

const last = new Map<string, number>();
/** Beim Gedrückthalten oder Ziehen am Regler soll es nicht rattern. */
function tooSoon(kind: string, pause: number): boolean {
  const now = performance.now();
  if (now - (last.get(kind) ?? -Infinity) < pause) return true;
  last.set(kind, now);
  return false;
}

export function playBuildSound(sound: BuildSound): void {
  if (tooSoon(sound.kind, sound.kind === 'cheer' ? 1500 : 55)) return;
  switch (sound.kind) {
    case 'place':
      for (let i = 0; i < Math.min(sound.count, 5); i++) {
        playEffect(pick(KNOCKS), { gain: i === 0 ? 0.75 : 0.4, rate: vary(0.07), pan: i === 0 ? 0 : Math.random() - 0.5, delay: i * 0.035 });
      }
      return;
    case 'take':
      return playEffect('nehmen', { gain: 0.5, rate: vary(0.05) });
    case 'remove':
      return playEffect('loeschen', { gain: 0.6, rate: vary(0.05) });
    case 'crash':
      return playEffect('poltern-3', { gain: 0.8 });
    case 'refuse':
      return playEffect('nein', { gain: 0.6 });
    case 'turn':
      return playEffect('drehen', { gain: 0.45, rate: vary(0.05) });
    case 'cheer':
      return playEffect('hurra', { gain: 0.6 });
  }
}

export function playClick(): void {
  if (!tooSoon('click', 40)) playEffect('klick', { gain: 0.3, rate: vary(0.03) });
}

/** Aufprall in der Simulation. `strength` reicht von 0 bis 1. */
export function playKnock(strength: number, pan: number, slow: boolean): void {
  playEffect(strength > 0.85 && Math.random() < 0.3 ? pick(CRASHES) : pick(KNOCKS), {
    gain: 0.12 + strength * 0.6,
    rate: vary(0.16) * (slow ? 0.6 : 1),
    pan,
  });
}

export type Ground = 'holz' | 'stein' | 'wiese' | 'sand' | 'schnee' | 'metall' | 'teppich';

const GROUNDS: Record<WorldId, { plot: Ground; around: Ground }> = {
  wald: { plot: 'holz', around: 'wiese' },
  inseln: { plot: 'stein', around: 'wiese' },
  riff: { plot: 'stein', around: 'sand' },
  burg: { plot: 'stein', around: 'wiese' },
  winter: { plot: 'stein', around: 'schnee' },
  weltraum: { plot: 'metall', around: 'sand' },
  zimmer: { plot: 'teppich', around: 'holz' },
};

/** Worauf die Figur steht. Über dem Boden sind es immer Holzsteine. */
export function groundUnder(world: WorldId, height: number, onPlot: boolean): Ground {
  if (height > 0.3) return 'holz';
  return onPlot ? GROUNDS[world].plot : GROUNDS[world].around;
}

let foot = 1;
export function playStep(ground: Ground, run: boolean): void {
  foot = -foot;
  playEffect(`schritt-${ground}-${pick([1, 2, 3] as const)}` as EffectName, { gain: run ? 0.5 : 0.34, rate: vary(0.08), pan: foot * 0.12 });
}

/** Grollen über die ganze Dauer des Bebens */
export const playQuake = (strength: 1 | 2 | 3) => playEffect('beben', { gain: 0.45 + strength * 0.18 });
export const playRoll = () => playEffect('rollen', { gain: 0.6, rate: vary(0.05) });

export const playJump = () => playEffect('sprung', { gain: 0.35, rate: vary(0.05) });
export const playLanding = (impact: number) => playEffect('landung', { gain: Math.min(0.8, Math.max(0.2, impact / 40)), rate: vary(0.05) });

/** Musik und Umgebung zum Ort in der App. */
export function sceneFor(s: Pick<KaplaState, 'backdrop' | 'world' | 'theme' | 'walkMode' | 'stage' | 'sim'> | null): Scene {
  if (!s) return { ...SILENCE, music: 'musik-start' };
  if (s.stage === 'sim' && s.sim.wind) return { music: 'musik-bauen', ambience: 'umgebung-sturm', ambienceLevel: 0.5 + s.sim.strength * 0.5 };
  if (s.backdrop !== 'world') return { ...SILENCE, music: 'musik-bauen' };
  return {
    music: s.walkMode ? `musik-${s.world}` : 'musik-bauen',
    ambience: s.world === 'wald' ? (s.theme === 'dark' ? 'umgebung-wald-nacht' : 'umgebung-wald-tag') : `umgebung-${s.world}`,
    ambienceLevel: s.walkMode ? 1.6 : 0.8,
  };
}
