import type {
  CollectionState,
  DrawnEdition,
  OpeningRecord,
  PaymentSource,
  SessionUser,
} from "@masadora/core";

export interface AtomicOpeningInput {
  readonly openingId: string;
  readonly userId: string;
  readonly packId: string;
  readonly packName: string;
  readonly cost: number;
  readonly source: PaymentSource;
  readonly idempotencyKey: string;
  readonly cards: readonly DrawnEdition[];
  readonly createdAt: string;
}

export interface AtomicOpeningOutcome {
  readonly status: "created" | "replay" | "conflict" | "insufficient" | "no_gift";
  readonly opening?: OpeningRecord;
  readonly collection?: CollectionState;
}

export interface GachaRepositoryPort {
  getCollection(userId: string): Promise<CollectionState>;
  getHistory(userId: string, limit?: number): Promise<readonly OpeningRecord[]>;
  getOpeningByIdempotency(userId: string, idempotencyKey: string): Promise<OpeningRecord | null>;
  recordOpeningAtomic(input: AtomicOpeningInput): Promise<AtomicOpeningOutcome>;
  equip(
    userId: string,
    request: { readonly cardId: string; readonly finish: string | null; readonly packId?: string },
  ): Promise<CollectionState>;
  grantFreePacks(userId: string, packId: string, count: number): Promise<CollectionState>;
  creditBalance(userId: string, amount: number): Promise<CollectionState>;
}

export interface AuthPort {
  resolveUser(request: Request): Promise<SessionUser | null>;
}
