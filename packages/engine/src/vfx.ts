/**
 * High-FPS Canvas 2D visual effects engine for pack tearing, rarity shockwaves,
 * and ambient floating motes. Sleeps at 0 RAF whenever inactive.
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
}

export interface EmitRingOptions {
  color: string;
  radius?: number;
  maxRadius?: number;
  life?: number;
  lineWidth?: number;
  alpha?: number;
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

const MAX_PARTICLES = 240;
const MAX_RINGS = 12;
const MAX_FLASHES = 3;

export class BurstVfxEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null;
  private particles: Particle[] = [];
  private rings: Ring[] = [];
  private flashes: Flash[] = [];
  private width = 1;
  private height = 1;
  private dpr = 1;
  private raf = 0;
  private lastNow = 0;
  private resizeObserver: ResizeObserver | null = null;
  private onResizeBound: () => void;

  public constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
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

  public resize(): void {
    const parent = this.canvas.parentElement ?? this.canvas;
    const rect = parent.getBoundingClientRect();
    const width = Math.max(1, rect.width || this.canvas.clientWidth || 1);
    const height = Math.max(1, rect.height || this.canvas.clientHeight || 1);
    const dpr = Math.min(typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1, 1.5);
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
    } = options;

    const kinds: readonly ParticleKind[] = ["dot", "spark", "streak", "foil"];
    for (let i = 0; i < count; i += 1) {
      const dir = angle + (Math.random() - 0.5) * spread;
      const vel = speed * (0.42 + Math.random() * 0.76);
      const maxLife = life * (0.68 + Math.random() * 0.56);
      const color = colors[Math.floor(Math.random() * colors.length)] ?? "#ffffff";
      this.particles.push({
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
        color,
        kind: kind === "mixed" ? kinds[Math.floor(Math.random() * kinds.length)]! : kind,
      });
    }
    if (this.particles.length > MAX_PARTICLES) {
      this.particles.splice(0, this.particles.length - MAX_PARTICLES);
    }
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
    this.ctx?.clearRect(0, 0, this.width, this.height);
  }

  public destroy(): void {
    this.clear();
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    if (typeof window !== "undefined") {
      window.removeEventListener("resize", this.onResizeBound);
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
        ctx.globalAlpha = r.alpha * (r.life / r.maxLife);
        ctx.strokeStyle = r.color;
        ctx.lineWidth = r.lineWidth * (1 - progress * 0.35);
        ctx.beginPath();
        ctx.arc(r.x, r.y, r.radius + (r.maxRadius - r.radius) * progress, 0, Math.PI * 2);
        ctx.stroke();
      }

      for (let i = this.particles.length - 1; i >= 0; i -= 1) {
        const p = this.particles[i]!;
        p.life -= dt;
        if (p.life <= 0) {
          this.particles.splice(i, 1);
          continue;
        }
        p.vx *= p.drag;
        p.vy = p.vy * p.drag + p.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rotation += p.spin * dt;
        const frac = Math.max(0, Math.min(1, p.life / p.maxLife));
        ctx.save();
        ctx.globalAlpha = Math.min(1, frac * 1.25);
        ctx.fillStyle = p.color;
        ctx.strokeStyle = p.color;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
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
          ctx.fillRect(-p.size, -p.size * 0.45, p.size * 2, p.size * 0.9);
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, p.size * 0.9, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      ctx.globalAlpha = 1;
      if (this.particles.length || this.rings.length || this.flashes.length) {
        this.raf = requestAnimationFrame(tick);
      }
    };
    this.raf = requestAnimationFrame(tick);
  }
}
