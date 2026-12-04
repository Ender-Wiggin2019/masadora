import { EFFECT_PRESETS, type EffectProfile, type ShaderPresetId } from "@masadora/core";
import { SpringTiltController, getFoilCanvasSize, renderFoilToCanvas } from "@masadora/engine";
import React, { useEffect, useLayoutEffect, useMemo, useRef } from "react";

const FOIL_SIZE = getFoilCanvasSize();

const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

export interface CardEffectSurfaceProps {
  /** EffectProfile or built-in shader preset name (`matte`, `satin`, `holo`, `cosmos`, `mythic`, `prism`, `rainbow`). */
  effect?: EffectProfile | ShaderPresetId;
  /** CSS aspect-ratio for the card surface (e.g. `"375 / 522"`, `"2048 / 2947"`). */
  aspectRatio?: string;
  /** CSS border-radius token override. */
  borderRadius?: string;
  /** Enable interactive 3D spring tilt on pointer hover & keyboard arrow keys. */
  tilt?: boolean;
  /** Subtle idle breathing wobble. */
  idleWobble?: boolean;
  /** Continuous animated WebGL shimmer (defaults to `effect.autoShimmer` when not `lite`). */
  autoShimmer?: boolean;
  /** Hero showcase orbit mode. */
  showcase?: boolean;
  /** Lightweight static mode for dense grids/thumbnails (0 WebGL/RAF overhead). */
  lite?: boolean;
  /** Flip 180deg around Y axis to show `back`. */
  flipped?: boolean;
  /** Reverse side content when flippable. */
  back?: React.ReactNode;
  /** Phase offset in radians so neighboring cards shimmer asynchronously. */
  phase?: number;
  maxTilt?: number;
  label?: string;
  className?: string;
  style?: React.CSSProperties;
  onActivate?: () => void;
  children: React.ReactNode;
}

function resolveProfile(input: EffectProfile | ShaderPresetId | undefined): EffectProfile {
  if (!input) return EFFECT_PRESETS.matte;
  if (typeof input === "string") return EFFECT_PRESETS[input] ?? EFFECT_PRESETS.matte;
  return input;
}

function baseRestOpacity(profile: EffectProfile): number {
  if (profile.isFullArt || profile.shader === "rainbow") return 0.68;
  switch (profile.shader) {
    case "mythic":
    case "prism":
      return 0.56;
    case "cosmos":
      return 0.52;
    case "holo":
      return 0.44;
    case "satin":
      return 0.32;
    default:
      return 0.22;
  }
}

export const CardEffectSurface = React.memo(function CardEffectSurface({
  effect,
  aspectRatio = "2048 / 2947",
  borderRadius,
  tilt = true,
  idleWobble = false,
  autoShimmer,
  showcase = false,
  lite = false,
  flipped = false,
  back,
  phase = 0,
  maxTilt = 16,
  label,
  className,
  style,
  onActivate,
  children,
}: CardEffectSurfaceProps): React.JSX.Element {
  const profile = useMemo(() => resolveProfile(effect), [effect]);
  const liveAutoShimmer = autoShimmer ?? (!lite && profile.autoShimmer);
  const useWebGLFoil = !lite || tilt || showcase || idleWobble || liveAutoShimmer;
  const restOp = baseRestOpacity(profile);

  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const controllerRef = useRef<SpringTiltController | null>(null);

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;

    const paint = (frame: { px: number; py: number; opacity: number; time: number }) => {
      if (!useWebGLFoil) return;
      renderFoilToCanvas(canvasRef.current, {
        px: frame.px,
        py: frame.py,
        intensity: frame.opacity,
        shader: profile.shader,
        isFull: profile.isFullArt,
        time: frame.time,
      });
    };

    const controller = new SpringTiltController({
      enabled: tilt || idleWobble || liveAutoShimmer || showcase,
      maxTilt,
      idleWobble,
      autoShimmer: liveAutoShimmer,
      showcase,
      baseOpacity: restOp,
      phase,
      onFrame: useWebGLFoil ? paint : null,
    });
    controllerRef.current = controller;
    const detach = controller.attach(el);

    if (useWebGLFoil) {
      paint({ px: 0.34, py: 0.3, opacity: restOp, time: phase });
    }

    return () => {
      detach();
      controllerRef.current = null;
    };
  }, [
    idleWobble,
    liveAutoShimmer,
    maxTilt,
    phase,
    profile.isFullArt,
    profile.shader,
    restOp,
    showcase,
    tilt,
    useWebGLFoil,
  ]);

  const mergedStyle = useMemo<React.CSSProperties>(
    () => ({
      aspectRatio,
      ...(borderRadius ? { ["--msd-radius" as string]: borderRadius } : {}),
      ["--msd-accent" as string]: profile.accent,
      ["--msd-glow" as string]: profile.glow,
      ...style,
    }),
    [aspectRatio, borderRadius, profile.accent, profile.glow, style],
  );

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!onActivate) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onActivate();
    }
  };

  return (
    <div
      ref={rootRef}
      className={`msd-card-surface${className ? ` ${className}` : ""}`}
      style={mergedStyle}
      data-shader={profile.shader}
      data-full={profile.isFullArt ? "true" : "false"}
      data-tilt={tilt ? "true" : "false"}
      data-shimmer={liveAutoShimmer ? "true" : "false"}
      data-flipped={back && flipped ? "true" : "false"}
      role={onActivate ? "button" : "group"}
      aria-label={label}
      tabIndex={onActivate || tilt ? 0 : undefined}
      onClick={onActivate}
      onKeyDown={handleKeyDown}
    >
      <div className="msd-card-rotator">
        <div className="msd-card-face msd-card-front" aria-hidden={Boolean(back && flipped)}>
          <div className="msd-card-content">{children}</div>
          {useWebGLFoil ? (
            <canvas
              ref={canvasRef}
              width={FOIL_SIZE.width}
              height={FOIL_SIZE.height}
              className="msd-foil-canvas"
            />
          ) : null}
          <div className="msd-auto-sheen" aria-hidden="true" />
          <div className="msd-static-rim" aria-hidden="true" />
        </div>
        {back ? (
          <div className="msd-card-face msd-card-back" aria-hidden={!flipped}>
            {back}
          </div>
        ) : null}
      </div>
    </div>
  );
});

