/**
 * Match a song list from the command line against live MusicBrainz
 * (cached in .cache/mb). Useful for checking real playlists without the UI.
 *
 *   npm run cli -- songs.txt             # "Artist - Title" per line, or a .csv
 *   npm run cli -- songs.csv --mode coverage --formats any --top 10
 */
import { readFileSync } from "node:fs";
import { runMatch } from "../src/core/engine";
import { parseCsv, parsePastedList } from "../src/core/parse";
import { DEFAULT_RANK_OPTIONS, rankAlbums, type RankOptions } from "../src/core/rank";
import { liveCachedSource } from "./lib/node-sources";

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith("--") && !args[args.indexOf(a) - 1]?.startsWith("--"));
if (!file) {
  console.error("usage: npm run cli -- <songs.txt|songs.csv> [--mode balanced|coverage|density] [--formats physical|physical-or-unknown|any] [--top N]");
  process.exit(1);
}
const opt = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const text = readFileSync(file, "utf8");
const parsed = file.endsWith(".csv") ? parseCsv(text) : parsePastedList(text);
parsed.errors.forEach((e) => console.error(`warning: ${e}`));

const run = await runMatch(liveCachedSource(".cache/mb"), parsed.tracks, (d, n, r) =>
  console.error(`[${d}/${n}] ${r.status.padEnd(19)} ${r.input.artist} — ${r.input.title}`),
);
const o: RankOptions = {
  ...DEFAULT_RANK_OPTIONS,
  ...(opt("mode") ? { mode: opt("mode") as RankOptions["mode"] } : {}),
  ...(opt("formats") ? { formats: opt("formats") as RankOptions["formats"] } : {}),
};
const ranked = rankAlbums(run.albums, parsed.tracks.length, run.resolvedInputs, o);
for (const [i, r] of ranked.slice(0, Number(opt("top") ?? 10)).entries()) {
  const e = r.edition.release;
  console.log(
    `\n${i + 1}. ${r.album.title} — ${r.album.artistCredit} [${[r.album.primaryType, ...r.album.secondaryTypes].join(" + ")}]` +
      `\n   ${r.matchedCount}/${parsed.tracks.length} of your songs, ${r.albumDensity === null ? "?" : Math.round(r.albumDensity * 100)}% of ${e.trackCount ?? "?"} tracks, ${r.highCount} verified` +
      `\n   edition: ${e.date ?? "?"} ${e.country ?? ""} ${e.disambiguation} (${r.edition.formats.join(" + ")}) https://musicbrainz.org/release/${e.id}`,
  );
  for (const a of r.edition.appearances.filter((a) => r.matchedInputs.includes(a.inputIndex))) {
    console.log(`     ${a.confidence === "high" ? "✓" : "?"} ${a.trackNumber.padStart(3)} ${a.trackTitle}`);
  }
}
const missing = run.resolutions.filter((r) => r.status !== "matched");
if (missing.length) console.log(`\nNot identified: ${missing.map((r) => `${r.input.artist} — ${r.input.title} (${r.status})`).join("; ")}`);
