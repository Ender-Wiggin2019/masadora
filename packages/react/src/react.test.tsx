import { defineMasadoraConfig } from "@masadora/core";
import { createLocalSlot, createMemorySnapshotStore } from "@masadora/storage";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  AutoFitCardFrame,
  CardEffectSurface,
  FullArtCardFrame,
  MasadoraProvider,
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
});
