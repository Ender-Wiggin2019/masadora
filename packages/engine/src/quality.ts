/**
 * Effect-quality tiers.
 *
 * Policy: every device starts at the top tier (`ultra`) — most current phones
 * handle it, and guessing from hardware hints risks hiding effects a device
 * could have rendered. Quality is never lowered automatically. Instead a
 * frame-rate governor watches animation-heavy moments and, if the device
 * genuinely cannot keep up, raises a *suggestion* that the UI shows to the
 * player ("lower quality?"). The player's choice — or an explicit setting from
 * a quality picker — is remembered per device.
 *
 * The only automatic adjustment is a capability fallback: without WebGL the
 * foil renderer switches to the CSS implementation; every other effect stays
 * at the selected tier.
 */

import { onFoilContextLost } from "./foil-shader.js";

export type QualityTier = "low" | "medium" | "high" | "ultra";

export const QUALITY_TIERS: readonly QualityTier[] = Object.freeze([
  "low",
  "medium",
  "high",
  "ultra",
]);

export interface QualityProfile {
  readonly tier: QualityTier;
  /** `webgl` = shared GLSL foil canvas; `css` = static gradient overlay (no canvas, no RAF). */
  readonly foil: "webgl" | "css";
  /** Foil texture resolution relative to the 240x345 base. */
  readonly foilScale: number;
  /** 0 = basic shader (no etched ridges / second starfield octave), 1 = full detail. */
  readonly shaderDetail: 0 | 1;
  /** Minimum ms between foil repaints while the pointer is over a card. */
  readonly hoverFrameMs: number;
  /** Minimum ms between ambient auto-shimmer repaints. `0` disables ambient WebGL shimmer. */
  readonly idleFrameMs: number;
  /** Max cards allowed to run continuous (ambient) WebGL shimmer at the same time. */
  readonly maxLiveShimmers: number;
  /** Multiplier applied to burst particle counts. */
  readonly particleScale: number;
  /** Hard cap on live particles in one VFX canvas. */
  readonly maxParticles: number;
  /** Device-pixel-ratio cap for the VFX canvas backing store. */
  readonly vfxDprCap: number;
  /** Allow CSS `filter: blur()` / `backdrop-filter` on auras and glass chrome. */
  readonly blur: boolean;
  /** Rotating light shafts behind legendary-tier reveals. */
  readonly godRays: boolean;
  /** Screen shake on high-rarity breakthroughs. */
  readonly screenShake: boolean;
  /** Pointer-driven parallax on full-art illustrations. */
  readonly parallax: boolean;
  /** Full-screen foil confetti shower on full-art reveals. */
  readonly shower: boolean;
  /** Max parallel image fetch+decode jobs during opening preloads. */
  readonly decodeConcurrency: number;
  /** Allow speculative idle-time warming of pack pools / next binder spreads. */
  readonly idleWarm: boolean;
}

export const QUALITY_PROFILES: Readonly<Record<QualityTier, QualityProfile>> = Object.freeze({
  low: Object.freeze({
    tier: "low",
    foil: "css",
    foilScale: 0.67,
    shaderDetail: 0,
    hoverFrameMs: 33,
    idleFrameMs: 0,
    maxLiveShimmers: 0,
    particleScale: 0.3,
    maxParticles: 80,
    vfxDprCap: 1,
    blur: false,
    godRays: false,
    screenShake: false,
    parallax: false,
    shower: false,
    decodeConcurrency: 2,
    idleWarm: false,
  }),
  medium: Object.freeze({
    tier: "medium",
    foil: "webgl",
    foilScale: 0.75,
    shaderDetail: 0,
    hoverFrameMs: 24,
    idleFrameMs: 50,
    maxLiveShimmers: 3,
    particleScale: 0.6,
    maxParticles: 140,
    vfxDprCap: 1.25,
    blur: true,
    godRays: true,
    screenShake: true,
    parallax: true,
    shower: false,
    decodeConcurrency: 3,
    idleWarm: true,
  }),
  high: Object.freeze({
    tier: "high",
    foil: "webgl",
    foilScale: 1,
    shaderDetail: 1,
    hoverFrameMs: 16,
    idleFrameMs: 33,
    maxLiveShimmers: 8,
    particleScale: 1,
    maxParticles: 240,
    vfxDprCap: 1.5,
    blur: true,
    godRays: true,
    screenShake: true,
    parallax: true,
    shower: true,
    decodeConcurrency: 4,
    idleWarm: true,
  }),
  ultra: Object.freeze({
    tier: "ultra",
    foil: "webgl",
    foilScale: 1.5,
    shaderDetail: 1,
    hoverFrameMs: 8,
    idleFrameMs: 16,
    maxLiveShimmers: 24,
    particleScale: 1.4,
    maxParticles: 420,
    vfxDprCap: 2,
    blur: true,
    godRays: true,
    screenShake: true,
    parallax: true,
    shower: true,
    decodeConcurrency: 6,
    idleWarm: true,
  }),
});

