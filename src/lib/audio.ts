/**
 * Spielt die Dateien aus `public/klang`. Sie entstehen mit `tools/klang.py`.
 * Geladen wird erst, wenn der Browser Ton erlaubt, also nach dem ersten Klick oder Tastendruck.
 */

/** Länge der Schleife in Sekunden. Die Datei ist länger: Ihr Ausklang überlappt mit dem neuen Anfang. */
export const LOOPS = {
  'musik-start': (96 * 60) / 88,
  'musik-bauen': (112 * 60) / 78,
  'musik-wald': (144 * 60) / 108,
  'musik-inseln': (80 * 60) / 68,
  'musik-riff': 72,
  'umgebung-wald-tag': 40,
  'umgebung-wald-nacht': 40,
  'umgebung-inseln': 40,
  'umgebung-riff': 40,
  'umgebung-sturm': 40,
  'musik-burg': (144 * 60) / 104,
  'musik-winter': (96 * 60) / 72,
  'musik-weltraum': (80 * 60) / 64,
  'musik-zimmer': (128 * 60) / 112,
  'umgebung-burg': 40,
  'umgebung-winter': 40,
  'umgebung-weltraum': 40,
  'umgebung-zimmer': 40,
} as const;
export type LoopName = keyof typeof LOOPS;

export const EFFECTS = [
  'setzen-1',
  'setzen-2',
  'setzen-3',
  'setzen-4',
  'nehmen',
  'loeschen',
  'nein',
  'klick',
  'drehen',
  'hurra',
  'poltern-1',
  'poltern-2',
  'poltern-3',
  'schritt-wiese-1',
  'schritt-wiese-2',
  'schritt-wiese-3',
  'schritt-stein-1',
  'schritt-stein-2',
  'schritt-stein-3',
  'schritt-holz-1',
  'schritt-holz-2',
  'schritt-holz-3',
  'schritt-sand-1',
  'schritt-sand-2',
  'schritt-sand-3',
  'schritt-schnee-1',
  'schritt-schnee-2',
  'schritt-schnee-3',
  'schritt-metall-1',
  'schritt-metall-2',
  'schritt-metall-3',
  'schritt-teppich-1',
  'schritt-teppich-2',
  'schritt-teppich-3',
  'sprung',
  'landung',
  'beben',
  'rollen',
] as const;
export type EffectName = (typeof EFFECTS)[number];

export interface Scene {
  music: LoopName | null;
  ambience: LoopName | null;
  /** Anteil der Umgebung an der Lautstärke der Geräusche */
  ambienceLevel: number;
}

export const SILENCE: Scene = { music: null, ambience: null, ambienceLevel: 0 };

/** Entpackte Musik braucht rund 30 MB. So viele Schleifen bleiben höchstens im Speicher. */
const KEPT_LOOPS = 3;
/** So weit im Voraus steht der nächste Durchlauf fest. */
const AHEAD = 3;
const MAX_VOICES = 24;

interface Engine {
  ctx: AudioContext;
  music: GainNode;
  sound: GainNode;
}

interface Player {
  name: LoopName;
  gain: GainNode;
  stop: () => void;
}

let engine: Engine | null = null;
let scene: Scene = SILENCE;
let volumes = { music: 0, sound: 0 };
let voices = 0;
const players: { music: Player | null; ambience: Player | null } = { music: null, ambience: null };
const effects = new Map<EffectName, AudioBuffer>();
const loops = new Map<LoopName, Promise<AudioBuffer>>();

async function load(ctx: AudioContext, name: string): Promise<AudioBuffer> {
  const response = await fetch(`/klang/${name}.mp3`);
  if (!response.ok) throw new Error(`${name}: ${response.status}`);
  return ctx.decodeAudioData(await response.arrayBuffer());
}

function loadLoop(ctx: AudioContext, name: LoopName): Promise<AudioBuffer> {
  const known = loops.get(name) ?? load(ctx, name);
  // Neu einreihen, damit immer die am längsten ungenutzte Schleife geht.
  loops.delete(name);
  loops.set(name, known);
  known.catch(() => loops.delete(name));
  for (const old of loops.keys()) {
    if (loops.size <= KEPT_LOOPS) break;
    loops.delete(old);
  }
  return known;
}

