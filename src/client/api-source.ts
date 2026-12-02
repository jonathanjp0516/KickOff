import type { MbArtist, MbArtistSearch, MbRecordingSearch, MbRelease, RecordingQuery } from "../core/mb";
import type { MetadataSource } from "../core/source";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Browser-side source: talks only to this site's /api, never to third parties. */
export class ApiSource implements MetadataSource {
  constructor(private readonly base = "", private readonly onWait?: (secs: number) => void) {}

  private async get<T>(path: string, params?: Record<string, string>): Promise<T> {
    const qs = params ? `?${new URLSearchParams(params)}` : "";
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(`${this.base}${path}${qs}`, { headers: { accept: "application/json" } });
      if (res.ok) return (await res.json()) as T;
      if ((res.status === 503 || res.status === 429) && attempt < 5) {
        const secs = Math.min(60, Number(res.headers.get("retry-after")) || 5 * (attempt + 1));
        this.onWait?.(secs);
        await sleep(secs * 1000);
        continue;
      }
      const msg = await res.json().then((j: unknown) => (j as { error?: string }).error).catch(() => null);
      throw new Error(msg ?? `lookup failed (${res.status})`);
    }
  }

  searchRecordings(q: RecordingQuery): Promise<MbRecordingSearch> {
    return this.get("/api/recordings", {
      title: q.title,
      ...(q.artistIds?.length ? { arid: q.artistIds.join(",") } : { artist: q.artist ?? "" }),
      ...(q.matchTerms ? { terms: "1" } : {}),
    });
  }
  searchArtists(name: string): Promise<MbArtistSearch> {
    return this.get("/api/artists", { name });
  }
  getArtist(id: string): Promise<MbArtist> {
    return this.get(`/api/artist/${encodeURIComponent(id)}`);
  }
  getRelease(id: string): Promise<MbRelease> {
    return this.get(`/api/release/${encodeURIComponent(id)}`);
  }
}
