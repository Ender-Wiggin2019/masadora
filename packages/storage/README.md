# @masadora/storage

Part of **[Masadora（玛莎多拉）](https://github.com/Ender-Wiggin2019/masadora)** — AI-Native Collectible Card-Pack & Holographic Full-Art Infrastructure + SDK.

Pluggable client storage slots for Masadora: `IndexedDBSlot` (with Web Locks, BroadcastChannel sync, daily supply, and JSON backup/restore), `MemorySlot`, `HttpApiSlot`, `CustomSlot`, and `ModeSwitchManager`.

## Install

```bash
pnpm add @masadora/core @masadora/storage
```

## Usage

```ts
import { createLocalSlot } from "@masadora/storage";

const slot = createLocalSlot(config, {
  starterFreePacks: { "series-1": 2 },
  dailySupply: { packsPerClaim: 2, rewardBalance: 20 },
});
```

## Documentation & Live Previews

See the main repository for live screenshots, architecture docs, Full-Art framing guide, and official AI Agent Skills:
https://github.com/Ender-Wiggin2019/masadora

## License

MIT
