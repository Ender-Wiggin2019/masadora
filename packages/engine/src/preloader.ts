import { MasadoraError } from "@masadora/core";

/**
 * Multi-tier asset preloader with `Image.decode()` gating, `fetchPriority` warming,
 * strong-reference LRU retention (preventing browser bitmap eviction before flip),
 * AbortSignal support, and partial-success retention for safe idempotent retries.
 */

export type FetchPriorityHint = "high" | "low" | "auto";

export interface ImageLike {
  src: string;
  decoding?: string;
  loading?: string;
  fetchPriority?: string;
  complete?: boolean;
  naturalWidth?: number;
  onload: ((ev: never) => unknown) | null;
  onerror: ((ev: never) => unknown) | null;
  decode?: () => Promise<void>;
}

export interface DecodeOptions {
  imageFactory?: () => ImageLike;
  signal?: AbortSignal;
  priority?: FetchPriorityHint;
}

export interface PreloadProgress {
  readonly completed: number;
  readonly total: number;
  readonly url: string;
  readonly status: "ready" | "error";
}

export interface PreloadOpeningOptions extends DecodeOptions {
  onProgress?: (progress: PreloadProgress) => void;
}

export interface AssetPreloaderOptions {
  maxWarmOpenings?: number;
  maxImagesPerOpening?: number;
  maxPreviewCache?: number;
}

function defaultImageFactory(): ImageLike {
  if (typeof Image === "undefined") {
    throw new MasadoraError(
      "PRELOAD_FAILED",
      "Image constructor is unavailable in this environment.",
    );
  }
  return new Image();
}

function createAbortError(): MasadoraError {
  return new MasadoraError("PRELOAD_ABORTED", "Asset preload was aborted.");
}

function assertNotAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw createAbortError();
}

/**
 * Fetch and decode a single image URL, resolving only after `image.decode()` completes.
 */
export function decodeImageAsset(url: string, options: DecodeOptions = {}): Promise<ImageLike> {
  const { imageFactory = defaultImageFactory, signal, priority = "high" } = options;
  try {
    assertNotAborted(signal);
  } catch (error) {
    return Promise.reject(error);
  }

  let image: ImageLike;
  try {
    image = imageFactory();
  } catch (cause) {
    return Promise.reject(cause);
  }

  image.decoding = "async";
  image.loading = "eager";
  if ("fetchPriority" in image) {
    image.fetchPriority = priority;
  }

  return new Promise<ImageLike>((resolve, reject) => {
    let settled = false;

    const cleanup = () => {
      if (signal) signal.removeEventListener("abort", onAbort);
      image.onload = null;
      image.onerror = null;
    };

    const finish = (cb: (val: never) => void, value: unknown) => {
      if (settled) return;
      settled = true;
      cleanup();
      cb(value as never);
    };

    const onAbort = () => {
      try {
        image.src = "";
      } catch {
        /* best effort */
      }
      finish(reject, createAbortError());
    };

    const hasDecode = typeof image.decode === "function";
    image.onload = () => {
      if (!hasDecode) finish(resolve, image);
    };
    image.onerror = (cause) =>
      finish(
        reject,
        new MasadoraError("PRELOAD_FAILED", `Failed to load asset: ${url}`, {
          details: { failedUrls: [url] },
          cause,
        }),
      );

    if (signal) signal.addEventListener("abort", onAbort, { once: true });

    try {
      image.src = url;
    } catch (cause) {
      finish(
        reject,
        new MasadoraError("PRELOAD_FAILED", `Failed to assign asset URL: ${url}`, {
          details: { failedUrls: [url] },
          cause,
        }),
      );
      return;
    }

    if (hasDecode) {
      Promise.resolve()
        .then(() => image.decode!())
        .then(
          () => finish(resolve, image),
          (cause) =>
            finish(
              reject,
              new MasadoraError("PRELOAD_FAILED", `Failed to decode asset: ${url}`, {
                details: { failedUrls: [url] },
                cause,
              }),
            ),
        );
    }
  });
}

