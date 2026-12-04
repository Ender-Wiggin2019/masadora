import {
  type CollectionState,
  type EquippedSelection,
  MasadoraError,
  type OpeningRecord,
  type OwnedEdition,
} from "@masadora/core";
import type { AtomicOpeningInput, AtomicOpeningOutcome, GachaRepositoryPort } from "./ports.js";

interface UserBucket {
  balance: number;
  freePackBalances: Record<string, number>;
  owned: OwnedEdition[];
  equipped: Record<string, EquippedSelection>;
  openings: OpeningRecord[];
  revision: number;
}

export class MemoryGachaRepository implements GachaRepositoryPort {
  private readonly users = new Map<string, UserBucket>();
  private readonly serials = new Map<string, number>();
  private readonly initialBalance: number;

  public constructor(options: { initialBalance?: number } = {}) {
    this.initialBalance = options.initialBalance ?? 0;
  }

  private ensure(userId: string): UserBucket {
    let bucket = this.users.get(userId);
    if (!bucket) {
      bucket = {
        balance: this.initialBalance,
        freePackBalances: {},
        owned: [],
        equipped: {},
        openings: [],
        revision: 0,
      };
      this.users.set(userId, bucket);
    }
    return bucket;
  }

  private toState(bucket: UserBucket): CollectionState {
    return {
      balance: bucket.balance,
      freePackBalances: { ...bucket.freePackBalances },
      owned: bucket.owned.map((item) => ({ ...item })),
      equipped: { ...bucket.equipped },
      revision: bucket.revision,
    };
  }

  public async getCollection(userId: string): Promise<CollectionState> {
    return this.toState(this.ensure(userId));
  }

  public async getHistory(userId: string, limit = 50): Promise<readonly OpeningRecord[]> {
    return this.ensure(userId).openings.slice(0, limit);
  }

  public async getOpeningByIdempotency(
    userId: string,
    idempotencyKey: string,
  ): Promise<OpeningRecord | null> {
    return this.ensure(userId).openings.find((op) => op.idempotencyKey === idempotencyKey) ?? null;
  }

  public async recordOpeningAtomic(input: AtomicOpeningInput): Promise<AtomicOpeningOutcome> {
    const bucket = this.ensure(input.userId);
    const existing = bucket.openings.find((op) => op.idempotencyKey === input.idempotencyKey);
    if (existing) {
      if (existing.packId !== input.packId) {
        return { status: "conflict", opening: existing };
      }
      return {
        status: "replay",
        opening: { ...existing, replayed: true },
        collection: this.toState(bucket),
      };
    }

    if (input.source === "gift") {
      if ((bucket.freePackBalances[input.packId] ?? 0) <= 0) {
        return { status: "no_gift" };
      }
      bucket.freePackBalances[input.packId] = (bucket.freePackBalances[input.packId] ?? 1) - 1;
    } else if (input.source === "currency") {
      if (bucket.balance < input.cost) {
        return { status: "insufficient" };
      }
      bucket.balance -= input.cost;
    }

    const cards = input.cards.map((card) => {
      const skey = `${input.packId}:${card.cardId}:${card.finish}`;
      const next = (this.serials.get(skey) ?? 0) + 1;
      this.serials.set(skey, next);
      return { ...card, serialNumber: card.serialNumber ?? next };
    });

    for (const card of cards) {
      const found = bucket.owned.find(
        (item) =>
          item.cardId === card.cardId &&
          item.finish === card.finish &&
          (item.packId ?? input.packId) === input.packId,
      );
      if (found) {
        (found as { copies: number }).copies += 1;
      } else {
        bucket.owned.push({
          cardId: card.cardId,
          finish: card.finish,
          packId: input.packId,
          copies: 1,
          serialNumber: card.serialNumber,
          firstAcquiredAt: input.createdAt,
        });
      }
    }

    const opening: OpeningRecord = {
      openingId: input.openingId,
      idempotencyKey: input.idempotencyKey,
      packId: input.packId,
      packName: input.packName,
      cost: input.source === "currency" ? input.cost : 0,
      source: input.source,
      cards,
      createdAt: input.createdAt,
      replayed: false,
    };

    bucket.openings.unshift(opening);
    bucket.revision += 1;
    return { status: "created", opening, collection: this.toState(bucket) };
  }

  public async equip(
    userId: string,
    request: { readonly cardId: string; readonly finish: string | null; readonly packId?: string },
  ): Promise<CollectionState> {
    const bucket = this.ensure(userId);
    if (request.finish === null) {
      delete bucket.equipped[request.cardId];
    } else {
      const owns = bucket.owned.some(
        (item) =>
          item.cardId === request.cardId &&
          item.finish === request.finish &&
          item.copies > 0 &&
          (request.packId === undefined || item.packId === request.packId),
      );
      if (!owns) {
        throw new MasadoraError(
          "EDITION_NOT_OWNED",
          `Edition ${request.cardId}/${request.finish} is not owned.`,
        );
      }
      bucket.equipped[request.cardId] = {
        cardId: request.cardId,
        finish: request.finish,
        ...(request.packId ? { packId: request.packId } : {}),
      };
    }
    bucket.revision += 1;
    return this.toState(bucket);
  }

  public async grantFreePacks(
    userId: string,
    packId: string,
    count: number,
  ): Promise<CollectionState> {
    const bucket = this.ensure(userId);
    bucket.freePackBalances[packId] = (bucket.freePackBalances[packId] ?? 0) + Math.max(0, count);
    bucket.revision += 1;
    return this.toState(bucket);
  }

  public async creditBalance(userId: string, amount: number): Promise<CollectionState> {
    const bucket = this.ensure(userId);
    bucket.balance = Math.max(0, bucket.balance + amount);
    bucket.revision += 1;
    return this.toState(bucket);
  }
}
