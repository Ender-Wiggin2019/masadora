---
"@masadora/core": minor
"@masadora/engine": minor
"@masadora/react": minor
---

Opening choreography and player-controlled quality tiers.

- core: `effectRank`, `resolveRarityTell`, `planRevealOrder`, `summarizeOpeningEffects`.
- engine:
  - `QualityManager` defaults to `ultra` and never downgrades on its own. `FrameGovernor` only raises suggestions, which the player accepts, keeps, or mutes.
  - Added `LiveEffectBudget`, `recommendArtTier`, and `haptic()`.
  - Foil shader: detail levels, a reveal ignition sweep, and resolution scaling.
  - VFX: confetti shower, additive particles, and a faster draw loop.
  - Preloader: concurrency limit and `warmIdle`.
- react:
  - `MasadoraQualityProvider`, `QualityPicker`, `QualitySuggestionBanner`, and `useQualityState` / `useQualitySuggestion`.
  - `PackOpeningStage` adds rarity tells, spotlight, screen shake, tiered flips, god rays, NEW badges, a summary, keyboard reveal, and worst-to-best reveal-all.
  - `CardEffectSurface` adds offscreen pause, a compositor-only shadow, a CSS foil for the `low` tier, and full-art parallax.
