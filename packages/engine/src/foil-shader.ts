import type { ShaderPresetId } from "@masadora/core";

/**
 * Single-context shared WebGL GLSL holographic foil renderer (with Canvas 2D fallback
 * and automatic `webglcontextlost` / `webglcontextrestored` recovery).
 *
 * One shared offscreen WebGL context drives unlimited collector cards on screen,
 * avoiding browser WebGL context limits (8-16 contexts) while staying silky 60/120fps.
 *
 * Shader tiers:
 *  0 matte   : Warm ivory pearl sheen & lacquer sweep
 *  1 satin   : Frost sapphire blue brushed metallic foil
 *  2 holo    : Arcane amethyst purple + starlight cyan holographic ribbons + sparkles
 *  3 cosmos  : Blazing legendary orange-gold flame ribbons + twinkling embers
 *  4 mythic  : Solar sovereign gold + crimson-amber etched guilloche + dense starfield
 *  5 prism   : Obsidian electric cyan-violet master prism + micro crystals
 *  full=1    : Hyper-prismatic 3-wave rainbow aurora + etched ridges + dense stars + rainbow rim
 */

const TEX_W = 240;
const TEX_H = 345;
const MAX_FOIL_SCALE = 2;

const VERT_SRC = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const FRAG_SRC = `
precision mediump float;
varying vec2 v_uv;

uniform vec2 u_pointer;
uniform float u_intensity;
uniform float u_tier;   // 0 matte, 1 satin, 2 holo, 3 cosmos, 4 mythic, 5 prism
uniform float u_full;   // 0 normal, 1 rainbow full-art
uniform float u_time;
uniform float u_detail; // 0 basic (low/medium tiers), 1 full detail
uniform float u_ignite; // 0..1 one-shot reveal ignition sweep progress (0 = off)

vec3 spectrum(float t) {
  return 0.54 + 0.46 * cos(6.28318 * (t + vec3(0.00, 0.33, 0.67)));
}

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float starField(vec2 uv, float scale, vec2 shift, float time) {
  vec2 g = uv * scale + shift;
  vec2 id = floor(g);
  vec2 gv = fract(g) - 0.5;
  float n = hash21(id);
  if (n < 0.70) return 0.0;
  vec2 off = vec2(fract(n * 34.1) - 0.5, fract(n * 71.7) - 0.5) * 0.55;
  vec2 d = gv - off;
  float dist = length(d);
  float twinkle = 0.5 + 0.5 * sin(time * 3.1 + n * 42.0);
  float core = smoothstep(0.15, 0.01, dist);
  float crossStar = smoothstep(0.045, 0.0, abs(d.x)) * smoothstep(0.25, 0.0, abs(d.y))
                  + smoothstep(0.045, 0.0, abs(d.y)) * smoothstep(0.25, 0.0, abs(d.x));
  return (core + crossStar * 0.72) * twinkle;
}

float igniteBand(vec2 uv) {
  if (u_ignite <= 0.001 || u_ignite >= 0.999) return 0.0;
  float d = (uv.x * 0.8 + uv.y * 0.6) - mix(-0.35, 1.75, u_ignite);
  return exp(-d * d * 38.0);
}

void main() {
  vec2 uv = vec2(v_uv.x, 1.0 - v_uv.y);
  vec2 p = u_pointer;
  float dist = length((uv - p) * vec2(1.0, 1.35));
  float spot = exp(-dist * dist * 4.2);
  float active = clamp(u_intensity, 0.0, 1.0);

  vec3 col = vec3(0.0);
  float alpha = 0.0;

  // 1. Physical lacquer diagonal specular beam (baseline polish for ALL cards)
  float diag = uv.x * 0.72 + uv.y * 0.68 - (p.x * 0.72 + p.y * 0.68);
  float beam = exp(-diag * diag * 30.0);
  float subBeam = exp(-(diag - 0.22) * (diag - 0.22) * 56.0);

  if (u_tier < 0.5 && u_full < 0.5) {
    float grain = 0.94 + 0.06 * sin(uv.x * 110.0) * cos(uv.y * 110.0);
    col = vec3(1.0, 0.96, 0.87) * grain;
    alpha = (beam * 0.16 + subBeam * 0.06 + spot * 0.16) * (0.28 + active * 0.72);
    float ig0 = igniteBand(uv);
    gl_FragColor = vec4(mix(col, vec3(1.0), ig0 * 0.6), clamp(max(alpha, ig0 * 0.42), 0.0, 0.5));
    return;
  }

  if (u_tier < 1.5 && u_full < 0.5) {
    float brush = 0.86 + 0.14 * sin(uv.x * 168.0 + uv.y * 28.0);
    vec3 iceBlue = mix(vec3(0.46, 0.82, 1.0), vec3(0.90, 0.97, 1.0), beam);
    col = iceBlue * brush;
    alpha = (beam * 0.30 + subBeam * 0.16 + spot * 0.16) * (0.30 + active * 0.70);
    float ig1 = igniteBand(uv);
    gl_FragColor = vec4(mix(col, vec3(0.92, 0.98, 1.0), ig1 * 0.6), clamp(max(alpha, ig1 * 0.55), 0.0, 0.6));
    return;
  }

  // 2. Spectral Sunpillar / Rarity-Tuned Holographic Ribbon
  float flow = u_time * (u_full > 0.5 ? 0.24 : 0.14);
  float shift = (p.x - 0.5) * 1.45 + (p.y - 0.5) * 0.85;
  float phase = uv.x * 1.55 + uv.y * 0.95 - shift + flow;
  vec3 prism = spectrum(phase);

  if (u_full > 0.5) {
    vec3 prism2 = spectrum(uv.x * 1.15 - uv.y * 1.25 + flow * 1.35);
    vec3 prism3 = spectrum(uv.x * 0.65 + uv.y * 1.65 - flow * 0.85 + shift * 0.6);
    prism = mix(mix(prism, prism2, 0.42), prism3, 0.22);
    prism = pow(clamp(prism, 0.0, 1.0), vec3(0.82));
  } else if (u_tier > 4.5) {
    vec3 obsidian = mix(vec3(0.32, 0.90, 1.0), vec3(0.68, 0.46, 1.0), 0.35 + 0.35 * sin(phase * 3.4));
    prism = mix(prism, obsidian, 0.56);
  } else if (u_tier > 3.5) {
    vec3 solar = mix(vec3(1.0, 0.86, 0.28), vec3(1.0, 0.48, 0.16), 0.5 + 0.5 * sin(phase * 4.5));
    prism = mix(prism, solar, 0.56);
  } else if (u_tier > 2.5) {
    vec3 blaze = mix(vec3(1.0, 0.56, 0.12), vec3(1.0, 0.84, 0.36), 0.5 + 0.5 * cos(phase * 4.0));
    prism = mix(prism, blaze, 0.64);
  } else {
    vec3 amethyst = mix(vec3(0.84, 0.38, 1.0), vec3(0.42, 0.86, 1.0), 0.42 + 0.42 * sin(phase * 4.2));
    vec3 rose = vec3(1.0, 0.52, 0.94);
    amethyst = mix(amethyst, rose, 0.18 + 0.18 * cos(phase * 5.2 - flow * 3.0));
    prism = mix(prism, amethyst, 0.58);
  }

  float ribbon = pow(max(0.0, 0.5 + 0.5 * sin(phase * 9.2)), 2.0);
  float crossRibbon = pow(max(0.0, 0.5 + 0.5 * sin((uv.x * 1.1 - uv.y * 1.35 + shift * 0.7) * 7.4)), 2.4);
  float holoMask = (0.38 * ribbon + 0.16 * crossRibbon + 0.54 * beam) * (0.44 + 0.56 * spot);
  float holoStrength = u_full > 0.5
    ? 0.44
    : (u_tier > 4.5 ? 0.29 : (u_tier > 3.5 ? 0.36 : (u_tier > 2.5 ? 0.32 : 0.34)));
  col += prism * holoMask * (u_full > 0.5 ? 1.28 : 1.22);
  alpha += holoMask * holoStrength * (0.32 + active * 0.68);

  // 3. Procedural Etched Guilloche Micro-Ridges (full detail only)
  if (u_detail > 0.5 && (u_full > 0.5 || u_tier > 1.5)) {
    float waveA = sin(uv.y * 92.0 + sin(uv.x * 26.0) * 2.2);
    float waveB = sin(uv.x * 78.0 - cos(uv.y * 22.0) * 1.8);
    float ridge = smoothstep(0.58, 0.98, 0.5 + 0.28 * waveA + 0.22 * waveB);
    float etchScale = u_full > 0.5 ? 0.28 : (u_tier > 4.5 ? 0.13 : 0.21);
    float etchAmt = ridge * (0.32 + 0.68 * spot) * etchScale;
    col = mix(col, mix(vec3(1.0, 0.95, 0.86), prism, 0.62), etchAmt);
    alpha += etchAmt * (0.30 + active * 0.70);
  }

  // 4. Multi-Depth Sparkle Glints
  if (u_full > 0.5 || u_tier > 1.5) {
    float s1 = starField(uv, 8.2, (p - 0.5) * 0.92 + vec2(u_time * 0.04, 0.0), u_time);
    float s2 = u_detail > 0.5
      ? starField(uv, 13.4, -(p - 0.5) * 1.28 - vec2(0.0, u_time * 0.03), u_time * 1.25 + 3.0)
      : 0.0;
    float stars = clamp(s1 + s2 * (u_tier > 4.5 ? 0.42 : 0.84), 0.0, 1.0);
    vec3 starCol = u_full > 0.5
      ? mix(vec3(1.0), spectrum(uv.x + uv.y + u_time * 0.35), 0.58)
      : (u_tier > 4.5
          ? mix(vec3(0.86, 0.98, 1.0), prism, 0.45)
          : mix(vec3(1.0, 0.92, 0.96), prism, 0.48));
    float starGain = u_full > 0.5 ? 0.50 : (u_tier > 4.5 ? 0.24 : 0.40);
    col = mix(col, starCol, stars * 0.90);
    alpha += stars * starGain * (0.44 + active * 0.56);
  }

  // 5. Soft Specular Hotspot
  col += vec3(1.0, 0.97, 0.92) * spot * (u_full > 0.5 ? 0.20 : 0.16) * active;
  alpha += spot * 0.13 * active;

  // 6. Flowing Animated Prismatic Rim
  if (u_full > 0.5) {
    vec2 edge = min(uv, 1.0 - uv);
    float border = 1.0 - smoothstep(0.008, 0.028, min(edge.x, edge.y));
    vec3 rimCol = spectrum(uv.x * 0.9 + uv.y * 0.7 + u_time * 0.38 + (p.x - 0.5) * 1.15);
    col = mix(col, rimCol * 1.32, border * 0.94);
    alpha = max(alpha, border * (0.68 + active * 0.30));
  } else if (u_tier > 4.5) {
    vec2 edge = min(uv, 1.0 - uv);
    float border = 1.0 - smoothstep(0.006, 0.018, min(edge.x, edge.y));
    vec3 rimCol = mix(vec3(0.42, 0.92, 1.0), vec3(0.70, 0.48, 1.0), 0.5 + 0.5 * sin(uv.x * 4.0 + u_time * 0.6));
    col = mix(col, rimCol, border * 0.74);
    alpha = max(alpha, border * (0.36 + active * 0.36));
  } else if (u_tier > 2.5) {
    vec2 edge = min(uv, 1.0 - uv);
    float border = 1.0 - smoothstep(0.006, 0.018, min(edge.x, edge.y));
    vec3 rimCol = u_tier > 3.5 ? vec3(1.0, 0.88, 0.36) : vec3(1.0, 0.62, 0.18);
    col = mix(col, rimCol, border * 0.72);
    alpha = max(alpha, border * (0.34 + active * 0.40));
  } else {
    vec2 edge = min(uv, 1.0 - uv);
    float border = 1.0 - smoothstep(0.007, 0.022, min(edge.x, edge.y));
    vec3 rimCol = mix(vec3(0.84, 0.46, 1.0), vec3(0.48, 0.86, 1.0), 0.5 + 0.5 * sin(uv.x * 4.5 + uv.y * 3.0 + u_time * 0.9));
    col = mix(col, rimCol * 1.18, border * 0.84);
    alpha = max(alpha, border * (0.48 + active * 0.40));
  }

  // 7. One-shot reveal ignition: a hot diagonal band sweeps across the foil.
  float band = igniteBand(uv);
  if (band > 0.0) {
    vec3 hot = u_full > 0.5 ? spectrum(uv.y * 1.4 + u_ignite * 2.0) : mix(prism, vec3(1.0), 0.55);
    col = mix(col, hot * 1.4, band * 0.85);
    alpha = max(alpha, band * 0.72);
  }

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), clamp(alpha, 0.0, 0.78));
}
`;

