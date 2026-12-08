import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { CachingSource, type KvStore } from "../../src/core/cache-source";
import { DirectMbSource } from "../../src/core/direct-source";
import { Pacer } from "../../src/core/pacer";

export const USER_AGENT =
  process.env.MB_USER_AGENT ?? "PlaylistToAlbum/0.1 ( https://github.com/jonathanjp0516/Kickoff )";

export class DirStore implements KvStore {
  constructor(private readonly dir: string) {
    mkdirSync(dir, { recursive: true });
  }
  private path(k: string) {
    return join(this.dir, `${k}.json`);
  }
  async get(k: string) {
    const p = this.path(k);
    return existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : undefined;
  }
  async put(k: string, v: unknown) {
    writeFileSync(this.path(k), JSON.stringify(v));
  }
}

/** Live MusicBrainz at <=1 request / `intervalMs`, cached into `dir`. */
export function liveCachedSource(dir: string, o: { intervalMs?: number; maxRetries?: number } = {}) {
  const direct = new DirectMbSource({ userAgent: USER_AGENT, pacer: new Pacer(o.intervalMs ?? 1100), maxRetries: o.maxRetries ?? 3 });
  return new CachingSource(new DirStore(dir), direct);
}

export function offlineSource(dir: string) {
  return new CachingSource(new DirStore(dir), null);
}
