/**
 * Direct musicbrainz.org access, used by the Worker (behind the global gate)
 * and by Node scripts. Identifies itself with a User-Agent as MusicBrainz
 * requires, paces requests, retries on 503, and prunes responses.
 */
import {
  artistLookupUrl,
  artistSearchUrl,
  pruneArtist,
  pruneArtistSearch,
  pruneRecordingSearch,
  pruneRelease,
  recordingSearchUrl,
  releaseLookupUrl,
  type MbArtist,
  type MbArtistSearch,
  type MbRecordingSearch,
  type MbRelease,
  type RecordingQuery,
} from "./mb";
import { Pacer } from "./pacer";
import type { MetadataSource } from "./source";

export interface FetchJsonOptions {
  userAgent: string;
  pacer?: Pacer;
  fetchImpl?: typeof fetch;
  maxRetries?: number;
}

export class UpstreamError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export async function fetchMbJson<T>(url: string, o: FetchJsonOptions): Promise<T> {
  const f = o.fetchImpl ?? fetch;
  const retries = o.maxRetries ?? 3;
  for (let attempt = 0; ; attempt++) {
    await o.pacer?.slot();
    const res = await f(url, { headers: { "User-Agent": o.userAgent, Accept: "application/json" } });
    if (res.ok) return (await res.json()) as T;
    if ((res.status === 503 || res.status === 429) && attempt < retries) {
      o.pacer?.backoff(2000 * (attempt + 1));
      if (!o.pacer) await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
      continue;
    }
    throw new UpstreamError(`MusicBrainz responded ${res.status}`, res.status);
  }
}

export class DirectMbSource implements MetadataSource {
  constructor(private readonly o: FetchJsonOptions) {}

  async searchRecordings(q: RecordingQuery): Promise<MbRecordingSearch> {
    return pruneRecordingSearch(await fetchMbJson<MbRecordingSearch>(recordingSearchUrl(q), this.o));
  }
  async searchArtists(name: string): Promise<MbArtistSearch> {
    return pruneArtistSearch(await fetchMbJson<MbArtistSearch>(artistSearchUrl(name), this.o));
  }
  async getArtist(id: string): Promise<MbArtist> {
    return pruneArtist(await fetchMbJson<MbArtist>(artistLookupUrl(id), this.o));
  }
  async getRelease(id: string): Promise<MbRelease> {
    return pruneRelease(await fetchMbJson<MbRelease>(releaseLookupUrl(id), this.o));
  }
}