function startLoop({ ctx }: Engine, name: LoopName, target: AudioNode, level: number): Player {
  const gain = ctx.createGain();
  gain.gain.value = 0;
  gain.connect(target);
  let stopped = false;
  let timer = 0;
  const playing = new Set<AudioBufferSourceNode>();

  void loadLoop(ctx, name)
    .then((buffer) => {
      if (stopped) return;
      let next = ctx.currentTime + 0.05;
      const schedule = () => {
        while (next < ctx.currentTime + AHEAD) {
          const source = ctx.createBufferSource();
          source.buffer = buffer;
          source.connect(gain);
          source.onended = () => {
            source.disconnect();
            playing.delete(source);
          };
          source.start(next);
          playing.add(source);
          next += LOOPS[name];
        }
      };
      schedule();
      timer = window.setInterval(schedule, 1000);
      gain.gain.setTargetAtTime(level, ctx.currentTime, 0.7);
    })
    .catch((error: unknown) => console.warn('KaplaStudio: Klang ließ sich nicht laden.', error));

  return {
    name,
    gain,
    stop: () => {
      stopped = true;
      window.clearInterval(timer);
      const now = ctx.currentTime;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setTargetAtTime(0, now, 0.45);
      for (const source of playing) source.stop(now + 2.5);
      window.setTimeout(() => gain.disconnect(), 3000);
    },
  };
}

let effectsRequested = false;
function loadEffects(ctx: AudioContext) {
  if (effectsRequested) return;
  effectsRequested = true;
  for (const name of EFFECTS) {
    void load(ctx, `effekt-${name}`)
      .then((buffer) => effects.set(name, buffer))
      .catch(() => {});
  }
}

function apply() {
  if (!engine) return;
  const now = engine.ctx.currentTime;
  engine.music.gain.setTargetAtTime(volumes.music, now, 0.06);
  engine.sound.gain.setTargetAtTime(volumes.sound, now, 0.06);
  if (engine.ctx.state !== 'running') return;

  // Was stumm ist, wird gar nicht erst geladen.
  if (volumes.sound > 0) loadEffects(engine.ctx);
  const music = volumes.music > 0 ? scene.music : null;
  if (players.music?.name !== (music ?? undefined)) {
    players.music?.stop();
    players.music = music && startLoop(engine, music, engine.music, 1);
  }
  const ambience = volumes.sound > 0 ? scene.ambience : null;
  if (players.ambience?.name !== (ambience ?? undefined)) {
    players.ambience?.stop();
    players.ambience = ambience && startLoop(engine, ambience, engine.sound, scene.ambienceLevel);
  } else players.ambience?.gain.gain.setTargetAtTime(scene.ambienceLevel, now, 0.7);
}

function createEngine(): Engine {
  const ctx = new AudioContext();
  // Fängt Spitzen ab, wenn ein ganzer Turm auf einmal fällt.
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -8;
  limiter.ratio.value = 12;
  limiter.attack.value = 0.002;
  limiter.connect(ctx.destination);
  const music = ctx.createGain();
  const sound = ctx.createGain();
  music.gain.value = 0;
  sound.gain.value = 0;
  music.connect(limiter);
  sound.connect(limiter);
  ctx.addEventListener('statechange', apply);
  document.addEventListener('visibilitychange', () => {
    // Im Hintergrund soll nichts weiterspielen.
    if (document.visibilityState === 'hidden') void ctx.suspend().catch(() => {});
    else void ctx.resume().catch(() => {});
  });
  return { ctx, music, sound };
}

/** Darf nur nach einer Eingabe des Nutzers laufen, sonst bleibt der Ton im Browser gesperrt. */
export function unlockAudio(): void {
  if (typeof AudioContext === 'undefined') return;
  engine ??= createEngine();
  if (engine.ctx.state !== 'running' && document.visibilityState === 'visible') void engine.ctx.resume().catch(() => {});
  apply();
}

export function setScene(next: Scene): void {
  scene = next;
  apply();
}

export function setVolumes(music: number, sound: number): void {
  volumes = { music, sound };
  apply();
}

/** `rate` ändert Tempo und Tonhöhe, `pan` reicht von -1 links bis 1 rechts. */
export function playEffect(name: EffectName, { gain = 1, rate = 1, pan = 0, delay = 0 } = {}): void {
  const buffer = effects.get(name);
  if (!engine || !buffer || engine.ctx.state !== 'running' || volumes.sound === 0 || voices >= MAX_VOICES) return;
  const { ctx, sound } = engine;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.playbackRate.value = rate;
  const level = ctx.createGain();
  level.gain.value = gain;
  const side = ctx.createStereoPanner();
  side.pan.value = pan;
  source.connect(level).connect(side).connect(sound);
  voices++;
  source.onended = () => {
    voices--;
    side.disconnect();
  };
  source.start(ctx.currentTime + delay);
}

/** Nur für die Prüfung im Browser. */
export function audioState() {
  return {
    state: engine?.ctx.state ?? 'none',
    music: players.music?.name ?? null,
    ambience: players.ambience?.name ?? null,
    effects: effects.size,
    voices,
  };
}
