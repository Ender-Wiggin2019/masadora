/**
 * High-FPS Canvas 2D visual effects engine for pack tearing, rarity shockwaves,
 * foil confetti showers and ambient motes. Sleeps at 0 RAF whenever inactive.
 *
 * Perf notes:
 *  - particles are removed with O(1) swap-remove (no splice in the hot loop);
 *  - each particle is drawn with a single `setTransform` (no save/restore);
 *  - counts, live caps and backing-store DPR follow the active quality tier.
 */

export type ParticleKind = "dot" | "spark" | "streak" | "foil";

export interface EmitParticlesOptions {
  count?: number;
  colors?: readonly string[];
  speed?: number;
  spread?: number;
  angle?: number;
  size?: number;
  gravity?: number;
  life?: number;
  kind?: ParticleKind | "mixed";
  /** Additive ("lighter") blending for glowing light particles. */
  additive?: boolean;
  /** Skip quality scaling (e.g. for gesture-feedback sparks that are already tiny). */
  exactCount?: boolean;
}

export interface EmitRingOptions {
  color: string;
  radius?: number;
  maxRadius?: number;
  life?: number;
  lineWidth?: number;
  alpha?: number;
}

export interface EmitShowerOptions {
  count?: number;
  colors?: readonly string[];
  /** Seconds over which new pieces keep spawning at the top edge. */
  duration?: number;
  size?: number;
  life?: number;
}

export interface VfxQualityOptions {
  /** Multiplier applied to requested particle counts (default 1). */
  particleScale?: number;
  /** Live particle cap (default 240). */
  maxParticles?: number;
  /** Backing-store DPR cap (default 1.5). */
  dprCap?: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  gravity: number;
  drag: number;
  rotation: number;
  spin: number;
  color: string;
  kind: ParticleKind;
  additive: boolean;
  /** Foil confetti flutter phase (0 = no flutter). */
  flutter: number;
}

interface Ring {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  lineWidth: number;
  alpha: number;
  color: string;
}

interface Flash {
  life: number;
  maxLife: number;
  alpha: number;
  color: string;
}

interface ShowerJob {
  remaining: number;
  perSecond: number;
  carry: number;
  colors: readonly string[];
  size: number;
  life: number;
}

const MAX_RINGS = 12;
const MAX_FLASHES = 3;
const KINDS: readonly ParticleKind[] = ["dot", "spark", "streak", "foil"];

