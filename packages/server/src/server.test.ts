import { defineMasadoraConfig } from "@masadora/core";
import { describe, expect, it } from "vitest";
import { GachaService, MemoryGachaRepository, createFetchHandler } from "./index.js";

const config = defineMasadoraConfig({
  appId: "srv-test",
  appName: "Server Test",
  catalog: [
    { id: "001", name: "Card One" },
    { id: "002", name: "Card Two" },
  ],
  packs: [
    {
      id: "alpha",
      name: "Alpha Pack",
      cost: 10,
      cardsPerPack: 1,
      finishes: [
        { id: "normal", weight: 80 },
        { id: "alt", weight: 20, isAltArt: true },
      ],
    },
  ],
});

describe("@masadora/server Fetch handler & GachaService", () => {
  it("opens packs idempotently over Web Standard Request/Response and enforces CORS", async () => {
    const repo = new MemoryGachaRepository({ initialBalance: 25 });
    const service = new GachaService({ config, repository: repo, random: () => 0.2 });
    const handler = createFetchHandler({
      service,
      auth: {
        resolveUser: async () => ({ id: "u-1", kind: "account", username: "ender" }),
      },
      corsOrigins: ["https://cards.example"],
    });

    const health = await handler(new Request("https://api.example/api/health"));
    expect(health.status).toBe(200);
    expect(await health.json()).toMatchObject({ ok: true });

    const denied = await handler(
      new Request("https://api.example/api/health", { headers: { Origin: "https://evil.test" } }),
    );
    expect(denied.status).toBe(403);

    const open1 = await handler(
      new Request("https://api.example/api/packs/alpha/open", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": "idem-1",
          Origin: "https://cards.example",
        },
        body: JSON.stringify({}),
      }),
    );
    expect(open1.status).toBe(200);
    const body1 = (await open1.json()) as {
      opening: { openingId: string };
      collection: { balance: number };
    };
    expect(body1.collection.balance).toBe(15);

    const replay = await handler(
      new Request("https://api.example/api/packs/alpha/open", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": "idem-1" },
        body: JSON.stringify({}),
      }),
    );
    const body2 = (await replay.json()) as {
      opening: { openingId: string; replayed: boolean };
      collection: { balance: number };
    };
    expect(body2.opening.replayed).toBe(true);
    expect(body2.opening.openingId).toBe(body1.opening.openingId);
    expect(body2.collection.balance).toBe(15);
  });
});
