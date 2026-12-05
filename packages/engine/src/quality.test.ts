import { describe, expect, it, vi } from "vitest";
import {
  FrameGovernor,
  LiveEffectBudget,
  QUALITY_PROFILES,
  QualityManager,
  type QualityStorage,
  detectQualityTier,
  recommendArtTier,
  resolveQualityProfile,
} from "./quality.js";

function memoryStorage(): QualityStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

describe("detectQualityTier", () => {
  it("falls back to low without WebGL or on software renderers", () => {
    expect(detectQualityTier({ webgl: false })).toBe("low");
    expect(detectQualityTier({ gpuRenderer: "Google SwiftShader" })).toBe("low");
    expect(detectQualityTier({ gpuRenderer: "llvmpipe (LLVM 15.0.7, 256 bits)" })).toBe("low");
  });

  it("treats weak phones as low and typical phones as medium", () => {
    expect(
      detectQualityTier({ coarsePointer: true, hardwareConcurrency: 4, deviceMemory: 2 }),
    ).toBe("low");
    expect(detectQualityTier({ coarsePointer: true, gpuRenderer: "Mali-T720" })).toBe("low");
    expect(
      detectQualityTier({ coarsePointer: true, hardwareConcurrency: 8, gpuRenderer: "Adreno 506" }),
    ).toBe("medium");
  });

  it("promotes flagship phones to high but never ultra", () => {
    expect(
      detectQualityTier({
        coarsePointer: true,
        hardwareConcurrency: 8,
        deviceMemory: 8,
        gpuRenderer: "Adreno (TM) 740",
      }),
    ).toBe("high");
    expect(detectQualityTier({ coarsePointer: true, gpuRenderer: "Apple GPU" })).toBe("high");
  });

  it("gives strong desktops ultra and modest laptops medium", () => {
    expect(
      detectQualityTier({
        hardwareConcurrency: 12,
        deviceMemory: 8,
        gpuRenderer: "ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Pro, Unspecified Version)",
      }),
    ).toBe("ultra");
    expect(
      detectQualityTier({
        hardwareConcurrency: 16,
        gpuRenderer: "ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Direct3D11 vs_5_0 ps_5_0, D3D11)",
      }),
    ).toBe("ultra");
    expect(
      detectQualityTier({
        hardwareConcurrency: 4,
        deviceMemory: 4,
        gpuRenderer: "Intel(R) UHD Graphics 620",
      }),
    ).toBe("medium");
    expect(detectQualityTier({})).toBe("high");
  });
});

describe("resolveQualityProfile", () => {
  it("only applies capability fallbacks, never a lower tier", () => {
    expect(resolveQualityProfile("high")).toBe(QUALITY_PROFILES.high);
    const noGl = resolveQualityProfile("ultra", { webgl: false });
    expect(noGl.tier).toBe("ultra");
    expect(noGl.foil).toBe("css");
    expect(noGl.particleScale).toBe(QUALITY_PROFILES.ultra.particleScale);
    const saver = resolveQualityProfile("ultra", { saveData: true });
    expect(saver.foil).toBe("webgl");
    expect(saver.idleWarm).toBe(false);
    expect(saver.decodeConcurrency).toBeLessThanOrEqual(2);
  });
});

describe("recommendArtTier", () => {
  it("follows on-screen pixels, not the effect tier", () => {
    expect(recommendArtTier(120, { dpr: 3 })).toBe("thumb");
    expect(recommendArtTier(300, { dpr: 3 })).toBe("display");
    expect(recommendArtTier(520, { dpr: 2 })).toBe("master");
  });
});

