---
name: masadora-art-studio
description: Art direction, prompt authoring, pilot testing, bitmap generation, derivative WebP export, and automated QA verification for Masadora card-pack covers, normal & full-art card illustrations, card backs, and opening tabletop scenes. Defaults to using the installed `imagegen` skill; if unavailable, explicitly asks the user before choosing an alternative.
---

# Masadora Art Studio — Cohesive Card & Pack Art Pipeline

Use this skill whenever generating or refreshing visual assets for a Masadora card-pack series.

## 1. Image Generation Tool Policy (Mandatory)

Follow this exact resolution order for all raster image generation:

1. **Default — `imagegen` skill**:
   - Check whether the `imagegen` skill is available in the current agent runtime.
   - When available, invoke the `imagegen` skill following its own rules (prefer built-in `image_gen` tool; explicitly request transparent background with preserved alpha for booster pack covers; move/copy selected outputs into the project workspace asset folder and never leave project-referenced assets inside temporary/system output directories).
2. **Fallback — Ask the User**:
   - If the `imagegen` skill is **not** installed or cannot be invoked in the current environment, **STOP and ask the user** how they want to generate images (for example: another installed image generation subagent/tool, an API/CLI they prefer, user-provided illustrations, or temporary SVG/placeholder art so the interactive Masadora integration can be tested first).
   - Never silently switch to an unauthorized third-party script or fabricate non-existent image URLs.

## 2. Plan Every Card Before Generating a Single Pixel

Read the host game's card catalog and produce a concise **1-line Art Brief** for every card in the series:

```text
<Card ID> <Card Name> | Mechanics -> Scene / Event -> Thumbnail Must-Read Silhouette -> UI Safe Zones
```

Rules for strong collectible card art:
- **Pure artwork only**: Never bake card frames, cost numbers, game icons, or rules text into the generated illustration — the host card component renders typography and icons crisply on top.
- **Readable at thumbnail size**: Avoid cluttered micro-details that turn to mud at 160px wide. Anchor each illustration with 1 clear focal subject, clean lighting hierarchy, and decisive color contrast.
- **Respect host UI safe zones**: Check where the host card places top-left costs, top-right tags, title bar, and bottom rules box. Keep those regions calm (soft sky, water, dark vignette, or clean studio gradient) so icons and text stay effortlessly legible.

## 3. Asset Types & Aspect Specifications

Consult [references/art-specs.md](references/art-specs.md) for concrete dimensions. Every complete series typically includes:

1. **Normal / Window Alt Art** (horizontal/window composition matching the host card's art box, e.g., `4:3` or `450 × 324`):
   - Compose specifically for the window rather than blindly center-cropping a tall portrait if cropping would clip key visual clues.
2. **Full-Art Bleed Illustration** (vertical card aspect matching host card, e.g., `375 × 522`, `560 × 780`, or `2048 × 2947`):
   - Extends edge-to-edge behind translucent rules panels; leave darker or cleaner contrast behind white/light overlay text.
3. **Transparent Booster Pack Cover** (vertical `2:3`, e.g., `560 × 840` or `640 × 960`, **transparent PNG/WebP with alpha**):
   - Front-facing metallic foil pouch with crimped top/bottom seals, subtle foil folds, a hero motif pulled from the series, and bold title legible even at `48px` rail thumbnail width.
   - Keep the top ~17% crimp strip clear of critical hero faces because `<TearablePack>` tears horizontally across that seam!
4. **Card Back & Tabletop Backdrop**:
   - Card back matching host aspect ratio;
   - Opening table backdrop in desktop (`16:9`) and optionally mobile (`9:16`) framing.

## 4. Pilot-First Gate (Never Batch Blindly)

1. Generate **1 booster pack cover** and **2–3 cards with the tightest UI overlays** first.
2. Place them directly into the host project's real card component (`<BaseAnimalCard>`, `<CardRender>`, `<CardFace>`, etc.) and inspect side-by-side at both desktop and mobile sizes.
3. Confirm:
   - Pack cover has true alpha transparency and clean silhouette for `--msd-pack-mask`;
   - Rules text, costs, and icons read clearly over full-art backgrounds;
   - Visual style feels cohesive across cards.
4. Only after the pilot looks sharp, generate the remaining cards in the series.

## 5. Export Derivatives & Automated QA

Keep high-res masters outside `public/` (or in `art-masters/`), then run Masadora's CLI to generate Retina-crisp WebP derivatives and validate integrity:

```sh
npx masadora art export ./art-masters/<pack-id> --out ./public/art/masadora/<pack-id> --thumb 480 --display 896
npx masadora art verify ./public/art/masadora/<pack-id>/display --min-width 480
npx masadora art verify ./public/art/masadora/<pack-id> --alpha pack.webp
```

Verify that:
- Every card ID in `masadora.config.ts` resolves to an existing, decodable WebP;
- `pack.webp` passes `--alpha pack.webp` (VP8X/VP8L alpha bit set);
- Zero duplicate SHA-256 hashes exist across distinct cards;
- Total pack asset weight fits the host app's performance budget.
