/**
 * HTTP API, independent of Cloudflare bindings so it can be unit-tested.
 *
 *   GET /api/recordings?title=..&artist=..   (or &arid=<mbid>[,<mbid>...]; &terms=1 = every word required)
 *   GET /api/artists?name=..
 *   GET /api/release/<mbid>
 *   GET /api/artist/<mbid>          (performance-name relations only)
 *   GET /api/health
 *
 * The client never supplies a raw MusicBrainz query: the Worker builds the
 * only query shapes this product needs, so it can't be used as an open proxy.
 * Nothing about the caller is stored. The cache holds MusicBrainz responses
 * keyed by the normalised query.
 */
import { cacheKey } from "../core/cache-source";
import { MAX_ARTIST_IDS, isMbid, type RecordingQuery } from "../core/mb";
import type { MetadataSource } from "../core/source";

export type UpstreamOp =
  | { op: "searchRecordings"; arg: RecordingQuery }
  | { op: "searchArtists"; arg: string }
  | { op: "getRelease"; arg: string }
  | { op: "getArtist"; arg: string };

export interface CacheLike {
  match(key: string): Promise<Response | undefined>;
  put(key: string, res: Response): Promise<void>;
}

export interface ApiDeps {
  /** Performs one upstream call (through the global gate). */
  upstream: (op: UpstreamOp) => Promise<Response>;
  cache: CacheLike | null;
  /** Per-client limiter for cache misses; returns false when over limit. */
  allow?: (clientKey: string) => Promise<boolean>;
  waitUntil?: (p: Promise<unknown>) => void;
}

const SEARCH_TTL = 7 * 24 * 3600;
const RELEASE_TTL = 30 * 24 * 3600;
const MAX_FIELD = 200;

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "x-content-type-options": "nosniff", ...headers },
  });
}

const bad = (msg: string) => json({ error: msg }, 400);

function field(u: URL, name: string, required: boolean): string | null | Response {
  const v = (u.searchParams.get(name) ?? "").trim();
  if (!v) return required ? bad(`missing ${name}`) : null;
  if (v.length > MAX_FIELD) return bad(`${name} too long`);
  return v;
}

/** Parse and validate a request into an upstream op + cache key + TTL. */
export function route(url: URL): { op: UpstreamOp; key: string; ttl: number } | Response {
  const p = url.pathname;
  if (p === "/api/recordings") {
    const title = field(url, "title", true);
    if (title instanceof Response) return title;
    const artist = field(url, "artist", false);
    if (artist instanceof Response) return artist;
    const arid = field(url, "arid", false);
    if (arid instanceof Response) return arid;
    if (!artist && !arid) return bad("artist or arid required");
    const ids = arid ? arid.split(",") : [];
    if (ids.length > MAX_ARTIST_IDS || !ids.every(isMbid)) return bad("invalid arid");
    const arg: RecordingQuery = ids.length ? { title: title!, artistIds: ids } : { title: title!, artist: artist! };
    if (url.searchParams.get("terms") === "1") arg.matchTerms = true;
    return { op: { op: "searchRecordings", arg }, key: cacheKey("recording", arg), ttl: SEARCH_TTL };
  }
  if (p === "/api/artists") {
    const name = field(url, "name", true);
    if (name instanceof Response) return name;
    return { op: { op: "searchArtists", arg: name! }, key: cacheKey("artist", name!), ttl: SEARCH_TTL };
  }
  const a = /^\/api\/artist\/([0-9a-f-]{36})$/.exec(p);
  if (a && isMbid(a[1]!)) {
    return { op: { op: "getArtist", arg: a[1]! }, key: cacheKey("artist-id", a[1]!), ttl: RELEASE_TTL };
  }
  const m = /^\/api\/release\/([0-9a-f-]{36})$/.exec(p);
  if (m && isMbid(m[1]!)) {
    return { op: { op: "getRelease", arg: m[1]! }, key: cacheKey("release", m[1]!), ttl: RELEASE_TTL };
  }
  return json({ error: "not found" }, 404);
}

export async function handleApi(req: Request, deps: ApiDeps): Promise<Response> {
  const url = new URL(req.url);
  if (req.method !== "GET") return json({ error: "method not allowed" }, 405);
  if (url.pathname === "/api/health") return json({ ok: true });

  const r = route(url);
  if (r instanceof Response) return r;

  // Cache keys live in a private namespace; the version prefix lets a deploy
  // invalidate everything if the pruned shape changes.
  const cacheUrl = `https://cache.invalid/v1/${encodeURIComponent(r.key)}`;
  const hit = await deps.cache?.match(cacheUrl);
  if (hit) {
    const res = new Response(hit.body, hit);
    res.headers.set("x-cache", "hit");
    return res;
  }

  if (deps.allow) {
    const client = req.headers.get("cf-connecting-ip") ?? "local";
    if (!(await deps.allow(client))) {
      return json({ error: "Too many new lookups; please wait a minute." }, 429, { "retry-after": "30" });
    }
  }

  const up = await deps.upstream(r.op);
  if (!up.ok) {
    // Pass through busy/limit signals so the client can back off.
    const status = up.status === 503 || up.status === 429 ? 503 : 502;
    return json({ error: "Metadata service busy or unavailable", upstreamStatus: up.status }, status, {
      "retry-after": up.headers.get("retry-after") ?? "5",
    });
  }
  const body = await up.text();
  const headers = {
    "content-type": "application/json; charset=utf-8",
    "cache-control": `public, max-age=${r.ttl}`,
    "x-content-type-options": "nosniff",
  };
  const put = deps.cache?.put(cacheUrl, new Response(body, { headers }));
  if (put) deps.waitUntil ? deps.waitUntil(put) : await put;
  return new Response(body, { headers: { ...headers, "cache-control": "public, max-age=86400", "x-cache": "miss" } });
}

/** Dispatch an UpstreamOp onto a MetadataSource (used inside the gate). */
export async function runOp(source: MetadataSource, op: UpstreamOp): Promise<unknown> {
  switch (op.op) {
    case "searchRecordings":
      return source.searchRecordings(op.arg);
    case "searchArtists":
      return source.searchArtists(op.arg);
    case "getRelease":
      return source.getRelease(op.arg);
    case "getArtist":
      return source.getArtist(op.arg);
  }
}
