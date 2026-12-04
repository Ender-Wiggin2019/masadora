import {
  type CardRevealPhase,
  type DrawnEdition,
  type EffectProfile,
  type OpeningRecord,
  type PackStagePhase,
  resolveCardRevealTiming,
  resolveDefaultEffect,
  resolvePackTiming,
} from "@masadora/core";
import {
  BurstVfxEngine,
  defaultPreloader,
  defaultSoundEngine,
  prefersReducedMotion,
} from "@masadora/engine";
import type React from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CardEffectSurface } from "./CardEffectSurface.js";
import { TearablePack } from "./TearablePack.js";

export interface PackOpeningStageProps {
  opening: OpeningRecord;
  packCoverUrl?: string;
  packTitle?: string;
  packAccent?: string;
  backdropUrl?: string;
  aspectRatio?: string;
  /** Asset URLs to decode-gate during pack charging before burst! */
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
  labels?: {
    tearHint?: string;
    autoTear?: string;
    tapToReveal?: string;
    flipAll?: string;
    loadingArt?: string;
    retryArt?: string;
    skipSplash?: string;
    close?: string;
  };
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
  labels = {},
}: PackOpeningStageProps): React.JSX.Element {
  const [stagePhase, setStagePhase] = useState<PackStagePhase>("sealed");
  const [compressing, setCompressing] = useState(false);
  const [chargeTimerReady, setChargeTimerReady] = useState(false);
  const [assetStatus, setAssetStatus] = useState<"loading" | "ready" | "error">("loading");
  const [preloadAttempt, setPreloadAttempt] = useState(0);
  const [cardPhases, setCardPhases] = useState<Record<number, CardRevealPhase>>({});
  const [splash, setSplash] = useState<{
    index: number;
    effect: EffectProfile;
    skip: () => void;
  } | null>(null);

  const stageRef = useRef<HTMLDivElement>(null);
  const vfxCanvasRef = useRef<HTMLCanvasElement>(null);
  const vfxRef = useRef<BurstVfxEngine | null>(null);
  const timersRef = useRef<number[]>([]);
  const cardPhasesRef = useRef<Record<number, CardRevealPhase>>({});
  const allNotifiedRef = useRef(false);
  const lastCrackleMsRef = useRef(0);

  const reduced = prefersReducedMotion();
  const packTiming = useMemo(() => resolvePackTiming({}, reduced), [reduced]);

  const resolvedCards = useMemo(
    () =>
      opening.cards.map((edition) => ({
        edition,
        effect: resolveEffect ? resolveEffect(edition) : resolveDefaultEffect(edition.finish),
      })),
    [opening.cards, resolveEffect],
  );

  const queueTimer = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, Math.max(0, ms));
    timersRef.current.push(id);
    return id;
  }, []);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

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
    setPreloadAttempt(0);
  }, [clearTimers, opening.openingId]);

  // Preload & decode all opening assets in background starting immediately on mount
  useEffect(() => {
    void preloadAttempt;
    if (preloadUrls.length === 0) {
      setAssetStatus("ready");
      return;
    }
    const controller = new AbortController();
    setAssetStatus("loading");
    void defaultPreloader
      .preloadOpening(opening.openingId, preloadUrls, { signal: controller.signal })
      .then(() => {
        if (!controller.signal.aborted) setAssetStatus("ready");
      })
      .catch((err) => {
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

  // Lock body scroll & ESC to close
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
      clearTimers();
    };
  }, [clearTimers, onClose]);

  const emitCenter = useCallback((colors: readonly string[], count = 72, speed = 480) => {
    const vfx = vfxRef.current;
    if (!vfx) return;
    const { width, height } = vfx.getSize();
    const cx = width * 0.5;
    const cy = height * 0.46;
    vfx.emit(cx, cy, { count, colors, speed, size: 4.5, gravity: 200, life: 1.2 });
    vfx.emitRing(cx, cy, {
      color: colors[0] ?? "#ffe694",
      radius: 14,
      maxRadius: Math.min(width, height) * 0.42,
      life: 0.65,
      lineWidth: 2.4,
    });
    vfx.flash(colors[0] ?? "#fff4c7", 0.2, 0.14);
  }, []);

  const handleTear = useCallback(() => {
    setStagePhase("charging");
    setChargeTimerReady(false);
    setCompressing(false);
    defaultSoundEngine.playPackChargeSwell();
    if (!reduced) {
      queueTimer(() => setCompressing(true), packTiming.chargeCompressMs);
    }
    queueTimer(() => setChargeTimerReady(true), packTiming.chargeMinMs);
  }, [packTiming.chargeCompressMs, packTiming.chargeMinMs, queueTimer, reduced]);

  // Transition charging -> burst only once BOTH dramatic buildup and image decode are ready!
  useEffect(() => {
    if (stagePhase !== "charging" || !chargeTimerReady || assetStatus !== "ready") return;
    setStagePhase("burst");
    defaultSoundEngine.playPackRipOpen();
    emitCenter([packAccent, "#fff4c7", "#ffffff"], 86, 520);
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
    assetStatus,
    chargeTimerReady,
    emitCenter,
    packAccent,
    packTiming.burstMs,
    packTiming.dealMs,
    queueTimer,
    reduced,
    resolvedCards,
    stagePhase,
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
      emitCenter(
        item.effect.burstColors,
        item.effect.isFullArt ? 110 : item.effect.soundTier >= 2 ? 54 : 20,
        item.effect.isFullArt ? 540 : 340,
      );

      queueTimer(() => {
        setSlotPhase(idx, "revealed");
        const allDone = resolvedCards.every((_, i) => cardPhasesRef.current[i] === "revealed");
        if (allDone && !allNotifiedRef.current) {
          allNotifiedRef.current = true;
          setStagePhase("complete");
          onAllRevealed?.(opening);
        }
      }, timing.flipMs);
    },
    [emitCenter, onAllRevealed, opening, queueTimer, reduced, resolvedCards, setSlotPhase],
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

      if (!timing.hasBreakthrough) {
        queueTimer(() => beginFlip(idx), timing.chargeMs);
        return;
      }

      queueTimer(() => {
        if (cardPhasesRef.current[idx] !== "charging") return;
        setSlotPhase(idx, "breakthrough");
        defaultSoundEngine.playBreakthrough();
        emitCenter(item.effect.burstColors, 100, 500);
        setSplash({
          index: idx,
          effect: item.effect,
          skip: () => beginFlip(idx),
        });
        queueTimer(() => beginFlip(idx), timing.postBreakthroughMs);
      }, timing.breakthroughAtMs);
    },
    [beginFlip, emitCenter, queueTimer, reduced, resolvedCards, setSlotPhase],
  );

  const flipAllRemaining = useCallback(() => {
    resolvedCards.forEach((_, idx) => {
      const p = cardPhasesRef.current[idx];
      if (p === "idle" || p === "dealing") {
        queueTimer(() => revealSlot(idx), idx * 240);
      }
    });
  }, [queueTimer, resolvedCards, revealSlot]);

  const anyUnrevealed =
    stagePhase === "cards" &&
    resolvedCards.some((_, idx) => {
      const p = cardPhases[idx];
      return p === "idle" || p === "dealing";
    });

  return (
    <div
      ref={stageRef}
      className="msd-opening-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={packTitle ?? opening.packName}
    >
      {backdropUrl ? (
        <img className="msd-opening-backdrop" src={backdropUrl} alt="" aria-hidden="true" />
      ) : null}
      <canvas ref={vfxCanvasRef} className="msd-opening-vfx" />

      <header className="msd-opening-hud">
        <div>
          <strong style={{ fontSize: 18, letterSpacing: "0.04em" }}>
            {packTitle ?? opening.packName}
          </strong>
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
        {stagePhase === "sealed" || stagePhase === "charging" || stagePhase === "burst" ? (
          <>
            <TearablePack
              coverUrl={packCoverUrl}
              renderPack={renderPack}
              alt={packTitle ?? opening.packName}
              accentColor={packAccent}
              phase={stagePhase}
              compressing={compressing}
              tearHint={labels.tearHint}
              autoTearLabel={labels.autoTear}
              onTouchPack={() => defaultSoundEngine.playClick()}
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
                  });
                }
              }}
              onTear={handleTear}
            />

            {stagePhase === "charging" && chargeTimerReady && assetStatus !== "ready" ? (
              <div style={{ marginTop: 18, display: "flex", alignItems: "center", gap: 10 }}>
                <span>
                  {assetStatus === "error"
                    ? "资源加载失败，请重试"
                    : (labels.loadingArt ?? "正在解码高清卡面…")}
                </span>
                {assetStatus === "error" ? (
                  <button
                    type="button"
                    className="msd-tear-btn"
                    onClick={() => setPreloadAttempt((n) => n + 1)}
                  >
                    {labels.retryArt ?? "重试加载"}
                  </button>
                ) : null}
              </div>
            ) : null}
          </>
        ) : (
          <>
            <div className="msd-opening-fan" data-count={String(resolvedCards.length)}>
              {resolvedCards.map(({ edition, effect }, idx) => {
                const slotPhase = cardPhases[idx] ?? "dealing";
                const isFrontVisible = slotPhase === "flipping" || slotPhase === "revealed";
                const isRevealed = slotPhase === "revealed";
                return (
                  <div
                    key={`${edition.cardId}-${edition.finish}-${idx}`}
                    className="msd-reveal-slot"
                    data-phase={slotPhase}
                    style={{ ["--msd-slot-aura" as string]: effect.aura }}
                  >
                    <div className="msd-reveal-aura" aria-hidden="true" />
                    <div className="msd-reveal-card-wrap">
                      <CardEffectSurface
                        effect={effect}
                        aspectRatio={aspectRatio}
                        tilt={isRevealed}
                        autoShimmer={isRevealed && effect.autoShimmer}
                        flipped={!isFrontVisible}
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
                    </div>
                    {isRevealed && renderCardActions ? (
                      <div style={{ marginTop: 12 }}>{renderCardActions(edition, idx)}</div>
                    ) : null}
                  </div>
                );
              })}
            </div>

            {anyUnrevealed && resolvedCards.length > 1 ? (
              <div style={{ marginTop: 22 }}>
                <button type="button" className="msd-tear-btn" onClick={flipAllRemaining}>
                  {labels.flipAll ?? "全部翻开"}
                </button>
              </div>
            ) : null}

            {stagePhase === "complete" && renderCompleteFooter ? (
              <div style={{ marginTop: 22 }}>{renderCompleteFooter(opening)}</div>
            ) : null}
          </>
        )}
      </div>

      {splash?.effect.splash ? (
        <button
          type="button"
          className="msd-splash-backdrop"
          style={{ ["--msd-splash-accent" as string]: splash.effect.accent }}
          onClick={splash.skip}
        >
          <span className="msd-splash-pillar" aria-hidden="true" />
          <span className="msd-splash-sub">{splash.effect.splash.sub}</span>
          <strong className="msd-splash-title">{splash.effect.splash.title}</strong>
          <span style={{ position: "relative", fontSize: 12, opacity: 0.72, marginTop: 12 }}>
            {labels.skipSplash ?? "点击跳过"}
          </span>
        </button>
      ) : null}
    </div>
  );
}
