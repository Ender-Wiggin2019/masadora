import {
  type CardBase,
  type CollectionState,
  type MasadoraConfig,
  MasadoraError,
  type OpeningRecord,
  type PaymentSource,
  drawPack,
} from "@masadora/core";
import type { GachaRepositoryPort } from "./ports.js";

function randomUuid(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  return `op-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export class GachaService<TCard extends CardBase = CardBase> {
  private readonly config: MasadoraConfig<TCard>;
  private readonly repo: GachaRepositoryPort;
  private readonly random: () => number;
  private readonly now: () => Date;

  public constructor(options: {
    config: MasadoraConfig<TCard>;
    repository: GachaRepositoryPort;
    random?: () => number;
    now?: () => Date;
  }) {
    this.config = options.config;
    this.repo = options.repository;
    this.random = options.random ?? Math.random;
    this.now = options.now ?? (() => new Date());
  }

  public getCatalog(): readonly TCard[] {
    return this.config.catalog;
  }

  public getPacks() {
    return this.config.packs;
  }

  public getCollection(userId: string): Promise<CollectionState> {
    return this.repo.getCollection(userId);
  }

  public getHistory(userId: string, limit = 50): Promise<readonly OpeningRecord[]> {
    return this.repo.getHistory(userId, limit);
  }

  public async openPack(
    userId: string,
    input: {
      readonly packId: string;
      readonly idempotencyKey?: string;
      readonly source?: PaymentSource;
    },
  ): Promise<{ readonly opening: OpeningRecord; readonly collection: CollectionState }> {
    const pack = this.config.packs.find((p) => p.id === input.packId);
    if (!pack) {
      throw new MasadoraError("PACK_NOT_FOUND", `Unknown pack: ${input.packId}`);
    }

    const idempotencyKey = input.idempotencyKey?.trim() || randomUuid();
    const existing = await this.repo.getOpeningByIdempotency(userId, idempotencyKey);
    if (existing) {
      if (existing.packId !== pack.id) {
        throw new MasadoraError(
          "IDEMPOTENCY_CONFLICT",
          "Idempotency key was already used for another pack.",
        );
      }
      return {
        opening: { ...existing, replayed: true },
        collection: await this.repo.getCollection(userId),
      };
    }

    const collection = await this.repo.getCollection(userId);
    const source: PaymentSource =
      input.source ??
      ((collection.freePackBalances[pack.id] ?? 0) > 0
        ? "gift"
        : pack.cost === 0
          ? "free"
          : "currency");

    const drawn = drawPack({
      catalog: this.config.catalog,
      pack,
      owned: collection.owned,
      random: this.random,
    });
    if (!drawn || drawn.length === 0) {
      throw new MasadoraError(
        "PACK_COMPLETE",
        `All available editions in pack "${pack.name}" are already owned.`,
      );
    }

    const outcome = await this.repo.recordOpeningAtomic({
      openingId: randomUuid(),
      userId,
      packId: pack.id,
      packName: pack.name,
      cost: pack.cost,
      source,
      idempotencyKey,
      cards: drawn,
      createdAt: this.now().toISOString(),
    });

    if (outcome.status === "conflict") {
      throw new MasadoraError(
        "IDEMPOTENCY_CONFLICT",
        "Idempotency key was already used for another pack.",
      );
    }
    if (outcome.status === "insufficient") {
      throw new MasadoraError("INSUFFICIENT_BALANCE", "Insufficient balance to open this pack.");
    }
    if (outcome.status === "no_gift") {
      throw new MasadoraError("GIFT_UNAVAILABLE", "No free gift pack available for this pack.");
    }

    return {
      opening: outcome.opening!,
      collection: outcome.collection ?? (await this.repo.getCollection(userId)),
    };
  }

  public equip(
    userId: string,
    request: { readonly cardId: string; readonly finish: string | null; readonly packId?: string },
  ): Promise<CollectionState> {
    return this.repo.equip(userId, request);
  }
}