export function tierIndex(tier: QualityTier): number {
  return QUALITY_TIERS.indexOf(tier);
}

export function minTier(a: QualityTier, b: QualityTier): QualityTier {
  return tierIndex(a) <= tierIndex(b) ? a : b;
}

/** Default Chinese display names, e.g. for a settings picker. */
export const QUALITY_TIER_LABELS: Readonly<Record<QualityTier, string>> = Object.freeze({
  ultra: "极致",
  high: "高",
  medium: "均衡",
  low: "流畅",
});

export type ArtTier = "thumb" | "display" | "master";

/**
 * Picks the smallest artwork derivative that still covers a card rendered at
 * `cssWidth` px on this screen. Kept separate from the effect tier on purpose:
 * art resolution is a memory question (a 2K bitmap decodes to ~24 MB), not a
 * GPU one, so it should follow on-screen size rather than the quality setting.
 */
export function recommendArtTier(
  cssWidth: number,
  options: { dpr?: number; thumbMaxPx?: number; displayMaxPx?: number } = {},
): ArtTier {
  const dpr =
    options.dpr ?? (typeof window !== "undefined" ? Math.min(3, window.devicePixelRatio || 1) : 1);
  const needed = cssWidth * dpr;
  if (needed <= (options.thumbMaxPx ?? 480)) return "thumb";
  if (needed <= (options.displayMaxPx ?? 1024)) return "display";
  return "master";
}

export function stepTier(tier: QualityTier, delta: number): QualityTier {
  const idx = Math.max(0, Math.min(QUALITY_TIERS.length - 1, tierIndex(tier) + delta));
  return QUALITY_TIERS[idx]!;
}

/* -------------------------------------------------------------------------- */
/*                               Device signals                               */
/* -------------------------------------------------------------------------- */

export interface DeviceSignals {
  readonly hardwareConcurrency?: number;
  /** `navigator.deviceMemory` in GB (Chromium only, quantized: 0.25..8). */
  readonly deviceMemory?: number;
  readonly devicePixelRatio?: number;
  readonly screenWidth?: number;
  readonly screenHeight?: number;
  /** Primary pointer is coarse (phone / tablet). */
  readonly coarsePointer?: boolean;
  readonly saveData?: boolean;
  /** `navigator.connection.effectiveType` (`slow-2g` | `2g` | `3g` | `4g`). */
  readonly effectiveType?: string;
  /** Unmasked WebGL renderer string when exposed. */
  readonly gpuRenderer?: string | null;
  /** Whether a WebGL context could be created at all. */
  readonly webgl?: boolean;
}

const SOFTWARE_GPU = /swiftshader|llvmpipe|softpipe|software|basic render|mesa offscreen/i;
const WEAK_GPU =
  /mali-[24]\d\d|mali-t[678]\d\d|adreno \(tm\) [2-4]\d\d|adreno [2-4]\d\d|powervr sgx|powervr rogue g6|tegra [234]|videocore|intel\(r\) hd graphics( [2-5]\d{2,3})?\b|gma \d/i;
const MID_GPU =
  /adreno \(tm\) 5\d\d|adreno 5\d\d|mali-g[57]\d\b|powervr|intel\(r\) (uhd|hd) graphics/i;
