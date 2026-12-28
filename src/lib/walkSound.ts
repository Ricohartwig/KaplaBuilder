/** Leise Schritte und eine Landung. Kein eigener Klang, wenn der Browser noch keinen Ton erlaubt. */

let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!ctx) ctx = new AudioContext();
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

function burst(duration: number, gain: number, cutoff: number, thump: number) {
  const current = audio();
  if (!current) return;
  const now = current.currentTime;
  const frames = Math.max(1, Math.floor(current.sampleRate * duration));
  const buffer = current.createBuffer(1, frames, current.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < frames; i++) {
    const fade = 1 - i / frames;
    data[i] = (Math.random() * 2 - 1) * fade * fade;
  }
  const noise = current.createBufferSource();
  noise.buffer = buffer;
  const filter = current.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = cutoff;
  const amp = current.createGain();
  amp.gain.setValueAtTime(gain, now);
  amp.gain.exponentialRampToValueAtTime(0.0008, now + duration);
  noise.connect(filter);
  filter.connect(amp);
  amp.connect(current.destination);
  noise.start(now);
  noise.stop(now + duration);

  const osc = current.createOscillator();
  const body = current.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(thump, now);
  osc.frequency.exponentialRampToValueAtTime(Math.max(40, thump * 0.55), now + duration);
  body.gain.setValueAtTime(gain * 0.55, now);
  body.gain.exponentialRampToValueAtTime(0.0008, now + duration * 0.8);
  osc.connect(body);
  body.connect(current.destination);
  osc.start(now);
  osc.stop(now + duration);
}

export function unlockWalkSound(): void {
  audio();
}

export function playFootstep(run: boolean): void {
  burst(run ? 0.09 : 0.11, run ? 0.045 : 0.032, run ? 900 : 620, run ? 92 : 74);
}

export function playLand(impact: number): void {
  const strength = Math.min(1, Math.max(0.25, impact / 18));
  burst(0.16, 0.05 * strength, 480, 58);
}
