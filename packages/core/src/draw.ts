import type {
  CardBase,
  DrawContext,
  DrawnEdition,
  FinishTier,
  OddsBucket,
  OwnedEdition,
  PackDefinition,
} from "./types.js";

export const DEFAULT_ALT_CHANCE = 0.04;
export const DEFAULT_SCARCITY_EXPONENT = 0.58;

function clampRandom(random: () => number): number {
  const value = Number(random());
  return Number.isFinite(value) && value >= 0 && value < 1 ? value : Math.random();
}

export function normalizeFinishes<TCard extends CardBase>(
  pack: PackDefinition<TCard>,
): readonly FinishTier[] {
  if (pack.finishes && pack.finishes.length > 0) {
    return pack.finishes.filter((tier) => tier.weight > 0);
  }
  const altChance = Math.max(0, Math.min(1, pack.altChance ?? DEFAULT_ALT_CHANCE));
  const normalWeight = Math.max(0, 1 - altChance);
  const tiers: FinishTier[] = [];
  if (normalWeight > 0) {
    tiers.push({ id: "normal", weight: normalWeight * 100, label: "Standard", isAltArt: false });
  }
  if (altChance > 0) {
    tiers.push({ id: "alt", weight: altChance * 100, label: "Full Art", isAltArt: true });
  }
  return tiers.length > 0
    ? tiers
    : [{ id: "normal", weight: 100, label: "Standard", isAltArt: false }];
}

export function getEligibleCards<TCard extends CardBase>(
  catalog: readonly TCard[],
  pack: PackDefinition<TCard>,
): TCard[] {
  const idSet = pack.cardIds ? new Set(pack.cardIds.map(String)) : null;
  return catalog.filter((card) => {
    if (idSet && !idSet.has(String(card.id))) return false;
    if (pack.filter && !pack.filter(card)) return false;
    return true;
  });
}

function pickWeightedIndex(weights: readonly number[], random: () => number): number {
  const total = weights.reduce((sum, weight) => sum + Math.max(0, weight), 0);
  if (total <= 0) return weights.length - 1;
  let target = clampRandom(random) * total;
  for (let index = 0; index < weights.length; index += 1) {
    target -= Math.max(0, weights[index] ?? 0);
    if (target < 0) return index;
  }
  return weights.length - 1;
}

