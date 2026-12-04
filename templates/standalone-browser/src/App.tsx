import React, { useMemo, useState } from "react";
import { EFFECT_PRESETS, type OpeningRecord } from "@masadora/core";
import {
  CardEffectSurface,
  CollectorBinder,
  MasadoraProvider,
  PackOpeningStage,
  PackShowcase3D,
  useMasadora,
} from "@masadora/react";
import "@masadora/react/styles.css";
import { createLocalSlot } from "@masadora/storage";
import { masadoraConfig, type DemoCard } from "./masadora.config";

function CustomCardFace({ card, isAlt }: { card: DemoCard; isAlt: boolean }) {
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        padding: 16,
        boxSizing: "border-box",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        color: "#fff",
        background: isAlt
          ? `linear-gradient(145deg, ${card.accent}, #1c1030 70%)`
          : `linear-gradient(155deg, #252c28, #111614)`,
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, opacity: 0.85 }}>
        <span>#{card.id}</span>
        <span>{isAlt ? "FULL ART" : card.rarity.toUpperCase()}</span>
      </div>
      <div>
        <strong style={{ display: "block", fontSize: 18 }}>{card.name}</strong>
        <p style={{ margin: "6px 0 0", fontSize: 12, opacity: 0.85 }}>{card.description}</p>
      </div>
    </div>
  );
}

function ShopView() {
  const { config, collection, openPack, busy } = useMasadora<DemoCard>();
  const [activeOpening, setActiveOpening] = useState<OpeningRecord | null>(null);
  const pack = config.packs[0]!;
  const byId = useMemo(() => new Map(config.catalog.map((c) => [c.id, c])), [config.catalog]);

  const handleOpen = async () => {
    const res = await openPack({ packId: pack.id });
    setActiveOpening(res.opening);
  };

  return (
    <main style={{ maxWidth: 960, margin: "0 auto", padding: 24, fontFamily: "system-ui" }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h1>{config.appName}</h1>
        <strong>Balance: {collection.balance} {config.currencyName}</strong>
      </header>

      <section style={{ display: "flex", gap: 32, alignItems: "center", margin: "24px 0" }}>
        <PackShowcase3D alt={pack.name} onClick={handleOpen} disabled={busy} />
        <div>
          <h2>{pack.name}</h2>
          <p>{pack.description}</p>
          <button type="button" onClick={handleOpen} disabled={busy}>
            Open Pack ({pack.cost} {config.currencyName})
          </button>
        </div>
      </section>

      <CollectorBinder
        items={config.catalog.map((card) => ({
          id: card.id,
          badge: `#${card.id}`,
          owned: collection.owned.some((o) => o.cardId === card.id),
        }))}
        renderCard={(item, { lite }) => {
          const card = byId.get(item.id)!;
          const isAlt = collection.owned.some((o) => o.cardId === item.id && o.finish === "alt");
          const effect = config.resolveEffect?.(card, isAlt ? "alt" : "normal") ?? EFFECT_PRESETS.matte;
          return (
            <CardEffectSurface effect={effect} lite={lite} tilt={!lite}>
              <CustomCardFace card={card} isAlt={isAlt} />
            </CardEffectSurface>
          );
        }}
      />

      {activeOpening ? (
        <PackOpeningStage
          opening={activeOpening}
          resolveEffect={(ed) => config.resolveEffect?.(byId.get(ed.cardId), ed.finish) ?? EFFECT_PRESETS.matte}
          renderCard={(ed) => <CustomCardFace card={byId.get(ed.cardId)!} isAlt={Boolean(ed.isAltArt)} />}
          renderCardBack={() => (
            <div style={{ width: "100%", height: "100%", background: "#14201c", display: "grid", placeItems: "center", color: "#e8c872", fontWeight: 700 }}>
              MASADORA
            </div>
          )}
          onClose={() => setActiveOpening(null)}
        />
      ) : null}
    </main>
  );
}

export default function App() {
  const slot = useMemo(
    () =>
      createLocalSlot(masadoraConfig, {
        starterFreePacks: { "starter-series": 2 },
        dailySupply: { defaultPackId: "starter-series", packsPerClaim: 2, rewardBalance: 20 },
      }),
    [],
  );

  return (
    <MasadoraProvider config={masadoraConfig} slot={slot}>
      <ShopView />
    </MasadoraProvider>
  );
}
