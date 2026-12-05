import { SpringTiltController, prefersReducedMotion } from "@masadora/engine";
import type React from "react";
import { useCallback, useEffect, useRef, useState } from "react";

export type TearablePackPhase = "sealed" | "charging" | "burst";

export interface TearPoint {
  readonly x: number;
  readonly y: number;
}

export interface TearablePackProps {
  coverUrl?: string;
  renderPack?: () => React.ReactNode;
  alt?: string;
  accentColor?: string;
  phase: TearablePackPhase;
  compressing?: boolean;
  width?: number | string;
  tearHint?: string;
  autoTearLabel?: string;
  /**
   * Rarity "pack tell": while charging, the aura and mouth light shift to this
   * color and the shake intensifies with `tellLevel` (0-3).
   */
  tellColor?: string;
  tellLevel?: 0 | 1 | 2 | 3;
  /** Focus the pack on mount so Enter / Space tears it (default true). */
  autoFocus?: boolean;
  onTear: () => void;
  onCrackle?: (progress: number, point?: TearPoint) => void;
  onTouchPack?: () => void;
}

const AUTO_RIP_MS = 560;
const DRAG_COMPLETE = 0.92;
const RELEASE_COMPLETE = 0.48;
const TAP_THRESHOLD = 9;

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function easeInOutQuad(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
}