interface PreviewEntry {
  status: "pending" | "ready";
  promise?: Promise<ImageLike>;
  image?: ImageLike | null;
}

export class AssetPreloader {
  private readonly sharedRefs = new Map<string, ImageLike>();
  private readonly sharedPromises = new Map<string, Promise<ImageLike | null>>();
  private readonly openingRefs = new Map<string, Map<string, ImageLike>>();
  private readonly previewCache = new Map<string, PreviewEntry>();
  private readonly maxWarmOpenings: number;
  private readonly maxImagesPerOpening: number;
  private readonly maxPreviewCache: number;

  public constructor(options: AssetPreloaderOptions = {}) {
    this.maxWarmOpenings = options.maxWarmOpenings ?? 2;
    this.maxImagesPerOpening = options.maxImagesPerOpening ?? 16;
    this.maxPreviewCache = options.maxPreviewCache ?? 36;
  }

  /** L0/L1: Warm a shared asset (pack wrapper, backdrop, card back, template). */
  public warmShared(
    url: string,
    priority: FetchPriorityHint = "low",
    imageFactory?: () => ImageLike,
  ): Promise<ImageLike | null> {
    if (!url || (!imageFactory && typeof Image === "undefined")) {
      return Promise.resolve(null);
    }
    const existing = this.sharedRefs.get(url);
    if (existing) return Promise.resolve(existing);
    const pending = this.sharedPromises.get(url);
    if (pending) return pending;

    const promise = decodeImageAsset(url, { priority, imageFactory })
      .then((img) => {
        this.sharedRefs.set(url, img);
        this.sharedPromises.delete(url);
        return img;
      })
      .catch(() => {
        this.sharedPromises.delete(url);
        return null;
      });
    this.sharedPromises.set(url, promise);
    return promise;
  }

  public warmMany(
    urls: readonly string[],
    priority: FetchPriorityHint = "low",
    imageFactory?: () => ImageLike,
  ): void {
    for (const url of urls) {
      if (url) void this.warmShared(url, priority, imageFactory);
    }
  }

  public getWarmShared(url: string): ImageLike | null {
    return this.sharedRefs.get(url) ?? null;
  }

  /** L1/L3: Bounded LRU preview warm for binder spreads & detail inspection. */
  public warmPreview(
    url: string,
    priority: FetchPriorityHint = "low",
    imageFactory?: () => ImageLike,
  ): Promise<ImageLike> {
    if (!url) {
      return Promise.reject(new TypeError("Preview preload requires a non-empty URL."));
    }
    const current = this.previewCache.get(url);
    if (current?.status === "ready" && current.image) {
      this.touchPreview(url, current);
      return Promise.resolve(current.image);
    }
    if (current?.status === "pending" && current.promise) {
      return current.promise;
    }

    const entry: PreviewEntry = { status: "pending" };
    const promise = decodeImageAsset(url, { priority, imageFactory }).then(
      (img) => {
        if (this.previewCache.get(url) === entry) {
          this.touchPreview(url, { status: "ready", image: img });
        }
        return img;
      },
      (error) => {
        if (this.previewCache.get(url) === entry) {
          this.previewCache.delete(url);
        }
        throw error;
      },
    );
    entry.promise = promise;
    this.previewCache.set(url, entry);
    this.trimPreviewCache();
    return promise;
  }

  public isPreviewWarm(url: string): boolean {
    return this.previewCache.get(url)?.status === "ready";
  }

  public markPreviewReady(url: string, image: ImageLike | null = null): void {
    if (!url) return;
    if (this.previewCache.get(url)?.status === "pending") return;
    this.touchPreview(url, { status: "ready", image });
  }

