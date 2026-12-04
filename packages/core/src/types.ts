/**
 * Core domain types for Masadora collectible card-pack & alt-art infrastructure.
 */

export type ShaderPresetId = "matte" | "satin" | "holo" | "cosmos" | "mythic" | "prism" | "rainbow";

export interface SplashSpec {
  readonly code: string;
  readonly title: string;
  readonly sub: string;
}

export interface EffectProfile {
  readonly id: string;
  readonly label: string;
  readonly enLabel: string;
  readonly shader: ShaderPresetId;
  readonly isFullArt: boolean;
  readonly autoShimmer: boolean;
  readonly accent: string;
  readonly secondary: string;
  readonly glow: string;
  readonly beam: string;
  readonly aura: string;
  readonly burstColors: readonly string[];
  readonly chargeMs: number;
  readonly breakthroughAtMs: number;
  readonly flipMs: number;
  readonly shakeLevel: 0 | 1 | 2 | 3;
  readonly soundTier: 0 | 1 | 2 | 3 | 4;
  readonly spotlight: boolean;
  readonly splash?: SplashSpec | null;
}

export interface CardBase {
  readonly id: string;
  readonly name: string;
  readonly rarity?: string;
  readonly category?: string;
  readonly [key: string]: unknown;
}

export interface FinishTier {
  readonly id: string;
  readonly weight: number;
  readonly label?: string;
  readonly isAltArt?: boolean;
  /** Marks this tier as a full-bleed full-art card (auto-paired with FullArtCardFrame & rainbow foil). */
  readonly isFullArt?: boolean;
  readonly effectId?: string;
}

export type PaymentSource = "currency" | "gift" | "free";

export type DrawPolicyKind =
  | "weighted-with-replacement"
  | "pool-without-replacement"
  | "guaranteed";

export interface DrawContext<TCard extends CardBase = CardBase> {
  readonly catalog: readonly TCard[];
  readonly pack: PackDefinition<TCard>;
  readonly owned?: readonly OwnedEdition[];
  readonly random: () => number;
  readonly pityCount?: number;
}

export type CustomDrawPolicy<TCard extends CardBase = CardBase> = (
  ctx: DrawContext<TCard>,
) => DrawnEdition[] | null;

