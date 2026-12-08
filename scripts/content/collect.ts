/**
 * Collect artist-guide data from MusicBrainz (slowly, politely) and write
 * content/artists/<slug>.json. Browse pages are cached in .cache/mb-browse so
 * a rerun only fetches what's missing.
 *
 *   npm run content                 # all artists in src/content/artists.ts
 *   npm run content -- jay-chou     # just one
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { analyzeArtist } from "../../src/content/analyze";
import { GUIDE_ARTISTS } from "../../src/content/artists";
import { fetchMbJson } from "../../src/core/direct-source";
import { pruneRelease, releaseBrowseUrl, type MbReleaseBrowse } from "../../src/core/mb";
import { Pacer } from "../../src/core/pacer";
import { USER_AGENT } from "../lib/node-sources";

const CACHE = ".cache/mb-browse";
const OUT = "content/artists";
mkdirSync(CACHE, { recursive: true });
mkdirSync(OUT, { recursive: true });
const pacer = new Pacer(1500);
const MAX_RELEASES = 3000;

async function page(mbid: string, offset: number): Promise<MbReleaseBrowse> {
  const file = join(CACHE, `${mbid}-${offset}.json`);
  if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8"));
  const raw = await fetchMbJson<MbReleaseBrowse>(releaseBrowseUrl(mbid, offset), { userAgent: USER_AGENT, pacer, maxRetries: 8 });
  const pruned: MbReleaseBrowse = { "release-count": raw["release-count"], "release-offset": raw["release-offset"], releases: raw.releases.map(pruneRelease) };
  writeFileSync(file, JSON.stringify(pruned));
  return pruned;
}

const only = process.argv.slice(2);
const today = new Date().toISOString().slice(0, 10);
for (const a of GUIDE_ARTISTS.filter((x) => !only.length || only.includes(x.slug))) {
  const releases = [];
  let offset = 0;
  let total = 0;
  do {
    const p = await page(a.mbid, offset);
    total = p["release-count"];
    releases.push(...p.releases);
    if (!p.releases.length) break;
    offset += p.releases.length;
    process.stdout.write(`\r${a.slug}: ${Math.min(offset, total)}/${total} releases   `);
  } while (offset < total && offset < MAX_RELEASES);
  const data = analyzeArtist(a.slug, a.mbid, total, releases, today);
  writeFileSync(join(OUT, `${a.slug}.json`), JSON.stringify(data, null, 1) + "\n");
  console.log(`\r${a.slug}: ${total} releases, ${data.topSongs.length} top songs, ${data.albums.length} studio albums, plan ${data.plans?.fewestRecords.items.length ?? 0}/${data.plans?.fewestExtra.items.length ?? 0} records`);
}