/**
 * Scales fixed-pixel host card components (e.g. Ark Nova 375x522 or SETI 150px cards)
 * seamlessly into any responsive Masadora slot using ResizeObserver.
 */
export interface AutoFitCardFrameProps {
  baseWidth: number;
  baseHeight: number;
  /** Optional host CSS variable to update instead of outer transform scaling (e.g. `"--arkNovaZooCardScale"` or `"--card-scale"`). */
  scaleCssVar?: string;
  className?: string;
  children: React.ReactNode;
}

export function AutoFitCardFrame({
  baseWidth,
  baseHeight,
  scaleCssVar,
  className,
  children,
}: AutoFitCardFrameProps): React.JSX.Element {
  const frameRef = useRef<HTMLDivElement>(null);

  useIsomorphicLayoutEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const apply = (width: number) => {
      if (width <= 0) return;
      const scale = width / baseWidth;
      if (scaleCssVar) {
        el.style.setProperty(scaleCssVar, String(scale));
      } else {
        el.style.setProperty("--msd-fit-scale", String(scale));
      }
    };
    apply(el.clientWidth);
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) apply(entry.contentRect.width);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [baseWidth, scaleCssVar]);

  return (
    <div
      ref={frameRef}
      className={`msd-autofit-frame${className ? ` ${className}` : ""}`}
      style={{ aspectRatio: `${baseWidth} / ${baseHeight}` }}
    >
      {scaleCssVar ? (
        children
      ) : (
        <div
          className="msd-autofit-inner"
          style={{ width: `${baseWidth}px`, height: `${baseHeight}px` }}
        >
          {children}
        </div>
      )}
    </div>
  );
}

/**
 * Full-bleed Full-Art framing layer for host cards.
 * When `enabled` is true (default) and `artUrl` is present, renders edge-to-edge vertical
 * artwork + configurable legibility scrim behind the host card's UI overlay (`children`) and
 * exposes `data-masadora-full-art="true"` for lightweight host CSS overrides.
 * When `enabled` is false (or `artUrl` is empty), renders `children` untouched.
 */
export type FullArtScrimPreset = "dual" | "bottom" | "dark" | "light" | "none";

export interface FullArtCardFrameProps {
  /** Enable full-bleed full-art mode (defaults to `true`). */
  enabled?: boolean;
  /** Full-bleed vertical artwork URL. */
  artUrl?: string | null;
  /** Accessible description for the artwork image. */
  alt?: string;
  /** CSS `object-position` to keep focal subjects clear of UI overlays (default: `"50% 24%"`). */
  objectPosition?: string;
  /** Legibility scrim preset protecting overlaid card titles/rules (default: `"dual"`). */
  scrim?: FullArtScrimPreset;
  /** Optional finish identifier mirrored to `data-masadora-finish`. */
  finish?: string;
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}

export function FullArtCardFrame({
  enabled = true,
  artUrl,
  alt = "",
  objectPosition = "50% 24%",
  scrim = "dual",
  finish,
  className,
  style,
  children,
}: FullArtCardFrameProps): React.JSX.Element {
  if (!enabled || !artUrl) {
    return <>{children}</>;
  }

  return (
    <div
      className={`msd-fullart-frame${className ? ` ${className}` : ""}`}
      data-masadora-full-art="true"
      data-msd-scrim={scrim}
      data-masadora-finish={finish}
      style={style}
    >
      <img
        src={artUrl}
        alt={alt}
        className="msd-fullart-bg"
        style={{ objectPosition }}
        draggable={false}
        decoding="async"
      />
      {scrim !== "none" ? <div className="msd-fullart-scrim" aria-hidden="true" /> : null}
      <div className="msd-fullart-foreground">{children}</div>
    </div>
  );
}

