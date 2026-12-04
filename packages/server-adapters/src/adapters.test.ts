import { defineMasadoraConfig } from "@masadora/core";
import { GachaService } from "@masadora/server";
import { describe, expect, it } from "vitest";
import { createNodeSqliteRepository } from "./index.js";

const config = defineMasadoraConfig({
  appId: "sqlite-test",
  appName: "SQLite Test",
  catalog: [
    { id: "c1", name: "Cheetah" },
    { id: "c2", name: "Lion" },
  ],
  packs: [
    {
      id: "safari",
      name: "Safari",
      cost: 10,
      cardsPerPack: 1,
      finishes: [
        { id: "print", weight: 70 },
        { id: "full-art", weight: 30, isAltArt: true },
      ],
    },
  ],
});

describe("@masadora/server-adapters Node SQLite repository", () => {
  it("runs atomic pack opens, idempotency replay, serials, and equip in built-in node:sqlite", async () => {
    const repo = await createNodeSqliteRepository({ path: ":memory:", initialBalance: 30 });
    try {
      const service = new GachaService({ config, repository: repo, random: () => 0.1 });
      const res1 = await service.openPack("user-a", { packId: "safari", idempotencyKey: "k-1" });
      expect(res1.collection.balance).toBe(20);
      expect(res1.opening.cards[0]?.serialNumber).toBe(1);

      const replay = await service.openPack("user-a", { packId: "safari", idempotencyKey: "k-1" });
      expect(replay.opening.replayed).toBe(true);
      expect(replay.collection.balance).toBe(20);

      const card = res1.opening.cards[0]!;
      const eq = await service.equip("user-a", {
        cardId: card.cardId,
        finish: card.finish,
        packId: card.packId,
      });
      expect(eq.equipped[card.cardId]?.finish).toBe(card.finish);
    } finally {
      repo.close();
    }
  });
});
