import type { PuppetKind } from '../core/poses';

/**
 * The puppets' voices, synthesised (no samples): a dog's woof, a fox's yip,
 * a swan's honk, a bird's chirp and the whoosh of its wings, and the soft
 * thump of a rabbit's feet. Each is a short recipe of oscillators, noise and
 * filters; `CallDetector` (calls.ts) decides when to play one from how the
 * puppet's mouth moves.
 */

/** One sweep of a voice: frequency and loudness over a few tenths of a second. */
export interface VoiceRecipe {
  /** Oscillator shape for the voiced part, or null for noise only. */
  readonly wave: OscillatorType | null;
  /** Pitch at the start, peak and end, Hz. */
  readonly pitch: readonly [number, number, number];
  /** Seconds. */
  readonly duration: number;
  /** Band-pass "mouth" resonance, Hz, and its sharpness. */
  readonly formant: number;
  readonly q: number;
  /** 0..1: how much breath noise is mixed in. */
  readonly noise: number;
  /** How many times it repeats (a double chirp), and the gap between. */
  readonly repeats: number;
  readonly gap: number;
  readonly gain: number;
}

export const VOICES: Readonly<Record<PuppetKind | 'wings' | 'thump', VoiceRecipe>> = {
  dog: {
    wave: 'sawtooth',
    pitch: [210, 240, 120],
    duration: 0.2,
    formant: 600,
    q: 2.5,
    noise: 0.35,
    repeats: 1,
    gap: 0,
    gain: 0.5,
  },
  fox: {
    wave: 'sawtooth',
    pitch: [700, 1150, 620],
    duration: 0.16,
    formant: 1400,
    q: 3,
    noise: 0.15,
    repeats: 1,
    gap: 0,
    gain: 0.32,
  },
  swan: {
    wave: 'sawtooth',
    pitch: [300, 320, 260],
    duration: 0.32,
    formant: 950,
    q: 6,
    noise: 0.08,
    repeats: 1,
    gap: 0,
    gain: 0.3,
  },
  bird: {
    wave: 'sine',
    pitch: [2600, 4200, 3100],
    duration: 0.07,
    formant: 3500,
    q: 1,
    noise: 0,
    repeats: 2,
    gap: 0.05,
    gain: 0.25,
  },
  rabbit: {
    wave: 'sine',
    pitch: [140, 150, 70],
    duration: 0.12,
    formant: 300,
    q: 0.7,
    noise: 0.25,
    repeats: 1,
    gap: 0,
    gain: 0.45,
  },
  wings: {
    wave: null,
    pitch: [0, 0, 0],
    duration: 0.22,
    formant: 900,
    q: 0.8,
    noise: 1,
    repeats: 1,
    gap: 0,
    gain: 0.22,
  },
  thump: {
    wave: 'sine',
    pitch: [95, 90, 45],
    duration: 0.16,
    formant: 200,
    q: 0.7,
    noise: 0.2,
    repeats: 1,
    gap: 0,
    gain: 0.5,
  },
};

/** Plays voices through Web Audio. Created on a user gesture, as browsers require. */
export class Voices {
  readonly context: AudioContext;
  private readonly master: GainNode;
  private noiseBuffer: AudioBuffer | null = null;
  /** A stream of everything played, for recording a video with sound. */
  readonly stream: MediaStreamAudioDestinationNode | null;
  muted = false;

  constructor() {
    const Ctor = window.AudioContext as typeof AudioContext | undefined;
    if (!Ctor) throw new Error('Web Audio is not available');
    this.context = new Ctor({ latencyHint: 'interactive' });
    this.master = this.context.createGain();
    this.master.gain.value = 0.8;
    const limiter = this.context.createDynamicsCompressor();
    limiter.threshold.value = -12;
    limiter.ratio.value = 6;
    this.master.connect(limiter);
    limiter.connect(this.context.destination);
    this.stream =
      typeof this.context.createMediaStreamDestination === 'function'
        ? this.context.createMediaStreamDestination()
        : null;
    if (this.stream) limiter.connect(this.stream);
  }

  resume(): Promise<void> {
    return this.context.state === 'suspended' ? this.context.resume() : Promise.resolve();
  }

  private noise(): AudioBuffer {
    if (this.noiseBuffer) return this.noiseBuffer;
    const ctx = this.context;
    const buf = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.5), ctx.sampleRate);
    const data = buf.getChannelData(0);
    let seed = 12345;
    for (let i = 0; i < data.length; i++) {
      seed = (seed * 1103515245 + 12345) >>> 0;
      data[i] = (seed / 4294967296) * 2 - 1;
    }
    this.noiseBuffer = buf;
    return buf;
  }

  /** Plays a voice; `strength` 0..1 scales its loudness, `pan` −1..1 places it left or right. */
  play(name: keyof typeof VOICES, strength = 1, pan = 0): void {
    if (this.muted || this.context.state !== 'running') return;
    const v = VOICES[name];
    const ctx = this.context;
    const panner = ctx.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, pan));
    panner.connect(this.master);
    for (let r = 0; r < v.repeats; r++) {
      const t0 = ctx.currentTime + 0.005 + r * (v.duration + v.gap);
      const t1 = t0 + v.duration;
      const env = ctx.createGain();
      env.gain.setValueAtTime(0, t0);
      env.gain.linearRampToValueAtTime(v.gain * strength, t0 + Math.min(0.015, v.duration * 0.2));
      env.gain.exponentialRampToValueAtTime(0.0008, t1);
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = v.formant;
      filter.Q.value = v.q;
      filter.connect(env);
      env.connect(panner);
      if (v.wave) {
        const osc = ctx.createOscillator();
        osc.type = v.wave;
        osc.frequency.setValueAtTime(v.pitch[0], t0);
        osc.frequency.linearRampToValueAtTime(v.pitch[1], t0 + v.duration * 0.3);
        osc.frequency.exponentialRampToValueAtTime(v.pitch[2], t1);
        const og = ctx.createGain();
        og.gain.value = 1 - v.noise;
        osc.connect(og).connect(filter);
        osc.start(t0);
        osc.stop(t1 + 0.02);
      }
      if (v.noise > 0) {
        const src = ctx.createBufferSource();
        src.buffer = this.noise();
        const ng = ctx.createGain();
        ng.gain.value = v.noise * 1.6;
        src.connect(ng).connect(filter);
        src.start(t0, Math.random() * 0.2, v.duration + 0.02);
      }
    }
  }

  close(): void {
    void this.context.close();
  }
}
