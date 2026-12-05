import { describe, expect, it } from "vitest";
import {
  type CardBase,
  EFFECT_PRESETS,
  type PackDefinition,
  createEffectProfile,
  createStandardFinishes,
  defineMasadoraConfig,
  drawPack,
  effectRank,
  getRemainingPool,
  isFullArtFinish,
  planRevealOrder,
  resolveCardRevealTiming,
  resolveRarityTell,
  simulatePackOdds,
  summarizeOpeningEffects,
  summarizePackOdds,
} from "./index.js";

const sampleCatalog: CardBase[] = [
  { id: "401", name: "Cheetah", rarity: "rare" },
  { id: "402", name: "Lion", rarity: "legendary" },
  { id: "341", name: "Capybara", rarity: "common" },
  { id: "403", name: "Tiger", rarity: "rare" },
  { id: "404", name: "Panda", rarity: "legendary" },
];

describe("@masadora/core draw engine", () => {
  it("draws weighted-with-replacement packs and respects altChance", () => {
    const pack: PackDefinition = {
      id: "safari",
      name: "Safari Pack",
      cost: 10,
      cardsPerPack: 3,
      altChance: 1,
      rarityWeights: { common: 100, rare: 40, legendary: 10 },
    };
    const draws = drawPack({ catalog: sampleCatalog, pack, random: () => 0.1 });
    expect(draws).toHaveLength(3);
    expect(draws?.every((d) => d.finish === "alt" && d.isAltArt)).toBe(true);
  });

  it("draws pool-without-replacement until pack is complete, then returns null", () => {
    const pack: PackDefinition = {
      id: "no-dupe",
      name: "No Dupe Pack",
      cost: 5,
      cardsPerPack: 1,
      cardIds: ["401", "402"],
      finishes: [
        { id: "print", weight: 80, isAltArt: false },
        { id: "full-art", weight: 20, isAltArt: true },
      ],
      drawPolicy: "pool-without-replacement",
    };

    const owned: Array<{ cardId: string; finish: string; packId: string; copies: number }> = [];
    const seen = new Set<string>();
    for (let i = 0; i < 4; i += 1) {
      const draws = drawPack({
        catalog: sampleCatalog,
        pack,
        owned,
        random: () => 0.5,
      });
      expect(draws).toHaveLength(1);
      const first = draws![0]!;
      const key = `${first.cardId}:${first.finish}`;
      expect(seen.has(key)).toBe(false);
      seen.add(key);
      owned.push({ cardId: first.cardId, finish: first.finish, packId: pack.id, copies: 1 });
    }

    expect(getRemainingPool(sampleCatalog, pack, owned)).toHaveLength(0);
    expect(drawPack({ catalog: sampleCatalog, pack, owned, random: () => 0.5 })).toBeNull();
  });

  it("enforces pity counter when threshold is reached", () => {
    const pack: PackDefinition = {
      id: "pity-pack",
      name: "Pity Pack",
      cost: 10,
      cardsPerPack: 1,
      finishes: [
        { id: "normal", weight: 99, isAltArt: false },
        { id: "full-art", weight: 1, isAltArt: true },
      ],
      pity: { threshold: 5, targetFinishes: ["full-art"] },
    };
    const draws = drawPack({
      catalog: sampleCatalog,
      pack,
      random: () => 0.0,
      pityCount: 4,
    });
    expect(draws?.[0]?.finish).toBe("full-art");
  });

  it("summarizes odds consistently and simulates accurately", () => {
    const pack: PackDefinition = {
      id: "sim",
      name: "Sim Pack",
      cost: 10,
      cardsPerPack: 1,
      finishes: [
        { id: "print", weight: 75 },
        { id: "foil", weight: 20 },
        { id: "full-art", weight: 5, isAltArt: true },
      ],
    };
    const odds = summarizePackOdds(sampleCatalog, pack);
    expect(odds.find((b) => b.id === "print")?.probability).toBeCloseTo(0.75, 5);
    expect(odds.find((b) => b.id === "full-art")?.probability).toBeCloseTo(0.05, 5);

    const sim = simulatePackOdds(sampleCatalog, pack, 2000);
    expect(sim.totalCards).toBe(2000);
    expect(sim.finishRates.print).toBeGreaterThan(0.65);
  });

  it("collapses reveal timing under reduced motion", () => {
    const custom = createEffectProfile(EFFECT_PRESETS.rainbow, { label: "Rainbow Alt" });
    expect(resolveCardRevealTiming(custom, false).hasBreakthrough).toBe(true);
    expect(resolveCardRevealTiming(custom, true)).toEqual({
      chargeMs: 0,
      breakthroughAtMs: 0,
      postBreakthroughMs: 0,
      flipMs: 0,
      hasBreakthrough: false,
    });
  });

  it("enables full-art finishes by default and supports opt-out", () => {
    const defaultFinishes = createStandardFinishes();
    expect(defaultFinishes.map((f) => f.id)).toEqual(["print", "foil", "full-art"]);
    expect(defaultFinishes[2]?.isFullArt).toBe(true);
    expect(isFullArtFinish("full-art")).toBe(true);
    expect(isFullArtFinish("print")).toBe(false);

    const windowOnly = createStandardFinishes({ fullArt: false });
    expect(windowOnly.map((f) => f.id)).toEqual(["print", "foil"]);

    const cfg = defineMasadoraConfig({
      appId: "fullart-default",
      appName: "FullArt Default",
      catalog: sampleCatalog,
      packs: [{ id: "p1", name: "P1", cost: 10, cardsPerPack: 1 }],
    });
    expect(cfg.fullArt).toBe(true);
  });

  it("ranks effects, orders reveal-all worst-to-best, and summarizes an opening", () => {
    const { matte, satin, holo, mythic, rainbow } = EFFECT_PRESETS;
    expect(effectRank(rainbow)).toBe(5);
    expect(effectRank(mythic)).toBe(4);
    expect(effectRank(matte)).toBe(0);

    const pulled = [mythic, matte, rainbow, holo, matte];
    expect(planRevealOrder(pulled)).toEqual([1, 4, 3, 0, 2]);

    const summary = summarizeOpeningEffects(pulled);
    expect(summary.best).toBe(rainbow);
    expect(summary.bestIndex).toBe(2);
    expect(summary.buckets.map((b) => `${b.effect.id}x${b.count}`)).toEqual([
      "rainbowx1",
      "mythicx1",
      "holox1",
      "mattex2",
    ]);
    expect(summarizeOpeningEffects([]).best).toBeNull();

    expect(resolveRarityTell(mythic, "none")).toBe("none");
    expect(resolveRarityTell(mythic, "subtle")).toBe("pulse");
    expect(resolveRarityTell(holo, "subtle")).toBe("none");
    expect(resolveRarityTell(satin, "full")).toBe("glow");
    expect(resolveRarityTell(matte, "full")).toBe("none");
  });
});
