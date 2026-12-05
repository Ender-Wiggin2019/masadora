<div align="center">
  <img src="./docs/assets/logo-mark.png" alt="Masadora Logo" width="124" height="124" />
  <h1>Masadora（玛莎多拉）</h1>
  <p>
    <strong>AI-Native Collectible Card-Pack &amp; Holographic Full-Art Infrastructure + SDK</strong>
  </p>
  <p>
    Bring tearable 3D foil booster packs, shared-context WebGL holographic shaders, edge-to-edge <strong>Full-Art</strong> frames, decode-gated preloading, hardcover collector binders, pluggable browser/server storage, and end-to-end AI Agent Skills to <strong>any</strong> card-based game.
  </p>
  <p>
    <a href="https://github.com/Ender-Wiggin2019/masadora/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/Ender-Wiggin2019/masadora/ci.yml?branch=main&label=CI&style=flat-square" alt="CI Status" /></a>
    <a href="https://github.com/Ender-Wiggin2019/masadora"><img src="https://img.shields.io/badge/release-v0.1.0%20(GitHub)-10b981?style=flat-square" alt="Release v0.1.0" /></a>
    <img src="https://img.shields.io/badge/TypeScript-5.x-3178c6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
    <img src="https://img.shields.io/badge/Renderer-WebGL%20GLSL-f59e0b?style=flat-square" alt="WebGL GLSL" />
    <img src="https://img.shields.io/badge/Full--Art-Default%20ON-ec4899?style=flat-square" alt="Full-Art Default ON" />
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-22c55e?style=flat-square" alt="MIT License" /></a>
  </p>
  <p>
    <strong>English</strong> · <a href="./README.zh-CN.md">简体中文</a> · <a href="./skills/masadora-architect/SKILL.md">Architect Skill</a> · <a href="./skills/masadora-art-studio/SKILL.md">Art Studio Skill</a>
  </p>
</div>

---

## Live Previews (Pilot #1 — Ark Nova Pure-Browser Integration)

Real screenshots rendered with Masadora's WebGL foil shaders, tearable pack stage, Full-Art framing, and IndexedDB storage inside an existing Next.js card database:

<table>
  <tr>
    <td width="50%" align="center">
      <img src="./docs/assets/preview-shop.webp" alt="3D Foil Pack Shop & Live Odds" />
      <br /><sub><b>3D Foil Pack Counter &amp; Live Odds</b> — Dynamic spring tilt, free packs, daily supply &amp; JSON backup</sub>
    </td>
    <td width="50%" align="center">
      <img src="./docs/assets/preview-opening.webp" alt="Tearable Pack Opening Stage" />
      <br /><sub><b>Ceremonial Tearable Pack Stage</b> — Swipe-to-tear crimp seam, decode-gated preloading &amp; Web Audio SFX</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="./docs/assets/preview-fullart-reveal.webp" alt="Hyper-Prismatic Full-Art Rainbow Reveal" />
      <br /><sub><b>Hyper-Prismatic Full-Art Reveal (Default ON)</b> — Edge-to-edge bleed art, legibility scrim &amp; rainbow WebGL foil</sub>
    </td>
    <td width="50%" align="center">
      <img src="./docs/assets/preview-binder.webp" alt="Hardcover Collector Binder" />
      <br /><sub><b>Hardcover Collector Binder</b> — Spoiler-free unowned pockets, equipped badges &amp; lite-mode 0-RAF thumbnails</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="./docs/assets/preview-inspector.webp" alt="3D Collector Card Inspector Modal" />
      <br /><sub><b>3D Card Inspector &amp; Finish Switcher</b> — Live WebGL specular hover, flip-to-back &amp; site-wide Equip</sub>
    </td>
    <td width="50%" align="center">
      <img src="./docs/assets/preview-mobile.webp" alt="Mobile Responsive Pack Shop" width="235" />
      <br /><sub><b>Mobile-First Touch Experience</b> — 390px zero-overflow layout with swipe-to-tear gesture support</sub>
    </td>
  </tr>
</table>

---

## One-Sentence AI Workflow

Masadora ships two official Agent Skills (`skills/masadora-architect` and `skills/masadora-art-studio`) so an AI coding agent can turn **any** card dataset or card game into a cohesive collectible pack experience from a single prompt:

```bash
# Install Masadora Agent Skills into your project (or --target global)
npx masadora skills install --target project
```

Then tell your AI agent:

> *"Build a pure-browser collectible card-pack & full-art alt-art system for this card game using Masadora."*