const SHADER_TIER_CODE: Readonly<Record<ShaderPresetId, { tier: number; full: boolean }>> = {
  matte: { tier: 0, full: false },
  satin: { tier: 1, full: false },
  holo: { tier: 2, full: false },
  cosmos: { tier: 3, full: false },
  mythic: { tier: 4, full: false },
  prism: { tier: 5, full: false },
  rainbow: { tier: 2, full: true },
};

interface SharedWebGLEngine {
  canvas: HTMLCanvasElement;
  gl: WebGLRenderingContext;
  program: WebGLProgram;
  uPointer: WebGLUniformLocation | null;
  uIntensity: WebGLUniformLocation | null;
  uTier: WebGLUniformLocation | null;
  uFull: WebGLUniformLocation | null;
  uTime: WebGLUniformLocation | null;
  uDetail: WebGLUniformLocation | null;
  uIgnite: WebGLUniformLocation | null;
}

export interface FoilRenderParams {
  px?: number;
  py?: number;
  intensity?: number;
  shader?: ShaderPresetId;
  isFull?: boolean;
  time?: number;
  /** 0 = basic shader (cheaper), 1 = full detail (default). */
  detail?: 0 | 1;
  /** 0..1 reveal ignition sweep progress; omit or 0 when idle. */
  ignite?: number;
}

