import type { EffectProfile } from "./types.js";

export type PackStagePhase = "sealed" | "charging" | "burst" | "cards" | "complete";

export type CardRevealPhase =
  | "dealing"
  | "idle"
  | "charging"
  | "breakthrough"
  | "flipping"
  | "revealed";

export interface PackTimingSpec {
  readonly chargeCompressMs: number;
  readonly chargeMinMs: number;
  readonly burstMs: number;
  readonly dealMs: number;
}

export const DEFAULT_PACK_TIMING: PackTimingSpec = Object.freeze({
  chargeCompressMs: 640,
  chargeMinMs: 780,
  burstMs: 640,
  dealMs: 620,
});

export interface CardRevealTiming {
  readonly chargeMs: number;
  readonly breakthroughAtMs: number;
  readonly postBreakthroughMs: number;
  readonly flipMs: number;
  readonly hasBreakthrough: boolean;
}

export function resolveCardRevealTiming(
  effect: EffectProfile,
  reducedMotion = false,
): CardRevealTiming {
  if (reducedMotion) {
    return {
      chargeMs: 0,
      breakthroughAtMs: 0,
      postBreakthroughMs: 0,
      flipMs: 0,
      hasBreakthrough: false,
    };
  }
  const hasBreakthrough = effect.breakthroughAtMs > 0 && effect.chargeMs > effect.breakthroughAtMs;
  return {
    chargeMs: effect.chargeMs,
    breakthroughAtMs: hasBreakthrough ? effect.breakthroughAtMs : 0,
    postBreakthroughMs: hasBreakthrough
      ? Math.max(0, effect.chargeMs - effect.breakthroughAtMs)
      : 0,
    flipMs: effect.flipMs,
    hasBreakthrough,
  };
}

export function resolvePackTiming(
  timing: Partial<PackTimingSpec> = {},
  reducedMotion = false,
): PackTimingSpec {
  if (reducedMotion) {
    return { chargeCompressMs: 0, chargeMinMs: 0, burstMs: 0, dealMs: 0 };
  }
  return {
    ...DEFAULT_PACK_TIMING,
    ...timing,
  };
}