The skills guide your agent end-to-end:
1. **`masadora-architect`** inspects your existing card data & card UI, proposes creative direction (theme, curated Series 1 pack, finish hierarchy with **Full-Art ON by default**, progression loop, flavor lore), wires `<MasadoraProvider>`, `<FullArtCardFrame>`, `<CardEffectSurface>`, `<PackOpeningStage>`, and `<CollectorBinder>`, and runs desktop + mobile browser verification.
2. **`masadora-art-studio`** plans 1-line art briefs with UI safe zones, runs a pilot legibility check on your real card component, defaults to your installed **`imagegen` skill** (and stops to ask if unavailable), and exports/verifies Retina WebP derivatives via `masadora art export` & `masadora art verify`.

---

## First-Class Full-Art Support (Default ON)

Full-Art is built into every layer of Masadora and **enabled by default** (`fullArt: true`):

- **`@masadora/core`**: `createStandardFinishes()` includes the `full-art` Hyper-Prismatic Rainbow tier out of the box (pass `{ fullArt: false }` to opt out), and `isFullArtFinish()` unifies finish detection.
- **`@masadora/react`**: Wrap your existing card component with `<FullArtCardFrame>` + `<CardEffectSurface>` (or `withCardEffects()` HOC) to render edge-to-edge full-bleed artwork, automatic contrast legibility scrims (`dual` / `bottom` / `dark` / `light`), rainbow chromatic rim, and shared WebGL foil — without rewriting your game's rules or card typography:

```tsx
import "@masadora/react/styles.css";
import { isFullArtFinish, resolveDefaultEffect } from "@masadora/core";
import { AutoFitCardFrame, CardEffectSurface, FullArtCardFrame } from "@masadora/react";

export function CollectibleGameCard({ card, artUrl, finish, lite }: Props) {
  const fullArt = isFullArtFinish(finish);
  return (
    <CardEffectSurface effect={resolveDefaultEffect(finish)} aspectRatio="375 / 522" lite={lite}>
      <AutoFitCardFrame baseWidth={375} baseHeight={522} scaleCssVar="--card-scale">
        <FullArtCardFrame enabled={fullArt} artUrl={artUrl} finish={finish} scrim="dual">
          <YourExistingGameCard card={card} />
        </FullArtCardFrame>
      </AutoFitCardFrame>
    </CardEffectSurface>
  );
}
```

- **`masadora-art-studio` Skill**: `fullArt` defaults to **ON** — generating vertical full-bleed illustrations with upper-middle focal silhouettes (`18%–62%`) and calm bottom rules safe zones so the same high-res artwork works cleanly across both Full-Art and window editions.

---

## Architecture & Performance Highlights

- **Single Shared WebGL GLSL Context**: One offscreen WebGL context paints 7 craftsmanship presets (`matte`, `satin`, `holo`, `cosmos`, `mythic`, `prism`, `rainbow`) across unlimited cards, with `webglcontextlost`/`restored` recovery and Canvas 2D fallback.
- **0-RAF Idle Physics**: `SpringTiltController` sleeps at zero CPU/GPU cost when at rest, pauses offscreen cards (IntersectionObserver), respects `document.hidden` & `prefers-reduced-motion`, and pairs with `lite={true}` in dense binder grids.
- **Player-Controlled Quality Tiers**: Every device starts at the top tier (`ultra`). Masadora never lowers quality on its own. During an opening, a frame-rate governor watches pacing. If the device really can't keep up, it asks the player after the last reveal: lower quality, keep current, or don't ask again. `<QualityPicker>` exposes the same tiers (`ultra` / `high` / `medium` / `low`) as a setting. A shared live-shimmer budget, compositor-only shadows, and a CSS foil renderer for `low` / no-WebGL keep each tier cheap.
- **Decode-Gated Preloading**: `AssetPreloader` warms covers/thumbnails (`fetchPriority`), blocks reveal flips on `Image.decode()` behind pack-charge tension (zero flash), caches via strong-ref LRU, and reuses in-flight promises.
- **4 Pluggable Adoption Modes**:
  1. **Effects SDK only**: `@masadora/engine` + `@masadora/react`
  2. **Pure-Browser Client**: Add `@masadora/storage` (`createLocalSlot` — IndexedDB + Web Locks + BroadcastChannel cross-tab sync + daily supply + JSON backup/restore)
  3. **Embedded + Existing Backend**: Bridge via `createHttpSlot` / `createCustomSlot`, or mount `@masadora/server`
  4. **Standalone Fullstack**: Pair `@masadora/server` + `@masadora/server-adapters` (`node:sqlite` or Cloudflare Workers D1) + `ModeSwitchManager`

---

## Packages

