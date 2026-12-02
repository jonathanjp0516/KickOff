/**
 * Key/value caching wrapper around any MetadataSource. The store is injected:
 * a directory of JSON files (Node scripts, test fixtures) or an in-memory Map.
 */
import type { MbArtist, MbArtistSearch, MbRecordingSearch, MbRelease, RecordingQuery } from "./mb";
import type { MetadataSource } from "./source";

export interface KvStore {
  get(key: string): Promise<unknown | undefined>;
  put(key: string, value: unknown): Promise<void>;
}

export function slug(s: string): string {
  return (
    s
      .normalize("NFKD")
      .replace(/\p{M}+/gu, "")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 60) || "x"
  );
}

export function cacheKey(kind: "recording", q: RecordingQuery): string;
export function cacheKey(kind: "artist" | "artist-id" | "release", s: string): string;
export function cacheKey(kind: string, q: RecordingQuery | string): string {
  if (typeof q === "string") return `${kind}__${slug(q)}`;
  return `recording__${slug(q.title)}__${q.artistIds?.length ? `arid-${q.artistIds.join("+")}` : slug(q.artist ?? "")}${q.matchTerms ? "__terms" : ""}`;
}

export class CachingSource implements MetadataSource {
  /** When `inner` is null the cache is read-only and misses throw (offline tests). */
  constructor(private readonly store: KvStore, private readonly inner: MetadataSource | null) {}

  private async through<T>(key: string, load: (s: MetadataSource) => Promise<T>): Promise<T> {
    const hit = await this.store.get(key);
    if (hit !== undefined) return hit as T;
    if (!this.inner) throw new Error(`offline cache miss: ${key}`);
    const v = await load(this.inner);
    await this.store.put(key, v);
    return v;
  }

  searchRecordings(q: RecordingQuery): Promise<MbRecordingSearch> {
    return this.through(cacheKey("recording", q), (s) => s.searchRecordings(q));
  }
  searchArtists(name: string): Promise<MbArtistSearch> {
    return this.through(cacheKey("artist", name), (s) => s.searchArtists(name));
  }
  getRelease(id: string): Promise<MbRelease> {
    return this.through(cacheKey("release", id), (s) => s.getRelease(id));
  }
  getArtist(id: string): Promise<MbArtist> {
    return this.through(cacheKey("artist-id", id), (s) => s.getArtist(id));
  }
}

export class MemoryStore implements KvStore {
  readonly map = new Map<string, unknown>();
  async get(k: string) {
    return this.map.get(k);
  }
  async put(k: string, v: unknown) {
    this.map.set(k, v);
  }
}
