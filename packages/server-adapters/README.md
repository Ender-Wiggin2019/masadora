# @masadora/server-adapters

Part of **[Masadora（玛莎多拉）](https://github.com/Ender-Wiggin2019/masadora)** — AI-Native Collectible Card-Pack & Holographic Full-Art Infrastructure + SDK.

Database adapters and portable SQLite/PostgreSQL schemas for `@masadora/server`, including Node 22 built-in `node:sqlite` and Cloudflare Workers D1.

## Install

```bash
pnpm add @masadora/core @masadora/server @masadora/server-adapters
```

## Usage

```ts
import { createNodeSqliteRepository } from "@masadora/server-adapters";

const repo = createNodeSqliteRepository({ filename: "./masadora.sqlite", config });
```

## Documentation & Live Previews

See the main repository for live screenshots, architecture docs, Full-Art framing guide, and official AI Agent Skills:
https://github.com/Ender-Wiggin2019/masadora

## License

MIT
