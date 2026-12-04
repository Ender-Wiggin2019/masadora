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
import { SQLITE_SCHEMA_SQL } from "./sql-schema.js";

interface SqliteStatement {
  get(...params: unknown[]): Record<string, unknown> | undefined;
  all(...params: unknown[]): Array<Record<string, unknown>>;
  run(...params: unknown[]): { changes?: number | bigint };
}

interface SqliteDatabaseLike {
  exec(sql: string): void;
  prepare(sql: string): SqliteStatement;
  close?: () => void;
}

export interface NodeSqliteAdapterOptions {
  /** File path or `":memory:"` for built-in Node 22+ `node:sqlite`. */
  path?: string;
  /** Optional pre-opened `DatabaseSync` instance. */
  db?: SqliteDatabaseLike;
  initialBalance?: number;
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
 * Zero-external-dependency SQLite repository using Node 22+ built-in `node:sqlite`.
 */
export async function createNodeSqliteRepository(
  options: NodeSqliteAdapterOptions = {},
): Promise<GachaRepositoryPort & { close(): void }> {
  let db: SqliteDatabaseLike;
  if (options.db) {
    db = options.db;
  } else {
    const sqlite = (await import("node:sqlite")) as unknown as {
      DatabaseSync: new (path: string) => SqliteDatabaseLike;
    };
    db = new sqlite.DatabaseSync(options.path ?? ":memory:");
  }
  const initialBalance = options.initialBalance ?? 0;

  db.exec("PRAGMA journal_mode = WAL;");
  db.exec(SQLITE_SCHEMA_SQL);

  const ensureWallet = (userId: string) => {
    db.prepare(
      "INSERT OR IGNORE INTO masadora_wallets (user_id, balance, updated_at) VALUES (?, ?, ?)",
    ).run(userId, initialBalance, new Date().toISOString());
  };

  const readCollection = (userId: string): CollectionState => {
    ensureWallet(userId);
    const wallet = db.prepare("SELECT balance FROM masadora_wallets WHERE user_id = ?").get(userId);
    const giftRows = db
      .prepare("SELECT pack_id, balance FROM masadora_free_packs WHERE user_id = ? AND balance > 0")
      .all(userId);
    const ownedRows = db
      .prepare(
        "SELECT pack_id, card_id, finish, copies, serial_number, first_acquired_at FROM masadora_owned WHERE user_id = ? AND copies > 0 ORDER BY first_acquired_at ASC",
      )
      .all(userId);
    const equippedRows = db
      .prepare("SELECT card_id, finish, pack_id FROM masadora_equipped WHERE user_id = ?")
      .all(userId);

    const freePackBalances: Record<string, number> = {};
    for (const row of giftRows) {
      freePackBalances[String(row.pack_id)] = Number(row.balance ?? 0);
    }

    const owned: OwnedEdition[] = ownedRows.map((row) => ({
      cardId: String(row.card_id),
      finish: String(row.finish),
      packId: String(row.pack_id),
      copies: Number(row.copies ?? 1),
      serialNumber: row.serial_number != null ? Number(row.serial_number) : undefined,
      firstAcquiredAt: String(row.first_acquired_at),
    }));

    const equipped: Record<string, EquippedSelection> = {};
    for (const row of equippedRows) {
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
  };

  return {
    async getCollection(userId) {
      return readCollection(userId);
    },

    async getHistory(userId, limit = 50) {
      const rows = db
        .prepare(
          "SELECT * FROM masadora_openings WHERE user_id = ? ORDER BY created_at DESC LIMIT ?",
        )
        .all(userId, limit);
      return rows.map(rowToOpening);
    },

    async getOpeningByIdempotency(userId, idempotencyKey) {
      const row = db
        .prepare("SELECT * FROM masadora_openings WHERE user_id = ? AND idempotency_key = ?")
        .get(userId, idempotencyKey);
      return row ? rowToOpening(row) : null;
    },

    async recordOpeningAtomic(input: AtomicOpeningInput): Promise<AtomicOpeningOutcome> {
      db.exec("BEGIN IMMEDIATE");
      try {
        ensureWallet(input.userId);
        const existing = db
          .prepare("SELECT * FROM masadora_openings WHERE user_id = ? AND idempotency_key = ?")
          .get(input.userId, input.idempotencyKey);
        if (existing) {
          db.exec("COMMIT");
          const op = rowToOpening(existing);
          if (op.packId !== input.packId) {
            return { status: "conflict", opening: op };
          }
          return {
            status: "replay",
            opening: { ...op, replayed: true },
            collection: readCollection(input.userId),
          };
        }

        if (input.source === "gift") {
          const res = db
            .prepare(
              "UPDATE masadora_free_packs SET balance = balance - 1 WHERE user_id = ? AND pack_id = ? AND balance >= 1",
            )
            .run(input.userId, input.packId);
          if (Number(res.changes ?? 0) !== 1) {
            db.exec("ROLLBACK");
            return { status: "no_gift" };
          }
        } else if (input.source === "currency") {
          const res = db
            .prepare(
              "UPDATE masadora_wallets SET balance = balance - ?, updated_at = ? WHERE user_id = ? AND balance >= ?",
            )
            .run(input.cost, input.createdAt, input.userId, input.cost);
          if (Number(res.changes ?? 0) !== 1) {
            db.exec("ROLLBACK");
            return { status: "insufficient" };
          }
        }

        const stampedCards = input.cards.map((card) => {
          db.prepare(
            "INSERT INTO masadora_serials (pack_id, card_id, finish, next_serial) VALUES (?, ?, ?, 1) ON CONFLICT(pack_id, card_id, finish) DO UPDATE SET next_serial = next_serial + 1",
          ).run(input.packId, card.cardId, card.finish);
          const srow = db
            .prepare(
              "SELECT next_serial FROM masadora_serials WHERE pack_id = ? AND card_id = ? AND finish = ?",
            )
            .get(input.packId, card.cardId, card.finish);
          const serial = Number(srow?.next_serial ?? 1);
          return { ...card, serialNumber: card.serialNumber ?? serial };
        });

        db.prepare(
          "INSERT INTO masadora_openings (opening_id, user_id, pack_id, pack_name, cost, source, idempotency_key, cards_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        ).run(
          input.openingId,
          input.userId,
          input.packId,
          input.packName,
          input.source === "currency" ? input.cost : 0,
          input.source,
          input.idempotencyKey,
          JSON.stringify(stampedCards),
          input.createdAt,
        );

        for (const card of stampedCards) {
          db.prepare(
            "INSERT INTO masadora_owned (user_id, pack_id, card_id, finish, copies, serial_number, first_acquired_at) VALUES (?, ?, ?, ?, 1, ?, ?) ON CONFLICT(user_id, pack_id, card_id, finish) DO UPDATE SET copies = copies + 1",
          ).run(
            input.userId,
            input.packId,
            card.cardId,
            card.finish,
            card.serialNumber ?? null,
            input.createdAt,
          );
        }

        db.exec("COMMIT");
        const opening: OpeningRecord = {
          openingId: input.openingId,
          idempotencyKey: input.idempotencyKey,
          packId: input.packId,
          packName: input.packName,
          cost: input.source === "currency" ? input.cost : 0,
          source: input.source,
          cards: stampedCards,
          createdAt: input.createdAt,
          replayed: false,
        };
        return {
          status: "created",
          opening,
          collection: readCollection(input.userId),
        };
      } catch (error) {
        try {
          db.exec("ROLLBACK");
        } catch {
          /* ignore */
        }
        throw error;
      }
    },

    async equip(userId, request) {
      ensureWallet(userId);
      if (request.finish === null) {
        db.prepare("DELETE FROM masadora_equipped WHERE user_id = ? AND card_id = ?").run(
          userId,
          request.cardId,
        );
      } else {
        const owns = request.packId
          ? db
              .prepare(
                "SELECT 1 FROM masadora_owned WHERE user_id = ? AND card_id = ? AND finish = ? AND pack_id = ? AND copies > 0 LIMIT 1",
              )
              .get(userId, request.cardId, request.finish, request.packId)
          : db
              .prepare(
                "SELECT 1 FROM masadora_owned WHERE user_id = ? AND card_id = ? AND finish = ? AND copies > 0 LIMIT 1",
              )
              .get(userId, request.cardId, request.finish);
        if (!owns) {
          throw new MasadoraError(
            "EDITION_NOT_OWNED",
            `Edition ${request.cardId}/${request.finish} is not owned.`,
          );
        }
        db.prepare(
          "INSERT INTO masadora_equipped (user_id, card_id, finish, pack_id, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(user_id, card_id) DO UPDATE SET finish = excluded.finish, pack_id = excluded.pack_id, updated_at = excluded.updated_at",
        ).run(
          userId,
          request.cardId,
          request.finish,
          request.packId ?? null,
          new Date().toISOString(),
        );
      }
      return readCollection(userId);
    },

    async grantFreePacks(userId, packId, count) {
      ensureWallet(userId);
      const safe = Math.max(0, Math.floor(count));
      db.prepare(
        "INSERT INTO masadora_free_packs (user_id, pack_id, balance) VALUES (?, ?, ?) ON CONFLICT(user_id, pack_id) DO UPDATE SET balance = balance + excluded.balance",
      ).run(userId, packId, safe);
      return readCollection(userId);
    },

    async creditBalance(userId, amount) {
      ensureWallet(userId);
      db.prepare(
        "UPDATE masadora_wallets SET balance = MAX(0, balance + ?), updated_at = ? WHERE user_id = ?",
      ).run(Math.floor(amount), new Date().toISOString(), userId);
      return readCollection(userId);
    },

    close() {
      db.close?.();
    },
  };
}
