import { describe, expect, it, vi } from "vitest";
import { handleApi, json, type ApiDeps, type CacheLike } from "../src/worker/api";

function memCache(): CacheLike & { store: Map<string, string> } {
  const store = new Map<string, string>();
  return {
    store,
    async match(k) {
      const v = store.get(k);
      return v === undefined ? undefined : new Response(v, { headers: { "content-type": "application/json" } });
    },
    async put(k, r) {
      store.set(k, await r.text());
    },
  };
}

const get = (path: string, deps: ApiDeps) => handleApi(new Request(`https://x.test${path}`), deps);

describe("API", () => {
  it("builds the recording query itself and caches the result", async () => {
    const upstream = vi.fn(async () => json({ count: 0, recordings: [] }));
    const deps = { upstream, cache: memCache() };
    const r1 = await get("/api/recordings?title=Karma%20Police&artist=Radiohead", deps);
    expect(r1.status).toBe(200);
    expect(r1.headers.get("x-cache")).toBe("miss");
    expect(upstream).toHaveBeenCalledWith({ op: "searchRecordings", arg: { title: "Karma Police", artist: "Radiohead" } });
    const r2 = await get("/api/recordings?title=Karma%20Police&artist=Radiohead", deps);
    expect(r2.headers.get("x-cache")).toBe("hit");
    expect(upstream).toHaveBeenCalledTimes(1);
  });

  it("supports performance-name artist ids, every-word queries and artist lookups", async () => {
    const upstream = vi.fn(async () => json({ count: 0, recordings: [] }));
    const deps = { upstream, cache: memCache() };
    const a = "60d2ea34-1912-425f-bf9c-fc544e4448cd";
    const b = "cb191900-8ad8-46b9-b021-a093ee2b2f9b";
    expect((await get(`/api/recordings?title=E.M.A&arid=${a},${b}&terms=1`, deps)).status).toBe(200);
    expect(upstream).toHaveBeenLastCalledWith({ op: "searchRecordings", arg: { title: "E.M.A", artistIds: [a, b], matchTerms: true } });
    expect((await get(`/api/artist/${a}`, deps)).status).toBe(200);
    expect(upstream).toHaveBeenLastCalledWith({ op: "getArtist", arg: a });
    const six = Array(6).fill(a).join(",");
    expect((await get(`/api/recordings?title=x&arid=${six}`, deps)).status).toBe(400);
  });

  it("validates input", async () => {
    const deps = { upstream: vi.fn(), cache: null };
    expect((await get("/api/recordings?title=x", deps)).status).toBe(400);
    expect((await get("/api/recordings?title=x&arid=not-an-id", deps)).status).toBe(400);
    expect((await get(`/api/recordings?title=${"x".repeat(201)}&artist=a`, deps)).status).toBe(400);
    expect((await get("/api/release/../../etc", deps)).status).toBe(404);
    expect((await get("/api/anything", deps)).status).toBe(404);
    expect(deps.upstream).not.toHaveBeenCalled();
  });

  it("rejects non-GET", async () => {
    const res = await handleApi(new Request("https://x.test/api/health", { method: "POST" }), { upstream: vi.fn(), cache: null });
    expect(res.status).toBe(405);
  });

  it("applies the per-client limiter only to cache misses", async () => {
    const cache = memCache();
    const upstream = vi.fn(async () => json({ count: 0, artists: [] }));
    await get("/api/artists?name=Blur", { upstream, cache });
    const allow = vi.fn(async () => false);
    expect((await get("/api/artists?name=Blur", { upstream, cache, allow })).status).toBe(200);
    expect((await get("/api/artists?name=Oasis", { upstream, cache, allow })).status).toBe(429);
    expect(allow).toHaveBeenCalledTimes(1);
  });

  it("maps upstream busy to 503 with retry-after and does not cache it", async () => {
    const cache = memCache();
    const upstream = vi.fn(async () => json({ error: "busy" }, 503, { "retry-after": "7" }));
    const res = await get("/api/release/9ec1924a-67c3-4edf-a69d-6c90dbe811f1", { upstream, cache });
    expect(res.status).toBe(503);
    expect(res.headers.get("retry-after")).toBe("7");
    expect(cache.store.size).toBe(0);
  });
});