const STRONG_GPU =
  /nvidia|geforce|rtx|quadro|radeon (rx|pro)|apple m\d|apple gpu|adreno \(tm\) [67]\d\d|adreno [67]\d\d|mali-g7[1-9]\d|mali-g[6-9]\d\d|immortalis|intel\(r\) (iris|arc)/i;

/**
 * Advisory hardware heuristic. NOT used by default (the default policy starts
 * every device at `ultra`); opt in with `new QualityManager({ initialTier: "detect" })`
 * or use it for analytics. Conservative on phones, optimistic on strong desktops.
 */
export function detectQualityTier(signals: DeviceSignals): QualityTier {
  if (signals.webgl === false) return "low";
  const gpu = signals.gpuRenderer ?? "";
  if (gpu && SOFTWARE_GPU.test(gpu)) return "low";

  const cores = signals.hardwareConcurrency;
  const memory = signals.deviceMemory;
  const mobile = Boolean(signals.coarsePointer);

  if ((cores !== undefined && cores <= 2) || (memory !== undefined && memory <= 1)) return "low";
  if (gpu && WEAK_GPU.test(gpu)) return "low";

  let tier: QualityTier = mobile ? "medium" : "high";

  const strongGpu = gpu ? STRONG_GPU.test(gpu) : false;
  const midGpu = gpu ? MID_GPU.test(gpu) && !strongGpu : false;

  if (mobile) {
    const roomy =
      (cores === undefined || cores >= 6) && (memory === undefined || memory >= 4) && !midGpu;
    if (strongGpu || (roomy && memory !== undefined)) tier = "high";
    if (memory !== undefined && memory <= 2) tier = "low";
  } else {
    if ((cores !== undefined && cores <= 4) || (memory !== undefined && memory <= 4) || midGpu) {
      tier = "medium";
    }
    const bigMachine = (cores === undefined || cores >= 8) && (memory === undefined || memory >= 8);
    if (strongGpu && bigMachine) tier = "ultra";
  }

  return tier;
}

interface NavigatorWithHints {
  hardwareConcurrency?: number;
  deviceMemory?: number;
  connection?: { saveData?: boolean; effectiveType?: string };
}

function probeGpu(): { webgl: boolean; renderer: string | null } {
  if (typeof document === "undefined") return { webgl: true, renderer: null };
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    const gl = (canvas.getContext("webgl") ??
      canvas.getContext("experimental-webgl")) as WebGLRenderingContext | null;
    if (!gl) return { webgl: false, renderer: null };
    let renderer: string | null = null;
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    if (info) {
      renderer = String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL) ?? "") || null;
    }
    if (!renderer) {
      renderer = String(gl.getParameter(gl.RENDERER) ?? "") || null;
    }
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return { webgl: true, renderer };
  } catch {
    return { webgl: false, renderer: null };
  }
}

/** Reads capability hints from the current browser (SSR-safe: returns `{}` on the server). */
export function collectDeviceSignals(options: { probeGpu?: boolean } = {}): DeviceSignals {
  if (typeof window === "undefined" || typeof navigator === "undefined") return {};
  const nav = navigator as unknown as NavigatorWithHints;
  const coarse =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(pointer: coarse)").matches &&
    !window.matchMedia("(any-pointer: fine)").matches;
  const gpu = options.probeGpu === false ? null : probeGpu();
  return {
    hardwareConcurrency: nav.hardwareConcurrency,
    deviceMemory: nav.deviceMemory,
    devicePixelRatio: window.devicePixelRatio,
    screenWidth: window.screen?.width,
    screenHeight: window.screen?.height,
    coarsePointer: coarse,
    saveData: nav.connection?.saveData,
    effectiveType: nav.connection?.effectiveType,
    gpuRenderer: gpu?.renderer ?? null,
    webgl: gpu ? gpu.webgl : undefined,
  };
}

/**
 * Applies hard capability limits on top of a tier without changing the tier:
 * no WebGL → CSS foil renderer; Data Saver / 2G → no speculative warming and
 * fewer parallel decodes. Everything else stays as selected.
 */