function compileShader(
  gl: WebGLRenderingContext,
  type: number,
  source: string,
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function createSharedEngine(canvas: HTMLCanvasElement): SharedWebGLEngine | null {
  // preserveDrawingBuffer stays false: each frame is copied into the target 2D
  // canvas synchronously right after drawArrays, so the buffer never needs to
  // survive compositing (true forces an extra buffer copy on many mobile GPUs).
  const gl = canvas.getContext("webgl", {
    alpha: true,
    premultipliedAlpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    preserveDrawingBuffer: false,
    powerPreference: "high-performance",
  });
  if (!gl) return null;

  const vertex = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
  const fragment = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
  if (!vertex || !fragment) {
    if (vertex) gl.deleteShader(vertex);
    if (fragment) gl.deleteShader(fragment);
    return null;
  }

  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    return null;
  }
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }

  const buffer = gl.createBuffer();
  if (!buffer) {
    gl.deleteProgram(program);
    return null;
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
    gl.STATIC_DRAW,
  );

  const aPos = gl.getAttribLocation(program, "a_pos");
  gl.useProgram(program);
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

  return {
    canvas,
    gl,
    program,
    uPointer: gl.getUniformLocation(program, "u_pointer"),
    uIntensity: gl.getUniformLocation(program, "u_intensity"),
    uTier: gl.getUniformLocation(program, "u_tier"),
    uFull: gl.getUniformLocation(program, "u_full"),
    uTime: gl.getUniformLocation(program, "u_time"),
    uDetail: gl.getUniformLocation(program, "u_detail"),
    uIgnite: gl.getUniformLocation(program, "u_ignite"),
  };
}

