# masadora

Part of **[Masadora（玛莎多拉）](https://github.com/Ender-Wiggin2019/masadora)** — AI-Native Collectible Card-Pack & Holographic Full-Art Infrastructure + SDK.

Official Masadora CLI: scaffold starter projects (`masadora init`), export & verify WebP artwork derivatives (`masadora art export` / `art verify`), simulate pack odds (`masadora odds sim`), and install official AI Agent Skills (`masadora skills install`).

## Install

```bash
npx masadora skills install --target project
```

## Usage

```ts
npx masadora init my-card-packs --template standalone-browser
npx masadora art export ./art-masters/series-1 --out ./public/art/masadora/series-1
npx masadora art verify ./public/art/masadora/series-1 --alpha pack.webp
npx masadora skills install --target project
```

## Documentation & Live Previews

See the main repository for live screenshots, architecture docs, Full-Art framing guide, and official AI Agent Skills:
https://github.com/Ender-Wiggin2019/masadora

## License

MIT
