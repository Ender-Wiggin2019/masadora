/**
 * Procedural Web Audio tactile SFX engine — zero external audio assets,
 * SSR-safe, graceful fallback, and configurable mute persistence.
 */

export interface SoundEngineOptions {
  storageKey?: string;
  volume?: number;
}

export class MasadoraSoundEngine {
  private audioCtx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private volume: number;
  private storageKey: string;
  private listeners = new Set<(muted: boolean) => void>();

  public constructor(options: SoundEngineOptions = {}) {
    this.storageKey = options.storageKey ?? "masadora:sound:muted";
    this.volume = Math.max(0, Math.min(1, options.volume ?? 1));
    if (typeof localStorage !== "undefined") {
      try {
        this.muted = localStorage.getItem(this.storageKey) === "1";
      } catch {
        this.muted = false;
      }
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(next: boolean): void {
    this.muted = Boolean(next);
    if (typeof localStorage !== "undefined") {
      try {
        localStorage.setItem(this.storageKey, this.muted ? "1" : "0");
      } catch {
        /* ignore storage quota/privacy errors */
      }
    }
    for (const listener of this.listeners) listener(this.muted);
  }

  public toggleMuted(): boolean {
    this.setMuted(!this.muted);
    if (!this.muted) this.playClick();
    return this.muted;
  }

  public subscribe(listener: (muted: boolean) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  public setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
  }

  private getCtx(): AudioContext | null {
    if (this.muted || this.volume <= 0 || typeof window === "undefined") return null;
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    if (!this.audioCtx) {
      try {
        this.audioCtx = new Ctor();
      } catch {
        return null;
      }
    }
    if (this.audioCtx.state === "suspended") {
      void this.audioCtx.resume().catch(() => {});
    }
    return this.audioCtx;
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const len = Math.floor(ctx.sampleRate * 1.2);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
    return buf;
  }

  private playTone(
    ctx: AudioContext,
    opts: {
      freq: number;
      endFreq?: number;
      type?: OscillatorType;
      start?: number;
      duration?: number;
      gain?: number;
      attack?: number;
    },
  ): void {
    const start = opts.start ?? 0;
    const duration = opts.duration ?? 0.14;
    const gainVal = (opts.gain ?? 0.08) * this.volume;
    const attack = opts.attack ?? 0.008;
    const t0 = ctx.currentTime + start;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = opts.type ?? "sine";
    osc.frequency.setValueAtTime(opts.freq, t0);
    if (opts.endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.endFreq), t0 + duration);
    }
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(gainVal, t0 + Math.min(attack, duration * 0.8));
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  private playNoise(
    ctx: AudioContext,
    opts: {
      start?: number;
      duration?: number;
      gain?: number;
      freq?: number;
      endFreq?: number;
      q?: number;
      type?: BiquadFilterType;
    },
  ): void {
    const t0 = ctx.currentTime + (opts.start ?? 0);
    const duration = opts.duration ?? 0.12;
    const gainVal = (opts.gain ?? 0.06) * this.volume;
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = opts.type ?? "bandpass";
    filter.frequency.setValueAtTime(opts.freq ?? 2400, t0);
    if (opts.endFreq !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(80, opts.endFreq), t0 + duration);
    }
    filter.Q.setValueAtTime(opts.q ?? 1.6, t0);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(gainVal, t0 + Math.min(0.012, duration * 0.6));
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(t0);
    src.stop(t0 + duration + 0.02);
  }

  public playClick(): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    this.playTone(ctx, { freq: 540, endFreq: 320, type: "triangle", duration: 0.06, gain: 0.05 });
  }

  public playHoverTick(): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    this.playTone(ctx, { freq: 920, endFreq: 680, type: "sine", duration: 0.035, gain: 0.022 });
  }

  public playTearCrackle(progress = 0.5): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    const p = Math.max(0, Math.min(1, progress));
    this.playNoise(ctx, {
      duration: 0.08 + p * 0.05,
      gain: 0.05 + p * 0.05,
      freq: 1800 + p * 2600,
      endFreq: 900 + p * 1200,
      q: 2.2,
    });
  }

  public playPackChargeSwell(): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    this.playTone(ctx, { freq: 140, endFreq: 390, type: "sawtooth", duration: 0.72, gain: 0.045 });
    this.playTone(ctx, { freq: 280, endFreq: 620, type: "triangle", duration: 0.74, gain: 0.055 });
  }

  public playPackRipOpen(): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    this.playNoise(ctx, { duration: 0.28, gain: 0.12, freq: 3400, endFreq: 620, q: 1.1 });
    this.playTone(ctx, { freq: 180, endFreq: 55, type: "sine", duration: 0.3, gain: 0.14 });
    this.playTone(ctx, {
      freq: 523.25,
      endFreq: 1046.5,
      type: "triangle",
      start: 0.06,
      duration: 0.36,
      gain: 0.07,
    });
  }

  public playCardDeal(index = 0): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    const base = 360 + index * 48;
    this.playNoise(ctx, { duration: 0.09, gain: 0.05, freq: 2200, endFreq: 900 });
    this.playTone(ctx, {
      freq: base,
      endFreq: base * 1.18,
      type: "triangle",
      duration: 0.09,
      gain: 0.045,
    });
  }

  public playCardCharge(soundTier = 0, isFullArt = false): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    const boost = isFullArt ? 4 : soundTier;
    const dur = 0.4 + boost * 0.25;
    this.playTone(ctx, {
      freq: 210 + boost * 35,
      endFreq: 460 + boost * 110,
      type: boost >= 3 ? "sawtooth" : "triangle",
      duration: dur,
      gain: 0.04 + boost * 0.01,
    });
  }

  public playBreakthrough(): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    const chord = [523.25, 659.25, 783.99, 1046.5];
    chord.forEach((freq, idx) => {
      this.playTone(ctx, {
        freq,
        endFreq: freq * 1.04,
        type: "triangle",
        start: idx * 0.045,
        duration: 0.55,
        gain: 0.06,
      });
    });
  }

  public playCardFlip(soundTier = 0, isFullArt = false): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    const tier = isFullArt ? 4 : soundTier;
    this.playNoise(ctx, { duration: 0.11, gain: 0.065, freq: 2600, endFreq: 800 });
    const chords: Record<number, number[]> = {
      0: [440, 554.37],
      1: [493.88, 622.25, 739.99],
      2: [523.25, 659.25, 783.99],
      3: [587.33, 739.99, 880, 1174.66],
      4: [523.25, 659.25, 783.99, 987.77, 1318.51],
    };
    const notes = chords[tier] ?? chords[0]!;
    notes.forEach((freq, idx) => {
      this.playTone(ctx, {
        freq,
        type: tier >= 3 ? "triangle" : "sine",
        start: 0.03 + idx * 0.05,
        duration: 0.34 + tier * 0.12,
        gain: 0.055 + tier * 0.008,
      });
    });
  }

  public playPageTurn(): void {
    const ctx = this.getCtx();
    if (!ctx) return;
    this.playNoise(ctx, { duration: 0.16, gain: 0.06, freq: 1600, endFreq: 2800, q: 1.4 });
  }
}

export const defaultSoundEngine = new MasadoraSoundEngine();