export function TearablePack({
  coverUrl,
  renderPack,
  alt = "Booster Pack",
  accentColor = "#f4c868",
  phase,
  compressing = false,
  width = "min(270px, 68vw)",
  tearHint = "横向滑动封口撕开卡包",
  autoTearLabel = "一键撕开",
  tellColor,
  tellLevel = 0,
  autoFocus = true,
  onTear,
  onCrackle,
  onTouchPack,
}: TearablePackProps): React.JSX.Element {
  const stageRef = useRef<HTMLDivElement>(null);
  const progressRef = useRef(0);
  const ripTriggeredRef = useRef(false);
  const autoRipRafRef = useRef<number | null>(null);
  const [tearDir, setTearDir] = useState<1 | -1>(1);
  const dragRef = useRef({
    active: false,
    startX: 0,
    startY: 0,
    width: 190,
    progress: 0,
    tapEligible: false,
  });

  const commitProgress = useCallback((value: number, dir: 1 | -1) => {
    const p = clamp01(value);
    progressRef.current = p;
    const el = stageRef.current;
    if (!el) return;
    el.style.setProperty("--msd-tear-progress", p.toFixed(4));
    el.style.setProperty("--msd-tear-pct", `${(p * 100).toFixed(1)}%`);
    el.dataset.dir = dir < 0 ? "rtl" : "ltr";
  }, []);

  useEffect(() => {
    if (phase === "sealed") {
      ripTriggeredRef.current = false;
      commitProgress(0, 1);
    } else {
      ripTriggeredRef.current = true;
      commitProgress(1, tearDir);
    }
  }, [commitProgress, phase, tearDir]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const controller = new SpringTiltController({
      enabled: phase === "sealed",
      maxTilt: 14,
      idleWobble: phase === "sealed",
      baseOpacity: 0.5,
    });
    return controller.attach(el);
  }, [phase]);

  useEffect(() => {
    if (!autoFocus) return;
    const el = stageRef.current;
    if (!el || typeof el.focus !== "function") return;
    try {
      el.focus({ preventScroll: true });
    } catch {
      el.focus();
    }
  }, [autoFocus]);

  useEffect(() => {
    return () => {
      if (autoRipRafRef.current !== null && typeof cancelAnimationFrame === "function") {
        cancelAnimationFrame(autoRipRafRef.current);
      }
    };
  }, []);

  const completeTear = useCallback(() => {
    if (phase !== "sealed" || ripTriggeredRef.current) return;
    ripTriggeredRef.current = true;
    dragRef.current.active = false;
    commitProgress(1, tearDir);
    onCrackle?.(1);
    onTear();
  }, [commitProgress, onCrackle, onTear, phase, tearDir]);

  const triggerAutoRip = useCallback(() => {
    if (phase !== "sealed" || ripTriggeredRef.current || autoRipRafRef.current !== null) return;
    setTearDir(1);
    if (prefersReducedMotion() || typeof requestAnimationFrame !== "function") {
      completeTear();
      return;
    }
    const start = performance.now();
    let frame = 0;
    const step = (now: number) => {
      frame += 1;
      const elapsed = Math.max(now - start, frame * 16);
      const raw = Math.min(1, elapsed / AUTO_RIP_MS);
      const eased = easeInOutQuad(raw);
      commitProgress(eased, 1);
      onCrackle?.(eased);
      if (raw < 1) {
        autoRipRafRef.current = requestAnimationFrame(step);
      } else {
        autoRipRafRef.current = null;
        completeTear();
      }
    };
    autoRipRafRef.current = requestAnimationFrame(step);
  }, [commitProgress, completeTear, onCrackle, phase]);

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (phase !== "sealed" || ripTriggeredRef.current) return;
    if (event.isPrimary === false || (event.button !== 0 && event.button !== -1)) return;
    onTouchPack?.();
    const box = event.currentTarget.getBoundingClientRect();
    dragRef.current = {
      active: true,
      startX: event.clientX,
      startY: event.clientY,
      width: Math.max(120, Math.min(230, box.width * 0.72)),
      progress: 0,
      tapEligible: true,
    };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag.active || phase !== "sealed" || ripTriggeredRef.current) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (Math.hypot(dx, dy) > TAP_THRESHOLD) drag.tapEligible = false;
    const dir: 1 | -1 = dx >= 0 ? 1 : -1;
    if (Math.abs(dx) > 4 && dir !== tearDir) setTearDir(dir);
    const p = clamp01(Math.abs(dx) / drag.width);
    drag.progress = p;
    commitProgress(p, dir);
    if (p > 0.06) {
      onCrackle?.(p, { x: event.clientX, y: event.clientY });
    }
    if (p >= DRAG_COMPLETE) completeTear();
  };

  const onPointerUp = () => {
    const drag = dragRef.current;
    if (!drag.active) return;
    drag.active = false;
    if (drag.progress >= RELEASE_COMPLETE) {
      completeTear();
    } else if (drag.tapEligible) {
      triggerAutoRip();
    } else if (phase === "sealed" && !ripTriggeredRef.current) {
      commitProgress(0, 1);
    }
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (phase !== "sealed" || ripTriggeredRef.current) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onTouchPack?.();
      triggerAutoRip();
    }
  };

  const visual = renderPack ? (
    renderPack()
  ) : coverUrl ? (
    <img className="msd-pack-img" src={coverUrl} alt={alt} draggable={false} decoding="async" />
  ) : (
    <div
      style={{
        width: "100%",
        aspectRatio: "2 / 3",
        borderRadius: 16,
        background: "linear-gradient(155deg, #27342e, #121a16)",
        border: `2px solid ${accentColor}`,
        display: "grid",
        placeItems: "center",
        color: "#f6ecd2",
        fontWeight: 700,
        padding: 16,
        textAlign: "center",
      }}
    >
      {alt}
    </div>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
      <div
        ref={stageRef}
        className="msd-pack-stage"
        data-phase={phase}
        data-tearable="true"
        data-compressing={compressing ? "true" : "false"}
        data-dir={tearDir < 0 ? "rtl" : "ltr"}
        data-tell={tellColor ? String(tellLevel) : undefined}
        role="button"
        tabIndex={phase === "sealed" ? 0 : -1}
        aria-label={tearHint}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onKeyDown={onKeyDown}
        style={{
          width,
          cursor: phase === "sealed" ? "grab" : "default",
          ["--msd-pack-accent" as string]: accentColor,
          ["--msd-pack-tell" as string]: tellColor ?? accentColor,
          ["--msd-shake-amp" as string]: `${(1 + (tellColor ? tellLevel : 0) * 0.9).toFixed(2)}px`,
          ...(coverUrl ? { ["--msd-pack-mask" as string]: `url("${coverUrl}")` } : {}),
        }}
      >
        <div className="msd-pack-aura" aria-hidden="true" />
        <div className="msd-pack-mouth-light" aria-hidden="true" />
        <div className="msd-pack-3d">
          <div className="msd-pack-sleeve">
            <div className="msd-pack-body">
              {visual}
              <span className="msd-pack-foil" aria-hidden="true" />
            </div>
            <div className="msd-pack-top-strip" aria-hidden="true">
              {visual}
              <span className="msd-pack-foil" />
            </div>
            <div className="msd-tear-seam" aria-hidden="true">
              <span className="msd-tear-track" />
              <span className="msd-tear-glow" />
            </div>
          </div>
        </div>
      </div>

      {phase === "sealed" ? (
        <div className="msd-tear-guide">
          <div className="msd-tear-pill">
            <span aria-hidden="true">✂</span>
            <span>{tearHint}</span>
          </div>
          <button
            type="button"
            className="msd-tear-btn"
            onClick={(e) => {
              e.stopPropagation();
              triggerAutoRip();
            }}
          >
            {autoTearLabel}
          </button>
        </div>
      ) : null}
    </div>
  );
}
