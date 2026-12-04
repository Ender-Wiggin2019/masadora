import {
  type CollectionState,
  type DrawnEdition,
  type EquippedSelection,
  MasadoraError,
  type OpeningRecord,
  type OwnedEdition,
  type PaymentSource,
} from "@masadora/core";
import type {
  AtomicOpeningInput,
  AtomicOpeningOutcome,
  GachaRepositoryPort,
} from "@masadora/server";

export interface D1PreparedStatementLike {
  bind(...values: unknown[]): D1PreparedStatementLike;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results?: T[] }>;
  run(): Promise<{ meta?: { changes?: number } }>;
}

export interface D1DatabaseLike {
  prepare(query: string): D1PreparedStatementLike;
  batch<T = unknown>(
    statements: readonly D1PreparedStatementLike[],
  ): Promise<Array<{ meta?: { changes?: number }; results?: T[] }>>;
}

function rowToOpening(row: Record<string, unknown>): OpeningRecord {
  return {
    openingId: String(row.opening_id),
    idempotencyKey: String(row.idempotency_key),
    packId: String(row.pack_id),
    packName: String(row.pack_name),
    cost: Number(row.cost ?? 0),
    source: String(row.source) as PaymentSource,
    cards: JSON.parse(String(row.cards_json ?? "[]")) as DrawnEdition[],
    createdAt: String(row.created_at),
  };
}

/**
 * Cloudflare Workers D1 adapter using atomic `db.batch()` mutations.
 */