export function resolveQualityProfile(
  tier: QualityTier,
  signals: DeviceSignals = {},
): QualityProfile {
  const base = QUALITY_PROFILES[tier];
  const noWebGL = signals.webgl === false;
  const constrained =
    signals.saveData === true ||
    signals.effectiveType === "2g" ||
    signals.effectiveType === "slow-2g";
  if (!noWebGL && !constrained) return base;
  return {
    ...base,
    ...(noWebGL ? { foil: "css" as const } : {}),
    ...(constrained
      ? { idleWarm: false, decodeConcurrency: Math.min(base.decodeConcurrency, 2) }
      : {}),
  };
}

/* -------------------------------------------------------------------------- */
/*                              Quality manager                               */
/* -------------------------------------------------------------------------- */

export interface QualityStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface QualityManagerOptions {
  /**
   * Starting tier when the player has not picked one (default `"ultra"`).
   * `"detect"` opts into the advisory hardware heuristic instead.
   */
  initialTier?: QualityTier | "detect";
  /** localStorage key for the player's choice and "don't ask again" flag. */
  storageKey?: string;
  /** Signal source (defaults to `collectDeviceSignals()`); injectable for tests. */
  signals?: () => DeviceSignals;
  storage?: QualityStorage | null;
  now?: () => number;
  /** Suggest lowering quality when the shared WebGL foil context is lost (default true). */
  watchFoilContextLoss?: boolean;
}

export type QualityMode = "default" | "manual";

export type QualityChangeReason = "init" | "manual" | "reset" | "suggestion" | "accept";

export interface QualitySuggestion {
  readonly from: QualityTier;
  readonly to: QualityTier;
  readonly reason: "fps" | "context-lost";
  /** Worst sustained FPS observed (null for context loss). */
  readonly fps: number | null;
  readonly at: number;
}

export interface QualityState {
  readonly tier: QualityTier;
  readonly profile: QualityProfile;
  /** `default` = initial tier + suggestions; `manual` = the player picked a tier. */
  readonly mode: QualityMode;
  readonly suggestion: QualitySuggestion | null;
  readonly suggestionsMuted: boolean;
  readonly reason: QualityChangeReason;
}

interface PersistedQuality {
  readonly v: 2;
  readonly manual?: QualityTier;
  readonly muted?: boolean;
}

function defaultStorage(): QualityStorage | null {
  try {
    if (typeof localStorage === "undefined") return null;
    return localStorage;
  } catch {
    return null;
  }
}

function isTier(value: unknown): value is QualityTier {
  return typeof value === "string" && (QUALITY_TIERS as readonly string[]).includes(value);
}

const SERVER_STATE: QualityState = Object.freeze({
  tier: "ultra",
  profile: QUALITY_PROFILES.ultra,
  mode: "default",
  suggestion: null,
  suggestionsMuted: false,
  reason: "init",
});

/** Snapshot used for SSR / hydration (top tier, no suggestion). */
export function getServerQualityState(): QualityState {
  return SERVER_STATE;
}

export class QualityManager {
  private readonly initialTier: QualityTier | "detect";
  private readonly storageKey: string;
  private readonly signalSource: () => DeviceSignals;
  private readonly storage: QualityStorage | null;
  private readonly now: () => number;
  private readonly watchContextLoss: boolean;
  private initialized = false;
  private signals: DeviceSignals = {};
  private baseTier: QualityTier = "ultra";
  private manual: QualityTier | null = null;
  private muted = false;
  private sessionDismissed = false;
  private suggestion: QualitySuggestion | null = null;
  private state: QualityState = SERVER_STATE;
  private readonly listeners = new Set<(state: QualityState) => void>();

  public constructor(options: QualityManagerOptions = {}) {
    this.initialTier = options.initialTier ?? "ultra";
    this.storageKey = options.storageKey ?? "masadora:quality:v2";
    this.signalSource = options.signals ?? (() => collectDeviceSignals());
    this.storage = options.storage !== undefined ? options.storage : defaultStorage();
    this.now = options.now ?? (() => Date.now());
    this.watchContextLoss = options.watchFoilContextLoss ?? true;
  }

