# Masadora Embedded Next.js Template (Pure-Browser Alt-Art Drop-In)

Drop Masadora into an existing **Next.js (Pages or App Router, React 18/19)** card site without modifying backend databases:

1. Import `@masadora/react/styles.css` in `_app.tsx` or `layout.tsx`.
2. Wrap the app in `<MasadoraProvider config={config} slot={localSlot}>`.
3. Enhance your existing card component with `<AutoFitCardFrame>` + `<CardEffectSurface>` (or `withCardEffects`) and call `useEquippedEdition(card.id)` so equipped alt art renders automatically across your site.
4. Mount `<PackOpeningStage>` and `<CollectorBinder>` inside a `/packs` page (wrapped with `next/dynamic(..., { ssr: false })` if you want zero SSR bundle overhead).
5. When ready for cloud sync later, swap `createLocalSlot(...)` for `createHttpSlot({ baseUrl: "/api/masadora" })` backed by `@masadora/server`.
