/**
 * Framework-agnostic 0-RAF sleeping spring-damper 3D tilt controller.
 * Drives `--msd-*` CSS custom properties and throttled WebGL foil repaints.
 */

export interface SpringTiltFrame {
  readonly px: number; // 0..1
  readonly py: number; // 0..1
  readonly opacity: number; // 0..1
  readonly time: number; // seconds + phase
  readonly hovering: boolean;
}

export interface SpringTiltOptions {
  enabled?: boolean;
  maxTilt?: number;
  idleWobble?: boolean;
  autoShimmer?: boolean;
  showcase?: boolean;
  baseOpacity?: number;
  phase?: number;
  hoverIntervalMs?: number;
  idleIntervalMs?: number;
  onFrame?: ((frame: SpringTiltFrame) => void) | null;
}

const REDUCED_QUERY = "(prefers-reduced-motion: reduce)";
const STIFFNESS = 0.14;
const DAMPING = 0.74;
const KEY_STEP = 12;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia(REDUCED_QUERY).matches
  );
}

export class SpringTiltController {
  private element: HTMLElement | null = null;
  private options: Required<Omit<SpringTiltOptions, "onFrame">> & {
    onFrame: ((frame: SpringTiltFrame) => void) | null;
  };
  private px = 50;
  private py = 50;
  private tx = 50;
  private ty = 50;
  private vx = 0;
  private vy = 0;
  private op = 0;
  private top = 0;
  private hovering = false;
  private paused = false;
  private raf = 0;
  private lastPaintMs = Number.NEGATIVE_INFINITY;
  private cleanupListeners: (() => void) | null = null;

  public constructor(options: SpringTiltOptions = {}) {
    this.options = {
      enabled: options.enabled ?? true,
      maxTilt: options.maxTilt ?? 16,
      idleWobble: options.idleWobble ?? false,
      autoShimmer: options.autoShimmer ?? false,
      showcase: options.showcase ?? false,
      baseOpacity: options.baseOpacity ?? 0.24,
      phase: options.phase ?? 0,
      hoverIntervalMs: options.hoverIntervalMs ?? 16,
      idleIntervalMs: options.idleIntervalMs ?? 42,
      onFrame: options.onFrame ?? null,
    };
    this.op = this.options.baseOpacity;
    this.top = this.options.baseOpacity;
  }

  public updateOptions(next: SpringTiltOptions): void {
    const prevContinuous = this.isContinuous();
    this.options = {
      ...this.options,
      ...next,
      onFrame: next.onFrame !== undefined ? next.onFrame : this.options.onFrame,
    };
    if (!this.hovering) {
      this.top = this.options.baseOpacity;
    }
    if (!this.element) return;
    if (!this.options.enabled || prefersReducedMotion()) {
      this.stopLoop();
      this.applyVars(50, 50, this.options.baseOpacity, 0, 0, true);
      return;
    }
    if (this.isContinuous() && !prevContinuous && !this.paused) {
      this.startLoop();
    } else if (!this.isContinuous() && !this.hovering && !this.raf) {
      this.applyVars(this.px, this.py, this.op, 0, 1, true);
    }
  }

  public attach(element: HTMLElement): () => void {
    this.detach();
    this.element = element;
    const onPointerMove = (event: PointerEvent) => this.handlePointerMove(event);
    const onPointerLeave = () => this.reset();
    const onPointerCancel = () => this.reset();
    const onKeyDown = (event: KeyboardEvent) => this.handleKeyDown(event);
    const onBlur = () => this.reset();
    const onVisibility = () => {
      if (typeof document === "undefined") return;
      if (document.hidden) {
        this.stopLoop();
      } else if (
        this.options.enabled &&
        !this.paused &&
        !prefersReducedMotion() &&
        this.isContinuous()
      ) {
        this.startLoop();
      }
    };

    element.addEventListener("pointermove", onPointerMove);
    element.addEventListener("pointerleave", onPointerLeave);
    element.addEventListener("pointercancel", onPointerCancel);
    element.addEventListener("keydown", onKeyDown);
    element.addEventListener("blur", onBlur);
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", onVisibility);
    }