  /** Lazily reads storage / signals on first access so importing stays side-effect free. */
  private ensureInit(): void {
    if (this.initialized) return;
    if (typeof window === "undefined" && !this.storage) return; // SSR: keep SERVER_STATE
    this.initialized = true;
    this.signals = this.signalSource();
    this.baseTier =
      this.initialTier === "detect" ? detectQualityTier(this.signals) : this.initialTier;
    const persisted = this.read();
    this.manual = persisted?.manual ?? null;
    this.muted = persisted?.muted === true;
    this.rebuild("init", false);
    if (this.watchContextLoss) {
      onFoilContextLost(() => this.suggest("context-lost"));
    }
  }

  public getState(): QualityState {
    this.ensureInit();
    return this.state;
  }

  public getTier(): QualityTier {
    return this.getState().tier;
  }

  public getProfile(): QualityProfile {
    return this.getState().profile;
  }

  public getSignals(): DeviceSignals {
    this.ensureInit();
    return this.signals;
  }

  /** True while no explicit tier has been chosen (initial tier + suggestions). */
  public isAuto(): boolean {
    return this.getState().mode === "default";
  }

  public getSuggestion(): QualitySuggestion | null {
    return this.getState().suggestion;
  }

  /** Explicit choice from a settings picker; `"auto"` returns to the default tier. */
  public setTier(tier: QualityTier | "auto"): void {
    this.ensureInit();
    this.manual = tier === "auto" ? null : tier;
    this.suggestion = null;
    this.write();
    this.rebuild(tier === "auto" ? "reset" : "manual");
  }

  /**
   * Records that the device struggled and proposes a lower tier. Never changes
   * the tier by itself. Ignored when the player picked a tier manually, muted
   * suggestions, already dismissed one this session, or is already at `low`.
   * Returns the pending suggestion (if any).
   */
  public suggest(
    reason: QualitySuggestion["reason"],
    stats?: Pick<FrameStats, "fps">,
  ): QualitySuggestion | null {
    this.ensureInit();
    if (this.manual !== null || this.muted || this.sessionDismissed) return null;
    if (this.suggestion) return this.suggestion;
    const from = this.state.tier;
    if (from === "low") return null;
    const fps = stats ? Math.round(stats.fps) : null;
    const steps = fps !== null && fps < 24 ? 2 : 1;
    this.suggestion = { from, to: stepTier(from, -steps), reason, fps, at: this.now() };
    this.rebuild("suggestion");
    return this.suggestion;
  }

  /** Player accepted: switch to the suggested tier and remember it. */
  public acceptSuggestion(): void {
    this.ensureInit();
    const pending = this.suggestion;
    if (!pending) return;
    this.manual = pending.to;
    this.suggestion = null;
    this.write();
    this.rebuild("accept");
  }

  /** Player chose "keep current": no more suggestions this session. */
  public dismissSuggestion(): void {
    this.ensureInit();
    this.sessionDismissed = true;
    if (!this.suggestion) return;
    this.suggestion = null;
    this.rebuild("suggestion");
  }

  /** "Don't ask again" (persisted). Pass `false` to re-enable suggestions. */
  public muteSuggestions(muted = true): void {
    this.ensureInit();
    this.muted = muted;
    if (muted) this.suggestion = null;
    this.write();
    this.rebuild("suggestion");
  }

