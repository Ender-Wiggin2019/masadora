import {
  type CardBase,
  type CollectionState,
  type EquippedSelection,
  type MasadoraConfig,
  MasadoraError,
  type OpeningRecord,
  type OwnedEdition,
  drawPack,
} from "@masadora/core";
import {
  createIndexedDBSnapshotStore,
  createMemorySnapshotStore,
  getStorageCapability,
  withScopeLock,
} from "./idb.js";
import type {
  DailySupplyStatus,
  EquipRequest,
  HealthReport,
  OpenPackRequest,
  OpenPackResponse,
  SnapshotStore,
  StorageSlot,
} from "./types.js";

export interface LocalSlotSnapshot extends Record<string, unknown> {
  version: 1;
  userId: string;
  balance: number;
  freePackBalances: Record<string, number>;
  owned: OwnedEdition[];
  equipped: Record<string, EquippedSelection>;
  openings: OpeningRecord[];
  serialCounters: Record<string, number>;
  pityCounters: Record<string, number>;
  lastDailyClaimDate: string | null;
  revision: number;
  updatedAt: string;
}

export interface LocalSlotOptions {
  /** Override IndexedDB database name (defaults to `masadora-${config.appId}`). */
  dbName?: string;
  /** Override storage scope (defaults to `"local"`). */
  scope?: string;
  /** Provide an explicit SnapshotStore (e.g. `createMemorySnapshotStore()` for tests). */
  store?: SnapshotStore<LocalSlotSnapshot>;
  /** Initial free gift packs granted to a brand-new local profile. */
  starterFreePacks?: Readonly<Record<string, number>>;
  /** Optional daily supply reward (e.g. 2 free packs or +50 coins per day). */
  dailySupply?: {
    readonly rewardBalance?: number;
    readonly rewardFreePacks?: Readonly<Record<string, number>>;
    readonly defaultPackId?: string;
    readonly packsPerClaim?: number;
  };
  random?: () => number;
  now?: () => Date;
}

