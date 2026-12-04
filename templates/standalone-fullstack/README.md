# Masadora Standalone Fullstack Template (Node SQLite / Cloudflare D1 + Browser Local Mode)

This template demonstrates **Mode 4** from Masadora:
- Frontend switches safely between **Local Browser Mode (`createLocalSlot`)** and **Server Mode (`createHttpSlot`)** using `ModeSwitchManager`.
- Backend mounts `createFetchHandler` from `@masadora/server` with either `createNodeSqliteRepository` (Node 22+ zero-dep SQLite) or `createCloudflareD1Repository` (Cloudflare Workers D1).

## Quick Wiring (`server/index.ts`)

```ts
import { createServer } from "node:http";
import { GachaService, createFetchHandler } from "@masadora/server";
import { createNodeSqliteRepository } from "@masadora/server-adapters";
import { masadoraConfig } from "../shared/masadora.config.js";

const repository = await createNodeSqliteRepository({
  path: process.env.DATABASE_PATH ?? "./masadora.sqlite",
  initialBalance: masadoraConfig.initialBalance,
});

const service = new GachaService({ config: masadoraConfig, repository });
const handleFetch = createFetchHandler({
  service,
  auth: {
    resolveUser: async (req) => ({
      id: req.headers.get("x-player-id") ?? "guest",
      kind: "guest",
      username: null,
    }),
  },
  corsOrigins: (process.env.CORS_ORIGINS ?? "").split(",").filter(Boolean),
});

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "127.0.0.1:3000"}`);
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  const webReq = new Request(url, {
    method: req.method,
    headers: req.headers as Record<string, string>,
    body: req.method !== "GET" && req.method !== "HEAD" ? Buffer.concat(chunks) : undefined,
  });
  const webRes = await handleFetch(webReq);
  res.writeHead(webRes.status, Object.fromEntries(webRes.headers.entries()));
  res.end(Buffer.from(await webRes.arrayBuffer()));
}).listen(Number(process.env.PORT ?? 3000));
```
