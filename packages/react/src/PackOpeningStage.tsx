import {
  type CardRevealPhase,
  type DrawnEdition,
  type EffectProfile,
  type OpeningRecord,
  type PackStagePhase,
  type RarityTellMode,
  effectRank,
  planRevealOrder,
  resolveCardRevealTiming,
  resolveDefaultEffect,
  resolvePackTiming,
  resolveRarityTell,
  summarizeOpeningEffects,
} from "@masadora/core";
import {
  BurstVfxEngine,
  type HapticKind,
  type QualityTier,
  defaultPreloader,
  defaultSoundEngine,
  haptic,
  prefersReducedMotion,
} from "@masadora/engine";
import type React from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CardEffectSurface } from "./CardEffectSurface.js";
import { TearablePack } from "./TearablePack.js";
import { QualitySuggestionBanner, useQualityGovernor, useQualityProfile } from "./quality.js";

export interface PackOpeningStageProps {
  opening: OpeningRecord;
  packCoverUrl?: string;
  packTitle?: string;
  packAccent?: string;
  backdropUrl?: string;
  aspectRatio?: string;
  /** Asset URLs to decode-gate during pack charging before burst! Put the rarest / first-revealed art first. */
  preloadUrls?: readonly string[];
  resolveEffect?: (edition: DrawnEdition) => EffectProfile;
  renderPack?: () => React.ReactNode;
  renderCard: (edition: DrawnEdition, index: number, effect: EffectProfile) => React.ReactNode;
  renderCardBack: (edition: DrawnEdition, index: number, effect: EffectProfile) => React.ReactNode;
  renderHeaderAside?: () => React.ReactNode;
  renderCardActions?: (edition: DrawnEdition, index: number) => React.ReactNode;
  renderCompleteFooter?: (opening: OpeningRecord) => React.ReactNode;
  onAllRevealed?: (opening: OpeningRecord) => void;
  onClose: () => void;
  /**
   * Pre-reveal rarity hints (default `"subtle"`):
   *  - `none`   spoiler-free; every back and the pack look identical.
   *  - `subtle` legendary / mythic / full-art backs breathe in their accent and the pack glows while charging.
   *  - `full`   every tier above common glows; spotlight tiers pulse.
   */
  rarityTell?: RarityTellMode;
  /** Marks first-time pulls with a NEW ribbon once revealed. */
  isNew?: (edition: DrawnEdition, index: number) => boolean;
  /** Rarity summary chips once every card is revealed (default `true`). */
  showSummary?: boolean;
  /** Pin the stage to a quality tier (defaults to provider / auto-detect + frame governor). */
  quality?: QualityTier;
  /** Vibration on burst / legendary beats where supported (default `true`). */
  haptics?: boolean;
  /**
   * Watch frame pacing during the opening and, if the device struggled, ask the
   * player after the last reveal whether to lower quality (default `true`).
   * Quality is never lowered without the player's consent.
   */
  qualityPrompt?: boolean;
  labels?: {
    tearHint?: string;
    autoTear?: string;
    tapToReveal?: string;
    flipAll?: string;
    loadingArt?: string;
    retryArt?: string;
    loadFailed?: string;
    skipSplash?: string;
    close?: string;
    newBadge?: string;
    summaryTitle?: string;
    keyboardHint?: string;
  };
}

interface ResolvedSlot {
  readonly edition: DrawnEdition;
  readonly effect: EffectProfile;
  readonly rank: number;
}

const INTERACTIVE_SELECTOR =
  "button, a, input, textarea, select, [role='button'], [contenteditable]";

function flipStyleForRank(rank: number): "simple" | "lift" | "spin" {
  if (rank >= 4) return "spin";
  if (rank >= 2) return "lift";
  return "simple";
}

