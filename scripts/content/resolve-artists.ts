/** One-off helper: resolve seed artist names to MusicBrainz IDs (prints candidates to review). */
import { liveCachedSource } from "../lib/node-sources";

const NAMES = process.argv.slice(2);
const src = liveCachedSource(".cache/mb", { intervalMs: 1500, maxRetries: 8 });
for (const n of NAMES) {
  const r = await src.searchArtists(n);
  const top = r.artists.slice(0, 3).map((a) => `${a.name} [${a.score}] ${a.id} ${a.country ?? ""} ${a.disambiguation ?? ""}`);
  console.log(`${n}\n  ${top.join("\n  ")}`);
}