export class BurstVfxEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null;
  private particles: Particle[] = [];
  private rings: Ring[] = [];
  private flashes: Flash[] = [];
  private showers: ShowerJob[] = [];
  private width = 1;
  private height = 1;
  private dpr = 1;
  private raf = 0;
  private lastNow = 0;
  private particleScale = 1;
  private maxParticles = 240;
  private dprCap = 1.5;
  private resizeObserver: ResizeObserver | null = null;
  private onResizeBound: () => void;

  public constructor(canvas: HTMLCanvasElement, quality: VfxQualityOptions = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.applyQualityValues(quality);
    this.onResizeBound = () => this.resize();
    this.resize();
    const target = canvas.parentElement ?? canvas;
    if (typeof ResizeObserver !== "undefined") {
      this.resizeObserver = new ResizeObserver(this.onResizeBound);
      this.resizeObserver.observe(target);
    } else if (typeof window !== "undefined") {
      window.addEventListener("resize", this.onResizeBound);
    }
  }

  /** Re-tune for a new quality tier (takes effect on the next emit / resize). */
  public setQuality(quality: VfxQualityOptions): void {
    this.applyQualityValues(quality);
    if (this.particles.length > this.maxParticles) {
      this.particles.length = this.maxParticles;
    }
    this.resize();
  }

  public resize(): void {
    const parent = this.canvas.parentElement ?? this.canvas;
    const rect = parent.getBoundingClientRect();
    const width = Math.max(1, rect.width || this.canvas.clientWidth || 1);
    const height = Math.max(1, rect.height || this.canvas.clientHeight || 1);
    const dpr = Math.min(
      typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1,
      this.dprCap,
    );
    const pxW = Math.ceil(width * dpr);
    const pxH = Math.ceil(height * dpr);
    if (
      this.width === width &&
      this.height === height &&
      this.dpr === dpr &&
      this.canvas.width === pxW &&
      this.canvas.height === pxH
    ) {
      return;
    }
    this.width = width;
    this.height = height;
    this.dpr = dpr;
    this.canvas.width = pxW;
    this.canvas.height = pxH;
    this.ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  public getSize(): { readonly width: number; readonly height: number } {
    return { width: this.width, height: this.height };
  }

  public getLiveCount(): number {
    return this.particles.length;
  }

  public emit(x: number, y: number, options: EmitParticlesOptions = {}): void {
    if (!this.ctx) return;
    const {
      count = 18,
      colors = ["#ffe9a3", "#f0b84c", "#ffffff"],
      speed = 260,
      spread = Math.PI * 2,
      angle = -Math.PI / 2,
      size = 3.2,
      gravity = 210,
      life = 0.85,
      kind = "mixed",
      additive = false,
      exactCount = false,
    } = options;

    const n = exactCount ? count : Math.round(count * this.particleScale);
    for (let i = 0; i < n; i += 1) {
      const dir = angle + (Math.random() - 0.5) * spread;
      const vel = speed * (0.42 + Math.random() * 0.76);
      const maxLife = life * (0.68 + Math.random() * 0.56);
      this.push({
        x: x + (Math.random() - 0.5) * 3,
        y: y + (Math.random() - 0.5) * 3,
        vx: Math.cos(dir) * vel,
        vy: Math.sin(dir) * vel,
        size: size * (0.58 + Math.random() * 0.9),
        life: maxLife,
        maxLife,
        gravity,
        drag: 0.975 + Math.random() * 0.015,
        rotation: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 9,
        color: colors[Math.floor(Math.random() * colors.length)] ?? "#ffffff",
        kind: kind === "mixed" ? KINDS[Math.floor(Math.random() * KINDS.length)]! : kind,
        additive,
        flutter: 0,
      });
    }
    this.start();
  }

  /**
   * Foil confetti raining from the top edge across the whole canvas
   * (full-art / jackpot celebrations).
   */
  public emitShower(options: EmitShowerOptions = {}): void {
    if (!this.ctx) return;
    const count = Math.round((options.count ?? 90) * this.particleScale);
    if (count <= 0) return;
    const duration = Math.max(0.05, options.duration ?? 1.1);
    this.showers.push({
      remaining: count,
      perSecond: count / duration,
      carry: 0,
      colors: options.colors ?? ["#ff52d9", "#fff04d", "#3be8ff", "#ffffff"],
      size: options.size ?? 4.2,
      life: options.life ?? 2.4,
    });
    this.start();
  }

  public emitRing(x: number, y: number, options: EmitRingOptions): void {
    if (!this.ctx) return;
    const maxLife = options.life ?? 0.52;
    this.rings.push({
      x,
      y,
      radius: options.radius ?? 10,
      maxRadius: options.maxRadius ?? 80,
      life: maxLife,
      maxLife,
      lineWidth: options.lineWidth ?? 2,
      alpha: options.alpha ?? 0.65,
      color: options.color,
    });
    if (this.rings.length > MAX_RINGS) {
      this.rings.splice(0, this.rings.length - MAX_RINGS);
    }
    this.start();
  }

  public flash(color: string, life = 0.22, alpha = 0.16): void {
    if (!this.ctx) return;
    this.flashes.push({ color, life, maxLife: life, alpha });
    if (this.flashes.length > MAX_FLASHES) {
      this.flashes.splice(0, this.flashes.length - MAX_FLASHES);
    }
    this.start();
  }

  public clear(): void {
    if (this.raf && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(this.raf);
    }
    this.raf = 0;
    this.particles.length = 0;
    this.rings.length = 0;
    this.flashes.length = 0;
    this.showers.length = 0;
    if (this.ctx) {
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      this.ctx.clearRect(0, 0, this.width, this.height);
    }
  }

  public destroy(): void {
    this.clear();
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    if (typeof window !== "undefined") {
      window.removeEventListener("resize", this.onResizeBound);
    }
  }

  private applyQualityValues(quality: VfxQualityOptions): void {
    if (quality.particleScale !== undefined) {
      this.particleScale = Math.max(0, quality.particleScale);
    }
    if (quality.maxParticles !== undefined) {
      this.maxParticles = Math.max(0, Math.floor(quality.maxParticles));
    }
    if (quality.dprCap !== undefined) {
      this.dprCap = Math.max(0.5, quality.dprCap);
    }
  }

  private push(p: Particle): void {
    if (this.maxParticles <= 0) return;
    if (this.particles.length >= this.maxParticles) {
      // Recycle the oldest-ish slot instead of growing (O(1)).
      const idx = Math.floor(Math.random() * this.particles.length);
      this.particles[idx] = p;
      return;
    }
    this.particles.push(p);
  }

  private spawnShowers(dt: number): void {
    for (let s = this.showers.length - 1; s >= 0; s -= 1) {
      const job = this.showers[s]!;
      job.carry += job.perSecond * dt;
      let n = Math.min(job.remaining, Math.floor(job.carry));
      job.carry -= n;
      job.remaining -= n;
      while (n > 0) {
        n -= 1;
        const maxLife = job.life * (0.7 + Math.random() * 0.5);
        this.push({
          x: Math.random() * this.width,
          y: -12 - Math.random() * 30,
          vx: (Math.random() - 0.5) * 60,
          vy: 90 + Math.random() * 120,
          size: job.size * (0.7 + Math.random() * 0.8),
          life: maxLife,
          maxLife,
          gravity: 60,
          drag: 0.99,
          rotation: Math.random() * Math.PI * 2,
          spin: (Math.random() - 0.5) * 7,
          color: job.colors[Math.floor(Math.random() * job.colors.length)] ?? "#ffffff",
          kind: "foil",
          additive: false,
          flutter: 2 + Math.random() * 4,
        });
      }
      if (job.remaining <= 0) {
        this.showers[s] = this.showers[this.showers.length - 1]!;
        this.showers.pop();
      }
    }
  }

  private start(): void {
    if (this.raf || typeof requestAnimationFrame !== "function") return;
    this.lastNow = performance.now();
    const tick = (now: number) => {
      this.raf = 0;
      if (typeof document !== "undefined" && document.hidden) {
        this.clear();
        return;
      }
      const ctx = this.ctx;
      if (!ctx) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastNow) / 1000));
      this.lastNow = now;
      const dpr = this.dpr;

      this.spawnShowers(dt);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalCompositeOperation = "source-over";
      ctx.clearRect(0, 0, this.width, this.height);

      for (let i = this.flashes.length - 1; i >= 0; i -= 1) {
        const f = this.flashes[i]!;
        f.life -= dt;
        if (f.life <= 0) {
          this.flashes.splice(i, 1);
          continue;
        }
        ctx.globalAlpha = (f.life / f.maxLife) * f.alpha;
        ctx.fillStyle = f.color;
        ctx.fillRect(0, 0, this.width, this.height);
      }

      for (let i = this.rings.length - 1; i >= 0; i -= 1) {
        const r = this.rings[i]!;
        r.life -= dt;
        if (r.life <= 0) {
          this.rings.splice(i, 1);
          continue;
        }
        const progress = 1 - r.life / r.maxLife;
        const eased = 1 - (1 - progress) * (1 - progress);
        ctx.globalAlpha = r.alpha * (r.life / r.maxLife);
        ctx.strokeStyle = r.color;
        ctx.lineWidth = r.lineWidth * (1 - progress * 0.35);
        ctx.beginPath();
        ctx.arc(r.x, r.y, r.radius + (r.maxRadius - r.radius) * eased, 0, Math.PI * 2);
        ctx.stroke();
      }

      let additiveOn = false;
      const list = this.particles;
      let i = 0;
      while (i < list.length) {
        const p = list[i]!;
        p.life -= dt;
        if (p.life <= 0) {
          list[i] = list[list.length - 1]!;
          list.pop();
          continue;
        }
        p.vx *= p.drag;
        p.vy = p.vy * p.drag + p.gravity * dt;
        if (p.flutter) p.vx += Math.sin(p.life * p.flutter * 2.2) * 26 * dt * p.flutter;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rotation += p.spin * dt;
        i += 1;

        if (p.additive !== additiveOn) {
          additiveOn = p.additive;
          ctx.globalCompositeOperation = additiveOn ? "lighter" : "source-over";
        }

        const frac = Math.max(0, Math.min(1, p.life / p.maxLife));
        ctx.globalAlpha = Math.min(1, frac * 1.25);
        ctx.fillStyle = p.color;
        ctx.strokeStyle = p.color;
        const cos = Math.cos(p.rotation) * dpr;
        const sin = Math.sin(p.rotation) * dpr;
        ctx.setTransform(cos, sin, -sin, cos, p.x * dpr, p.y * dpr);

        if (p.kind === "streak") {
          ctx.lineWidth = Math.max(0.9, p.size * 0.65);
          ctx.beginPath();
          ctx.moveTo(-p.size * 2.6, 0);
          ctx.lineTo(p.size * 2.6, 0);
          ctx.stroke();
        } else if (p.kind === "spark") {
          const r = p.size * (0.55 + 0.45 * frac);
          ctx.beginPath();
          for (let arm = 0; arm < 4; arm += 1) {
            const outer = (arm * Math.PI) / 2;
            const inner = outer + Math.PI / 4;
            ctx.lineTo(Math.cos(outer) * r * 1.8, Math.sin(outer) * r * 1.8);
            ctx.lineTo(Math.cos(inner) * r * 0.4, Math.sin(inner) * r * 0.4);
          }
          ctx.closePath();
          ctx.fill();
        } else if (p.kind === "foil") {
          // Flat confetti flips edge-on as it tumbles.
          const face = p.flutter ? Math.abs(Math.cos(p.rotation * 1.7)) * 0.85 + 0.15 : 0.9;
          ctx.fillRect(-p.size, -p.size * 0.5 * face, p.size * 2, p.size * face);
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, p.size * 0.9, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      if (
        this.particles.length ||
        this.rings.length ||
        this.flashes.length ||
        this.showers.length
      ) {
        this.raf = requestAnimationFrame(tick);
      }
    };
    this.raf = requestAnimationFrame(tick);
  }
}
