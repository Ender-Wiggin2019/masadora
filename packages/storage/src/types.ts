import type {
  CardBase,
  CollectionState,
  OpeningRecord,
  PackDefinition,
  PaymentSource,
  SessionState,
} from "@masadora/core";

export interface OpenPackRequest {
  readonly packId: string;
  readonly idempotencyKey?: string;
  readonly source?: PaymentSource;
}

export interface OpenPackResponse {
  readonly opening: OpeningRecord;
  readonly collection: CollectionState;
}

export interface EquipRequest {
  readonly cardId: string;
  readonly finish: string | null;
  readonly packId?: string;
}

export interface DailySupplyStatus {
  readonly dateKey: string;
  readonly claimed: boolean;
  readonly rewardBalance: number;
  readonly rewardFreePacks: Readonly<Record<string, number>>;
}

export interface HealthCheckItem {
  readonly name: string;
  readonly ok: boolean;
  readonly detail?: string;
}

export interface HealthReport {
  readonly ok: boolean;
  readonly slotId: string;
  readonly kind: "local" | "remote" | "custom";
  readonly checks: readonly HealthCheckItem[];
  readonly errors: readonly { readonly code: string; readonly message: string }[];
}

export interface SnapshotStore<T> {
  readonly scope: string;
  get(): Promise<T | null>;
  put(snapshot: T): Promise<void>;
  clear(): Promise<void>;
  subscribe(listener: (snapshot: T | null) => void): () => void;
}

/**
 * Pluggable frontend storage/transport slot contract.
 * Swap between pure-browser IndexedDB, in-memory, official HTTP Server, or
 * any custom host backend without touching React UI components.
 */
export interface StorageSlot<TCard extends CardBase = CardBase> {
  readonly id: string;
  readonly kind: "local" | "remote" | "custom";
  getSession(): Promise<SessionState>;
  getCatalog(): Promise<readonly TCard[]>;
  getPacks(): Promise<readonly PackDefinition<TCard>[]>;
  getCollection(): Promise<CollectionState>;
  getHistory(limit?: number): Promise<readonly OpeningRecord[]>;
  openPack(request: OpenPackRequest): Promise<OpenPackResponse>;
  equip?(request: EquipRequest): Promise<CollectionState>;
  getDailySupply?(): Promise<DailySupplyStatus>;
  claimDailySupply?(packId?: string): Promise<{
    readonly status: DailySupplyStatus;
    readonly collection: CollectionState;
  }>;
  grantFreePacks?(packId: string, count: number): Promise<CollectionState>;
  exportBackup?(): Promise<string>;
  importBackup?(json: string): Promise<CollectionState>;
  validate?(): Promise<HealthReport>;
  subscribe?(listener: () => void): () => void;
}
