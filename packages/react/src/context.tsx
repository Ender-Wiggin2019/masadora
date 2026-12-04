import type {
  CardBase,
  CollectionState,
  EquippedSelection,
  MasadoraConfig,
  OpeningRecord,
  PackDefinition,
} from "@masadora/core";
import type {
  DailySupplyStatus,
  EquipRequest,
  OpenPackRequest,
  OpenPackResponse,
  StorageSlot,
} from "@masadora/storage";
import type React from "react";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

export interface MasadoraContextValue<TCard extends CardBase = CardBase> {
  readonly config: MasadoraConfig<TCard>;
  readonly slot: StorageSlot<TCard>;
  readonly ready: boolean;
  readonly busy: boolean;
  readonly collection: CollectionState;
  readonly history: readonly OpeningRecord[];
  readonly dailySupply: DailySupplyStatus | null;
  readonly error: Error | null;
  refresh(): Promise<void>;
  openPack(request: OpenPackRequest): Promise<OpenPackResponse>;
  equip(request: EquipRequest): Promise<CollectionState>;
  claimDailySupply(packId?: string): Promise<void>;
  exportBackup(): Promise<string>;
  importBackup(json: string): Promise<void>;
  getPack(packId: string): PackDefinition<TCard> | undefined;
}

const EMPTY_COLLECTION: CollectionState = {
  balance: 0,
  freePackBalances: {},
  owned: [],
  equipped: {},
};

const MasadoraContext = createContext<MasadoraContextValue<CardBase> | null>(null);

export interface MasadoraProviderProps<TCard extends CardBase> {
  config: MasadoraConfig<TCard>;
  slot: StorageSlot<TCard>;
  children: React.ReactNode;
}

export function MasadoraProvider<TCard extends CardBase>({
  config,
  slot,
  children,
}: MasadoraProviderProps<TCard>): React.JSX.Element {
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [collection, setCollection] = useState<CollectionState>(EMPTY_COLLECTION);
  const [history, setHistory] = useState<readonly OpeningRecord[]>([]);
  const [dailySupply, setDailySupply] = useState<DailySupplyStatus | null>(null);
  const [error, setError] = useState<Error | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [col, hist, daily] = await Promise.all([
        slot.getCollection(),
        slot.getHistory(50),
        slot.getDailySupply ? slot.getDailySupply() : Promise.resolve(null),
      ]);
      setCollection(col);
      setHistory(hist);
      setDailySupply(daily);
      setError(null);
      setReady(true);
    } catch (err) {
      setError(err instanceof Error ? err : new Error(String(err)));
      setReady(true);
    }
  }, [slot]);

  useEffect(() => {
    void refresh();
    const unsub = slot.subscribe?.(() => {
      void refresh();
    });
    return () => {
      unsub?.();
    };
  }, [refresh, slot]);

  const openPack = useCallback(
    async (request: OpenPackRequest) => {
      setBusy(true);
      try {
        const res = await slot.openPack(request);
        setCollection(res.collection);
        const hist = await slot.getHistory(50);
        setHistory(hist);
        setError(null);
        return res;
      } catch (err) {
        const e = err instanceof Error ? err : new Error(String(err));
        setError(e);
        throw e;
      } finally {
        setBusy(false);
      }
    },
    [slot],
  );

  const equip = useCallback(
    async (request: EquipRequest) => {
      if (!slot.equip) {
        throw new Error("Active Masadora storage slot does not support equip().");
      }
      setBusy(true);
      try {
        const next = await slot.equip(request);
        setCollection(next);
        setError(null);
        return next;
      } catch (err) {
        const e = err instanceof Error ? err : new Error(String(err));
        setError(e);
        throw e;
      } finally {
        setBusy(false);
      }
    },
    [slot],
  );

  const claimDailySupply = useCallback(
    async (packId?: string) => {
      if (!slot.claimDailySupply) return;
      setBusy(true);
      try {
        const res = await slot.claimDailySupply(packId);
        setCollection(res.collection);
        setDailySupply(res.status);
        setError(null);
      } catch (err) {
        const e = err instanceof Error ? err : new Error(String(err));
        setError(e);
        throw e;
      } finally {
        setBusy(false);
      }
    },
    [slot],
  );

  const exportBackup = useCallback(async () => {
    if (!slot.exportBackup) {
      throw new Error("Active storage slot does not support exportBackup().");
    }
    return slot.exportBackup();
  }, [slot]);

  const importBackup = useCallback(
    async (json: string) => {
      if (!slot.importBackup) {
        throw new Error("Active storage slot does not support importBackup().");
      }
      setBusy(true);
      try {
        const next = await slot.importBackup(json);
        setCollection(next);
        const hist = await slot.getHistory(50);
        setHistory(hist);
        setError(null);
      } finally {
        setBusy(false);
      }
    },
    [slot],
  );

  const getPack = useCallback(
    (packId: string) => config.packs.find((p) => p.id === packId),
    [config.packs],
  );

  const value = useMemo<MasadoraContextValue<TCard>>(
    () => ({
      config,
      slot,
      ready,
      busy,
      collection,
      history,
      dailySupply,
      error,
      refresh,
      openPack,
      equip,
      claimDailySupply,
      exportBackup,
      importBackup,
      getPack,
    }),
    [
      config,
      slot,
      ready,
      busy,
      collection,
      history,
      dailySupply,
      error,
      refresh,
      openPack,
      equip,
      claimDailySupply,
      exportBackup,
      importBackup,
      getPack,
    ],
  );

  return (
    <MasadoraContext.Provider value={value as unknown as MasadoraContextValue<CardBase>}>
      {children}
    </MasadoraContext.Provider>
  );
}

export function useMasadora<TCard extends CardBase = CardBase>(): MasadoraContextValue<TCard> {
  const ctx = useContext(MasadoraContext);
  if (!ctx) {
    throw new Error("useMasadora() must be used inside <MasadoraProvider>.");
  }
  return ctx as unknown as MasadoraContextValue<TCard>;
}

/**
 * Safe hook usable anywhere in the host app (returns null if outside provider)
 * to read whether a card currently has an equipped alt-art / foil edition.
 */
export function useEquippedEdition(cardId: string): EquippedSelection | null {
  const ctx = useContext(MasadoraContext);
  if (!ctx || !ctx.ready) return null;
  return ctx.collection.equipped[String(cardId)] ?? null;
}

/**
 * Check if a specific card edition is owned by the current player.
 */
export function useOwnedEditions(cardId: string) {
  const ctx = useContext(MasadoraContext);
  return useMemo(() => {
    if (!ctx) return [];
    return ctx.collection.owned.filter((item) => item.cardId === String(cardId) && item.copies > 0);
  }, [ctx, cardId]);
}
