import { SpringTiltController, defaultPreloader } from "@masadora/engine";
import type React from "react";
import { useEffect, useRef } from "react";
import { useQualityProfile } from "./quality.js";

export interface PackShowcase3DProps {
  /** Transparent booster pack PNG/WebP URL (also drives metallic silhouette mask). */
  coverUrl?: string;
  /** Optional custom pack visual instead of `coverUrl`. */
  renderPack?: () => React.ReactNode;
  alt?: string;
  accentColor?: string;
  interactive?: boolean;
  idleWobble?: boolean;
  width?: number | string;
  className?: string;
  onClick?: () => void;
  disabled?: boolean;
  ariaLabel?: string;
}

export function PackShowcase3D({
  coverUrl,
  renderPack,
  alt = "Booster Pack",
  accentColor = "#f4c868",
  interactive = true,
  idleWobble = true,
  width = 220,
  className,
  onClick,
  disabled = false,
  ariaLabel,
}: PackShowcase3DProps): React.JSX.Element {
  const stageRef = useRef<HTMLDivElement>(null);
  const quality = useQualityProfile();

  useEffect(() => {
    if (coverUrl) void defaultPreloader.warmShared(coverUrl, "high");
  }, [coverUrl]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const controller = new SpringTiltController({
      enabled: interactive && !disabled,
      maxTilt: 15,
      idleWobble: interactive && idleWobble && !disabled,
      baseOpacity: 0.42,
    });
    return controller.attach(el);
  }, [disabled, idleWobble, interactive]);

  const content = (
    <div
      ref={stageRef}
      className={`msd-pack-stage${className ? ` ${className}` : ""}`}
      data-tearable="false"
      data-msd-quality={quality.tier}
      style={{
        width,
        ["--msd-pack-accent" as string]: accentColor,
        ...(coverUrl ? { ["--msd-pack-mask" as string]: `url("${coverUrl}")` } : {}),
      }}
    >
      <div className="msd-pack-aura" aria-hidden="true" />
      <div className="msd-pack-3d">
        <div className="msd-pack-sleeve">
          <div className="msd-pack-body">
            {renderPack ? (
              renderPack()
            ) : coverUrl ? (
              <img
                className="msd-pack-img"
                src={coverUrl}
                alt={alt}
                draggable={false}
                decoding="async"
              />
            ) : null}
            <span className="msd-pack-foil" aria-hidden="true" />
          </div>
        </div>
      </div>
    </div>
  );

  if (onClick) {
    return (
      <button
        type="button"
        disabled={disabled}
        aria-label={ariaLabel ?? alt}
        onClick={onClick}
        style={{
          border: 0,
          background: "transparent",
          padding: 0,
          cursor: disabled ? "not-allowed" : "pointer",
        }}
      >
        {content}
      </button>
    );
  }
  return content;
}
