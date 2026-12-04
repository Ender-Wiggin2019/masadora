import type { CardBase } from "@masadora/core";
import type { StorageSlot } from "./types.js";

/**
 * Helper for host games with existing API clients (e.g. SETI's `cardArtApi.ts`
 * or custom TRPC/GraphQL endpoints) to plug directly into Masadora UI components.
 */
export function createCustomSlot<TCard extends CardBase = CardBase>(
  id: string,
  implementation: Omit<StorageSlot<TCard>, "id" | "kind">,
): StorageSlot<TCard> {
  return {
    id: `custom:${id}`,
    kind: "custom",
    ...implementation,
  };
}

export interface ModeSwitchPlan {
  readonly from: string;
  readonly to: string;
  readonly changed: boolean;
  readonly requiresConfirmation: boolean;
  readonly applied: boolean;
}

/**
 * Safe mode switcher between isolated storage slots (e.g. `local` vs `server`).
 * Never silently overwrites saves: switching requires explicit `{ confirm: true }`.
 */
export class ModeSwitchManager<TCard extends CardBase = CardBase> {
  private readonly slots: Map<string, StorageSlot<TCard>>;
  private activeId: string;
  private readonly storageKey: string;
  private readonly listeners = new Set<(slotId: string) => void>();

  public constructor(options: {
    slots: Readonly<Record<string, StorageSlot<TCard>>>;
    defaultSlotKey: string;
    storageKey?: string;
  }) {
    this.slots = new Map(Object.entries(options.slots));
    this.storageKey = options.storageKey ?? "masadora:active-slot";
    let saved: string | null = null;
    if (typeof localStorage !== "undefined") {
      try {
        saved = localStorage.getItem(this.storageKey);
      } catch {
        saved = null;
      }
    }
    this.activeId = saved && this.slots.has(saved) ? saved : options.defaultSlotKey;
  }

  public getActiveKey(): string {
    return this.activeId;
  }

  public getActiveSlot(): StorageSlot<TCard> {
    const slot = this.slots.get(this.activeId);
    if (!slot) throw new Error(`Masadora storage slot "${this.activeId}" is not registered.`);
    return slot;
  }

  public switchMode(nextKey: string, opts: { confirm?: boolean } = {}): ModeSwitchPlan {
    if (!this.slots.has(nextKey)) {
      throw new Error(`Unknown Masadora storage slot: "${nextKey}"`);
    }
    const changed = nextKey !== this.activeId;
    if (!changed) {
      return {
        from: this.activeId,
        to: nextKey,
        changed: false,
        requiresConfirmation: false,
        applied: true,
      };
    }
    if (!opts.confirm) {
      return {
        from: this.activeId,
        to: nextKey,
        changed: true,
        requiresConfirmation: true,
        applied: false,
      };
    }
    const prev = this.activeId;
    this.activeId = nextKey;
    if (typeof localStorage !== "undefined") {
      try {
        localStorage.setItem(this.storageKey, nextKey);
      } catch {
        /* ignore */
      }
    }
    this.listeners.forEach((fn) => fn(nextKey));
    return { from: prev, to: nextKey, changed: true, requiresConfirmation: false, applied: true };
  }

  public subscribe(listener: (slotKey: string) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
