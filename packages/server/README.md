# @masadora/server

Part of **[Masadora（玛莎多拉）](https://github.com/Ender-Wiggin2019/masadora)** — AI-Native Collectible Card-Pack & Holographic Full-Art Infrastructure + SDK.

Runtime-agnostic `GachaService`, repository/auth ports, and Web Standard Fetch API handler with idempotency keys and strict CORS allowlist (runs on Node.js, Cloudflare Workers, Next.js Route Handlers, and NestJS).

## Install

```bash
pnpm add @masadora/core @masadora/server
```

## Usage

```ts
import { createFetchHandler, createMemoryRepository, GachaService } from "@masadora/server";

const service = new GachaService(config, createMemoryRepository(config));
const handler = createFetchHandler({ service, allowedOrigins: ["https://example.com"] });
```

## Documentation & Live Previews

See the main repository for live screenshots, architecture docs, Full-Art framing guide, and official AI Agent Skills:
https://github.com/Ender-Wiggin2019/masadora

## License

MIT
