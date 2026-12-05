import { prefersReducedMotion } from "./spring-tilt.js";

/**
 * Tiny vibration helper for tactile pack-opening beats on phones that support
 * the Vibration API (Android Chrome / Firefox; iOS Safari ignores it).
 * No-ops under `prefers-reduced-motion` or when disabled globally.
 */

export type HapticKind = "tap" | "tear" | "burst" | "rare" | "legendary" | "jackpot";

const PATTERNS: Readonly<Record<HapticKind, number | readonly number[]>> = Object.freeze({
  tap: 8,
  tear: 14,
  burst: [18, 30, 26],
  rare: [14, 40, 22],
  legendary: [26, 50, 40, 50, 70],
  jackpot: [30, 40, 30, 40, 30, 60, 120],
});

let enabled = true;

export function setHapticsEnabled(next: boolean): void {
  enabled = Boolean(next);
}

export function isHapticsEnabled(): boolean {
  return enabled;
}

export function haptic(kind: HapticKind): boolean {
  if (!enabled || typeof navigator === "undefined" || prefersReducedMotion()) return false;
  const nav = navigator as unknown as { vibrate?: (pattern: number | number[]) => boolean };
  if (typeof nav.vibrate !== "function") return false;
  try {
    const pattern = PATTERNS[kind];
    return nav.vibrate(typeof pattern === "number" ? pattern : Array.from(pattern));
  } catch {
    return false;
  }
}