    this.cleanupListeners = () => {
      element.removeEventListener("pointermove", onPointerMove);
      element.removeEventListener("pointerleave", onPointerLeave);
      element.removeEventListener("pointercancel", onPointerCancel);
      element.removeEventListener("keydown", onKeyDown);
      element.removeEventListener("blur", onBlur);
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", onVisibility);
      }
    };

    if (!this.options.enabled || prefersReducedMotion()) {
      this.applyVars(50, 50, this.options.baseOpacity, 0, 0, true);
    } else if (this.isContinuous() && !this.paused) {
      this.startLoop();
    } else {
      this.applyVars(50, 50, this.options.baseOpacity, 0, 1, true);
    }

    return () => this.detach();
  }

  public detach(): void {
    this.stopLoop();
    this.cleanupListeners?.();
    this.cleanupListeners = null;
    this.element = null;
  }

  /**
   * Pause/resume continuous (ambient) animation, e.g. while the card is
   * scrolled offscreen. Pointer interaction still wakes the loop.
   */
  public setPaused(paused: boolean): void {
    if (this.paused === paused) return;
    this.paused = paused;
    if (!this.element) return;
    if (paused) {
      if (!this.hovering) this.stopLoop();
    } else if (this.options.enabled && !prefersReducedMotion() && this.isContinuous()) {
      this.startLoop();
    }
  }

  public isPaused(): boolean {
    return this.paused;
  }

  public inspectAt(xPercent: number, yPercent: number): void {
    if (!this.options.enabled) return;
    this.hovering = true;
    this.tx = clamp(xPercent, 0, 100);
    this.ty = clamp(yPercent, 0, 100);
    this.top = 1;
    if (prefersReducedMotion()) {
      this.px = this.tx;
      this.py = this.ty;
      this.op = this.top;
      this.applyVars(this.px, this.py, this.op, performance.now(), 0, true);
      return;
    }
    this.startLoop();
  }

  public reset(): void {
    this.hovering = false;
    this.tx = 50;
    this.ty = 50;
    this.top = this.options.baseOpacity;
    if (!this.element) return;
    if (prefersReducedMotion() || !this.options.enabled) {
      this.px = 50;
      this.py = 50;
      this.op = this.options.baseOpacity;
      this.applyVars(50, 50, this.op, 0, 0, true);
      return;
    }
    this.startLoop();
  }

  private isContinuous(): boolean {
    return this.options.idleWobble || this.options.autoShimmer || this.options.showcase;
  }

  private handlePointerMove(event: PointerEvent): void {
    if (!this.options.enabled || !this.element) return;
    const rect = this.element.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = clamp(((event.clientX - rect.left) / rect.width) * 100, 0, 100);
    const y = clamp(((event.clientY - rect.top) / rect.height) * 100, 0, 100);
    this.inspectAt(x, y);
  }

  private handleKeyDown(event: KeyboardEvent): void {
    if (!this.options.enabled) return;
    if (event.key === "Escape" || event.key === "Home") {
      if (this.hovering) {
        event.preventDefault();
        this.reset();
      }
      return;
    }
    if (!event.key.startsWith("Arrow")) return;
    event.preventDefault();
    const dx = event.key === "ArrowRight" ? KEY_STEP : event.key === "ArrowLeft" ? -KEY_STEP : 0;
    const dy = event.key === "ArrowDown" ? KEY_STEP : event.key === "ArrowUp" ? -KEY_STEP : 0;
    this.inspectAt(this.tx + dx, this.ty + dy);
  }

  private stopLoop(): void {
    if (this.raf && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(this.raf);
    }
    this.raf = 0;
  }

  private startLoop(): void {
    if (this.raf || !this.options.enabled || prefersReducedMotion()) return;
    if (typeof requestAnimationFrame !== "function") {
      this.px = this.tx;
      this.py = this.ty;
      this.op = this.top;
      this.applyVars(this.px, this.py, this.op, 0, 1, true);
      return;
    }

    const step = (now: number) => {
      if (!this.element) {
        this.raf = 0;
        return;
      }
      if (typeof document !== "undefined" && document.hidden) {
        this.raf = 0;
        return;
      }

      let tiltScale = 1;
      const { phase, baseOpacity, showcase, autoShimmer, idleWobble } = this.options;
      if (this.paused && !this.hovering) {
        this.tx = 50;
        this.ty = 50;
        this.top = baseOpacity;
      } else if (showcase && !this.hovering) {
        const t = now * 0.0014 + phase;
        this.tx = 50 + Math.cos(t) * 34;
        this.ty = 50 + Math.sin(t * 1.3) * 28;
        this.top = 1;
      } else if (autoShimmer && !this.hovering) {
        const t = now * 0.00115 + phase;
        this.tx = 50 + Math.cos(t) * 34;
        this.ty = 50 + Math.sin(t * 1.25) * 24;
        this.top = Math.max(baseOpacity, 0.62 + (Math.sin(t * 1.5) + 1) * 0.15);
        tiltScale = idleWobble ? 0.2 : 0.12;
      } else if (idleWobble && !this.hovering) {
        const t = now * 0.0011 + phase;
        this.tx = 50 + Math.sin(t) * 14;
        this.ty = 50 + Math.cos(t * 0.82) * 11;
        this.top = Math.max(baseOpacity, 0.35 + (Math.sin(t * 1.4) + 1) * 0.18);
      }

      this.vx = (this.vx + (this.tx - this.px) * STIFFNESS) * DAMPING;
      this.vy = (this.vy + (this.ty - this.py) * STIFFNESS) * DAMPING;
      this.px += this.vx;
      this.py += this.vy;
      this.op += (this.top - this.op) * 0.15;

      this.applyVars(this.px, this.py, this.op, now, tiltScale, false);

      const continuous = this.isContinuous() && !this.paused;
      const settled =
        !this.hovering &&
        !continuous &&
        Math.abs(this.tx - this.px) < 0.08 &&
        Math.abs(this.ty - this.py) < 0.08 &&
        Math.abs(this.vx) < 0.05 &&
        Math.abs(this.vy) < 0.05 &&
        Math.abs(this.top - this.op) < 0.006;

      if (settled) {
        this.px = this.tx;
        this.py = this.ty;
        this.op = this.top;
        this.applyVars(this.px, this.py, this.op, now, 1, true);
        this.raf = 0;
        return;
      }

      this.raf = requestAnimationFrame(step);
    };

    this.raf = requestAnimationFrame(step);
  }

  private applyVars(
    px: number,
    py: number,
    op: number,
    now: number,
    tiltScale: number,
    forcePaint: boolean,
  ): void {
    const el = this.element;
    if (!el) return;
    const nx = (px - 50) / 50;
    const ny = (py - 50) / 50;
    const dist = Math.min(1, Math.hypot(nx, ny));
    const rx = -ny * this.options.maxTilt * tiltScale;
    const ry = nx * this.options.maxTilt * tiltScale;
    const bgx = 37 + (px / 100) * 26;
    const bgy = 37 + (py / 100) * 26;

    el.style.setProperty("--msd-pointer-x", `${px.toFixed(2)}%`);
    el.style.setProperty("--msd-pointer-y", `${py.toFixed(2)}%`);
    el.style.setProperty("--msd-bg-x", `${bgx.toFixed(2)}%`);
    el.style.setProperty("--msd-bg-y", `${bgy.toFixed(2)}%`);
    el.style.setProperty("--msd-pointer-from-center", dist.toFixed(4));
    el.style.setProperty("--msd-rotate-x", `${rx.toFixed(2)}deg`);
    el.style.setProperty("--msd-rotate-y", `${ry.toFixed(2)}deg`);
    el.style.setProperty("--msd-card-opacity", op.toFixed(3));
    el.style.setProperty("--msd-shadow-x", `${(-ry * 0.85).toFixed(1)}px`);
    el.style.setProperty("--msd-shadow-y", `${(rx * 0.65 + 11).toFixed(1)}px`);

    if (this.options.onFrame) {
      const interval = this.hovering ? this.options.hoverIntervalMs : this.options.idleIntervalMs;
      if (forcePaint || now === 0 || now - this.lastPaintMs >= interval) {
        this.lastPaintMs = now;
        this.options.onFrame({
          px: px / 100,
          py: py / 100,
          opacity: op,
          time: now * 0.001 + this.options.phase,
          hovering: this.hovering,
        });
      }
    }
  }
}