function generateId(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  return `msd-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function formatLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function createLocalSlot<TCard extends CardBase>(
  config: MasadoraConfig<TCard>,
  options: LocalSlotOptions = {},
): StorageSlot<TCard> {
  const dbName = options.dbName ?? `masadora-${config.appId}`;
  const scope = options.scope ?? "local";
  const store =
    options.store ??
    (typeof globalThis.indexedDB !== "undefined"
      ? createIndexedDBSnapshotStore<LocalSlotSnapshot>(dbName, scope)
      : createMemorySnapshotStore<LocalSlotSnapshot>(null, scope));
  const random = options.random ?? Math.random;
  const nowFn = options.now ?? (() => new Date());
  const lockScope = `${dbName}:${scope}`;

  function createInitialSnapshot(): LocalSlotSnapshot {
    const now = nowFn().toISOString();
    return {
      version: 1,
      userId: `local-${generateId()}`,
      balance: config.initialBalance ?? 0,
      freePackBalances: { ...(options.starterFreePacks ?? {}) },
      owned: [],
      equipped: {},
      openings: [],
      serialCounters: {},
      pityCounters: {},
      lastDailyClaimDate: null,
      revision: 0,
      updatedAt: now,
    };
  }

  async function ensureSnapshot(): Promise<LocalSlotSnapshot> {
    const existing = await store.get();
    if (existing && existing.version === 1) {
      return existing;
    }
    const fresh = createInitialSnapshot();
    await store.put(fresh);
    return fresh;
  }

  function toCollectionState(snap: LocalSlotSnapshot): CollectionState {
    return {
      balance: snap.balance,
      freePackBalances: { ...snap.freePackBalances },
      owned: [...snap.owned],
      equipped: { ...snap.equipped },
      revision: snap.revision,
    };
  }

  function buildDailySupplyStatus(snap: LocalSlotSnapshot): DailySupplyStatus {
    const dateKey = formatLocalDateKey(nowFn());
    const daily = options.dailySupply;
    const rewardFreePacks: Record<string, number> = { ...(daily?.rewardFreePacks ?? {}) };
    if (daily?.defaultPackId && (daily.packsPerClaim ?? 0) > 0) {
      rewardFreePacks[daily.defaultPackId] =
        (rewardFreePacks[daily.defaultPackId] ?? 0) + (daily.packsPerClaim ?? 0);
    }
    return {
      dateKey,
      claimed: snap.lastDailyClaimDate === dateKey,
      rewardBalance: daily?.rewardBalance ?? 0,
      rewardFreePacks,
    };
  }

  return {
    id: `local:${scope}`,
    kind: "local",

    async getSession() {
      const snap = await withScopeLock(lockScope, ensureSnapshot);
      return {
        authenticated: true,
        user: { id: snap.userId, kind: "guest", username: null },
        balance: snap.balance,
        serverTime: nowFn().toISOString(),
      };
    },

    async getCatalog() {
      return config.catalog;
    },

    async getPacks() {
      return config.packs;
    },

    async getCollection() {
      const snap = await withScopeLock(lockScope, ensureSnapshot);
      return toCollectionState(snap);
    },

    async getHistory(limit = 50) {
      const snap = await withScopeLock(lockScope, ensureSnapshot);
      return snap.openings.slice(0, Math.max(1, limit));
    },

    async openPack(request: OpenPackRequest): Promise<OpenPackResponse> {
      return withScopeLock(lockScope, async () => {
        const snap = await ensureSnapshot();
        const pack = config.packs.find((p) => p.id === request.packId);
        if (!pack) {
          throw new MasadoraError("PACK_NOT_FOUND", `Unknown pack: ${request.packId}`);
        }

        const idempotencyKey = request.idempotencyKey?.trim() || generateId();
        const existingOpening = snap.openings.find((op) => op.idempotencyKey === idempotencyKey);
        if (existingOpening) {
          if (existingOpening.packId !== pack.id) {
            throw new MasadoraError(
              "IDEMPOTENCY_CONFLICT",
              "Idempotency key was already used for another pack.",
            );
          }
          return {
            opening: { ...existingOpening, replayed: true },
            collection: toCollectionState(snap),
          };
        }

        const source =
          request.source ??
          ((snap.freePackBalances[pack.id] ?? 0) > 0
            ? "gift"
            : pack.cost === 0
              ? "free"
              : "currency");

        if (source === "gift") {
          const gifts = snap.freePackBalances[pack.id] ?? 0;
          if (gifts <= 0) {
            throw new MasadoraError(
              "GIFT_UNAVAILABLE",
              `No free gift packs remaining for ${pack.id}.`,
            );
          }
        } else if (source === "currency" && snap.balance < pack.cost) {
          throw new MasadoraError(
            "INSUFFICIENT_BALANCE",
            `Need ${pack.cost} ${config.currencyName ?? "coins"}, have ${snap.balance}.`,
          );
        }

        const currentPity = snap.pityCounters[pack.id] ?? 0;
        const drawn = drawPack({
          catalog: config.catalog,
          pack,
          owned: snap.owned,
          random,
          pityCount: currentPity,
        });
        if (!drawn || drawn.length === 0) {
          throw new MasadoraError(
            "PACK_COMPLETE",
            `All available editions in pack "${pack.name}" have been collected.`,
          );
        }

        const nowIso = nowFn().toISOString();
        const finalCards = drawn.map((entry) => {
          const serialKey = `${pack.id}:${entry.cardId}:${entry.finish}`;
          const nextSerial = (snap.serialCounters[serialKey] ?? 0) + 1;
          snap.serialCounters[serialKey] = nextSerial;
          return {
            ...entry,
            serialNumber: entry.serialNumber ?? nextSerial,
          };
        });

        // Deduct cost or gift
        if (source === "gift") {
          snap.freePackBalances[pack.id] = Math.max(0, (snap.freePackBalances[pack.id] ?? 0) - 1);
        } else if (source === "currency") {
          snap.balance -= pack.cost;
        }

        // Update pity counter
        if (pack.pity) {
          const targetSet = new Set(pack.pity.targetFinishes);
          let pity = currentPity;
          for (const card of finalCards) {
            pity = targetSet.has(card.finish) ? 0 : pity + 1;
          }
          snap.pityCounters[pack.id] = pity;
        }

        // Add to owned collection
        for (const draw of finalCards) {
          const existingOwned = snap.owned.find(
            (item) =>
              item.cardId === draw.cardId &&
              item.finish === draw.finish &&
              (item.packId ?? pack.id) === pack.id,
          );
          if (existingOwned) {
            (existingOwned as { copies: number }).copies += 1;
          } else {
            snap.owned.push({
              cardId: draw.cardId,
              finish: draw.finish,
              packId: pack.id,
              copies: 1,
              serialNumber: draw.serialNumber,
              firstAcquiredAt: nowIso,
            });
          }
        }

        const opening: OpeningRecord = {
          openingId: generateId(),
          idempotencyKey,
          packId: pack.id,
          packName: pack.name,
          cost: source === "currency" ? pack.cost : 0,
          source,
          cards: finalCards,
          createdAt: nowIso,
          replayed: false,
        };

        snap.openings.unshift(opening);
        if (snap.openings.length > 200) {
          snap.openings.length = 200;
        }
        snap.revision += 1;
        snap.updatedAt = nowIso;
        await store.put(snap);

        return {
          opening,
          collection: toCollectionState(snap),
        };
      });
    },

    async equip(request: EquipRequest): Promise<CollectionState> {
      return withScopeLock(lockScope, async () => {
        const snap = await ensureSnapshot();
        const cardId = String(request.cardId);
        if (request.finish === null) {
          delete snap.equipped[cardId];
        } else {
          const owns = snap.owned.some(
            (item) =>
              item.cardId === cardId &&
              item.finish === request.finish &&
              item.copies > 0 &&
              (request.packId === undefined || item.packId === request.packId),
          );
          if (!owns) {
            throw new MasadoraError(
              "EDITION_NOT_OWNED",
              `Edition ${cardId}/${request.finish} is not owned.`,
            );
          }
          snap.equipped[cardId] = {
            cardId,
            finish: request.finish,
            ...(request.packId ? { packId: request.packId } : {}),
          };
        }
        snap.revision += 1;
        snap.updatedAt = nowFn().toISOString();
        await store.put(snap);
        return toCollectionState(snap);
      });
    },

    async getDailySupply() {
      const snap = await withScopeLock(lockScope, ensureSnapshot);
      return buildDailySupplyStatus(snap);
    },

    async claimDailySupply(preferredPackId?: string) {
      return withScopeLock(lockScope, async () => {
        const snap = await ensureSnapshot();
        const status = buildDailySupplyStatus(snap);
        if (status.claimed) {
          throw new MasadoraError(
            "REWARD_UNAVAILABLE",
            "Daily supply has already been claimed today.",
          );
        }
        const daily = options.dailySupply;
        if (!daily) {
          throw new MasadoraError("REWARD_UNAVAILABLE", "Daily supply is not enabled.");
        }
        if (daily.rewardBalance) {
          snap.balance += daily.rewardBalance;
        }
        if (preferredPackId && (daily.packsPerClaim ?? 0) > 0) {
          const valid = config.packs.some((p) => p.id === preferredPackId);
          if (!valid) {
            throw new MasadoraError("PACK_NOT_FOUND", `Unknown pack: ${preferredPackId}`);
          }
          snap.freePackBalances[preferredPackId] =
            (snap.freePackBalances[preferredPackId] ?? 0) + (daily.packsPerClaim ?? 0);
        } else {
          for (const [packId, count] of Object.entries(status.rewardFreePacks)) {
            snap.freePackBalances[packId] = (snap.freePackBalances[packId] ?? 0) + count;
          }
        }
        snap.lastDailyClaimDate = status.dateKey;
        snap.revision += 1;
        snap.updatedAt = nowFn().toISOString();
        await store.put(snap);
        return {
          status: { ...status, claimed: true },
          collection: toCollectionState(snap),
        };
      });
    },

    async grantFreePacks(packId: string, count: number) {
      return withScopeLock(lockScope, async () => {
        const snap = await ensureSnapshot();
        const safeCount = Math.max(0, Math.floor(count));
        snap.freePackBalances[packId] = (snap.freePackBalances[packId] ?? 0) + safeCount;
        snap.revision += 1;
        snap.updatedAt = nowFn().toISOString();
        await store.put(snap);
        return toCollectionState(snap);
      });
    },

    async exportBackup() {
      const snap = await withScopeLock(lockScope, ensureSnapshot);
      return JSON.stringify(snap, null, 2);
    },

    async importBackup(json: string) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(json);
      } catch (cause) {
        throw new MasadoraError("INVALID_REQUEST", "Invalid backup JSON.", { cause });
      }
      if (
        !parsed ||
        typeof parsed !== "object" ||
        (parsed as Partial<LocalSlotSnapshot>).version !== 1 ||
        !Array.isArray((parsed as Partial<LocalSlotSnapshot>).owned)
      ) {
        throw new MasadoraError("INVALID_REQUEST", "Unsupported Masadora backup format.");
      }
      return withScopeLock(lockScope, async () => {
        const incoming = parsed as LocalSlotSnapshot;
        const sanitized: LocalSlotSnapshot = {
          ...createInitialSnapshot(),
          ...incoming,
          version: 1,
          revision: (incoming.revision ?? 0) + 1,
          updatedAt: nowFn().toISOString(),
        };
        await store.put(sanitized);
        return toCollectionState(sanitized);
      });
    },

    async validate(): Promise<HealthReport> {
      const cap = getStorageCapability();
      const checks = [
        {
          name: "catalog",
          ok: config.catalog.length > 0,
          detail: `${config.catalog.length} cards`,
        },
        { name: "packs", ok: config.packs.length > 0, detail: `${config.packs.length} packs` },
        { name: "indexeddb", ok: cap.indexedDB },
        { name: "cross-tab-sync", ok: cap.webLocks || cap.broadcastChannel },
      ];
      return {
        ok: config.catalog.length > 0 && config.packs.length > 0,
        slotId: `local:${scope}`,
        kind: "local",
        checks,
        errors: [],
      };
    },

    subscribe(listener) {
      return store.subscribe(() => listener());
    },
  };
}