let sharedEngine: SharedWebGLEngine | null = null;
let engineInitAttempted = false;
let contextLossCount = 0;
const contextLossListeners = new Set<(lossCount: number) => void>();

/**
 * Subscribe to shared foil context loss (e.g. GPU reset, too many contexts on a
 * low-memory phone). Quality managers use this to step the tier down.
 */
export function onFoilContextLost(listener: (lossCount: number) => void): () => void {
  contextLossListeners.add(listener);
  return () => {
    contextLossListeners.delete(listener);
  };
}

function getSharedEngine(): SharedWebGLEngine | null {
  if (engineInitAttempted) return sharedEngine;
  engineInitAttempted = true;
  if (typeof document === "undefined") return null;

  try {
    const canvas = document.createElement("canvas");
    canvas.width = TEX_W;
    canvas.height = TEX_H;
    canvas.addEventListener("webglcontextlost", (event) => {
      event.preventDefault();
      sharedEngine = null;
      contextLossCount += 1;
      for (const listener of contextLossListeners) {
        try {
          listener(contextLossCount);
        } catch {
          /* ignore listener failures */
        }
      }
    });
    canvas.addEventListener("webglcontextrestored", () => {
      sharedEngine = createSharedEngine(canvas);
    });
    sharedEngine = createSharedEngine(canvas);
    return sharedEngine;
  } catch {
    return null;
  }
}

