/**
 * Cloudflare Worker entry. Static assets (public/) are served by the platform;
 * this code only runs for /api/*.
 */
import { DurableObject } from "cloudflare:workers";
import { DirectMbSource, UpstreamError } from "../core/direct-source";
import { Pacer } from "../core/pacer";
import { handleApi, json, runOp, type UpstreamOp } from "./api";

export interface Env {
  ASSETS: Fetcher;
  MB_GATE: DurableObjectNamespace<MbGate>;
  CLIENT_LIMITER?: RateLimit;
  /** MusicBrainz requires an identifying User-Agent with contact info. */
  MB_USER_AGENT: string;
}

/** Longest a request may queue for an upstream slot before we answer 503. */
const MAX_QUEUE_MS = 20_000;

/**
 * Global gate: one instance serialises every upstream MusicBrainz call from
 * all Worker isolates at <= 1 request / 1.1 s, as MusicBrainz asks.
 * Holds no persistent state.
 */
export class MbGate extends DurableObject<Env> {
  private readonly pacer = new Pacer(1100);

  async call(op: UpstreamOp): Promise<{ status: number; body?: string; retryAfter?: string }> {
    if (this.pacer.queueDelay() > MAX_QUEUE_MS) return { status: 503, retryAfter: "10" };
    const source = new DirectMbSource({ userAgent: this.env.MB_USER_AGENT, pacer: this.pacer, maxRetries: 2 });
    try {
      return { status: 200, body: JSON.stringify(await runOp(source, op)) };
    } catch (e) {
      if (e instanceof UpstreamError) return { status: e.status, retryAfter: "5" };
      return { status: 502 };
    }
  }
}

/**
 * Google Search Console HTML-file verification: answer 200 at the exact
 * "/googleXXXX.html" URL. The file itself lives in public/; asset routing would
 * otherwise 307-redirect to the extensionless path.
 */
async function serveVerificationFile(req: Request, env: Env, name: string): Promise<Response> {
  const asset = await env.ASSETS.fetch(new Request(new URL(`/${name.replace(/\.html$/, "")}`, req.url), { method: "GET" }));
  if (!asset.ok) return new Response("Not found", { status: 404 });
  return new Response(asset.body, { headers: { "content-type": "text/html; charset=utf-8", "x-content-type-options": "nosniff" } });
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    const verification = /^\/(google[0-9a-f]{16}\.html)$/.exec(url.pathname);
    if (verification) return serveVerificationFile(req, env, verification[1]!);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(req);

    const cache = (caches as unknown as { default: Cache }).default;
    try {
      return await handleApi(req, {
        cache: {
          match: async (k) => (await cache.match(k)) ?? undefined,
          put: (k, r) => cache.put(k, r),
        },
        allow: env.CLIENT_LIMITER
          ? async (key) => (await env.CLIENT_LIMITER!.limit({ key })).success
          : undefined,
        upstream: async (op) => {
          const gate = env.MB_GATE.get(env.MB_GATE.idFromName("musicbrainz"));
          const r = await gate.call(op);
          return r.status === 200
            ? new Response(r.body, { headers: { "content-type": "application/json; charset=utf-8" } })
            : json({ error: "upstream" }, r.status, r.retryAfter ? { "retry-after": r.retryAfter } : {});
        },
        waitUntil: (p) => ctx.waitUntil(p),
      });
    } catch {
      return json({ error: "internal error" }, 500);
    }
  },
} satisfies ExportedHandler<Env>;