  /**
   * L2: Decode-gated preload for a purchased opening. Retains already-decoded
   * images so retries never re-fetch succeeded assets.
   */
  public async preloadOpening(
    openingKey: string,
    rawUrls: readonly string[],
    options: PreloadOpeningOptions = {},
  ): Promise<{ readonly urls: readonly string[]; readonly images: readonly ImageLike[] }> {
    const { signal, imageFactory, onProgress, priority = "high" } = options;
    assertNotAborted(signal);
    const urls = [...new Set(rawUrls.filter(Boolean))];
    let completed = 0;

    const report = (url: string, status: "ready" | "error") => {
      completed += 1;
      try {
        onProgress?.({ completed, total: urls.length, url, status });
      } catch {
        /* never fail preload due to observer callback */
      }
    };

    const retained = this.openingRefs.get(openingKey);
    const settled = await Promise.allSettled(
      urls.map(async (url) => {
        try {
          const prewarmed = !imageFactory ? this.sharedRefs.get(url) : undefined;
          const image =
            retained?.get(url) ??
            prewarmed ??
            (await decodeImageAsset(url, { imageFactory, signal, priority }));
          report(url, "ready");
          return image;
        } catch (error) {
          report(url, "error");
          throw error;
        }
      }),
    );

    assertNotAborted(signal);

    const warmRefs = new Map<string, ImageLike>();
    const failed: Array<{ url: string; reason: unknown }> = [];
    settled.forEach((result, idx) => {
      const url = urls[idx]!;
      if (result.status === "fulfilled") {
        warmRefs.set(url, result.value);
      } else {
        failed.push({ url, reason: result.reason });
      }
    });

    this.rememberOpeningRefs(openingKey, warmRefs);

    if (failed.length > 0) {
      const allAborted = failed.every(
        (entry) => entry.reason instanceof MasadoraError && entry.reason.code === "PRELOAD_ABORTED",
      );
      if (allAborted) {
        throw failed[0]!.reason;
      }
      throw new MasadoraError(
        "PRELOAD_FAILED",
        `Failed to preload ${failed.length} opening asset(s).`,
        {
          details: { failedUrls: failed.map((entry) => entry.url) },
          cause: failed[0]!.reason,
        },
      );
    }

    return { urls, images: [...warmRefs.values()] };
  }

  public releaseOpening(openingKey: string): void {
    this.openingRefs.delete(openingKey);
  }

  public isOpeningAssetWarm(url: string): boolean {
    if (!url) return false;
    if (this.sharedRefs.has(url)) return true;
    for (const refs of this.openingRefs.values()) {
      if (refs.has(url)) return true;
    }
    return false;
  }

  public clearAll(): void {
    this.sharedRefs.clear();
    this.sharedPromises.clear();
    this.openingRefs.clear();
    this.previewCache.clear();
  }

  private rememberOpeningRefs(openingKey: string, refs: Map<string, ImageLike>): void {
    while (refs.size > this.maxImagesPerOpening) {
      const firstKey = refs.keys().next().value;
      if (firstKey !== undefined) refs.delete(firstKey);
    }
    this.openingRefs.delete(openingKey);
    this.openingRefs.set(openingKey, refs);
    while (this.openingRefs.size > this.maxWarmOpenings) {
      const oldestKey = this.openingRefs.keys().next().value;
      if (oldestKey !== undefined) this.openingRefs.delete(oldestKey);
    }
  }

  private touchPreview(url: string, entry: PreviewEntry): void {
    this.previewCache.delete(url);
    this.previewCache.set(url, entry);
    this.trimPreviewCache();
  }

  private trimPreviewCache(): void {
    while (this.previewCache.size > this.maxPreviewCache) {
      const readyEntry = [...this.previewCache].find(([, entry]) => entry.status === "ready");
      const keyToDelete = readyEntry?.[0] ?? this.previewCache.keys().next().value;
      if (keyToDelete !== undefined) this.previewCache.delete(keyToDelete);
    }
  }
}

export const defaultPreloader = new AssetPreloader();