describe("QualityManager", () => {
  const weakPhone = () => ({ coarsePointer: true, hardwareConcurrency: 4, deviceMemory: 2 });
  const make = (storage = memoryStorage(), extra: Record<string, unknown> = {}) =>
    new QualityManager({ storage, signals: weakPhone, watchFoilContextLoss: false, ...extra });

  it("starts every device at ultra by default (no hardware guessing)", () => {
    const m = make();
    expect(m.getTier()).toBe("ultra");
    expect(m.isAuto()).toBe(true);
    expect(make(memoryStorage(), { initialTier: "detect" }).getTier()).toBe("low");
  });

  it("suggests instead of downgrading, and only lowers on accept", () => {
    const storage = memoryStorage();
    const m = make(storage);
    const states: string[] = [];
    m.subscribe((st) => states.push(`${st.tier}:${st.reason}:${st.suggestion?.to ?? "-"}`));

    const suggestion = m.suggest("fps", { fps: 33 });
    expect(suggestion).toMatchObject({ from: "ultra", to: "high", fps: 33, reason: "fps" });
    expect(m.getTier()).toBe("ultra");

    m.acceptSuggestion();
    expect(m.getTier()).toBe("high");
    expect(m.isAuto()).toBe(false);
    expect(states).toEqual(["ultra:suggestion:high", "high:accept:-"]);

    // The accepted tier is remembered as the player's own choice.
    expect(make(storage).getTier()).toBe("high");
  });

  it("drops two tiers for severe jank", () => {
    expect(make().suggest("fps", { fps: 18 })?.to).toBe("medium");
  });

  it("keep-current dismisses for the session; don't-ask-again persists", () => {
    const storage = memoryStorage();
    const m = make(storage);
    m.suggest("fps", { fps: 30 });
    m.dismissSuggestion();
    expect(m.getSuggestion()).toBeNull();
    expect(m.suggest("fps", { fps: 20 })).toBeNull();
    expect(m.getTier()).toBe("ultra");

    const fresh = make(storage);
    expect(fresh.suggest("fps", { fps: 30 })).not.toBeNull();
    fresh.muteSuggestions();
    expect(fresh.getSuggestion()).toBeNull();
    const reloaded = make(storage);
    expect(reloaded.getState().suggestionsMuted).toBe(true);
    expect(reloaded.suggest("fps", { fps: 10 })).toBeNull();
  });

  it("a manual pick wins and silences suggestions; auto restores the default", () => {
    const storage = memoryStorage();
    const m = make(storage);
    m.setTier("medium");
    expect(m.getTier()).toBe("medium");
    expect(m.suggest("fps", { fps: 20 })).toBeNull();
    expect(make(storage).getTier()).toBe("medium");
    m.setTier("auto");
    expect(m.getTier()).toBe("ultra");
    expect(storage.data.size).toBe(0);
  });

  it("never suggests below low", () => {
    const m = make();
    m.setTier("low");
    m.setTier("auto");
    const low = make(memoryStorage(), { initialTier: "low" });
    expect(low.suggest("fps", { fps: 5 })).toBeNull();
  });
});

describe("FrameGovernor", () => {
  function feed(gov: FrameGovernor, start: number, frames: number, frameMs: number): number {
    let t = start;
    for (let i = 0; i < frames; i += 1) {
      t += frameMs;
      gov.sample(t);
    }
    return t;
  }

  it("fires onSlow after consecutive slow windows only", () => {
    const onSlow = vi.fn();
    const gov = new FrameGovernor({ warmupMs: 100, windowMs: 500, slowWindows: 2, onSlow });
    // slowWindows is explicit here; the default (3) is more conservative.
    gov.sample(0);
    let t = feed(gov, 0, 20, 16.7); // warmup + healthy
    t = feed(gov, t, 40, 16.7);
    expect(onSlow).not.toHaveBeenCalled();
    t = feed(gov, t, 30, 40); // ~25fps, two windows
    expect(onSlow).toHaveBeenCalledTimes(1);
    expect(onSlow.mock.calls[0]![0].fps).toBeLessThan(30);
  });

  it("treats long gaps as pauses, not jank", () => {
    const onSlow = vi.fn();
    const gov = new FrameGovernor({ warmupMs: 0, windowMs: 400, slowWindows: 1, onSlow });
    gov.sample(0);
    let t = 0;
    for (let i = 0; i < 6; i += 1) {
      t = feed(gov, t, 10, 16.7);
      t += 2000; // tab switch
      gov.sample(t);
    }
    expect(onSlow).not.toHaveBeenCalled();
  });
});

describe("LiveEffectBudget", () => {
  it("grants by priority, revokes on shrink, promotes on release", () => {
    const budget = new LiveEffectBudget(2);
    const state: Record<string, boolean> = {};
    const track = (id: string) => (granted: boolean) => {
      state[id] = granted;
    };
    const a = budget.acquire(track("a"), 0);
    const b = budget.acquire(track("b"), 0);
    const c = budget.acquire(track("c"), 0);
    expect(state).toEqual({ a: true, b: true });
    expect(state.c).toBeUndefined();

    const hero = budget.acquire(track("hero"), 10);
    expect(state.hero).toBe(true);
    expect(state.b).toBe(false);
    expect(budget.activeCount()).toBe(2);

    a.release();
    expect(state.b).toBe(true);

    budget.setLimit(1);
    expect(state.hero).toBe(true);
    expect(state.b).toBe(false);

    budget.setLimit(0);
    expect(state.hero).toBe(false);
    hero.release();
    b.release();
    c.release();
    expect(budget.activeCount()).toBe(0);
  });
});
