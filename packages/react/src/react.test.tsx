import { EFFECT_PRESETS, type OpeningRecord, defineMasadoraConfig } from "@masadora/core";
import { QualityManager } from "@masadora/engine";
import { createLocalSlot, createMemorySnapshotStore } from "@masadora/storage";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  AutoFitCardFrame,
  CardEffectSurface,
  FullArtCardFrame,
  MasadoraProvider,
  MasadoraQualityProvider,
  PackOpeningStage,
  QualityPicker,
  QualitySuggestionBanner,
  UnknownCardSlot,
  useEquippedEdition,
  withCardEffects,
} from "./index.js";

function SampleCard({ name }: { name: string }) {
  return <div className="host-card">{name}</div>;
}

const EnhancedCard = withCardEffects(SampleCard, {
  baseWidth: 375,
  baseHeight: 522,
  scaleCssVar: "--arkNovaZooCardScale",
  resolveEffect: () => "rainbow",
});

function EquippedProbe({ id }: { id: string }) {
  const eq = useEquippedEdition(id);
  return <span>{eq ? eq.finish : "none"}</span>;
}

describe("@masadora/react SSR and HOC rendering", () => {
  it("renders CardEffectSurface, withCardEffects, AutoFitCardFrame, and UnknownCardSlot safely on SSR", () => {
    const html = renderToStaticMarkup(
      <CardEffectSurface effect="holo" aspectRatio="375 / 522">
        <AutoFitCardFrame baseWidth={375} baseHeight={522}>
          <SampleCard name="Cheetah" />
        </AutoFitCardFrame>
      </CardEffectSurface>,
    );
    expect(html).toContain("Cheetah");
    expect(html).toContain('data-shader="holo"');

    const hocHtml = renderToStaticMarkup(<EnhancedCard name="Lion" />);
    expect(hocHtml).toContain("Lion");
    expect(hocHtml).toContain('data-full="true"');

    const unknownHtml = renderToStaticMarkup(<UnknownCardSlot badge="401" />);
    expect(unknownHtml).toContain("401");

    const fullArtHtml = renderToStaticMarkup(
      <FullArtCardFrame artUrl="/art/401.webp" finish="full-art" scrim="dual">
        <SampleCard name="Cheetah Full Art" />
      </FullArtCardFrame>,
    );
    expect(fullArtHtml).toContain('data-masadora-full-art="true"');
    expect(fullArtHtml).toContain('src="/art/401.webp"');
    expect(fullArtHtml).toContain("msd-fullart-scrim");

    const disabledFullArtHtml = renderToStaticMarkup(
      <FullArtCardFrame enabled={false} artUrl="/art/401.webp">
        <SampleCard name="Plain Cheetah" />
      </FullArtCardFrame>,
    );
    expect(disabledFullArtHtml).not.toContain("msd-fullart-frame");
    expect(disabledFullArtHtml).toContain("Plain Cheetah");
  });

  it("provides SSR-safe MasadoraProvider context", () => {
    const cfg = defineMasadoraConfig({
      appId: "ssr-test",
      appName: "SSR Test",
      catalog: [{ id: "401", name: "Cheetah" }],
      packs: [{ id: "p1", name: "Pack 1", cost: 0, cardsPerPack: 1 }],
    });
    const slot = createLocalSlot(cfg, { store: createMemorySnapshotStore() });
    const html = renderToStaticMarkup(
      <MasadoraProvider config={cfg} slot={slot}>
        <EquippedProbe id="401" />
      </MasadoraProvider>,
    );
    expect(html).toContain("none");
  });

  it("renders PackOpeningStage and quality-tier surfaces on SSR at the top tier", () => {
    const opening: OpeningRecord = {
      openingId: "o1",
      idempotencyKey: "k1",
      packId: "p1",
      packName: "Series 1",
      cost: 0,
      source: "free",
      createdAt: "2026-01-01T00:00:00.000Z",
      cards: [
        { cardId: "401", finish: "print", packId: "p1" },
        { cardId: "402", finish: "full-art", packId: "p1", isAltArt: true },
      ],
    };
    const html = renderToStaticMarkup(
      <PackOpeningStage
        opening={opening}
        renderCard={(ed) => <span>{ed.cardId}</span>}
        renderCardBack={() => <span>BACK</span>}
        onClose={() => {}}
      />,
    );
    expect(html).toContain("msd-opening-overlay");
    expect(html).toContain('data-msd-quality="ultra"');
    expect(html).toContain('data-stage="sealed"');

    const lowHtml = renderToStaticMarkup(
      <CardEffectSurface effect={EFFECT_PRESETS.holo} quality="low">
        <span>Low</span>
      </CardEffectSurface>,
    );
    expect(lowHtml).toContain("msd-css-foil");
    expect(lowHtml).not.toContain("msd-foil-canvas");
    expect(lowHtml).toContain("msd-card-shadow");
  });

  it("only shows the quality prompt after a suggestion and lets the player decide", () => {
    const data = new Map<string, string>();
    const manager = new QualityManager({
      storage: {
        getItem: (k) => data.get(k) ?? null,
        setItem: (k, v) => void data.set(k, v),
        removeItem: (k) => void data.delete(k),
      },
      signals: () => ({}),
      watchFoilContextLoss: false,
    });
    const render = () =>
      renderToStaticMarkup(
        <MasadoraQualityProvider manager={manager}>
          <QualitySuggestionBanner />
          <QualityPicker />
        </MasadoraQualityProvider>,
      );
    expect(render()).not.toContain("msd-quality-banner");
    expect(manager.getTier()).toBe("ultra");
    manager.suggest("fps", { fps: 31 });
    expect(manager.getTier()).toBe("ultra");
    // SSR uses the server snapshot; check the client-side state directly.
    expect(manager.getSuggestion()?.to).toBe("high");
    expect(render()).toContain("msd-quality-picker");
  });
});
