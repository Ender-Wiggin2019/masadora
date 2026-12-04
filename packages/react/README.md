# @masadora/react

Part of **[Masadora（玛莎多拉）](https://github.com/Ender-Wiggin2019/masadora)** — AI-Native Collectible Card-Pack & Holographic Full-Art Infrastructure + SDK.

SSR-safe React 18 & 19 HOC and UI primitives: `CardEffectSurface`, `FullArtCardFrame`, `withCardEffects`, `AutoFitCardFrame`, `PackShowcase3D`, `TearablePack`, `PackOpeningStage`, `CollectorBinder`, and `MasadoraProvider`.

## Install

```bash
pnpm add @masadora/core @masadora/engine @masadora/react @masadora/storage
```

## Usage

```ts
import "@masadora/react/styles.css";
import { CardEffectSurface, FullArtCardFrame } from "@masadora/react";

<CardEffectSurface effect="rainbow" aspectRatio="375 / 522">
  <FullArtCardFrame enabled artUrl="/art/402-full.webp" scrim="dual">
    <YourExistingCard />
  </FullArtCardFrame>
</CardEffectSurface>
```

## Documentation & Live Previews

See the main repository for live screenshots, architecture docs, Full-Art framing guide, and official AI Agent Skills:
https://github.com/Ender-Wiggin2019/masadora

## License

MIT