export interface PackDefinition<TCard extends CardBase = CardBase> {
  readonly id: string;
  readonly name: string;
  readonly subtitle?: string;
  readonly description?: string;
  readonly cost: number;
  readonly cardsPerPack: number;
  readonly coverUrl?: string;
  readonly palette?: readonly string[];
  /** Explicit whitelist of eligible card IDs. If omitted, `filter` or full catalog is used. */
  readonly cardIds?: readonly string[];
  /** Optional predicate to filter cards from catalog. */
  readonly filter?: (card: TCard) => boolean;
  /** Weighted finish tiers (e.g. print/foil/full-art or normal/alt). */
  readonly finishes?: readonly FinishTier[];
  /** Convenience shorthand for 2-finish normal/alt packs when `finishes` is omitted. */
  readonly altChance?: number;
  /** Optional card-level rarity weights (keyed by `card.rarity`). */
  readonly rarityWeights?: Readonly<Record<string, number>>;
  /** Scarcity dampening exponent (`weight / count^exponent`, default 0.58; 0 disables dampening). */
  readonly scarcityExponent?: number;
  /** Built-in draw strategy or custom draw function. */
  readonly drawPolicy?: DrawPolicyKind | CustomDrawPolicy<TCard>;
  /** Fixed card IDs for `guaranteed` starter/event packs. */
  readonly guaranteedCardIds?: readonly string[];
  /** Optional pity counter config guaranteeing a finish in `targetFinishes` after N misses. */
  readonly pity?: {
    readonly threshold: number;
    readonly targetFinishes: readonly string[];
  };
  /** Optional lore/story namespace or metadata. */
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface DrawnEdition {
  readonly cardId: string;
  readonly finish: string;
  readonly packId: string;
  readonly isAltArt?: boolean;
  readonly serialNumber?: number;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface OwnedEdition {
  readonly cardId: string;
  readonly finish: string;
  readonly packId?: string;
  readonly copies: number;
  readonly serialNumber?: number;
  readonly firstAcquiredAt?: string;
}

export interface EquippedSelection {
  readonly cardId: string;
  readonly finish: string;
  readonly packId?: string;
}

export interface OpeningRecord {
  readonly openingId: string;
  readonly idempotencyKey: string;
  readonly packId: string;
  readonly packName: string;
  readonly cost: number;
  readonly source: PaymentSource;
  readonly cards: readonly DrawnEdition[];
  readonly createdAt: string;
  readonly replayed?: boolean;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface SessionUser {
  readonly id: string;
  readonly kind: "guest" | "account";
  readonly username: string | null;
  readonly isAdmin?: boolean;
}

export interface SessionState {
  readonly authenticated: boolean;
  readonly user: SessionUser | null;
  readonly balance: number;
  readonly serverTime?: string;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface CollectionState {
  readonly balance: number;
  readonly freePackBalances: Readonly<Record<string, number>>;
  readonly owned: readonly OwnedEdition[];
  readonly equipped: Readonly<Record<string, EquippedSelection>>;
  readonly revision?: number;
}

export type MasadoraErrorCode =
  | "INSUFFICIENT_BALANCE"
  | "PACK_NOT_FOUND"
  | "PACK_COMPLETE"
  | "EDITION_NOT_OWNED"
  | "IDEMPOTENCY_CONFLICT"
  | "GIFT_UNAVAILABLE"
  | "REWARD_UNAVAILABLE"
  | "UNAUTHORIZED"
  | "INVALID_REQUEST"
  | "OFFLINE"
  | "SERVER_UNHEALTHY"
  | "PRELOAD_FAILED"
  | "PRELOAD_ABORTED";

export class MasadoraError extends Error {
  public readonly code: MasadoraErrorCode;
  public readonly status: number;
  public readonly details?: unknown;

  public constructor(
    code: MasadoraErrorCode,
    message: string,
    options: { status?: number; details?: unknown; cause?: unknown } = {},
  ) {
    super(message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = "MasadoraError";
    this.code = code;
    this.status = options.status ?? defaultStatusForError(code);
    this.details = options.details;
  }
}

function defaultStatusForError(code: MasadoraErrorCode): number {
  switch (code) {
    case "UNAUTHORIZED":
      return 401;
    case "PACK_NOT_FOUND":
      return 404;
    case "INSUFFICIENT_BALANCE":
    case "PACK_COMPLETE":
    case "EDITION_NOT_OWNED":
    case "IDEMPOTENCY_CONFLICT":
    case "GIFT_UNAVAILABLE":
    case "REWARD_UNAVAILABLE":
      return 409;
    case "OFFLINE":
      return 0;
    case "SERVER_UNHEALTHY":
      return 503;
    default:
      return 400;
  }
}

export interface OddsBucket {
  readonly id: string;
  readonly label: string;
  readonly probability: number;
  readonly remainingCount?: number;
}

export interface MasadoraConfig<TCard extends CardBase = CardBase> {
  readonly appId: string;
  readonly appName: string;
  readonly currencyName?: string;
  readonly initialBalance?: number;
  /** Enable full-bleed Full-Art editions & framing by default (defaults to `true`). */
  readonly fullArt?: boolean;
  readonly catalog: readonly TCard[];
  readonly packs: readonly PackDefinition<TCard>[];
  readonly effects?: Readonly<Record<string, EffectProfile>>;
  readonly resolveEffect?: (card: TCard | undefined, finish: string) => EffectProfile;
  readonly resolveCardArtUrl?: (
    cardId: string,
    finish: string,
    tier: "thumb" | "display" | "master",
    packId?: string,
  ) => string | null;
}

export function defineMasadoraConfig<TCard extends CardBase>(
  config: MasadoraConfig<TCard>,
): MasadoraConfig<TCard> {
  return {
    fullArt: true,
    ...config,
  };
}
