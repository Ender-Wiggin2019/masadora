import { defaultPreloader, defaultSoundEngine } from "@masadora/engine";
import type React from "react";
import { useEffect, useMemo, useState } from "react";
import { UnknownCardSlot } from "./CardEffectSurface.js";
import { useQualityProfile } from "./quality.js";

export interface BinderItem {
  readonly id: string;
  readonly badge?: string;
  readonly owned: boolean;
  readonly previewUrl?: string;
}

export interface CollectorBinderProps<TItem extends BinderItem> {
  items: readonly TItem[];
  /** Cards per single page (desktop shows 2 pages = `perPage * 2` per spread). */
  perPage?: number;
  aspectRatio?: string;
  spoilerFree?: boolean;
  defaultView?: "book" | "grid";
  renderCard: (item: TItem, opts: { lite: boolean }) => React.ReactNode;
  renderUnknown?: (item: TItem) => React.ReactNode;
  onSelectItem?: (item: TItem) => void;
  toolbarLeft?: React.ReactNode;
  labels?: {
    bookView?: string;
    gridView?: string;
    prevPage?: string;
    nextPage?: string;
    unknownTitle?: string;
    unknownSubtitle?: string;
  };
}

export function CollectorBinder<TItem extends BinderItem>({
  items,
  perPage = 6,
  aspectRatio = "2048 / 2947",
  spoilerFree = true,
  defaultView = "book",
  renderCard,
  renderUnknown,
  onSelectItem,
  toolbarLeft,
  labels = {},
}: CollectorBinderProps<TItem>): React.JSX.Element {
  const quality = useQualityProfile();
  const [view, setView] = useState<"book" | "grid">(defaultView);
  const [spreadIndex, setSpreadIndex] = useState(0);

  const perSpread = perPage * 2;
  const totalSpreads = Math.max(1, Math.ceil(items.length / perSpread));
  const safeSpread = Math.min(spreadIndex, totalSpreads - 1);

  const spreadItems = useMemo(() => {
    const start = safeSpread * perSpread;
    return items.slice(start, start + perSpread);
  }, [items, perSpread, safeSpread]);

  const leftPage = spreadItems.slice(0, perPage);
  const rightPage = spreadItems.slice(perPage, perSpread);

  // Adjacent spread image warming (Greed Island zero-jank binder optimization).
  // Runs in idle time and is skipped on data-saver / low tiers.
  useEffect(() => {
    if (view !== "book" || !quality.idleWarm) return;
    const nextStart = (safeSpread + 1) * perSpread;
    const prevStart = Math.max(0, (safeSpread - 1) * perSpread);
    const urls: string[] = [];
    for (const slice of [
      items.slice(nextStart, nextStart + perSpread),
      safeSpread > 0 ? items.slice(prevStart, prevStart + perSpread) : [],
    ]) {
      for (const item of slice) {
        if (item.owned && item.previewUrl) urls.push(item.previewUrl);
      }
    }
    if (urls.length === 0) return;
    return defaultPreloader.warmIdle(urls, { batchSize: 3 });
  }, [items, perSpread, quality.idleWarm, safeSpread, view]);

  const renderSlot = (item: TItem) => {
    const locked = spoilerFree && !item.owned;
    return (
      <button
        key={item.id}
        type="button"
        className="msd-binder-pocket"
        disabled={locked || !onSelectItem}
        onClick={() => {
          if (!locked && onSelectItem) {
            defaultSoundEngine.playClick();
            onSelectItem(item);
          }
        }}
      >
        {locked ? (
          renderUnknown ? (
            renderUnknown(item)
          ) : (
            <UnknownCardSlot
              badge={item.badge ?? item.id}
              title={labels.unknownTitle ?? "未发现"}
              subtitle={labels.unknownSubtitle ?? "开包解锁"}
              aspectRatio={aspectRatio}
            />
          )
        ) : (
          renderCard(item, { lite: true })
        )}
      </button>
    );
  };

  return (
    <div className="msd-binder-shell">
      <div className="msd-binder-toolbar">
        <div>{toolbarLeft}</div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <button
            type="button"
            className="msd-tear-pill"
            style={{ cursor: "pointer", opacity: view === "book" ? 1 : 0.65 }}
            onClick={() => {
              defaultSoundEngine.playClick();
              setView("book");
            }}
          >
            {labels.bookView ?? "集卡书"}
          </button>
          <button
            type="button"
            className="msd-tear-pill"
            style={{ cursor: "pointer", opacity: view === "grid" ? 1 : 0.65 }}
            onClick={() => {
              defaultSoundEngine.playClick();
              setView("grid");
            }}
          >
            {labels.gridView ?? "画廊"}
          </button>
        </div>
      </div>

      {view === "grid" ? (
        <div className="msd-binder-grid">{items.map(renderSlot)}</div>
      ) : (
        <>
          <div className="msd-binder-spread">
            <div className="msd-binder-page">{leftPage.map(renderSlot)}</div>
            <div className="msd-binder-page">{rightPage.map(renderSlot)}</div>
          </div>

          {totalSpreads > 1 ? (
            <div
              style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 14 }}
            >
              <button
                type="button"
                className="msd-tear-pill"
                disabled={safeSpread === 0}
                style={{ cursor: safeSpread === 0 ? "not-allowed" : "pointer" }}
                onClick={() => {
                  defaultSoundEngine.playPageTurn();
                  setSpreadIndex((s) => Math.max(0, s - 1));
                }}
              >
                ← {labels.prevPage ?? "上一页"}
              </button>
              <span style={{ fontSize: 13, opacity: 0.8 }}>
                {safeSpread + 1} / {totalSpreads}
              </span>
              <button
                type="button"
                className="msd-tear-pill"
                disabled={safeSpread >= totalSpreads - 1}
                style={{ cursor: safeSpread >= totalSpreads - 1 ? "not-allowed" : "pointer" }}
                onClick={() => {
                  defaultSoundEngine.playPageTurn();
                  setSpreadIndex((s) => Math.min(totalSpreads - 1, s + 1));
                }}
              >
                {labels.nextPage ?? "下一页"} →
              </button>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
