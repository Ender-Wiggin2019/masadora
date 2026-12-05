import {
  type DrawnEdition,
  EFFECT_PRESETS,
  type EffectProfile,
  type OpeningRecord,
  type RarityTellMode,
  type ShaderPresetId,
} from "@masadora/core";
import { defaultQualityManager, defaultSoundEngine } from "@masadora/engine";
import {
  CardEffectSurface,
  FullArtCardFrame,
  MasadoraQualityProvider,
  PackOpeningStage,
  QualityPicker,
  QualitySuggestionBanner,
  useQualityState,
} from "@masadora/react";
import "@masadora/react/styles.css";
import { StrictMode, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "./playground.css";

/* ------------------------------ demo catalog ------------------------------ */

type Finish = ShaderPresetId | "full-art";

interface DemoCard {
  id: string;
  name: string;
  en: string;
  hue: number;
}

const CATALOG: DemoCard[] = [
  { id: "001", name: "晨曦狮鹫", en: "Dawn Griffin", hue: 38 },
  { id: "002", name: "潮汐鲸歌", en: "Tidecaller", hue: 198 },
  { id: "003", name: "苔背古龟", en: "Mossback", hue: 128 },
  { id: "004", name: "星砂狐", en: "Stardust Fox", hue: 268 },
  { id: "005", name: "熔核巨像", en: "Magma Colossus", hue: 14 },
  { id: "006", name: "霜羽夜枭", en: "Frost Owl", hue: 210 },
  { id: "007", name: "雷鸣角鹿", en: "Thunder Stag", hue: 52 },
  { id: "008", name: "幻月水母", en: "Moon Jelly", hue: 300 },
  { id: "009", name: "沙海旅者", en: "Dune Walker", hue: 30 },
  { id: "010", name: "极光鲸鲨", en: "Aurora Shark", hue: 172 },
];

const byId = new Map(CATALOG.map((c) => [c.id, c]));

const FINISH_EFFECT: Record<Finish, EffectProfile> = {
  matte: EFFECT_PRESETS.matte,
  satin: EFFECT_PRESETS.satin,
  holo: EFFECT_PRESETS.holo,
  prism: EFFECT_PRESETS.prism,
  cosmos: EFFECT_PRESETS.cosmos,
  mythic: EFFECT_PRESETS.mythic,
  rainbow: EFFECT_PRESETS.rainbow,
  "full-art": EFFECT_PRESETS.rainbow,
};

const effectFor = (edition: DrawnEdition): EffectProfile =>
  FINISH_EFFECT[edition.finish as Finish] ?? EFFECT_PRESETS.matte;

/* ------------------------- procedural SVG artwork ------------------------- */

function svgUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function artFor(card: DemoCard, full: boolean): string {
  const h = card.hue;
  const w = 600;
  const hgt = full ? 864 : 420;
  const sunY = full ? 300 : 150;
  const ridge = (y: number, amp: number, seed: number) => {
    let d = `M0 ${hgt} L0 ${y}`;
    for (let x = 0; x <= w; x += 50) {
      const yy = y + Math.sin((x + seed * 37) / 70) * amp + Math.cos((x + seed * 11) / 33) * amp * 0.4;
      d += ` L${x} ${yy.toFixed(1)}`;
    }
    return `${d} L${w} ${hgt} Z`;
  };
  const stars = Array.from({ length: full ? 40 : 18 }, (_, i) => {
    const x = (i * 97 + Number(card.id) * 31) % w;
    const y = (i * 53 + Number(card.id) * 17) % (sunY + 40);
    return `<circle cx="${x}" cy="${y}" r="${(i % 3) * 0.6 + 0.8}" fill="#fff" opacity="${0.35 + (i % 4) * 0.15}"/>`;
  }).join("");
  return svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${hgt}" preserveAspectRatio="xMidYMid slice">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="hsl(${h + 200},55%,14%)"/>
      <stop offset="0.55" stop-color="hsl(${h + 230},50%,30%)"/>
      <stop offset="1" stop-color="hsl(${h},70%,58%)"/>
    </linearGradient>
    <radialGradient id="sun" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#fff8e0"/>
      <stop offset="0.45" stop-color="hsl(${h},95%,70%)"/>
      <stop offset="1" stop-color="hsl(${h},95%,60%)" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${w}" height="${hgt}" fill="url(#sky)"/>
  ${stars}
  <circle cx="${w * 0.62}" cy="${sunY}" r="${full ? 150 : 90}" fill="url(#sun)"/>
  <path d="${ridge(hgt * 0.58, 26, 1)}" fill="hsl(${h + 210},35%,24%)" opacity="0.9"/>
  <path d="${ridge(hgt * 0.7, 20, 2)}" fill="hsl(${h + 190},40%,16%)"/>
  <path d="${ridge(hgt * 0.82, 14, 3)}" fill="hsl(${h + 170},45%,9%)"/>
  <g transform="translate(${w * 0.36} ${hgt * 0.5})" fill="none" stroke="hsl(${h},90%,82%)" stroke-width="3" opacity="0.85">
    <circle r="${full ? 74 : 46}"/><path d="M-${full ? 52 : 32} 0 L0 -${full ? 52 : 32} L${full ? 52 : 32} 0 L0 ${full ? 52 : 32} Z"/>
  </g>
</svg>`);
}

const CARD_BACK = svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 432">
  <defs>
    <radialGradient id="g" cx="0.5" cy="0.45" r="0.7"><stop offset="0" stop-color="#22302b"/><stop offset="1" stop-color="#0a100e"/></radialGradient>
    <pattern id="p" width="18" height="18" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width="18" height="18" fill="none"/><path d="M0 9 H18" stroke="#c9a85c" stroke-opacity="0.12" stroke-width="1"/>
    </pattern>
  </defs>
  <rect width="300" height="432" rx="14" fill="url(#g)"/>
  <rect width="300" height="432" rx="14" fill="url(#p)"/>
  <rect x="12" y="12" width="276" height="408" rx="9" fill="none" stroke="#d8b765" stroke-opacity="0.55" stroke-width="2"/>
  <rect x="20" y="20" width="260" height="392" rx="6" fill="none" stroke="#d8b765" stroke-opacity="0.22"/>
  <g transform="translate(150 206)" fill="none" stroke="#e7c873" stroke-width="2">
    <circle r="58" stroke-opacity="0.8"/><circle r="44" stroke-opacity="0.4"/>
    <path d="M-40 0 L0 -40 L40 0 L0 40 Z" stroke-opacity="0.9"/>
    <circle r="8" fill="#e7c873" fill-opacity="0.85" stroke="none"/>
  </g>
  <text x="150" y="318" text-anchor="middle" font-family="Georgia, serif" font-size="17" letter-spacing="6" fill="#e7c873" fill-opacity="0.85">MASADORA</text>
</svg>`);

const PACK_COVER = svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 600">
  <defs>
    <linearGradient id="b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2b1d4f"/><stop offset="0.5" stop-color="#5b2a6e"/><stop offset="1" stop-color="#1d3b52"/></linearGradient>
    <linearGradient id="f" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ffe9a3"/><stop offset="0.5" stop-color="#f0b84c"/><stop offset="1" stop-color="#ffe9a3"/></linearGradient>
  </defs>
  <path d="M14 0 H386 L400 14 V586 L386 600 H14 L0 586 V14 Z" fill="url(#b)"/>
  <path d="M0 96 H400" stroke="url(#f)" stroke-width="3" stroke-dasharray="8 6"/>
  <g transform="translate(200 300)" fill="none" stroke="url(#f)" stroke-width="3">
    <circle r="96"/><circle r="74" stroke-opacity="0.5"/><path d="M-70 0 L0 -70 L70 0 L0 70 Z"/>
  </g>
  <text x="200" y="470" text-anchor="middle" font-family="Georgia, serif" font-size="34" letter-spacing="6" fill="#ffe9a3">ORIGINS</text>
  <text x="200" y="505" text-anchor="middle" font-family="Georgia, serif" font-size="14" letter-spacing="5" fill="#ffe9a3" fill-opacity="0.75">SERIES · I</text>
</svg>`);

/* --------------------------------- cards ---------------------------------- */

function CardFace({ card, effect }: { card: DemoCard; effect: EffectProfile }) {
  const full = effect.isFullArt;
  const body = (
    <div className="pg-card" data-full={full ? "true" : "false"} style={{ ["--pg-accent" as string]: effect.accent }}>
      <div className="pg-card-top">
        <span>#{card.id}</span>
        <span className="pg-card-tier">{effect.enLabel}</span>
      </div>
      {!full ? (
        <div className="pg-card-window">
          <img src={artFor(card, false)} alt="" draggable={false} />
        </div>
      ) : (
        <div className="pg-card-spacer" />
      )}
      <div className="pg-card-text">
        <strong>{card.name}</strong>
        <span>{card.en}</span>
      </div>
    </div>
  );
  return full ? (
    <FullArtCardFrame artUrl={artFor(card, true)} finish="full-art" scrim="dual">
      {body}
    </FullArtCardFrame>
  ) : (
    body
  );
}

function CardBack() {
  return <img className="pg-back" src={CARD_BACK} alt="" draggable={false} />;
}

/* -------------------------------- scenarios ------------------------------- */

const SCENARIOS: Record<string, { label: string; finishes: Finish[] }> = {
  common: { label: "普通 3 连", finishes: ["matte", "satin", "holo"] },
  legendary: { label: "传说 3 连", finishes: ["satin", "cosmos", "holo"] },
  mythic: { label: "神话 3 连", finishes: ["matte", "prism", "mythic"] },
  fullart: { label: "全幅异画 5 连", finishes: ["matte", "satin", "full-art", "holo", "prism"] },
  ten: {
    label: "10 连",
    finishes: ["matte", "satin", "matte", "holo", "prism", "satin", "cosmos", "matte", "mythic", "full-art"],
  },
};

let openingSeq = 0;
function makeOpening(key: string): OpeningRecord {
  const scenario = SCENARIOS[key] ?? SCENARIOS.common!;
  openingSeq += 1;
  return {
    openingId: `demo-${key}-${openingSeq}`,
    idempotencyKey: `demo-${openingSeq}`,
    packId: "origins",
    packName: `Origins · ${scenario.label}`,
    cost: 0,
    source: "free",
    createdAt: new Date().toISOString(),
    cards: scenario.finishes.map((finish, i) => ({
      cardId: CATALOG[(i * 3 + openingSeq) % CATALOG.length]!.id,
      finish,
      packId: "origins",
      isAltArt: finish === "full-art",
    })),
  };
}

/* ---------------------------------- app ----------------------------------- */

function FpsMeter() {
  const [fps, setFps] = useState(0);
  useEffect(() => {
    let raf = 0;
    let frames = 0;
    let last = performance.now();
    const tick = (now: number) => {
      frames += 1;
      if (now - last >= 500) {
        setFps(Math.round((frames * 1000) / (now - last)));
        frames = 0;
        last = now;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <span className="pg-fps">{fps} FPS</span>;
}

function App() {
  const params = useMemo(() => new URLSearchParams(location.search), []);
  const quality = useQualityState();
  const [opening, setOpening] = useState<OpeningRecord | null>(null);
  const [tell, setTell] = useState<RarityTellMode>((params.get("tell") as RarityTellMode) ?? "subtle");
  const autoRef = useRef(false);

  useEffect(() => {
    defaultSoundEngine.setMuted(params.has("mute"));
    const open = params.get("open");
    if (open && !autoRef.current) {
      autoRef.current = true;
      setOpening(makeOpening(open));
    }
  }, [params]);

  const binder = useMemo(
    () =>
      CATALOG.slice(0, 8).map((card, i) => ({
        card,
        effect: [
          EFFECT_PRESETS.matte,
          EFFECT_PRESETS.satin,
          EFFECT_PRESETS.holo,
          EFFECT_PRESETS.prism,
          EFFECT_PRESETS.cosmos,
          EFFECT_PRESETS.mythic,
          EFFECT_PRESETS.rainbow,
          EFFECT_PRESETS.holo,
        ][i]!,
      })),
    [],
  );

  return (
    <main className="pg-shell">
      <header className="pg-header">
        <div>
          <h1>Masadora Playground</h1>
          <p>
            当前画质 <b>{quality.tier}</b>（{quality.mode === "default" ? "默认" : "手动"}）· <FpsMeter />
          </p>
        </div>
        <QualityPicker />
      </header>

      <section className="pg-controls">
        {Object.entries(SCENARIOS).map(([key, s]) => (
          <button key={key} type="button" className="pg-btn" data-primary="true" onClick={() => setOpening(makeOpening(key))}>
            开 {s.label}
          </button>
        ))}
        <label className="pg-select">
          稀有度预兆
          <select value={tell} onChange={(e) => setTell(e.target.value as RarityTellMode)}>
            <option value="none">none（无剧透）</option>
            <option value="subtle">subtle（传说以上呼吸光）</option>
            <option value="full">full（全部稀有度发光）</option>
          </select>
        </label>
        <button
          type="button"
          className="pg-btn"
          onClick={() => defaultQualityManager.suggest("fps", { fps: 28 })}
        >
          模拟掉帧（触发降画质询问）
        </button>
      </section>

      <QualitySuggestionBanner />

      <section className="pg-binder">
        {binder.map(({ card, effect }, i) => (
          <CardEffectSurface key={card.id} effect={effect} aspectRatio="5 / 7" phase={i * 1.3}>
            <CardFace card={card} effect={effect} />
          </CardEffectSurface>
        ))}
      </section>

      {opening ? (
        <PackOpeningStage
          opening={opening}
          packCoverUrl={PACK_COVER}
          packAccent="#f0b84c"
          aspectRatio="5 / 7"
          rarityTell={tell}
          resolveEffect={effectFor}
          isNew={(_, i) => i % 2 === 0}
          renderCard={(ed, _i, effect) => <CardFace card={byId.get(ed.cardId)!} effect={effect} />}
          renderCardBack={() => <CardBack />}
          onClose={() => setOpening(null)}
          renderCompleteFooter={() => (
            <button type="button" className="pg-btn" data-primary="true" onClick={() => setOpening(makeOpening("fullart"))}>
              再开一包
            </button>
          )}
        />
      ) : null}
    </main>
  );
}

const tierParam = new URLSearchParams(location.search).get("tier");
// Debug handle: `__msdQuality.suggest("fps", { fps: 28 })` from the console.
(window as unknown as { __msdQuality: typeof defaultQualityManager }).__msdQuality =
  defaultQualityManager;

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <MasadoraQualityProvider
      tier={
        tierParam === "low" || tierParam === "medium" || tierParam === "high" || tierParam === "ultra"
          ? tierParam
          : undefined
      }
    >
      <App />
    </MasadoraQualityProvider>
  </StrictMode>,
);