/**
 * Zero-spoiler recessed placeholder for uncollected cards in binder or pool previews.
 */
export interface UnknownCardSlotProps {
  badge?: string;
  title?: string;
  subtitle?: string;
  aspectRatio?: string;
  className?: string;
}

export function UnknownCardSlot({
  badge = "???",
  title = "未发现",
  subtitle = "开启卡包解锁",
  aspectRatio = "2048 / 2947",
  className,
}: UnknownCardSlotProps): React.JSX.Element {
  return (
    <div
      className={`msd-unknown-slot${className ? ` ${className}` : ""}`}
      style={{ aspectRatio }}
      aria-label={`${badge} ${title}`}
    >
      <div className="msd-unknown-inner">
        <span className="msd-unknown-badge">{badge}</span>
        <div className="msd-unknown-sigil" aria-hidden="true">
          ✦
        </div>
        <strong style={{ fontSize: 13, letterSpacing: "0.08em" }}>{title}</strong>
        <span style={{ fontSize: 11, opacity: 0.72 }}>{subtitle}</span>
      </div>
    </div>
  );
}

export type FullArtFrameConfig = Omit<FullArtCardFrameProps, "children">;

export interface WithCardEffectsOptions<TProps> {
  aspectRatio?: string;
  borderRadius?: string;
  baseWidth?: number;
  baseHeight?: number;
  scaleCssVar?: string;
  resolveEffect?: (props: TProps) => EffectProfile | ShaderPresetId | undefined;
  resolveFullArt?: (props: TProps) => FullArtFrameConfig | null | undefined;
  resolveBack?: (props: TProps) => React.ReactNode;
}

export interface InjectedCardEffectProps {
  masadoraEffect?: EffectProfile | ShaderPresetId;
  masadoraFullArt?: FullArtFrameConfig | null;
  masadoraTilt?: boolean;
  masadoraLite?: boolean;
  masadoraFlipped?: boolean;
  masadoraAutoShimmer?: boolean;
  masadoraPhase?: number;
  masadoraClassName?: string;
  onMasadoraActivate?: () => void;
}

/**
 * Higher-Order Component that wraps any existing game card component with
 * Masadora's 3D spring tilt, shared WebGL holographic foil shader, optional Full-Art frame,
 * and auto-fit scaling.
 */
export function withCardEffects<TProps extends object>(
  WrappedCard: React.ComponentType<TProps>,
  options: WithCardEffectsOptions<TProps> = {},
): React.FC<TProps & InjectedCardEffectProps> {
  const displayName = WrappedCard.displayName || WrappedCard.name || "Card";

  const Enhanced: React.FC<TProps & InjectedCardEffectProps> = (allProps) => {
    const {
      masadoraEffect,
      masadoraFullArt,
      masadoraTilt = true,
      masadoraLite = false,
      masadoraFlipped = false,
      masadoraAutoShimmer,
      masadoraPhase = 0,
      masadoraClassName,
      onMasadoraActivate,
      ...rest
    } = allProps;
    const innerProps = rest as TProps;
    const effect = masadoraEffect ?? options.resolveEffect?.(innerProps);
    const fullArt =
      masadoraFullArt !== undefined ? masadoraFullArt : options.resolveFullArt?.(innerProps);
    const back = options.resolveBack?.(innerProps);
    const aspectRatio =
      options.aspectRatio ??
      (options.baseWidth && options.baseHeight
        ? `${options.baseWidth} / ${options.baseHeight}`
        : undefined);

    const rawCardNode = <WrappedCard {...innerProps} />;
    const cardNode = fullArt ? (
      <FullArtCardFrame {...fullArt}>{rawCardNode}</FullArtCardFrame>
    ) : (
      rawCardNode
    );
    const content =
      options.baseWidth && options.baseHeight ? (
        <AutoFitCardFrame
          baseWidth={options.baseWidth}
          baseHeight={options.baseHeight}
          scaleCssVar={options.scaleCssVar}
        >
          {cardNode}
        </AutoFitCardFrame>
      ) : (
        cardNode
      );

    return (
      <CardEffectSurface
        effect={effect}
        aspectRatio={aspectRatio}
        borderRadius={options.borderRadius}
        tilt={masadoraTilt}
        lite={masadoraLite}
        flipped={masadoraFlipped}
        autoShimmer={masadoraAutoShimmer}
        phase={masadoraPhase}
        className={masadoraClassName}
        back={back}
        onActivate={onMasadoraActivate}
      >
        {content}
      </CardEffectSurface>
    );
  };

  Enhanced.displayName = `withCardEffects(${displayName})`;
  return Enhanced;
}
