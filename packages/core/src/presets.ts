import type { EffectProfile, FinishTier, ShaderPresetId } from "./types.js";

/**
 * Built-in 7-tier collector craftsmanship presets distilled from Greed Island & SETI.
 * Host games can use these directly or derive custom presets via `createEffectProfile()`.
 */
export const EFFECT_PRESETS: Readonly<Record<ShaderPresetId, EffectProfile>> = Object.freeze({
  matte: Object.freeze({
    id: "matte",
    label: "象牙珠光典藏",
    enLabel: "IVORY PEARL ARCHIVE",
    shader: "matte",
    isFullArt: false,
    autoShimmer: false,
    accent: "#e2d7bc",
    secondary: "#ffffff",
    glow: "rgba(232, 222, 196, 0.34)",
    beam: "rgba(248, 240, 218, 0.48)",
    aura: "linear-gradient(135deg, #f6efe0, #c8ba9b)",
    burstColors: ["#fff8e6", "#e4d8bc", "#ffffff"],
    chargeMs: 420,
    breakthroughAtMs: 0,
    flipMs: 620,
    shakeLevel: 0,
    soundTier: 0,
    spotlight: false,
    splash: null,
  }),
  satin: Object.freeze({
    id: "satin",
    label: "冰魄蔚蓝缎箔",
    enLabel: "FROST SAPPHIRE SATIN",
    shader: "satin",
    isFullArt: false,
    autoShimmer: false,
    accent: "#58c2ff",
    secondary: "#b8ecff",
    glow: "rgba(84, 190, 255, 0.5)",
    beam: "rgba(116, 212, 255, 0.68)",
    aura: "linear-gradient(135deg, #d8f4ff, #58c2ff, #2f80ed)",
    burstColors: ["#e3f8ff", "#7ad0ff", "#3ca4ff", "#ffffff"],
    chargeMs: 620,
    breakthroughAtMs: 0,
    flipMs: 740,
    shakeLevel: 0,
    soundTier: 1,
    spotlight: false,
    splash: null,
  }),
  holo: Object.freeze({
    id: "holo",
    label: "秘境星紫虹箔",
    enLabel: "ARCANE AMETHYST HOLO",
    shader: "holo",
    isFullArt: false,
    autoShimmer: true,
    accent: "#c973ff",
    secondary: "#7ec8ff",
    glow: "rgba(196, 108, 255, 0.65)",
    beam: "rgba(208, 128, 255, 0.8)",
    aura: "linear-gradient(135deg, #f0c9ff, #bf66ff, #77b8ff)",
    burstColors: ["#f7dcff", "#cf7aff", "#9e5eff", "#78d4ff", "#ffffff"],
    chargeMs: 960,
    breakthroughAtMs: 0,
    flipMs: 920,
    shakeLevel: 1,
    soundTier: 2,
    spotlight: false,
    splash: null,
  }),
  cosmos: Object.freeze({
    id: "cosmos",
    label: "炽焰传说橙箔",
    enLabel: "BLAZING LEGENDARY ORANGE",
    shader: "cosmos",
    isFullArt: false,
    autoShimmer: true,
    accent: "#ff9124",
    secondary: "#ffd15c",
    glow: "rgba(255, 138, 28, 0.78)",
    beam: "rgba(255, 160, 42, 0.88)",
    aura: "linear-gradient(135deg, #ffe79e, #ff9924, #ff5f1f, #ffd059)",
    burstColors: ["#fff2c4", "#ffbe3b", "#ff841a", "#ff521c", "#ffffff"],
    chargeMs: 1680,
    breakthroughAtMs: 480,
    flipMs: 1180,
    shakeLevel: 2,
    soundTier: 3,
    spotlight: true,
    splash: {
      code: "LEGEND",
      title: "炽 焰 传 说",
      sub: "BLAZING LEGENDARY",
    },
  }),
  mythic: Object.freeze({
    id: "mythic",
    label: "耀世神金箔",
    enLabel: "SOLAR SOVEREIGN GOLD",
    shader: "mythic",
    isFullArt: false,
    autoShimmer: true,
    accent: "#ffd83d",
    secondary: "#ff6e26",
    glow: "rgba(255, 206, 46, 0.85)",
    beam: "rgba(255, 224, 96, 0.92)",
    aura: "linear-gradient(135deg, #fff9cc, #ffd83d, #ff7b24, #ffe66d)",
    burstColors: ["#fffce0", "#ffe047", "#ff9d24", "#ff5e2b", "#ffffff"],
    chargeMs: 2050,
    breakthroughAtMs: 520,
    flipMs: 1320,
    shakeLevel: 3,
    soundTier: 4,
    spotlight: true,
    splash: {
      code: "MYTHIC",
      title: "神 话 曜 金",
      sub: "SOLAR SOVEREIGN",
    },
  }),
  prism: Object.freeze({
    id: "prism",
    label: "虚空电青棱镜",
    enLabel: "OBSIDIAN MASTER PRISM",
    shader: "prism",
    isFullArt: false,
    autoShimmer: true,
    accent: "#6aeaff",
    secondary: "#ad74ff",
    glow: "rgba(106, 234, 255, 0.78)",
    beam: "rgba(130, 232, 255, 0.88)",
    aura: "linear-gradient(135deg, #8cf2ff, #a970ff, #ffe08a)",
    burstColors: ["#c8f8ff", "#6aeaff", "#ad74ff", "#ffffff"],
    chargeMs: 1450,
    breakthroughAtMs: 0,
    flipMs: 1080,
    shakeLevel: 1,
    soundTier: 2,
    spotlight: false,
    splash: null,
  }),
  rainbow: Object.freeze({
    id: "rainbow",
    label: "极光彩虹全幅异画",
    enLabel: "HYPER-PRISMATIC FULL ART",
    shader: "rainbow",
    isFullArt: true,
    autoShimmer: true,
    accent: "#ff6be6",
    secondary: "#3be8ff",
    glow: "rgba(255, 114, 228, 0.9)",
    beam: "rgba(255, 228, 128, 0.96)",
    aura: "conic-gradient(from 0deg, #ff4fd8, #ff9a2e, #ffee42, #3dff9e, #2ce6ff, #9b62ff, #ff4fd8)",
    burstColors: ["#ff52d9", "#ff9f2e", "#fff04d", "#47ff9c", "#3be8ff", "#a86eff", "#ffffff"],
    chargeMs: 2300,
    breakthroughAtMs: 560,
    flipMs: 1440,
    shakeLevel: 3,
    soundTier: 4,
    spotlight: true,
    splash: {
      code: "FULL ART",
      title: "极 光 彩 虹 降 临",
      sub: "HYPER-PRISMATIC ALT ART",
    },
  }),
});