| Package | Description |
| --- | --- |
| [`@masadora/core`](./packages/core) | Zero-dependency domain types, draw policies (`weighted-with-replacement`, `pool-without-replacement`, `guaranteed`, `pity`), `createStandardFinishes`, `isFullArtFinish`, odds summary & Monte Carlo simulator |
| [`@masadora/engine`](./packages/engine) | Framework-agnostic shared WebGL GLSL foil shader, 0-RAF spring tilt, Canvas 2D burst VFX, procedural Web Audio SFX, and multi-tier `AssetPreloader` |
| [`@masadora/react`](./packages/react) | SSR-safe React 18 & 19 HOC & UI (`CardEffectSurface`, `FullArtCardFrame`, `withCardEffects`, `AutoFitCardFrame`, `PackShowcase3D`, `TearablePack`, `PackOpeningStage`, `CollectorBinder`, `MasadoraProvider`) |
| [`@masadora/storage`](./packages/storage) | Pluggable storage slots (`IndexedDBSlot`, `MemorySlot`, `HttpApiSlot`, `CustomSlot`, `ModeSwitchManager`) |
| [`@masadora/server`](./packages/server) | Runtime-agnostic `GachaService` + Web Standard Fetch handler (Node, Cloudflare Workers, Next.js, NestJS) |
| [`@masadora/server-adapters`](./packages/server-adapters) | Node 22 built-in `node:sqlite`, Cloudflare D1 batch adapter, and portable SQLite/PostgreSQL schemas |
| [`masadora`](./packages/cli) | CLI for `init`, `art export`, `art verify`, `odds sim`, and `skills install` |

---

## Quick Start

### From npm (once `0.1.0` is published)

```bash
# Pure-browser card-pack & full-art alt-art integration
pnpm add @masadora/core @masadora/engine @masadora/react @masadora/storage

# Or scaffold a new starter project
npx masadora init my-card-packs --template standalone-browser
```

### From Source / Local Tarballs (Works Immediately)

```bash
git clone https://github.com/Ender-Wiggin2019/masadora.git
cd masadora && pnpm install && pnpm build

# Install official Agent Skills into any target game project
node packages/cli/dist/bin.js skills install --target project

# Export & verify WebP artwork derivatives (including transparent pack alpha check)
node packages/cli/dist/bin.js art export ./art-masters/series-1 --out ./public/art/masadora/series-1
node packages/cli/dist/bin.js art verify ./public/art/masadora/series-1 --alpha pack.webp
```

---

## Opening Experience & Quality Tiers

`<PackOpeningStage>` choreographs the reveal from each card's `EffectProfile`:

- **Rarity tells** (`rarityTell="none" | "subtle" | "full"`): face-down legendary+ cards breathe in their accent, and the charging pack glows with the best pull's color. Use `none` to keep the opening fully spoiler-free.
- **Rank-scaled beats**: charge shake grows with `shakeLevel`. Spotlight cards lift while the rest of the stage dims. Each breakthrough plays a staggered-letter splash with screen shake. Flips escalate from a plain turn to a lift to a 540° spin. Revealed cards get a foil "ignition" sweep, god rays, and a full-screen confetti shower for full-art pulls.
- **Pacing**: "Reveal all" flips worst to best and gives each spotlight card the stage to itself. Space, Enter, and → reveal the next card. Cards deal in from the pack. When the opening completes, the stage shows a NEW ribbon on first-time pulls (`isNew`) and a rarity summary.

```tsx
import { MasadoraQualityProvider, QualityPicker, QualitySuggestionBanner } from "@masadora/react";

<MasadoraQualityProvider /* tier="high" to force from your own settings */>
  <QualityPicker />            {/* 默认 / 极致 / 高 / 均衡 / 流畅 — remembered per device */}
  <QualitySuggestionBanner />  {/* only renders after the governor saw sustained jank */}
  <App />
</MasadoraQualityProvider>
```

| Tier | Foil | Ambient shimmer | Live shimmer cards | Particles | Blur / god rays / shake / confetti |
| --- | --- | --- | --- | --- | --- |
| `ultra` (default) | WebGL ×1.5 res, full detail | 60 fps | 24 | ×1.4, DPR 2 | all on |
| `high` | WebGL ×1, full detail | 30 fps | 8 | ×1, DPR 1.5 | all on |
| `medium` | WebGL ×0.75, basic shader | 20 fps | 3 | ×0.6 | no confetti |
| `low` | CSS gradient (no canvas/RAF) | CSS sheen | 0 | ×0.3 | off |

Art resolution is chosen separately from the effect tier, because it's a memory question rather than a GPU one. Use `recommendArtTier(cssWidth)` to pick the thumb, display, or master derivative based on the card's on-screen size.

## Development & Publishing

```bash
pnpm install
pnpm lint      # Biome lint + format check
pnpm verify    # build + typecheck + vitest + SSR import check + publint
pnpm --filter masadora-playground dev   # http://localhost:5177 — every opening scenario, tier switching, simulated jank
```

See [docs/publishing.md](./docs/publishing.md) for npm org setup, Trusted Publishing (OIDC), and release commands.

## License

MIT © 2026 Masadora Contributors
