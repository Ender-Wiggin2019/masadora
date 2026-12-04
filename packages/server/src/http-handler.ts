import { type CardBase, MasadoraError, type PaymentSource } from "@masadora/core";
import type { AuthPort } from "./ports.js";
import type { GachaService } from "./service.js";

export interface FetchHandlerOptions<TCard extends CardBase = CardBase> {
  service: GachaService<TCard>;
  auth: AuthPort;
  /** Route prefix to strip (defaults to `"/api"`). */
  basePath?: string;
  /** Exact CORS allowlist origins (never `*` with credentials). */
  corsOrigins?: readonly string[];
}

function json(payload: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...extraHeaders,
    },
  });
}

function corsHeaders(origin: string): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Idempotency-Key, Authorization",
    Vary: "Origin",
  };
}

/**
 * Runtime-agnostic Web Fetch handler. Mount directly in Node HTTP, Cloudflare
 * Workers, Next.js App/Pages Router, Hono, or Bun/Deno.
 */
export function createFetchHandler<TCard extends CardBase = CardBase>(
  options: FetchHandlerOptions<TCard>,
): (request: Request) => Promise<Response> {
  const prefix = (options.basePath ?? "/api").replace(/\/+$/, "");
  const allowedOrigins = new Set(options.corsOrigins ?? []);

  return async function handleRequest(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin");
    const isSameOrigin = !origin || origin === url.origin;
    const corsAllowed = isSameOrigin || allowedOrigins.has(origin);

    if (!corsAllowed) {
      return json({ error: { code: "CORS_ORIGIN_DENIED", message: "Origin not allowed." } }, 403);
    }

    const extra = origin && !isSameOrigin ? corsHeaders(origin) : {};
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: extra });
    }

    let path = url.pathname;
    if (prefix && path.startsWith(prefix)) {
      path = path.slice(prefix.length);
    }
    path = path.replace(/^\/+/, "").replace(/\/+$/, "");

    try {
      if (request.method === "GET" && path === "health") {
        return json({ ok: true, serverTime: new Date().toISOString() }, 200, extra);
      }

      if (request.method === "GET" && path === "catalog") {
        const cards = options.service.getCatalog();
        return json({ cards, count: cards.length }, 200, extra);
      }

      if (request.method === "GET" && path === "packs") {
        const packs = options.service.getPacks().map((p) => ({
          id: p.id,
          name: p.name,
          subtitle: p.subtitle,
          description: p.description,
          cost: p.cost,
          cardsPerPack: p.cardsPerPack,
          coverUrl: p.coverUrl,
          palette: p.palette,
          cardIds: p.cardIds,
          finishes: p.finishes,
          altChance: p.altChance,
          metadata: p.metadata,
        }));
        return json({ packs }, 200, extra);
      }

      const user = await options.auth.resolveUser(request);

      if (request.method === "GET" && path === "session") {
        if (!user) {
          return json({ authenticated: false, user: null, balance: 0 }, 200, extra);
        }
        const collection = await options.service.getCollection(user.id);
        return json(
          {
            authenticated: true,
            user,
            balance: collection.balance,
            serverTime: new Date().toISOString(),
          },
          200,
          extra,
        );
      }

      if (!user) {
        throw new MasadoraError("UNAUTHORIZED", "Authentication required.", { status: 401 });
      }

      if (request.method === "GET" && path === "collection") {
        return json(await options.service.getCollection(user.id), 200, extra);
      }

      if (request.method === "GET" && path === "history") {
        const limit = Math.min(200, Math.max(1, Number(url.searchParams.get("limit") ?? 50) || 50));
        const openings = await options.service.getHistory(user.id, limit);
        return json({ openings }, 200, extra);
      }

      const openMatch = path.match(/^packs\/([^/]+)\/open$/);
      if (request.method === "POST" && openMatch) {
        const packId = decodeURIComponent(openMatch[1]!);
        const body = (await request.json().catch(() => ({}))) as {
          idempotencyKey?: string;
          source?: PaymentSource;
        };
        const idempotencyKey =
          request.headers.get("Idempotency-Key") ?? body.idempotencyKey ?? undefined;
        const result = await options.service.openPack(user.id, {
          packId,
          idempotencyKey,
          source: body.source,
        });
        return json(result, 200, extra);
      }

      if (request.method === "POST" && path === "equip") {
        const body = (await request.json().catch(() => null)) as {
          cardId?: string;
          finish?: string | null;
          packId?: string;
        } | null;
        if (!body || typeof body.cardId !== "string" || body.cardId.trim() === "") {
          throw new MasadoraError("INVALID_REQUEST", "cardId is required.");
        }
        const collection = await options.service.equip(user.id, {
          cardId: body.cardId,
          finish: body.finish ?? null,
          packId: body.packId,
        });
        return json(collection, 200, extra);
      }

      return json({ error: { code: "NOT_FOUND", message: `Unknown route: /${path}` } }, 404, extra);
    } catch (error) {
      if (error instanceof MasadoraError) {
        return json(
          { error: { code: error.code, message: error.message, details: error.details } },
          error.status,
          extra,
        );
      }
      return json(
        { error: { code: "INTERNAL_ERROR", message: "Unexpected server error." } },
        500,
        extra,
      );
    }
  };
}