export function createCloudflareD1Repository(
  db: D1DatabaseLike,
  options: { initialBalance?: number } = {},
): GachaRepositoryPort {
  const initialBalance = options.initialBalance ?? 0;

  async function ensureWallet(userId: string): Promise<void> {
    await db
      .prepare(
        "INSERT OR IGNORE INTO masadora_wallets (user_id, balance, updated_at) VALUES (?, ?, ?)",
      )
      .bind(userId, initialBalance, new Date().toISOString())
      .run();
  }

  async function getCollection(userId: string): Promise<CollectionState> {
    await ensureWallet(userId);
    const [wallet, gifts, ownedRes, eqRes] = await Promise.all([
      db.prepare("SELECT balance FROM masadora_wallets WHERE user_id = ?").bind(userId).first(),
      db
        .prepare(
          "SELECT pack_id, balance FROM masadora_free_packs WHERE user_id = ? AND balance > 0",
        )
        .bind(userId)
        .all(),
      db
        .prepare(
          "SELECT pack_id, card_id, finish, copies, serial_number, first_acquired_at FROM masadora_owned WHERE user_id = ? AND copies > 0",
        )
        .bind(userId)
        .all(),
      db
        .prepare("SELECT card_id, finish, pack_id FROM masadora_equipped WHERE user_id = ?")
        .bind(userId)
        .all(),
    ]);

    const freePackBalances: Record<string, number> = {};
    for (const row of gifts.results ?? []) {
      freePackBalances[String(row.pack_id)] = Number(row.balance ?? 0);
    }
    const owned: OwnedEdition[] = (ownedRes.results ?? []).map((row) => ({
      cardId: String(row.card_id),
      finish: String(row.finish),
      packId: String(row.pack_id),
      copies: Number(row.copies ?? 1),
      serialNumber: row.serial_number != null ? Number(row.serial_number) : undefined,
      firstAcquiredAt: String(row.first_acquired_at),
    }));
    const equipped: Record<string, EquippedSelection> = {};
    for (const row of eqRes.results ?? []) {
      const cardId = String(row.card_id);
      equipped[cardId] = {
        cardId,
        finish: String(row.finish),
        ...(row.pack_id ? { packId: String(row.pack_id) } : {}),
      };
    }

    return {
      balance: Number(wallet?.balance ?? 0),
      freePackBalances,
      owned,
      equipped,
    };
  }

  return {
    getCollection,

    async getHistory(userId, limit = 50) {
      const res = await db
        .prepare(
          "SELECT * FROM masadora_openings WHERE user_id = ? ORDER BY created_at DESC LIMIT ?",
        )
        .bind(userId, limit)
        .all();
      return (res.results ?? []).map(rowToOpening);
    },

    async getOpeningByIdempotency(userId, idempotencyKey) {
      const row = await db
        .prepare("SELECT * FROM masadora_openings WHERE user_id = ? AND idempotency_key = ?")
        .bind(userId, idempotencyKey)
        .first();
      return row ? rowToOpening(row) : null;
    },

    async recordOpeningAtomic(input: AtomicOpeningInput): Promise<AtomicOpeningOutcome> {
      await ensureWallet(input.userId);
      const deductStmt =
        input.source === "gift"
          ? db
              .prepare(
                "UPDATE masadora_free_packs SET balance = balance - 1 WHERE user_id = ? AND pack_id = ? AND balance >= 1 AND NOT EXISTS (SELECT 1 FROM masadora_openings WHERE user_id = ? AND idempotency_key = ?)",
              )
              .bind(input.userId, input.packId, input.userId, input.idempotencyKey)
          : input.source === "currency"
            ? db
                .prepare(
                  "UPDATE masadora_wallets SET balance = balance - ?, updated_at = ? WHERE user_id = ? AND balance >= ? AND NOT EXISTS (SELECT 1 FROM masadora_openings WHERE user_id = ? AND idempotency_key = ?)",
                )
                .bind(
                  input.cost,
                  input.createdAt,
                  input.userId,
                  input.cost,
                  input.userId,
                  input.idempotencyKey,
                )
            : db
                .prepare(
                  "UPDATE masadora_wallets SET updated_at = ? WHERE user_id = ? AND NOT EXISTS (SELECT 1 FROM masadora_openings WHERE user_id = ? AND idempotency_key = ?)",
                )
                .bind(input.createdAt, input.userId, input.userId, input.idempotencyKey);

      const insertOpening = db
        .prepare(
          "INSERT INTO masadora_openings (opening_id, user_id, pack_id, pack_name, cost, source, idempotency_key, cards_json, created_at) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE changes() = 1",
        )
        .bind(
          input.openingId,
          input.userId,
          input.packId,
          input.packName,
          input.source === "currency" ? input.cost : 0,
          input.source,
          input.idempotencyKey,
          JSON.stringify(input.cards),
          input.createdAt,
        );

      const ownedStmts = input.cards.map((card) =>
        db
          .prepare(
            "INSERT INTO masadora_owned (user_id, pack_id, card_id, finish, copies, serial_number, first_acquired_at) SELECT ?, ?, ?, ?, 1, ?, ? WHERE EXISTS (SELECT 1 FROM masadora_openings WHERE opening_id = ? AND user_id = ? AND idempotency_key = ?) ON CONFLICT(user_id, pack_id, card_id, finish) DO UPDATE SET copies = copies + 1",
          )
          .bind(
            input.userId,
            input.packId,
            card.cardId,
            card.finish,
            card.serialNumber ?? null,
            input.createdAt,
            input.openingId,
            input.userId,
            input.idempotencyKey,
          ),
      );

      const results = await db.batch([deductStmt, insertOpening, ...ownedStmts]);
      const deducted = Number(results[0]?.meta?.changes ?? 0);
      if (deducted !== 1) {
        const existing = await db
          .prepare("SELECT * FROM masadora_openings WHERE user_id = ? AND idempotency_key = ?")
          .bind(input.userId, input.idempotencyKey)
          .first();
        if (existing) {
          const op = rowToOpening(existing);
          if (op.packId !== input.packId) return { status: "conflict", opening: op };
          return {
            status: "replay",
            opening: { ...op, replayed: true },
            collection: await getCollection(input.userId),
          };
        }
        return { status: input.source === "gift" ? "no_gift" : "insufficient" };
      }

      return {
        status: "created",
        opening: {
          openingId: input.openingId,
          idempotencyKey: input.idempotencyKey,
          packId: input.packId,
          packName: input.packName,
          cost: input.source === "currency" ? input.cost : 0,
          source: input.source,
          cards: input.cards,
          createdAt: input.createdAt,
          replayed: false,
        },
        collection: await getCollection(input.userId),
      };
    },

    async equip(userId, request) {
      await ensureWallet(userId);
      if (request.finish === null) {
        await db
          .prepare("DELETE FROM masadora_equipped WHERE user_id = ? AND card_id = ?")
          .bind(userId, request.cardId)
          .run();
      } else {
        const owns = await db
          .prepare(
            "SELECT 1 FROM masadora_owned WHERE user_id = ? AND card_id = ? AND finish = ? AND copies > 0 LIMIT 1",
          )
          .bind(userId, request.cardId, request.finish)
          .first();
        if (!owns) {
          throw new MasadoraError(
            "EDITION_NOT_OWNED",
            `Edition ${request.cardId}/${request.finish} is not owned.`,
          );
        }
        await db
          .prepare(
            "INSERT INTO masadora_equipped (user_id, card_id, finish, pack_id, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(user_id, card_id) DO UPDATE SET finish = excluded.finish, pack_id = excluded.pack_id, updated_at = excluded.updated_at",
          )
          .bind(
            userId,
            request.cardId,
            request.finish,
            request.packId ?? null,
            new Date().toISOString(),
          )
          .run();
      }
      return getCollection(userId);
    },

    async grantFreePacks(userId, packId, count) {
      await ensureWallet(userId);
      await db
        .prepare(
          "INSERT INTO masadora_free_packs (user_id, pack_id, balance) VALUES (?, ?, ?) ON CONFLICT(user_id, pack_id) DO UPDATE SET balance = balance + excluded.balance",
        )
        .bind(userId, packId, Math.max(0, Math.floor(count)))
        .run();
      return getCollection(userId);
    },

    async creditBalance(userId, amount) {
      await ensureWallet(userId);
      await db
        .prepare(
          "UPDATE masadora_wallets SET balance = MAX(0, balance + ?), updated_at = ? WHERE user_id = ?",
        )
        .bind(Math.floor(amount), new Date().toISOString(), userId)
        .run();
      return getCollection(userId);
    },
  };
}
