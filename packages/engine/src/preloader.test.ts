import { MasadoraError } from "@masadora/core";
import { describe, expect, it } from "vitest";
import { AssetPreloader, type ImageLike } from "./preloader.js";

function createFakeImageFactory(behaviors: Record<string, "ok" | "fail" | "slow">) {
  const created: string[] = [];
  const resolvers: Array<() => void> = [];

  const factory = (): ImageLike => {
    let assignedSrc = "";
    const img: ImageLike = {
      get src() {
        return assignedSrc;
      },
      set src(val: string) {
        assignedSrc = val;
        if (val) created.push(val);
      },
      onload: null,
      onerror: null,
      decode() {
        const mode = behaviors[assignedSrc] ?? "ok";
        if (mode === "fail") {
          return Promise.reject(new Error("decode error"));
        }
        if (mode === "slow") {
          return new Promise<void>((resolve) => {
            resolvers.push(resolve);
          });
        }
        return Promise.resolve();
      },
    };
    return img;
  };

  return { factory, created, resolveAll: () => resolvers.splice(0).forEach((fn) => fn()) };
}

describe("@masadora/engine AssetPreloader", () => {
  it("waits for slow decode before resolving", async () => {
    const preloader = new AssetPreloader();
    const fake = createFakeImageFactory({ "/card-1.webp": "slow" });
    let resolved = false;
    const pending = preloader
      .preloadOpening("op-1", ["/card-1.webp"], { imageFactory: fake.factory })
      .then((res) => {
        resolved = true;
        return res;
      });

    await Promise.resolve();
    expect(resolved).toBe(false);
    fake.resolveAll();
    const result = await pending;
    expect(resolved).toBe(true);
    expect(result.urls).toEqual(["/card-1.webp"]);
    expect(preloader.isOpeningAssetWarm("/card-1.webp")).toBe(true);
  });

  it("retains already-decoded images across retry so succeeded URLs are not re-fetched", async () => {
    const preloader = new AssetPreloader();
    const behaviors: Record<string, "ok" | "fail" | "slow"> = {
      "/ok.webp": "ok",
      "/flaky.webp": "fail",
    };
    const fake = createFakeImageFactory(behaviors);

    await expect(
      preloader.preloadOpening("op-retry", ["/ok.webp", "/flaky.webp"], {
        imageFactory: fake.factory,
      }),
    ).rejects.toBeInstanceOf(MasadoraError);

    expect(fake.created).toEqual(["/ok.webp", "/flaky.webp"]);

    behaviors["/flaky.webp"] = "ok";
    const retry = await preloader.preloadOpening("op-retry", ["/ok.webp", "/flaky.webp"], {
      imageFactory: fake.factory,
    });
    expect(retry.urls).toEqual(["/ok.webp", "/flaky.webp"]);
    // /ok.webp was reused from warm opening refs!
    expect(fake.created).toEqual(["/ok.webp", "/flaky.webp", "/flaky.webp"]);
  });

  it("aborts cleanly when AbortSignal fires", async () => {
    const preloader = new AssetPreloader();
    const fake = createFakeImageFactory({ "/slow.webp": "slow" });
    const controller = new AbortController();
    const pending = preloader.preloadOpening("op-abort", ["/slow.webp"], {
      imageFactory: fake.factory,
      signal: controller.signal,
    });
    controller.abort();
    await expect(pending).rejects.toMatchObject({ code: "PRELOAD_ABORTED" });
  });
});