export function computeCardWeights<TCard extends CardBase>(
  pool: readonly TCard[],
  pack: PackDefinition<TCard>,
): number[] {
  if (pool.length === 0) return [];
  const rarityWeights = pack.rarityWeights;
  if (!rarityWeights) {
    return pool.map(() => 1);
  }
  const exponent = pack.scarcityExponent ?? DEFAULT_SCARCITY_EXPONENT;
  const counts = new Map<string, number>();
  for (const card of pool) {
    const key = String(card.rarity ?? "default");
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return pool.map((card) => {
    const key = String(card.rarity ?? "default");
    const base = rarityWeights[key] ?? rarityWeights.default ?? 100;
    const count = counts.get(key) ?? 1;
    return exponent > 0 ? base / count ** exponent : base;
  });
}

function rollFinish(
  finishes: readonly FinishTier[],
  random: () => number,
  pityTriggered: boolean,
  pityTargets?: readonly string[],
): FinishTier {
  if (pityTriggered && pityTargets && pityTargets.length > 0) {
    const targetSet = new Set(pityTargets);
    const eligible = finishes.filter((tier) => targetSet.has(tier.id));
    if (eligible.length > 0) {
      const idx = pickWeightedIndex(
        eligible.map((tier) => tier.weight),
        random,
      );
      return eligible[idx] ?? eligible[0]!;
    }
  }
  const idx = pickWeightedIndex(
    finishes.map((tier) => tier.weight),
    random,
  );
  return finishes[idx] ?? finishes[0]!;
}

/**
 * Computes remaining unowned editions per finish tier for pool-without-replacement packs.
 */
export function getRemainingPool<TCard extends CardBase>(
  catalog: readonly TCard[],
  pack: PackDefinition<TCard>,
  owned: readonly OwnedEdition[] = [],
): Array<{ readonly finish: FinishTier; readonly cardIds: readonly string[] }> {
  const eligible = getEligibleCards(catalog, pack);
  const eligibleIds = eligible.map((card) => String(card.id));
  const finishes = normalizeFinishes(pack);
  return finishes
    .map((finish) => {
      const ownedSet = new Set(
        owned
          .filter(
            (item) =>
              item.copies > 0 &&
              item.finish === finish.id &&
              (item.packId === undefined || item.packId === pack.id),
          )
          .map((item) => String(item.cardId)),
      );
      const cardIds = eligibleIds.filter((id) => !ownedSet.has(id));
      return { finish, cardIds };
    })
    .filter((tier) => tier.cardIds.length > 0);
}

/**
 * Draw cards from a pack using the pack's configured draw policy.
 * Returns `null` if no eligible cards remain (e.g. a completed non-duplicate pack).
 */
export function drawPack<TCard extends CardBase>(ctx: DrawContext<TCard>): DrawnEdition[] | null {
  const { catalog, pack, random, owned = [], pityCount = 0 } = ctx;
  const policy = pack.drawPolicy ?? "weighted-with-replacement";

  if (typeof policy === "function") {
    return policy(ctx);
  }

  const finishes = normalizeFinishes(pack);

  if (policy === "guaranteed") {
    const ids = pack.guaranteedCardIds ?? [];
    if (ids.length === 0) return null;
    const catalogById = new Map(catalog.map((card) => [String(card.id), card]));
    const draws: DrawnEdition[] = [];
    for (const rawId of ids) {
      const cardId = String(rawId);
      if (!catalogById.has(cardId)) return null;
      const finish = rollFinish(finishes, random, false);
      draws.push({
        cardId,
        finish: finish.id,
        packId: pack.id,
        isAltArt: finish.isAltArt ?? (finish.id === "alt" || finish.id === "full-art"),
      });
    }
    return draws;
  }

  if (policy === "pool-without-replacement") {
    const workingOwned: OwnedEdition[] = [...owned];
    const draws: DrawnEdition[] = [];
    for (let slot = 0; slot < pack.cardsPerPack; slot += 1) {
      const remaining = getRemainingPool(catalog, pack, workingOwned);
      if (remaining.length === 0) {
        return draws.length > 0 ? draws : null;
      }
      const pityTriggered = Boolean(pack.pity && pityCount + slot + 1 >= pack.pity.threshold);
      let candidates = remaining;
      if (pityTriggered && pack.pity) {
        const targetSet = new Set(pack.pity.targetFinishes);
        const pityTiers = remaining.filter((tier) => targetSet.has(tier.finish.id));
        if (pityTiers.length > 0) candidates = pityTiers;
      }
      const tierIdx = pickWeightedIndex(
        candidates.map((tier) => tier.finish.weight),
        random,
      );
      const chosenTier = candidates[tierIdx] ?? candidates[0]!;
      const cardIdx = Math.floor(clampRandom(random) * chosenTier.cardIds.length);
      const cardId = chosenTier.cardIds[cardIdx] ?? chosenTier.cardIds[0]!;
      draws.push({
        cardId,
        finish: chosenTier.finish.id,
        packId: pack.id,
        isAltArt:
          chosenTier.finish.isAltArt ??
          (chosenTier.finish.id === "alt" || chosenTier.finish.id === "full-art"),
      });
      workingOwned.push({
        cardId,
        finish: chosenTier.finish.id,
        packId: pack.id,
        copies: 1,
      });
    }
    return draws;
  }

  // Default: weighted-with-replacement
  const pool = getEligibleCards(catalog, pack);
  if (pool.length === 0) return null;
  const weights = computeCardWeights(pool, pack);
  const draws: DrawnEdition[] = [];
  for (let slot = 0; slot < pack.cardsPerPack; slot += 1) {
    const cardIdx = pickWeightedIndex(weights, random);
    const card = pool[cardIdx] ?? pool[pool.length - 1]!;
    const pityTriggered = Boolean(pack.pity && pityCount + slot + 1 >= pack.pity.threshold);
    const finish = rollFinish(finishes, random, pityTriggered, pack.pity?.targetFinishes);
    draws.push({
      cardId: String(card.id),
      finish: finish.id,
      packId: pack.id,
      isAltArt: finish.isAltArt ?? (finish.id === "alt" || finish.id === "full-art"),
    });
  }
  return draws;
}

/**
 * Authoritative odds breakdown using the exact same weights & remaining pool as `drawPack()`.
 */
export function summarizePackOdds<TCard extends CardBase>(
  catalog: readonly TCard[],
  pack: PackDefinition<TCard>,
  owned: readonly OwnedEdition[] = [],
): OddsBucket[] {
  if (pack.drawPolicy === "pool-without-replacement") {
    const remaining = getRemainingPool(catalog, pack, owned);
    const totalWeight = remaining.reduce((sum, tier) => sum + tier.finish.weight, 0);
    if (totalWeight <= 0) return [];
    return remaining.map((tier) => ({
      id: tier.finish.id,
      label: tier.finish.label ?? tier.finish.id,
      probability: tier.finish.weight / totalWeight,
      remainingCount: tier.cardIds.length,
    }));
  }

  const finishes = normalizeFinishes(pack);
  if (pack.rarityWeights) {
    const pool = getEligibleCards(catalog, pack);
    if (pool.length === 0) return [];
    const weights = computeCardWeights(pool, pack);
    const total = weights.reduce((sum, w) => sum + w, 0) || 1;
    const byRarity = new Map<string, number>();
    pool.forEach((card, index) => {
      const key = String(card.rarity ?? "default");
      byRarity.set(key, (byRarity.get(key) ?? 0) + (weights[index] ?? 0) / total);
    });
    return [...byRarity.entries()].map(([id, probability]) => ({
      id,
      label: id,
      probability,
    }));
  }

  const totalWeight = finishes.reduce((sum, tier) => sum + tier.weight, 0) || 1;
  return finishes.map((tier) => ({
    id: tier.id,
    label: tier.label ?? tier.id,
    probability: tier.weight / totalWeight,
  }));
}

export interface SimulationReport {
  readonly trials: number;
  readonly totalCards: number;
  readonly finishCounts: Readonly<Record<string, number>>;
  readonly finishRates: Readonly<Record<string, number>>;
  readonly rarityCounts: Readonly<Record<string, number>>;
  readonly uniqueCardsSeen: number;
}

/**
 * Fast Monte Carlo simulator for balancing drop rates and pity curves.
 */
export function simulatePackOdds<TCard extends CardBase>(
  catalog: readonly TCard[],
  pack: PackDefinition<TCard>,
  trials = 10_000,
  random: () => number = Math.random,
): SimulationReport {
  const byId = new Map(catalog.map((card) => [String(card.id), card]));
  const finishCounts: Record<string, number> = {};
  const rarityCounts: Record<string, number> = {};
  const uniqueSeen = new Set<string>();
  let totalCards = 0;
  let pityCount = 0;
  const pityTargets = pack.pity ? new Set(pack.pity.targetFinishes) : null;

  for (let i = 0; i < trials; i += 1) {
    const draws = drawPack({ catalog, pack, random, pityCount });
    if (!draws) break;
    for (const draw of draws) {
      totalCards += 1;
      finishCounts[draw.finish] = (finishCounts[draw.finish] ?? 0) + 1;
      uniqueSeen.add(`${draw.cardId}:${draw.finish}`);
      const card = byId.get(draw.cardId);
      const rarity = String(card?.rarity ?? "default");
      rarityCounts[rarity] = (rarityCounts[rarity] ?? 0) + 1;
      if (pityTargets) {
        pityCount = pityTargets.has(draw.finish) ? 0 : pityCount + 1;
      }
    }
  }

  const finishRates: Record<string, number> = {};
  for (const [finish, count] of Object.entries(finishCounts)) {
    finishRates[finish] = totalCards > 0 ? count / totalCards : 0;
  }

  return {
    trials,
    totalCards,
    finishCounts,
    finishRates,
    rarityCounts,
    uniqueCardsSeen: uniqueSeen.size,
  };
}
