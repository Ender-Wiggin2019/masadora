import {
  QUALITY_PROFILES,
  QUALITY_TIERS,
  QUALITY_TIER_LABELS,
  type QualityManager,
  type QualityProfile,
  type QualityState,
  type QualitySuggestion,
  type QualityTier,
  defaultQualityManager,
  getServerQualityState,
} from "@masadora/engine";
import type React from "react";
import { createContext, useCallback, useContext, useEffect, useSyncExternalStore } from "react";

const QualityManagerContext = createContext<QualityManager>(defaultQualityManager);

export interface MasadoraQualityProviderProps {
  /** Custom manager (defaults to the shared `defaultQualityManager`). */
  manager?: QualityManager;
  /**
   * Force a tier from the host's own settings, or `"auto"` for the default
   * policy (top tier + "lower quality?" suggestions). Omit to leave the
   * player's remembered choice untouched.
   */
  tier?: QualityTier | "auto";
  children: React.ReactNode;
}

export function MasadoraQualityProvider({
  manager = defaultQualityManager,
  tier,
  children,
}: MasadoraQualityProviderProps): React.JSX.Element {
  useEffect(() => {
    if (tier === undefined) return;
    const current = manager.isAuto() ? "auto" : manager.getTier();
    if (current !== tier) manager.setTier(tier);
  }, [manager, tier]);

  return (
    <QualityManagerContext.Provider value={manager}>{children}</QualityManagerContext.Provider>
  );
}

export function useQualityManager(): QualityManager {
  return useContext(QualityManagerContext);
}

/** Full quality state (tier, mode, pending suggestion). SSR renders the top tier. */
export function useQualityState(): QualityState {
  const manager = useContext(QualityManagerContext);
  return useSyncExternalStore(
    (onChange) => manager.subscribe(() => onChange()),
    () => manager.getState(),
    getServerQualityState,
  );
}

/** Current effect profile. Pass `override` to pin a single surface. */
export function useQualityProfile(override?: QualityTier): QualityProfile {
  const state = useQualityState();
  return override ? QUALITY_PROFILES[override] : state.profile;
}

/**
 * Watches frame pacing while `active` (e.g. during a pack opening). It never
 * changes quality on its own: sustained jank only produces a suggestion that
 * `<QualitySuggestionBanner>` (or your own UI via `useQualitySuggestion`) asks
 * the player about.
 */
export function useQualityGovernor(active = true): void {
  const manager = useContext(QualityManagerContext);
  useEffect(() => {
    if (!active) return;
    return manager.monitor();
  }, [active, manager]);
}

export interface QualitySuggestionControls {
  readonly suggestion: QualitySuggestion | null;
  accept(): void;
  /** "Keep current" for this session. */
  dismiss(): void;
  /** "Don't ask again" (persisted). */
  mute(): void;
}

export function useQualitySuggestion(): QualitySuggestionControls {
  const manager = useContext(QualityManagerContext);
  const { suggestion } = useQualityState();
  const accept = useCallback(() => manager.acceptSuggestion(), [manager]);
  const dismiss = useCallback(() => manager.dismissSuggestion(), [manager]);
  const mute = useCallback(() => manager.muteSuggestions(true), [manager]);
  return { suggestion, accept, dismiss, mute };
}

export interface QualitySuggestionBannerProps {
  className?: string;
  tierLabels?: Partial<Record<QualityTier, string>>;
  labels?: {
    /** Receives the suggestion; return the sentence shown to the player. */
    message?: (s: QualitySuggestion, toLabel: string) => string;
    accept?: (toLabel: string) => string;
    keep?: string;
    mute?: string;
  };
  onResolve?: (choice: "accept" | "keep" | "mute") => void;
}

function defaultMessage(s: QualitySuggestion, toLabel: string): string {
  if (s.reason === "context-lost") {
    return `图形渲染刚刚被系统重置，切换到「${toLabel}」画质可以更稳定。`;
  }
  const fps = s.fps !== null ? `（约 ${s.fps} FPS）` : "";
  return `检测到动画有些卡顿${fps}，切换到「${toLabel}」画质会更流畅。`;
}

/**
 * Inline "lower quality?" prompt. Renders nothing until the frame governor has
 * raised a suggestion. PackOpeningStage shows it after the last card is
 * revealed; hosts can also place it on any page.
 */
export function QualitySuggestionBanner({
  className,
  tierLabels,
  labels = {},
  onResolve,
}: QualitySuggestionBannerProps): React.JSX.Element | null {
  const { suggestion, accept, dismiss, mute } = useQualitySuggestion();
  if (!suggestion) return null;
  const toLabel = tierLabels?.[suggestion.to] ?? QUALITY_TIER_LABELS[suggestion.to];
  return (
    <div className={`msd-quality-banner${className ? ` ${className}` : ""}`} role="status">
      <span className="msd-quality-banner-text">
        {(labels.message ?? defaultMessage)(suggestion, toLabel)}
      </span>
      <span className="msd-quality-banner-actions">
        <button
          type="button"
          className="msd-quality-btn"
          data-primary="true"
          onClick={() => {
            accept();
            onResolve?.("accept");
          }}
        >
          {labels.accept ? labels.accept(toLabel) : "降低画质"}
        </button>
        <button
          type="button"
          className="msd-quality-btn"
          onClick={() => {
            dismiss();
            onResolve?.("keep");
          }}
        >
          {labels.keep ?? "保持当前"}
        </button>
        <button
          type="button"
          className="msd-quality-btn"
          data-subtle="true"
          onClick={() => {
            mute();
            onResolve?.("mute");
          }}
        >
          {labels.mute ?? "不再提示"}
        </button>
      </span>
    </div>
  );
}

export interface QualityPickerProps {
  className?: string;
  /** Tiers offered, highest first (default all four). */
  tiers?: readonly QualityTier[];
  tierLabels?: Partial<Record<QualityTier, string>>;
  label?: string;
  /** Label for the "back to default" option; set `null` to hide it. */
  defaultLabel?: string | null;
}

/**
 * Settings control for effect quality. Choosing a tier is remembered on this
 * device and silences suggestions; "默认" returns to the top tier with
 * suggestions enabled.
 */
export function QualityPicker({
  className,
  tiers = [...QUALITY_TIERS].reverse(),
  tierLabels,
  label = "画质",
  defaultLabel = "默认",
}: QualityPickerProps): React.JSX.Element {
  const manager = useContext(QualityManagerContext);
  const state = useQualityState();
  const options: Array<{ value: QualityTier | "auto"; text: string }> = [
    ...(defaultLabel !== null ? [{ value: "auto" as const, text: defaultLabel }] : []),
    ...tiers.map((tier) => ({
      value: tier,
      text: tierLabels?.[tier] ?? QUALITY_TIER_LABELS[tier],
    })),
  ];
  const selected: QualityTier | "auto" =
    state.mode === "default" && defaultLabel !== null ? "auto" : state.tier;
  return (
    <div
      className={`msd-quality-picker${className ? ` ${className}` : ""}`}
      role="radiogroup"
      aria-label={label}
    >
      <span className="msd-quality-picker-label">{label}</span>
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          role="radio"
          aria-checked={selected === opt.value}
          className="msd-quality-option"
          data-active={selected === opt.value ? "true" : "false"}
          onClick={() => manager.setTier(opt.value)}
        >
          {opt.text}
        </button>
      ))}
    </div>
  );
}
