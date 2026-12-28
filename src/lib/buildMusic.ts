/** Wird die Musik im selben Moment beendet, bricht der Browser das Starten ab. Das ist kein Fehler. */
const resume = (ctx: AudioContext) => ctx.resume().catch(() => {});

/** Lautstärke der Hintergrundmusik im Baumodus, 0 stumm bis 1 voll. */
export const DEFAULT_MUSIC_VOLUME = 0.4;
export const MUSIC_VOLUME_STEP = 0.1;

export function clampMusicVolume(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_MUSIC_VOLUME;
  return Math.min(1, Math.max(0, Math.round(value * 10) / 10));
}

export function nudgeMusicVolume(current: number, direction: 1 | -1): number {
  return clampMusicVolume(clampMusicVolume(current) + direction * MUSIC_VOLUME_STEP);
}

/** Erkennt Plus und Minus am Zeichen, nicht am Tastencode. Auf Deutsch liegt `?` auf der Taste `Minus`. */
export function musicVolumeDirection(event: {
  key: string;
  code: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
}): 1 | -1 | 0 {
  if (event.ctrlKey || event.metaKey || event.altKey) return 0;
  if (event.key === '+' || event.key === '=' || event.code === 'NumpadAdd') return 1;
  if (event.key === '-' || event.key === '_' || event.code === 'NumpadSubtract') return -1;
  return 0;
}

const midi = (note: number) => 440 * 2 ** ((note - 69) / 12);

/** Ruhige Acht-Takt-Schleife in G-Dur, Pentatonik, Tempo 68. 0 ist eine Pause. */
const MELODY = [
  67, 71, 74, 71, 69, 67, 64, 62, 64, 67, 71, 69, 67, 64, 62, 0, 72, 71, 69, 67, 64, 67, 69, 71, 74, 69, 67, 64, 62, 67, 0, 0,
] as const;

const BASS = [43, 43, 40, 40, 36, 36, 38, 38] as const;

const CHORDS: readonly (readonly number[])[] = [
  [55, 59, 62],
  [55, 59, 62],
  [52, 55, 59],
  [52, 55, 59],
  [48, 52, 55],
  [48, 52, 55],
  [50, 54, 57],
  [50, 54, 57],
];

const BPM = 68;
const BEAT = 60 / BPM;
const STEPS = MELODY.length;

type Engine = {
  ctx: AudioContext;
  master: GainNode;
  timer: number;
  step: number;
  nextTime: number;
  volume: number;
};

let engine: Engine | null = null;

function tone(
  ctx: AudioContext,
  dest: AudioNode,
  freq: number,
  time: number,
  duration: number,
  gain: number,
  type: OscillatorType,
  attack = 0.02,
) {
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, time);
  amp.gain.setValueAtTime(0.0001, time);
  amp.gain.exponentialRampToValueAtTime(gain, time + attack);
  amp.gain.exponentialRampToValueAtTime(0.0001, time + duration);
  osc.connect(amp);
  amp.connect(dest);
  osc.start(time);
  osc.stop(time + duration + 0.04);
}

function schedule(current: Engine, step: number, time: number) {
  const { ctx, master } = current;
  const melody = MELODY[step]!;
  if (melody) tone(ctx, master, midi(melody), time, BEAT * 1.45, 0.18, 'triangle', 0.014);

  if (step % 4 === 0) {
    const bar = step / 4;
    tone(ctx, master, midi(BASS[bar]!), time, BEAT * 3.6, 0.14, 'sine', 0.08);
    for (const note of CHORDS[bar]!) {
      tone(ctx, master, midi(note), time, BEAT * 3.8, 0.055, 'sine', 0.35);
      tone(ctx, master, midi(note) * 1.003, time, BEAT * 3.8, 0.03, 'triangle', 0.4);
    }
  }
}

function tick(current: Engine) {
  const horizon = current.ctx.currentTime + 0.28;
  while (current.nextTime < horizon) {
    schedule(current, current.step, current.nextTime);
    current.nextTime += BEAT;
    current.step = (current.step + 1) % STEPS;
  }
}

function applyVolume(current: Engine) {
  const now = current.ctx.currentTime;
  current.master.gain.cancelScheduledValues(now);
  current.master.gain.setTargetAtTime(current.volume * 0.85, now, 0.04);
}

function createEngine(volume: number): Engine {
  const ctx = new AudioContext();
  const master = ctx.createGain();
  const filter = ctx.createBiquadFilter();
  const delay = ctx.createDelay(1);
  const feedback = ctx.createGain();
  const wet = ctx.createGain();

  filter.type = 'lowpass';
  filter.frequency.value = 2400;
  filter.Q.value = 0.6;
  delay.delayTime.value = 0.42;
  feedback.gain.value = 0.2;
  wet.gain.value = 0.16;
  master.gain.value = 0;

  master.connect(filter);
  filter.connect(ctx.destination);
  filter.connect(delay);
  delay.connect(feedback);
  feedback.connect(delay);
  delay.connect(wet);
  wet.connect(ctx.destination);

  const current: Engine = {
    ctx,
    master,
    timer: 0,
    step: 0,
    nextTime: ctx.currentTime + 0.08,
    volume: clampMusicVolume(volume),
  };
  applyVolume(current);
  current.timer = window.setInterval(() => tick(current), 40);
  tick(current);
  return current;
}

export function startBuildMusic(volume: number): void {
  if (typeof window === 'undefined') return;
  if (engine) {
    setBuildMusicVolume(volume);
    void resume(engine.ctx);
    return;
  }
  engine = createEngine(volume);
  void resume(engine.ctx);
}

export function stopBuildMusic(): void {
  if (!engine) return;
  window.clearInterval(engine.timer);
  const current = engine;
  engine = null;
  current.master.gain.setTargetAtTime(0, current.ctx.currentTime, 0.03);
  window.setTimeout(() => {
    void current.ctx.close();
  }, 80);
}

export function setBuildMusicVolume(volume: number): void {
  if (!engine) return;
  engine.volume = clampMusicVolume(volume);
  applyVolume(engine);
}

export function unlockBuildMusic(): void {
  if (!engine) return;
  if (engine.ctx.state === 'suspended') void resume(engine.ctx);
}

export function buildMusicPlaying(): boolean {
  return engine?.ctx.state === 'running';
}