export function createEffectProfile(
  base: ShaderPresetId | EffectProfile,
  overrides: Partial<EffectProfile> = {},
): EffectProfile {
  const seed = typeof base === "string" ? EFFECT_PRESETS[base] : base;
  return {
    ...seed,
    ...overrides,
  };
}

export function resolveDefaultEffect(finish: string): EffectProfile {
  const key = finish.toLowerCase();
  if (key === "alt" || key === "full-art" || key === "full" || key === "rainbow") {
    return EFFECT_PRESETS.rainbow;
  }
  if (key === "mythic" || key === "ss" || key === "gold") {
    return EFFECT_PRESETS.mythic;
  }
  if (key === "cosmos" || key === "s" || key === "legendary") {
    return EFFECT_PRESETS.cosmos;
  }
  if (key === "foil" || key === "holo" || key === "rare" || key === "epic") {
    return EFFECT_PRESETS.holo;
  }
  if (key === "prism" || key === "print" || key === "gm") {
    return EFFECT_PRESETS.prism;
  }
  if (key === "satin" || key === "uncommon") {
    return EFFECT_PRESETS.satin;
  }
  return EFFECT_PRESETS.matte;
}

/**
 * Returns true when a finish key or resolved EffectProfile represents a Full-Art edition.
 */
export function isFullArtFinish(
  finish: string | null | undefined,
  profile?: EffectProfile,
): boolean {
  if (profile?.isFullArt) return true;
  if (!finish) return false;
  const key = finish.toLowerCase();
  return (
    key === "full-art" || key === "full" || key === "fullart" || key === "alt" || key === "rainbow"
  );
}

export interface StandardFinishOptions {
  /** Include the Hyper-Prismatic Full-Art edition tier (default: `true`). */
  fullArt?: boolean;
  printWeight?: number;
  foilWeight?: number;
  fullArtWeight?: number;
  labels?: {
    print?: string;
    foil?: string;
    fullArt?: string;
  };
}

/**
 * Builds Masadora's default collector finish hierarchy.
 * Full-Art (`full-art` / Hyper-Prismatic Rainbow) is enabled by default (`fullArt = true`);
 * pass `{ fullArt: false }` to opt out into window-only editions.
 */
export function createStandardFinishes(options: StandardFinishOptions = {}): readonly FinishTier[] {
  const includeFullArt = options.fullArt ?? true;
  const tiers: FinishTier[] = [
    {
      id: "print",
      weight: options.printWeight ?? (includeFullArt ? 70 : 78),
      label: options.labels?.print ?? "典藏版",
      isAltArt: false,
      isFullArt: false,
      effectId: "prism",
    },
    {
      id: "foil",
      weight: options.foilWeight ?? 22,
      label: options.labels?.foil ?? "星辉金箔",
      isAltArt: false,
      isFullArt: false,
      effectId: "holo",
    },
  ];
  if (includeFullArt) {
    tiers.push({
      id: "full-art",
      weight: options.fullArtWeight ?? 8,
      label: options.labels?.fullArt ?? "极光全幅异画",
      isAltArt: true,
      isFullArt: true,
      effectId: "rainbow",
    });
  }
  return tiers;
}