  public subscribe(listener: (state: QualityState) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Watches frame pacing while an animation-heavy surface is mounted (e.g. a
   * pack opening) and raises a suggestion if it cannot sustain `minFps`.
   * Does nothing when suggestions cannot be shown anyway.
   */
  public monitor(options: FrameGovernorOptions = {}): () => void {
    this.ensureInit();
    if (this.manual !== null || this.muted || this.sessionDismissed || this.state.tier === "low") {
      return () => {};
    }
    const governor = new FrameGovernor({
      ...options,
      onSlow: (stats) => {
        options.onSlow?.(stats);
        this.suggest("fps", stats);
        governor.stop();
      },
    });
    governor.start();
    return () => governor.stop();
  }

  private rebuild(reason: QualityChangeReason, notify = true): void {
    const tier = this.manual ?? this.baseTier;
    const prev = this.state;
    const profile =
      prev.tier === tier && prev !== SERVER_STATE
        ? prev.profile
        : resolveQualityProfile(tier, this.signals);
    this.state = {
      tier,
      profile,
      mode: this.manual !== null ? "manual" : "default",
      suggestion: this.suggestion,
      suggestionsMuted: this.muted,
      reason,
    };
    if (!notify) return;
    for (const listener of this.listeners) {
      try {
        listener(this.state);
      } catch {
        /* listener errors must not break quality management */
      }
    }
  }

  private read(): PersistedQuality | null {
    if (!this.storage) return null;
    try {
      const raw = this.storage.getItem(this.storageKey);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<PersistedQuality>;
      if (parsed?.v !== 2) return null;
      return {
        v: 2,
        manual: isTier(parsed.manual) ? parsed.manual : undefined,
        muted: parsed.muted === true,
      };
    } catch {
      return null;
    }
  }

  private write(): void {
    if (!this.storage) return;
    try {
      if (!this.manual && !this.muted) {
        this.storage.removeItem(this.storageKey);
        return;
      }
      const payload: PersistedQuality = {
        v: 2,
        ...(this.manual ? { manual: this.manual } : {}),
        ...(this.muted ? { muted: true } : {}),
      };
      this.storage.setItem(this.storageKey, JSON.stringify(payload));
    } catch {
      /* private mode / quota: keep in-memory state only */
    }
  }
}

/* -------------------------------------------------------------------------- */
/*                               Frame governor                               */
/* -------------------------------------------------------------------------- */

export interface FrameStats {
  readonly fps: number;
  readonly frames: number;
  readonly windowMs: number;
}

export interface FrameGovernorOptions {
  /** Ignore the first N ms (mount, decode, layout spikes). Default 600. */
  warmupMs?: number;
  /** Rolling evaluation window. Default 1500. */
  windowMs?: number;
  /** Report when average FPS over a window falls below this. Default 40. */
  minFps?: number;
  /** Consecutive slow windows required before reporting. Default 3 (≈4.5 s of sustained jank). */
  slowWindows?: number;
  /** Gaps longer than this are treated as pauses (tab switch, alert) not jank. Default 250. */
  maxGapMs?: number;
  /** Time after a report before another can happen. Default 2500. */
  cooldownMs?: number;
  onSlow?: (stats: FrameStats) => void;
  onWindow?: (stats: FrameStats) => void;
}

/**
 * Lightweight RAF sampler. Runs only while started (e.g. during a pack opening)
 * so it never costs anything on idle pages.
 */
export class FrameGovernor {
  private readonly opts: Required<Omit<FrameGovernorOptions, "onSlow" | "onWindow">> &
    Pick<FrameGovernorOptions, "onSlow" | "onWindow">;
  private raf = 0;
  private startedAt = 0;
  private last = 0;
  private windowStart = 0;
  private windowFrames = 0;
  private windowActiveMs = 0;
  private slowStreak = 0;
  private cooldownUntil = 0;

  public constructor(options: FrameGovernorOptions = {}) {
    this.opts = {
      warmupMs: options.warmupMs ?? 600,
      windowMs: options.windowMs ?? 1500,
      minFps: options.minFps ?? 40,
      slowWindows: options.slowWindows ?? 3,
      maxGapMs: options.maxGapMs ?? 250,
      cooldownMs: options.cooldownMs ?? 2500,
      onSlow: options.onSlow,
      onWindow: options.onWindow,
    };
  }

  public start(): void {
    if (this.raf || typeof requestAnimationFrame !== "function") return;
    this.startedAt = 0;
    this.last = 0;
    this.resetWindow(0);
    this.slowStreak = 0;
    this.raf = requestAnimationFrame(this.tick);
  }