function drawFallback2D(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  {
    px,
    py,
    intensity,
    shader,
    isFull,
  }: Required<Omit<FoilRenderParams, "time" | "detail" | "ignite">>,
): void {
  ctx.clearRect(0, 0, width, height);
  if (intensity <= 0.01 && !isFull) return;

  const gx = px * width;
  const gy = py * height;
  const grad = ctx.createLinearGradient(
    gx - width * 0.7,
    gy - height * 0.5,
    gx + width * 0.7,
    gy + height * 0.5,
  );
  if (isFull || shader === "rainbow") {
    grad.addColorStop(0, "rgba(255,79,216,0)");
    grad.addColorStop(0.22, `rgba(255,82,217,${0.28 * intensity})`);
    grad.addColorStop(0.42, `rgba(255,232,74,${0.28 * intensity})`);
    grad.addColorStop(0.62, `rgba(59,232,255,${0.28 * intensity})`);
    grad.addColorStop(0.82, `rgba(168,110,255,${0.26 * intensity})`);
    grad.addColorStop(1, "rgba(255,79,216,0)");
  } else if (shader === "mythic") {
    grad.addColorStop(0, "rgba(255,216,61,0)");
    grad.addColorStop(0.4, `rgba(255,222,74,${0.32 * intensity})`);
    grad.addColorStop(0.62, `rgba(255,112,38,${0.26 * intensity})`);
    grad.addColorStop(1, "rgba(255,216,61,0)");
  } else if (shader === "cosmos") {
    grad.addColorStop(0, "rgba(255,145,36,0)");
    grad.addColorStop(0.45, `rgba(255,152,36,${0.3 * intensity})`);
    grad.addColorStop(0.68, `rgba(255,214,94,${0.24 * intensity})`);
    grad.addColorStop(1, "rgba(255,145,36,0)");
  } else if (shader === "holo") {
    grad.addColorStop(0, "rgba(196,108,255,0)");
    grad.addColorStop(0.5, `rgba(204,122,255,${0.28 * intensity})`);
    grad.addColorStop(1, "rgba(126,200,255,0)");
  } else if (shader === "prism") {
    grad.addColorStop(0, "rgba(106,234,255,0)");
    grad.addColorStop(0.5, `rgba(106,234,255,${0.26 * intensity})`);
    grad.addColorStop(1, "rgba(173,116,255,0)");
  } else if (shader === "satin") {
    grad.addColorStop(0, "rgba(88,194,255,0)");
    grad.addColorStop(0.5, `rgba(116,212,255,${0.25 * intensity})`);
    grad.addColorStop(1, "rgba(88,194,255,0)");
  } else {
    grad.addColorStop(0, "rgba(255,255,255,0)");
    grad.addColorStop(0.5, `rgba(255,248,224,${0.18 * intensity})`);
    grad.addColorStop(1, "rgba(255,255,255,0)");
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  const spot = ctx.createRadialGradient(gx, gy, 0, gx, gy, width * 0.65);
  spot.addColorStop(0, `rgba(255,252,232,${0.22 * intensity})`);
  spot.addColorStop(1, "rgba(255,252,232,0)");
  ctx.fillStyle = spot;
  ctx.fillRect(0, 0, width, height);
}

/**
 * Render one foil shader frame onto a card-owned 2D target canvas using the
 * single shared WebGL engine (or transparent Canvas 2D fallback).
 */
export function renderFoilToCanvas(
  targetCanvas: HTMLCanvasElement | null,
  params: FoilRenderParams = {},
): boolean {
  if (!targetCanvas) return false;
  const ctx = targetCanvas.getContext("2d");
  if (!ctx) return false;

  const px = params.px ?? 0.5;
  const py = params.py ?? 0.5;
  const intensity = params.intensity ?? 0;
  const shader = params.shader ?? "matte";
  const mapping = SHADER_TIER_CODE[shader] ?? SHADER_TIER_CODE.matte;
  const isFull = params.isFull ?? mapping.full;
  const time = params.time ?? 0;

  const width = targetCanvas.width;
  const height = targetCanvas.height;
  const engine = getSharedEngine();

  if (!engine) {
    drawFallback2D(ctx, width, height, { px, py, intensity, shader, isFull });
    targetCanvas.dataset.painted = "true";
    return true;
  }

  const { gl, program, canvas: glCanvas } = engine;
  // Render at the target's resolution into the bottom-left corner of the shared
  // drawing buffer (grown on demand), then copy that sub-rect. Tiers with a
  // smaller foilScale therefore also shade fewer fragments.
  const w = Math.max(1, Math.min(width, Math.round(TEX_W * MAX_FOIL_SCALE)));
  const h = Math.max(1, Math.min(height, Math.round(TEX_H * MAX_FOIL_SCALE)));
  if (glCanvas.width < w || glCanvas.height < h) {
    glCanvas.width = Math.max(glCanvas.width, w);
    glCanvas.height = Math.max(glCanvas.height, h);
  }
  gl.viewport(0, 0, w, h);
  gl.useProgram(program);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);

  gl.uniform2f(engine.uPointer, px, py);
  gl.uniform1f(engine.uIntensity, intensity);
  gl.uniform1f(engine.uTier, mapping.tier);
  gl.uniform1f(engine.uFull, isFull ? 1.0 : 0.0);
  gl.uniform1f(engine.uTime, time);
  gl.uniform1f(engine.uDetail, params.detail ?? 1);
  gl.uniform1f(engine.uIgnite, params.ignite ?? 0);

  gl.drawArrays(gl.TRIANGLES, 0, 6);

  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(glCanvas, 0, glCanvas.height - h, w, h, 0, 0, width, height);
  targetCanvas.dataset.painted = "true";
  return true;
}

/**
 * Foil texture size for a quality `scale` (1 = 240x345 base, clamped to 0.5..2).
 */
export function getFoilCanvasSize(scale = 1): { readonly width: number; readonly height: number } {
  const s = Math.max(0.5, Math.min(MAX_FOIL_SCALE, Number.isFinite(scale) ? scale : 1));
  return { width: Math.round(TEX_W * s), height: Math.round(TEX_H * s) };
}

/** Test helper to reset the lazy WebGL singleton between tests. */
export function resetSharedFoilEngine(): void {
  sharedEngine = null;
  engineInitAttempted = false;
}
