import { defineMasadoraConfig, EFFECT_PRESETS } from "@masadora/core";

export interface DemoCard {
  id: string;
  name: string;
  rarity: "common" | "rare" | "legendary";
  description: string;
  accent: string;
}

export const masadoraConfig = defineMasadoraConfig<DemoCard>({
  appId: "demo-card-shop",
  appName: "Masadora Demo Shop",
  currencyName: "Coins",
  initialBalance: 50,
  catalog: [
    { id: "001", name: "Sunblade Griffin", rarity: "legendary", description: "Soars above golden dunes.", accent: "#f6b73c" },
    { id: "002", name: "Tidecaller Whale", rarity: "rare", description: "Sings across abyssal trenches.", accent: "#4cc9f0" },
    { id: "003", name: "Mossback Tortoise", rarity: "common", description: "Carries a miniature forest.", accent: "#52b788" },
  ],
  packs: [
    {
      id: "starter-series",
      name: "Origins Booster",
      subtitle: "Series 1 · 3 Cards",
      description: "Pure-browser collectible booster with real-time WebGL foil.",
      cost: 10,
      cardsPerPack: 3,
      altChance: 0.15,
      rarityWeights: { common: 100, rare: 45, legendary: 15 },
    },
  ],
  resolveEffect: (card, finish) => {
    if (finish === "alt") return EFFECT_PRESETS.rainbow;
    if (card?.rarity === "legendary") return EFFECT_PRESETS.mythic;
    if (card?.rarity === "rare") return EFFECT_PRESETS.holo;
    return EFFECT_PRESETS.satin;
  },
});
