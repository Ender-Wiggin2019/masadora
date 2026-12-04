# @masadora/core

Part of **[Masadora（玛莎多拉）](https://github.com/Ender-Wiggin2019/masadora)** — AI-Native Collectible Card-Pack & Holographic Full-Art Infrastructure + SDK.

Zero-dependency domain types, pluggable draw strategies (`weighted-with-replacement`, `pool-without-replacement`, `guaranteed`, `pity`), `createStandardFinishes` (Full-Art ON by default), `isFullArtFinish`, odds summary, Monte Carlo simulator, and opening state machine.

## Install

```bash
pnpm add @masadora/core
```

## Usage

```ts
import { createStandardFinishes, defineMasadoraConfig, drawPack } from "@masadora/core";

const config = defineMasadoraConfig({
  appId: "my-card-game",
  appName: "My Card Game",
  catalog: [{ id: "001", name: "Phoenix" }],
  packs: [
    {
      id: "series-1",
      name: "Series 1",
      cost: 10,
      cardsPerPack: 1,
      finishes: createStandardFinishes(), // Full-Art enabled by default!
      drawPolicy: "pool-without-replacement",
    },
  ],
});
```

## Documentation & Live Previews

See the main repository for live screenshots, architecture docs, Full-Art framing guide, and official AI Agent Skills:
https://github.com/Ender-Wiggin2019/masadora

## License

MIT