export function PackOpeningStage({
  opening,
  packCoverUrl,
  packTitle,
  packAccent = "#f4c868",
  backdropUrl,
  aspectRatio = "2048 / 2947",
  preloadUrls = [],
  resolveEffect,
  renderPack,
  renderCard,
  renderCardBack,
  renderHeaderAside,
  renderCardActions,
  renderCompleteFooter,
  onAllRevealed,
  onClose,
  rarityTell = "subtle",
  isNew,
  showSummary = true,
  quality: qualityOverride,
  haptics = true,
  qualityPrompt = true,
  labels = {},
}: PackOpeningStageProps): React.JSX.Element {
  const quality = useQualityProfile(qualityOverride);
  useQualityGovernor(qualityPrompt && !qualityOverride);

  const [stagePhase, setStagePhase] = useState<PackStagePhase>("sealed");
  const [compressing, setCompressing] = useState(false);
  const [chargeTimerReady, setChargeTimerReady] = useState(false);
  const [assetStatus, setAssetStatus] = useState<"loading" | "ready" | "error">("loading");
  const [assetProgress, setAssetProgress] = useState<{ done: number; total: number }>({
    done: 0,
    total: 0,
  });
  const [preloadAttempt, setPreloadAttempt] = useState(0);
  const [cardPhases, setCardPhases] = useState<Record<number, CardRevealPhase>>({});
  const [spotlightIdx, setSpotlightIdx] = useState<number | null>(null);
  const [shakeLevel, setShakeLevel] = useState(0);
  const [autoRevealing, setAutoRevealing] = useState(false);
  const [splash, setSplash] = useState<{
    index: number;
    effect: EffectProfile;
    skip: () => void;
  } | null>(null);

  const stageRef = useRef<HTMLDivElement>(null);
  const vfxCanvasRef = useRef<HTMLCanvasElement>(null);
  const vfxRef = useRef<BurstVfxEngine | null>(null);
  const slotRefs = useRef<Array<HTMLDivElement | null>>([]);
  const timersRef = useRef<number[]>([]);
  const shakeTimerRef = useRef<number | null>(null);
  const cardPhasesRef = useRef<Record<number, CardRevealPhase>>({});
  const allNotifiedRef = useRef(false);
  const lastCrackleMsRef = useRef(0);
  const splashRef = useRef(splash);
  splashRef.current = splash;

  const reduced = prefersReducedMotion();
  const packTiming = useMemo(() => resolvePackTiming({}, reduced), [reduced]);

  const resolvedCards = useMemo<readonly ResolvedSlot[]>(
    () =>
      opening.cards.map((edition) => {
        const effect = resolveEffect
          ? resolveEffect(edition)
          : resolveDefaultEffect(edition.finish);
        return { edition, effect, rank: effectRank(effect) };
      }),
    [opening.cards, resolveEffect],
  );

  const summary = useMemo(
    () => summarizeOpeningEffects(resolvedCards.map((slot) => slot.effect)),
    [resolvedCards],
  );

  const newFlags = useMemo(
    () => resolvedCards.map((slot, idx) => (isNew ? Boolean(isNew(slot.edition, idx)) : false)),
    [isNew, resolvedCards],
  );

  const packTell =
    rarityTell !== "none" && summary.best && (summary.best.spotlight || summary.best.isFullArt)
      ? summary.best
      : null;

  const buzz = useCallback(
    (kind: HapticKind) => {
      if (haptics) haptic(kind);
    },
    [haptics],
  );

  const queueTimer = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, Math.max(0, ms));
    timersRef.current.push(id);
    return id;
  }, []);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
    if (shakeTimerRef.current !== null) window.clearTimeout(shakeTimerRef.current);
    shakeTimerRef.current = null;
  }, []);

  const triggerShake = useCallback(
    (level: number) => {
      if (level <= 0 || reduced || !quality.screenShake) return;
      setShakeLevel(0);
      // Next frame so consecutive shakes restart the CSS animation.
      requestAnimationFrame(() => setShakeLevel(Math.min(3, level)));
      if (shakeTimerRef.current !== null) window.clearTimeout(shakeTimerRef.current);
      shakeTimerRef.current = window.setTimeout(() => setShakeLevel(0), 520);
    },
    [quality.screenShake, reduced],
  );

  // Reset cleanly if openingId changes ("Open Again")
  useEffect(() => {
    void opening.openingId;
    clearTimers();
    cardPhasesRef.current = {};
    allNotifiedRef.current = false;
    setStagePhase("sealed");
    setCompressing(false);
    setChargeTimerReady(false);
    setCardPhases({});
    setSplash(null);
    setSpotlightIdx(null);
    setShakeLevel(0);
    setAutoRevealing(false);
    setPreloadAttempt(0);
  }, [clearTimers, opening.openingId]);

  // Preload & decode all opening assets in background starting immediately on mount.
  // biome-ignore lint/correctness/useExhaustiveDependencies: decodeConcurrency is read per attempt; a quality change mid-preload must not restart it
  useEffect(() => {
    void preloadAttempt;
    if (preloadUrls.length === 0) {
      setAssetStatus("ready");
      return;
    }
    const controller = new AbortController();
    setAssetStatus("loading");
    setAssetProgress({ done: 0, total: preloadUrls.length });
    void defaultPreloader
      .preloadOpening(opening.openingId, preloadUrls, {
        signal: controller.signal,
        concurrency: quality.decodeConcurrency,
        onProgress: (p) => {
          if (!controller.signal.aborted) setAssetProgress({ done: p.completed, total: p.total });
        },
      })
      .then(() => {
        if (!controller.signal.aborted) setAssetStatus("ready");
      })
      .catch((err: { code?: string } | undefined) => {
        if (!controller.signal.aborted && err?.code !== "PRELOAD_ABORTED") {
          setAssetStatus("error");
        }
      });
    return () => {
      controller.abort();
      defaultPreloader.releaseOpening(opening.openingId);
    };
  }, [opening.openingId, preloadAttempt, preloadUrls]);

  // Mount Canvas VFX engine
  useEffect(() => {
    const canvas = vfxCanvasRef.current;
    if (!canvas || reduced) return;
    const engine = new BurstVfxEngine(canvas);
    vfxRef.current = engine;
    return () => {
      engine.destroy();
      vfxRef.current = null;
    };
  }, [reduced]);

  useEffect(() => {
    vfxRef.current?.setQuality({
      particleScale: quality.particleScale,
      maxParticles: quality.maxParticles,
      dprCap: quality.vfxDprCap,
    });
  }, [quality.maxParticles, quality.particleScale, quality.vfxDprCap]);

  // Lock body scroll
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
      clearTimers();
    };
  }, [clearTimers]);

  /** Center of slot `idx` (or the stage) in VFX-canvas coordinates. */
  const anchorFor = useCallback((idx: number | null) => {
    const vfx = vfxRef.current;
    const canvas = vfxCanvasRef.current;
    if (!vfx || !canvas) return null;
    const { width, height } = vfx.getSize();
    const slot = idx === null ? null : slotRefs.current[idx];
    const card = slot?.querySelector<HTMLElement>(".msd-reveal-card-wrap") ?? slot;
    if (card) {
      const c = canvas.getBoundingClientRect();
      const r = card.getBoundingClientRect();
      if (r.width > 0) {
        return {
          x: r.left - c.left + r.width / 2,
          y: r.top - c.top + r.height / 2,
          size: r.width,
          width,
          height,
        };
      }
    }
    return { x: width * 0.5, y: height * 0.46, size: Math.min(width, height) * 0.4, width, height };
  }, []);

  const emitBurst = useCallback(
    (idx: number | null, effect: EffectProfile | null, strength: number) => {
      const vfx = vfxRef.current;
      const at = anchorFor(idx);
      if (!vfx || !at) return;
      const colors = effect?.burstColors ?? [packAccent, "#fff4c7", "#ffffff"];
      const rank = effect ? effectRank(effect) : 2;
      const count = Math.round([16, 26, 46, 70, 96, 120][Math.min(5, rank)]! * strength);
      vfx.emit(at.x, at.y, {
        count,
        colors,
        speed: 300 + rank * 50,
        size: 3.4 + rank * 0.35,
        gravity: 190,
        life: 0.9 + rank * 0.1,
        additive: rank >= 3,
      });
      if (rank >= 1) {
        vfx.emitRing(at.x, at.y, {
          color: effect?.accent ?? colors[0] ?? "#ffe694",
          radius: at.size * 0.2,
          maxRadius: at.size * (0.9 + rank * 0.18),
          life: 0.6,
          lineWidth: 2 + rank * 0.4,
        });
      }
      if (rank >= 3) {
        vfx.emitRing(at.x, at.y, {
          color: effect?.secondary ?? "#ffffff",
          radius: at.size * 0.12,
          maxRadius: Math.max(at.width, at.height) * 0.62,
          life: 0.9,
          lineWidth: 1.6,
          alpha: 0.45,
        });
        vfx.flash(effect?.accent ?? "#fff4c7", 0.26, 0.16 + (rank - 3) * 0.04);
      }
    },
    [anchorFor, packAccent],
  );

  const handleTear = useCallback(() => {
    setStagePhase("charging");
    setChargeTimerReady(false);
    setCompressing(false);
    defaultSoundEngine.playPackChargeSwell();
    buzz("tear");
    if (!reduced) {
      queueTimer(() => setCompressing(true), packTiming.chargeCompressMs);
    }
    queueTimer(() => setChargeTimerReady(true), packTiming.chargeMinMs);
  }, [buzz, packTiming.chargeCompressMs, packTiming.chargeMinMs, queueTimer, reduced]);

  // Transition charging -> burst only once BOTH dramatic buildup and image decode are ready!
  useEffect(() => {
    if (stagePhase !== "charging" || !chargeTimerReady || assetStatus !== "ready") return;
    setStagePhase("burst");
    defaultSoundEngine.playPackRipOpen();
    buzz("burst");
    const vfx = vfxRef.current;
    const at = anchorFor(null);
    if (vfx && at) {
      const tellColors = packTell ? packTell.burstColors : [packAccent, "#fff4c7", "#ffffff"];
      vfx.emit(at.x, at.y, {
        count: packTell ? 110 : 86,
        colors: tellColors,
        speed: 520,
        size: 4.5,
        gravity: 200,
        life: 1.2,
        additive: true,
      });
      vfx.emitRing(at.x, at.y, {
        color: packTell?.accent ?? packAccent,
        radius: 14,
        maxRadius: Math.min(at.width, at.height) * 0.48,
        life: 0.7,
        lineWidth: 2.6,
      });
      vfx.flash(packTell?.accent ?? "#fff4c7", 0.22, 0.16);
    }
    triggerShake(packTell ? Math.max(1, packTell.shakeLevel - 1) : 1);
    queueTimer(() => {
      setStagePhase("cards");
      const initial: Record<number, CardRevealPhase> = {};
      resolvedCards.forEach((_, idx) => {
        initial[idx] = "dealing";
        queueTimer(
          () => {
            defaultSoundEngine.playCardDeal(idx);
            cardPhasesRef.current[idx] = "idle";
            setCardPhases((prev) => ({ ...prev, [idx]: "idle" }));
          },
          reduced ? 0 : idx * 140 + packTiming.dealMs,
        );
      });
      cardPhasesRef.current = initial;
      setCardPhases(initial);
    }, packTiming.burstMs);
  }, [
    anchorFor,
    assetStatus,
    buzz,
    chargeTimerReady,
    packAccent,
    packTell,
    packTiming.burstMs,
    packTiming.dealMs,
    queueTimer,
    reduced,
    resolvedCards,
    stagePhase,
    triggerShake,
  ]);

  const setSlotPhase = useCallback((idx: number, phase: CardRevealPhase) => {
    cardPhasesRef.current = { ...cardPhasesRef.current, [idx]: phase };
    setCardPhases((prev) => ({ ...prev, [idx]: phase }));
  }, []);

  const beginFlip = useCallback(
    (idx: number) => {
      const item = resolvedCards[idx];
      if (!item) return;
      const current = cardPhasesRef.current[idx];
      if (current === "flipping" || current === "revealed") return;

      setSplash((cur) => (cur?.index === idx ? null : cur));
      setSlotPhase(idx, "flipping");
      const timing = resolveCardRevealTiming(item.effect, reduced);
      defaultSoundEngine.playCardFlip(item.effect.soundTier, item.effect.isFullArt);
      emitBurst(idx, item.effect, 1);
      if (item.rank >= 2 && current !== "breakthrough") triggerShake(item.effect.shakeLevel);
      if (item.rank >= 4) buzz(item.effect.isFullArt ? "jackpot" : "legendary");
      else if (item.rank >= 2) buzz("rare");

      const vfx = vfxRef.current;
      if (vfx && quality.shower && item.rank >= 4) {
        queueTimer(
          () =>
            vfx.emitShower({
              count: item.effect.isFullArt ? 110 : 56,
              colors: item.effect.burstColors,
              duration: item.effect.isFullArt ? 1.4 : 0.9,
            }),
          Math.min(260, timing.flipMs * 0.3),
        );
      }

      queueTimer(() => {
        setSlotPhase(idx, "revealed");
        if (item.effect.spotlight || item.effect.isFullArt) {
          queueTimer(() => setSpotlightIdx((cur) => (cur === idx ? null : cur)), 1100);
        }
        const allDone = resolvedCards.every((_, i) => cardPhasesRef.current[i] === "revealed");
        if (allDone && !allNotifiedRef.current) {
          allNotifiedRef.current = true;
          setStagePhase("complete");
          onAllRevealed?.(opening);
        }
      }, timing.flipMs);
    },
    [
      buzz,
      emitBurst,
      onAllRevealed,
      opening,
      quality.shower,
      queueTimer,
      reduced,
      resolvedCards,
      setSlotPhase,
      triggerShake,
    ],
  );

  const revealSlot = useCallback(
    (idx: number) => {
      const item = resolvedCards[idx];
      if (!item) return;
      const current = cardPhasesRef.current[idx];
      if (current === "charging" || current === "flipping" || current === "revealed") return;
      if (current === "breakthrough") {
        beginFlip(idx);
        return;
      }
      const timing = resolveCardRevealTiming(item.effect, reduced);
      setSlotPhase(idx, "charging");
      defaultSoundEngine.playCardCharge(item.effect.soundTier, item.effect.isFullArt);
      if (item.effect.spotlight || item.effect.isFullArt) setSpotlightIdx(idx);

      if (!timing.hasBreakthrough) {
        queueTimer(() => beginFlip(idx), timing.chargeMs);
        return;
      }

      queueTimer(() => {
        if (cardPhasesRef.current[idx] !== "charging") return;
        setSlotPhase(idx, "breakthrough");
        defaultSoundEngine.playBreakthrough();
        emitBurst(idx, item.effect, 0.8);
        triggerShake(item.effect.shakeLevel);
        buzz(item.rank >= 4 ? "legendary" : "rare");
        setSplash({
          index: idx,
          effect: item.effect,
          skip: () => beginFlip(idx),
        });
        queueTimer(() => beginFlip(idx), timing.postBreakthroughMs);
      }, timing.breakthroughAtMs);
    },
    [beginFlip, buzz, emitBurst, queueTimer, reduced, resolvedCards, setSlotPhase, triggerShake],
  );

  /**
   * Flip everything left, worst to best: ordinary cards cascade quickly, then
   * each spotlight card waits until every earlier flip has finished so it gets
   * the stage (and the dimmed backdrop) to itself.
   */
  const flipAllRemaining = useCallback(() => {
    const order = planRevealOrder(resolvedCards.map((slot) => slot.effect)).filter((idx) => {
      const p = cardPhasesRef.current[idx];
      return p === "idle" || p === "dealing";
    });
    if (order.length === 0) return;
    setAutoRevealing(true);
    let at = 0;
    let busyUntil = 0;
    for (const idx of order) {
      const item = resolvedCards[idx]!;
      const big = item.effect.spotlight || item.effect.isFullArt;
      const timing = resolveCardRevealTiming(item.effect, reduced);
      const start = big && !reduced ? Math.max(at, busyUntil + 320) : at;
      queueTimer(() => revealSlot(idx), start);
      busyUntil = Math.max(busyUntil, start + timing.chargeMs + timing.flipMs);
      at = big ? busyUntil + 200 : start + (reduced ? 0 : 200);
    }
  }, [queueTimer, reduced, resolvedCards, revealSlot]);

  const revealNext = useCallback(() => {
    const next = resolvedCards.findIndex((_, idx) => cardPhasesRef.current[idx] === "idle");
    if (next >= 0) revealSlot(next);
  }, [resolvedCards, revealSlot]);

  // Keyboard: Esc closes, Space / Enter / → reveals the next card or skips the splash.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
        return;
      }
      if (e.defaultPrevented) return;
      if (e.key !== " " && e.key !== "Enter" && e.key !== "ArrowRight") return;
      const target = e.target as HTMLElement | null;
      if (target?.closest?.(INTERACTIVE_SELECTOR)) return;
      const currentSplash = splashRef.current;
      if (currentSplash) {
        e.preventDefault();
        currentSplash.skip();
        return;
      }
      if (stagePhase === "cards") {
        e.preventDefault();
        revealNext();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, revealNext, stagePhase]);

  const revealedCount = resolvedCards.reduce(
    (n, _, idx) => (cardPhases[idx] === "revealed" ? n + 1 : n),
    0,
  );
  const anyUnrevealed =
    stagePhase === "cards" &&
    resolvedCards.some((_, idx) => {
      const p = cardPhases[idx];
      return p === "idle" || p === "dealing";
    });
  const showCards = stagePhase === "cards" || stagePhase === "complete";
  const center = (resolvedCards.length - 1) / 2;
  const newCount = newFlags.filter(Boolean).length;

  return (
    <div
      ref={stageRef}
      className="msd-opening-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={packTitle ?? opening.packName}
      data-stage={stagePhase}
      data-msd-quality={quality.tier}
      data-spotlight={spotlightIdx !== null ? "true" : "false"}
      data-shake={shakeLevel > 0 ? String(shakeLevel) : undefined}
      style={{
        ["--msd-stage-accent" as string]:
          spotlightIdx !== null
            ? (resolvedCards[spotlightIdx]?.effect.accent ?? packAccent)
            : packAccent,
      }}
    >
      {backdropUrl ? (
        <img className="msd-opening-backdrop" src={backdropUrl} alt="" aria-hidden="true" />
      ) : null}
      <div className="msd-opening-vignette" aria-hidden="true" />
      <div className="msd-opening-dim" aria-hidden="true" />
      <canvas ref={vfxCanvasRef} className="msd-opening-vfx" />

      <header className="msd-opening-hud">
        <div className="msd-opening-title">
          <strong>{packTitle ?? opening.packName}</strong>
          {showCards ? (
            <span className="msd-opening-progress" aria-live="polite">
              {revealedCount} / {resolvedCards.length}
            </span>
          ) : null}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {renderHeaderAside?.()}
          <button
            type="button"
            className="msd-opening-close"
            aria-label={labels.close ?? "关闭"}
            onClick={onClose}
          >
            ✕
          </button>
        </div>
      </header>

      <div className="msd-opening-playfield">
        {!showCards ? (
          <>
            <TearablePack
              coverUrl={packCoverUrl}
              renderPack={renderPack}
              alt={packTitle ?? opening.packName}
              accentColor={packAccent}
              phase={
                stagePhase === "sealed" ? "sealed" : stagePhase === "burst" ? "burst" : "charging"
              }
              compressing={compressing}
              tearHint={labels.tearHint}
              autoTearLabel={labels.autoTear}
              tellColor={packTell?.accent}
              tellLevel={packTell?.shakeLevel ?? 0}
              onTouchPack={() => {
                defaultSoundEngine.playClick();
                buzz("tap");
              }}
              onCrackle={(progress, point) => {
                const now = performance.now();
                if (now - lastCrackleMsRef.current > 48) {
                  lastCrackleMsRef.current = now;
                  defaultSoundEngine.playTearCrackle(progress);
                }
                if (point && vfxRef.current && vfxCanvasRef.current) {
                  const rect = vfxCanvasRef.current.getBoundingClientRect();
                  vfxRef.current.emit(point.x - rect.left, point.y - rect.top, {
                    count: 4,
                    colors: [packAccent, "#fff4c7", "#ffffff"],
                    speed: 170 + progress * 160,
                    size: 2.8,
                    life: 0.45,
                    kind: "spark",
                    additive: true,
                    exactCount: true,
                  });
                }
              }}
              onTear={handleTear}
            />

            {stagePhase === "charging" && chargeTimerReady && assetStatus !== "ready" ? (
              <div className="msd-opening-loading" role="status">
                {assetStatus === "error" ? (
                  <>
                    <span>{labels.loadFailed ?? "资源加载失败，请重试"}</span>
                    <button
                      type="button"
                      className="msd-tear-btn"
                      onClick={() => setPreloadAttempt((n) => n + 1)}
                    >
                      {labels.retryArt ?? "重试加载"}
                    </button>
                  </>
                ) : (
                  <>
                    <span className="msd-opening-spinner" aria-hidden="true" />
                    <span>
                      {labels.loadingArt ?? "正在解码高清卡面…"}
                      {assetProgress.total > 1
                        ? ` ${assetProgress.done}/${assetProgress.total}`
                        : ""}
                    </span>
                  </>
                )}
              </div>
            ) : null}
          </>
        ) : (
          <>
            <div className="msd-opening-fan" data-count={String(resolvedCards.length)}>
              {resolvedCards.map(({ edition, effect, rank }, idx) => {
                const slotPhase = cardPhases[idx] ?? "dealing";
                const isFrontVisible = slotPhase === "flipping" || slotPhase === "revealed";
                const isRevealed = slotPhase === "revealed";
                const tell = isFrontVisible ? "none" : resolveRarityTell(effect, rarityTell);
                const big = effect.spotlight || effect.isFullArt;
                const timing = resolveCardRevealTiming(effect, reduced);
                const offset = center - idx;
                return (
                  <div
                    key={`${edition.cardId}-${edition.finish}-${idx}`}
                    ref={(el) => {
                      slotRefs.current[idx] = el;
                    }}
                    className="msd-reveal-slot"
                    data-phase={slotPhase}
                    data-rank={String(rank)}
                    data-flip={flipStyleForRank(rank)}
                    data-tell={tell}
                    data-big={big ? "true" : "false"}
                    data-full={effect.isFullArt ? "true" : "false"}
                    data-focus={spotlightIdx === idx ? "true" : undefined}
                    data-dimmed={spotlightIdx !== null && spotlightIdx !== idx ? "true" : undefined}
                    style={{
                      ["--msd-slot-aura" as string]: effect.aura,
                      ["--msd-slot-accent" as string]: effect.accent,
                      ["--msd-slot-secondary" as string]: effect.secondary,
                      ["--msd-slot-glow" as string]: effect.glow,
                      ["--msd-slot-beam" as string]: effect.beam,
                      ["--msd-charge-ms" as string]: `${timing.chargeMs}ms`,
                      ["--msd-flip-ms" as string]: `${Math.max(320, timing.flipMs - 30)}ms`,
                      ["--msd-amp" as string]: `${(1.2 + effect.shakeLevel * 1.1).toFixed(2)}px`,
                      ["--msd-deal-i" as string]: String(idx),
                      ["--msd-deal-dx" as string]: `${(offset * 104).toFixed(1)}%`,
                      ["--msd-deal-rot" as string]: `${(offset * -5).toFixed(1)}deg`,
                    }}
                  >
                    <div className="msd-reveal-lift">
                      {big && quality.godRays ? (
                        <div className="msd-reveal-rays" aria-hidden="true" />
                      ) : null}
                      <div className="msd-reveal-aura" aria-hidden="true" />
                      {tell !== "none" ? (
                        <div className="msd-reveal-tell" aria-hidden="true" />
                      ) : null}
                      <div className="msd-reveal-card-wrap">
                        <CardEffectSurface
                          effect={effect}
                          aspectRatio={aspectRatio}
                          tilt={slotPhase === "idle" || isRevealed}
                          maxTilt={isRevealed ? 16 : 9}
                          autoShimmer={isRevealed && effect.autoShimmer}
                          flipped={!isFrontVisible}
                          ignite={isRevealed}
                          livePriority={10}
                          quality={qualityOverride}
                          phase={idx * 1.7}
                          back={renderCardBack(edition, idx, effect)}
                          onActivate={!isFrontVisible ? () => revealSlot(idx) : undefined}
                          label={
                            isRevealed
                              ? `${edition.cardId} (${effect.label})`
                              : (labels.tapToReveal ?? "点击翻牌")
                          }
                        >
                          {isFrontVisible ? renderCard(edition, idx, effect) : null}
                        </CardEffectSurface>
                        {isRevealed && newFlags[idx] ? (
                          <span className="msd-reveal-new">{labels.newBadge ?? "NEW"}</span>
                        ) : null}
                      </div>
                    </div>
                    {isRevealed ? (
                      <div className="msd-reveal-caption">
                        <span className="msd-reveal-caption-dot" aria-hidden="true" />
                        {effect.label}
                      </div>
                    ) : null}
                    {isRevealed && renderCardActions ? (
                      <div className="msd-reveal-actions">{renderCardActions(edition, idx)}</div>
                    ) : null}
                  </div>
                );
              })}
            </div>

            <div className="msd-opening-footer">
              {anyUnrevealed && !autoRevealing && resolvedCards.length > 1 ? (
                <>
                  <button type="button" className="msd-tear-btn" onClick={flipAllRemaining}>
                    {labels.flipAll ?? "全部翻开"}
                  </button>
                  <span className="msd-opening-hint">
                    {labels.keyboardHint ?? "点击卡牌或按空格逐张翻开"}
                  </span>
                </>
              ) : null}

              {stagePhase === "complete" && showSummary ? (
                <div className="msd-opening-summary" aria-label={labels.summaryTitle ?? "本次收获"}>
                  {summary.buckets.map(({ effect, count }) => (
                    <span
                      key={effect.id}
                      className="msd-summary-chip"
                      data-full={effect.isFullArt ? "true" : "false"}
                      style={{ ["--msd-chip-accent" as string]: effect.accent }}
                    >
                      <span className="msd-summary-dot" aria-hidden="true" />
                      {effect.label}
                      <b>×{count}</b>
                    </span>
                  ))}
                  {newCount > 0 ? (
                    <span className="msd-summary-chip" data-new="true">
                      {labels.newBadge ?? "NEW"}
                      <b>×{newCount}</b>
                    </span>
                  ) : null}
                </div>
              ) : null}

              {stagePhase === "complete" && qualityPrompt && !qualityOverride ? (
                <QualitySuggestionBanner />
              ) : null}

              {stagePhase === "complete" && renderCompleteFooter ? (
                <div>{renderCompleteFooter(opening)}</div>
              ) : null}
            </div>
          </>
        )}
      </div>

      {splash?.effect.splash ? (
        <button
          type="button"
          className="msd-splash-backdrop"
          data-full={splash.effect.isFullArt ? "true" : "false"}
          style={{
            ["--msd-splash-accent" as string]: splash.effect.accent,
            ["--msd-splash-secondary" as string]: splash.effect.secondary,
          }}
          onClick={splash.skip}
        >
          <span className="msd-splash-pillar" aria-hidden="true" />
          <span className="msd-splash-streak" aria-hidden="true" />
          <span className="msd-splash-sub">{splash.effect.splash.sub}</span>
          <strong className="msd-splash-title" aria-label={splash.effect.splash.title}>
            {Array.from(splash.effect.splash.title).map((ch, i) => (
              <span
                key={`${ch}-${i}`}
                aria-hidden="true"
                style={{ ["--msd-char-i" as string]: String(i) }}
              >
                {ch}
              </span>
            ))}
          </strong>
          <span className="msd-splash-code">{splash.effect.splash.code}</span>
          <span className="msd-splash-skip">{labels.skipSplash ?? "点击跳过"}</span>
        </button>
      ) : null}
    </div>
  );
}
