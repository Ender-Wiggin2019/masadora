# @masadora/engine

Part of **[Masadora（玛莎多拉）](https://github.com/Ender-Wiggin2019/masadora)** — AI-Native Collectible Card-Pack & Holographic Full-Art Infrastructure + SDK.

Framework-agnostic shared single-context WebGL GLSL holographic foil renderer (7 presets with `webglcontextlost` recovery & Canvas 2D fallback), 0-RAF spring tilt controller, Canvas burst VFX, procedural Web Audio SFX, and decode-gated `AssetPreloader`.

## Install

```bash
pnpm add @masadora/core @masadora/engine
```

## Usage

```ts
import { defaultPreloader, renderFoilToCanvas, SpringTiltController } from "@masadora/engine";

defaultPreloader.warmMany(["/art/pack.webp", "/art/card-back.webp"], "high");
```

## Documentation & Live Previews

See the main repository for live screenshots, architecture docs, Full-Art framing guide, and official AI Agent Skills:
https://github.com/Ender-Wiggin2019/masadora

## License

MIT
