import { defineMasadoraConfig } from "@masadora/core";
import { describe, expect, it } from "vitest";
import {
  type LocalSlotSnapshot,
  ModeSwitchManager,
  createLocalSlot,
  createMemorySnapshotStore,
} from "./index.js";

const testConfig = defineMasadoraConfig({
  appId: "test-game",
  appName: "Test Card Game",
  currencyName: "Tickets",
  initialBalance: 20,
  catalog: [
    { id: "401", name: "Cheetah" },
    { id: "402", name: "Lion" },
  ],
  packs: [
    {
      id: "safari-s1",
      name: "Safari Series 1",
      cost: 10,
      cardsPerPack: 1,
      finishes: [
        { id: "print", weight: 70 },
        { id: "full-art", weight: 30, isAltArt: true },
      ],
      drawPolicy: "pool-without-replacement",
    },
  ],
});

describe("@masadora/storage LocalSlot & ModeSwitchManager", () => {
  it("handles idempotent pack opening, gift balance, equip, daily supply, and backup/restore", async () => {
    const store = createMemorySnapshotStore<LocalSlotSnapshot>(null, "test");
    const slot = createLocalSlot(testConfig, {
      store,
      starterFreePacks: { "safari-s1": 1 },
      dailySupply: { defaultPackId: "safari-s1", packsPerClaim: 2, rewardBalance: 15 },
      random: () => 0.1,
    });

    // Opening uses free starter gift first
    const first = await slot.openPack({ packId: "safari-s1", idempotencyKey: "req-1" });
    expect(first.opening.source).toBe("gift");
    expect(first.collection.freePackBalances["safari-s1"]).toBe(0);
    expect(first.collection.balance).toBe(20);

    // Replaying same idempotencyKey returns original opening without charging again
    const replay = await slot.openPack({ packId: "safari-s1", idempotencyKey: "req-1" });
    expect(replay.opening.replayed).toBe(true);
    expect(replay.opening.openingId).toBe(first.opening.openingId);
    expect(replay.collection.balance).toBe(20);

    // Equip owned edition
    const drawn = first.opening.cards[0]!;
    const afterEquip = await slot.equip!({
      cardId: drawn.cardId,
      finish: drawn.finish,
      packId: drawn.packId,
    });
    expect(afterEquip.equipped[drawn.cardId]?.finish).toBe(drawn.finish);

    // Reject unowned equip
    await expect(slot.equip!({ cardId: "999", finish: "full-art" })).rejects.toMatchObject({
      code: "EDITION_NOT_OWNED",
    });

    // Claim daily supply once
    const claimed = await slot.claimDailySupply!("safari-s1");
    expect(claimed.status.claimed).toBe(true);
    expect(claimed.collection.balance).toBe(35);
    expect(claimed.collection.freePackBalances["safari-s1"]).toBe(2);

    await expect(slot.claimDailySupply!("safari-s1")).rejects.toMatchObject({
      code: "REWARD_UNAVAILABLE",
    });

    // Export and import backup into a brand-new slot
    const backup = await slot.exportBackup!();
    const slot2 = createLocalSlot(testConfig, {
      store: createMemorySnapshotStore<LocalSlotSnapshot>(null, "test-2"),
    });
    const restored = await slot2.importBackup!(backup);
    expect(restored.balance).toBe(35);
    expect(restored.owned).toHaveLength(1);
  });

  it("guards mode switches unless confirm: true is passed", () => {
    const a = createLocalSlot(testConfig, {
      store: createMemorySnapshotStore<LocalSlotSnapshot>(null, "a"),
    });
    const b = createLocalSlot(testConfig, {
      store: createMemorySnapshotStore<LocalSlotSnapshot>(null, "b"),
    });
    const mgr = new ModeSwitchManager({ slots: { local: a, alt: b }, defaultSlotKey: "local" });

    const plan = mgr.switchMode("alt");
    expect(plan.requiresConfirmation).toBe(true);
    expect(plan.applied).toBe(false);
    expect(mgr.getActiveKey()).toBe("local");

    const applied = mgr.switchMode("alt", { confirm: true });
    expect(applied.applied).toBe(true);
    expect(mgr.getActiveKey()).toBe("alt");
  });
});