  public stop(): void {
    if (this.raf && typeof cancelAnimationFrame === "function") cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  /** Feed one frame timestamp (exposed for deterministic tests). */
  public sample(now: number): void {
    if (!this.startedAt) {
      this.startedAt = now;
      this.last = now;
      this.resetWindow(now);
      return;
    }
    const dt = now - this.last;
    this.last = now;
    if (now - this.startedAt < this.opts.warmupMs) {
      this.resetWindow(now);
      return;
    }
    if (typeof document !== "undefined" && document.hidden) {
      this.resetWindow(now);
      return;
    }
    if (dt > this.opts.maxGapMs) {
      // A pause, not sustained jank: restart the window.
      this.resetWindow(now);
      return;
    }
    this.windowFrames += 1;
    this.windowActiveMs += dt;
    if (now - this.windowStart < this.opts.windowMs) return;

    const fps = this.windowActiveMs > 0 ? (this.windowFrames * 1000) / this.windowActiveMs : 60;
    const stats: FrameStats = { fps, frames: this.windowFrames, windowMs: this.windowActiveMs };
    this.opts.onWindow?.(stats);
    if (fps < this.opts.minFps && now >= this.cooldownUntil) {
      this.slowStreak += 1;
      if (this.slowStreak >= this.opts.slowWindows) {
        this.slowStreak = 0;
        this.cooldownUntil = now + this.opts.cooldownMs;
        this.opts.onSlow?.(stats);
      }
    } else {
      this.slowStreak = 0;
    }
    this.resetWindow(now);
  }

  private resetWindow(now: number): void {
    this.windowStart = now;
    this.windowFrames = 0;
    this.windowActiveMs = 0;
  }

  private tick = (now: number): void => {
    this.sample(now);
    if (this.raf) this.raf = requestAnimationFrame(this.tick);
  };
}

/* -------------------------------------------------------------------------- */
/*                             Live effect budget                             */
/* -------------------------------------------------------------------------- */

export interface LiveEffectLease {
  /** Update priority (e.g. hovered / on-stage cards outrank binder thumbnails). */
  setPriority(priority: number): void;
  release(): void;
}

interface LeaseEntry {
  priority: number;
  seq: number;
  granted: boolean;
  onChange: (granted: boolean) => void;
}

/**
 * Caps how many cards run continuous WebGL shimmer simultaneously. Cards that
 * do not get a slot fall back to the compositor-only CSS sheen, and are
 * promoted automatically when a slot frees up or the budget grows.
 */
export class LiveEffectBudget {
  private limit: number;
  private seq = 0;
  private readonly entries = new Set<LeaseEntry>();

  public constructor(limit: number) {
    this.limit = Math.max(0, Math.floor(limit));
  }

  public getLimit(): number {
    return this.limit;
  }

  public setLimit(limit: number): void {
    const next = Math.max(0, Math.floor(limit));
    if (next === this.limit) return;
    this.limit = next;
    this.rebalance();
  }

  public activeCount(): number {
    let n = 0;
    for (const entry of this.entries) if (entry.granted) n += 1;
    return n;
  }

  public acquire(onChange: (granted: boolean) => void, priority = 0): LiveEffectLease {
    const entry: LeaseEntry = { priority, seq: this.seq++, granted: false, onChange };
    this.entries.add(entry);
    this.rebalance();
    return {
      setPriority: (next: number) => {
        if (!this.entries.has(entry) || entry.priority === next) return;
        entry.priority = next;
        this.rebalance();
      },
      release: () => {
        if (!this.entries.delete(entry)) return;
        entry.granted = false;
        this.rebalance();
      },
    };
  }

  private rebalance(): void {
    const ranked = [...this.entries].sort((a, b) => b.priority - a.priority || a.seq - b.seq);
    ranked.forEach((entry, idx) => {
      const shouldGrant = idx < this.limit;
      if (shouldGrant === entry.granted) return;
      entry.granted = shouldGrant;
      try {
        entry.onChange(shouldGrant);
      } catch {
        /* never let a card callback break the budget */
      }
    });
  }
}

/* -------------------------------------------------------------------------- */
/*                                 Singletons                                 */
/* -------------------------------------------------------------------------- */

export const defaultQualityManager = new QualityManager();

const budgets = new WeakMap<QualityManager, LiveEffectBudget>();

/** Shared shimmer budget per manager, tracking its tier's `maxLiveShimmers`. */
export function getLiveEffectBudget(
  manager: QualityManager = defaultQualityManager,
): LiveEffectBudget {
  let budget = budgets.get(manager);
  if (!budget) {
    const created = new LiveEffectBudget(manager.getProfile().maxLiveShimmers);
    manager.subscribe((state) => created.setLimit(state.profile.maxLiveShimmers));
    budgets.set(manager, created);
    budget = created;
  }
  return budget;
}
