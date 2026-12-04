# Masadora（玛莎多拉）

> **AI-Native Collectible Card-Pack & Holographic Alt-Art Infrastructure + SDK.**
> Bring Greed Island–grade tearable booster packs, single-context WebGL holographic foil shaders, decode-gated preloading, collector binders, pluggable browser/server storage, and end-to-end AI Agent Skills to **any** card-based game.

## Why Masadora?

Masadora is designed as a **layered infrastructure + SDK**, not a monolithic UI template:

- **Your Cards, Our Physics & Craftsmanship**: Wrap your existing game card component (`<CardEffectSurface>` or `withCardEffects()` + `<AutoFitCardFrame>`) — Masadora handles 3D spring tilt, 7-tier WebGL GLSL holographic foil, tearable packs, Hearthstone/Clash-style breakthrough reveals, particles, procedural Web Audio SFX, and hardcover collector binders without touching your game's card rules or typography.
- **Zero-Jank Performance Architecture**:
  - **Single shared WebGL context** across unlimited cards (with `webglcontextlost`/`restored` recovery + Canvas 2D fallback)
  - **0-RAF sleeping physics** + `lite` static thumbnail mode + idle ~24fps shimmer throttle
  - **Multi-tier `AssetPreloader`** with `fetchPriority` warming, `Image.decode()` gating hidden behind pack-charge tension, strong-ref LRU caching, and retry reuse
- **Pluggable Storage & Adoption Modes**:
  - **Mode 1 — Effects SDK**: `@masadora/engine` + `@masadora/react`
  - **Mode 2 — Pure-Browser Client**: Add `@masadora/storage` (`IndexedDBSlot` with Web Locks, BroadcastChannel sync, daily supply, and JSON backup/restore)
  - **Mode 3 — Embedded + Existing Backend**: Bridge via `createCustomSlot` / `createHttpSlot`, or mount `@masadora/server`
  - **Mode 4 — Standalone Fullstack**: Pair with `@masadora/server-adapters` (`node:sqlite` or Cloudflare Workers D1) + `ModeSwitchManager`
- **AI-Native Skills (`skills/`)**:
  - **`masadora-architect`**: Give your AI agent one sentence (*"add an alt-art card-pack system to this card game"*) — it inspects your card data & card components, proposes creative themes/packs/progression, wires Masadora cleanly, and verifies in desktop + mobile browsers.
  - **`masadora-art-studio`**: Plans card briefs, runs a pilot legibility check on your real card UI, delegates artwork generation to the installed **`imagegen` skill** (or asks you if unavailable), and exports/verifies WebP derivatives via CLI.

## Packages

| Package | Description |
| --- | --- |
| [`@masadora/core`](./packages/core) | Zero-dependency domain types, pluggable draw policies (`weighted-with-replacement`, `pool-without-replacement`, `guaranteed`, `pity`), odds summary, Monte Carlo simulator, and opening FSM |
| [`@masadora/engine`](./packages/engine) | Framework-agnostic WebGL GLSL foil renderer, 0-RAF spring tilt, Canvas 2D burst VFX, procedural Web Audio SFX, and multi-tier `AssetPreloader` |
| [`@masadora/react`](./packages/react) | React 18 & 19 SSR-safe HOC & components (`CardEffectSurface`, `withCardEffects`, `AutoFitCardFrame`, `PackShowcase3D`, `TearablePack`, `PackOpeningStage`, `CollectorBinder`, `MasadoraProvider`) |
| [`@masadora/storage`](./packages/storage) | Pluggable client storage slots (`IndexedDBSlot`, `MemorySlot`, `HttpApiSlot`, `CustomSlot`, `ModeSwitchManager`) |
| [`@masadora/server`](./packages/server) | Runtime-agnostic `GachaService` + Web Standard Fetch handler (Node, Cloudflare Workers, Next.js, NestJS) |
| [`@masadora/server-adapters`](./packages/server-adapters) | Node 22 built-in `node:sqlite`, Cloudflare D1 batch adapter, and portable SQLite/PostgreSQL schemas |
| [`masadora`](./packages/cli) | CLI for `init`, `art export`, `art verify`, `odds sim`, and `skills install` |

## Quick Start

```bash
# Install packages for a pure-browser card-pack / alt-art integration
pnpm add @masadora/core @masadora/engine @masadora/react @masadora/storage

# Install Masadora Agent Skills into your workspace or agent home
npx masadora skills install --target project
```

## Development

```bash
pnpm install
pnpm verify   # build + typecheck + vitest + SSR import check + publint
```

## License

MIT © 2026 Masadora Contributors
