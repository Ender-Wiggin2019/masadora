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

/* -------------------------------------------------------------------------- */
/*                   Rarity ranking, tells & reveal choreography              */
/* -------------------------------------------------------------------------- */

/**
 * Comparable excitement rank for an effect: 0 (matte) .. 4 (mythic), with
 * Full-Art editions ranked 5 regardless of their sound tier.
 */
export function effectRank(effect: EffectProfile): number {
  return effect.isFullArt ? 5 : effect.soundTier;
}

export type RarityTellMode = "none" | "subtle" | "full";
export type RarityTell = "none" | "glow" | "pulse";

/**
 * How strongly a face-down card should hint at its rarity before reveal.
 *  - `none`   : fully spoiler-free.
 *  - `subtle` : only spotlight-tier cards (legendary / mythic / full-art) breathe.
 *  - `full`   : every tier above common glows in its accent; spotlight tiers pulse.
 */
export function resolveRarityTell(effect: EffectProfile, mode: RarityTellMode): RarityTell {
  if (mode === "none") return "none";
  if (effect.spotlight || effect.isFullArt) return "pulse";
  if (mode === "full" && effect.soundTier >= 1) return "glow";
  return "none";
}

/**
 * Order in which "reveal all" should flip cards: ascending rank so the best
 * pull is always last, stable by original index within a rank.
 */
export function planRevealOrder(effects: readonly EffectProfile[]): number[] {
  return effects
    .map((effect, index) => ({ index, rank: effectRank(effect) }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map((entry) => entry.index);
}

export interface OpeningEffectBucket {
  readonly effect: EffectProfile;
  readonly count: number;
}

export interface OpeningEffectSummary {
  /** Highest-ranked effect in the opening (first on ties). */
  readonly best: EffectProfile | null;
  readonly bestIndex: number;
  readonly bestRank: number;
  /** Distinct effects with counts, highest rank first. */
  readonly buckets: readonly OpeningEffectBucket[];
}

export function summarizeOpeningEffects(effects: readonly EffectProfile[]): OpeningEffectSummary {
  let bestIndex = -1;
  let bestRank = -1;
  const counts = new Map<string, { effect: EffectProfile; count: number; rank: number }>();
  effects.forEach((effect, idx) => {
    const rank = effectRank(effect);
    if (rank > bestRank) {
      bestRank = rank;
      bestIndex = idx;
    }
    const entry = counts.get(effect.id);
    if (entry) entry.count += 1;
    else counts.set(effect.id, { effect, count: 1, rank });
  });
  const buckets = [...counts.values()]
    .sort((a, b) => b.rank - a.rank)
    .map(({ effect, count }) => ({ effect, count }));
  return {
    best: bestIndex >= 0 ? effects[bestIndex]! : null,
    bestIndex,
    bestRank,
    buckets,
  };
}
