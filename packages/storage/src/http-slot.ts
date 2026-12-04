import {
  type CardBase,
  type CollectionState,
  MasadoraError,
  type MasadoraErrorCode,
  type OpeningRecord,
  type PackDefinition,
  type SessionState,
} from "@masadora/core";
import type {
  EquipRequest,
  HealthReport,
  OpenPackRequest,
  OpenPackResponse,
  StorageSlot,
} from "./types.js";

export interface HttpSlotOptions {
  /** Base API URL (e.g. `""` for same-origin `/api/masadora`, or `"https://api.example.com/api"`). */
  baseUrl?: string;
  /** Credentials mode for `fetch` (default `"include"`). */
  credentials?: RequestCredentials;
  /** Extra headers or async header factory (e.g. Bearer token). */
  headers?:
    | Record<string, string>
    | (() => Promise<Record<string, string>> | Record<string, string>);
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export function normalizeBaseUrl(baseUrl = ""): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, "");
  if (!trimmed) return "/api";
  if (trimmed.startsWith("/")) return trimmed;
  const parsed = new URL(trimmed);
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new MasadoraError("INVALID_REQUEST", "Server URL must use http:// or https://");
  }
  return trimmed;
}

export function createHttpSlot<TCard extends CardBase = CardBase>(
  options: HttpSlotOptions = {},
): StorageSlot<TCard> {
  const base = normalizeBaseUrl(options.baseUrl);
  const fetchFn = options.fetchImpl ?? globalThis.fetch;
  const credentials = options.credentials ?? "include";
  const timeoutMs = options.timeoutMs ?? 8000;

  async function request<T>(
    path: string,
    init: {
      method?: string;
      body?: unknown;
      headers?: Record<string, string>;
      signal?: AbortSignal;
    } = {},
  ): Promise<T> {
    const extra =
      typeof options.headers === "function" ? await options.headers() : (options.headers ?? {});
    const headers = new Headers({ ...extra, ...(init.headers ?? {}) });
    const method = (init.method ?? "GET").toUpperCase();
    const fetchInit: RequestInit = { method, credentials, headers, signal: init.signal };
    if (method !== "GET" && method !== "HEAD" && init.body !== undefined) {
      if (!headers.has("Content-Type")) headers.set("Content-Type", "application/json");
      fetchInit.body = JSON.stringify(init.body);
    }

    let response: Response;
    try {
      response = await fetchFn(`${base}/${path.replace(/^\/+/, "")}`, fetchInit);
    } catch (cause) {
      throw new MasadoraError("OFFLINE", "Unable to reach Masadora server.", {
        status: 0,
        cause,
      });
    }

    const payload = (await response.json().catch(() => ({}))) as {
      error?: { code?: string; message?: string; details?: unknown };
    };
    if (!response.ok) {
      const code = (payload.error?.code as MasadoraErrorCode | undefined) ?? "INVALID_REQUEST";
      throw new MasadoraError(code, payload.error?.message ?? `HTTP ${response.status}`, {
        status: response.status,
        details: payload.error?.details,
      });
    }
    return payload as T;
  }

  return {
    id: `http:${base}`,
    kind: "remote",

    getSession: () => request<SessionState>("session"),

    async getCatalog() {
      const res = await request<{ cards: TCard[] }>("catalog");
      return res.cards;
    },

    async getPacks() {
      const res = await request<{ packs: PackDefinition<TCard>[] }>("packs");
      return res.packs;
    },

    getCollection: () => request<CollectionState>("collection"),

    async getHistory(limit = 50) {
      const res = await request<{ openings: OpeningRecord[] }>(`history?limit=${limit}`);
      return res.openings;
    },

    openPack(req: OpenPackRequest) {
      const key =
        req.idempotencyKey ??
        (typeof globalThis.crypto?.randomUUID === "function"
          ? globalThis.crypto.randomUUID()
          : `${Date.now()}-${Math.random()}`);
      return request<OpenPackResponse>(`packs/${encodeURIComponent(req.packId)}/open`, {
        method: "POST",
        headers: { "Idempotency-Key": key },
        body: { idempotencyKey: key, source: req.source },
      });
    },

    equip(req: EquipRequest) {
      return request<CollectionState>("equip", {
        method: "POST",
        body: req,
      });
    },

    async validate(): Promise<HealthReport> {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await request<{ ok?: boolean }>("health", { signal: controller.signal });
        const ok = res?.ok === true;
        return {
          ok,
          slotId: `http:${base}`,
          kind: "remote",
          checks: [{ name: "server-health", ok, detail: base }],
          errors: ok
            ? []
            : [
                {
                  code: "SERVER_UNHEALTHY",
                  message: "Health endpoint did not return { ok: true }.",
                },
              ],
        };
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        return {
          ok: false,
          slotId: `http:${base}`,
          kind: "remote",
          checks: [{ name: "server-health", ok: false, detail: base }],
          errors: [{ code: "OFFLINE", message: msg }],
        };
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
