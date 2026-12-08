/**
 * Turns an artist's official releases (MusicBrainz browse) into the data of an
 * artist guide page. Pure: no network. Reuses the tool's own version
 * classification and purchase planner, so pages and tool agree.
 */
import { combinedKind, formatKind } from "../core/formats";
import { releaseInfo } from "../core/match";
import type { MbRelease } from "../core/mb";
import { classifyText, combineClasses, fold, splitTitle } from "../core/normalize";
import { planPurchase, type PurchasePlan } from "../core/plan";
import type { AlbumCandidate, Edition, ReleaseAppearance } from "../core/types";

export const TOP_SONGS = 10;
/** Releases with more tracks than this are box sets / multi-album sets: not counted for popularity. */
const MAX_COUNTED_TRACKS = 40;
/** Extra weight for a song that was the title of a single. */
const SINGLE_BONUS = 3;
const MAX_ROWS = 12;
/** Fewer tracks than this is not treated as an album in the edition comparison. */
const MIN_ALBUM_TRACKS = 6;
/** Physical formats that carry audio for a home player (not video discs, not CD-R promos). */
const AUDIO_FORMAT = /^(CD|Enhanced CD|Copy Control CD|HDCD|SHM-CD|Blu-spec CD2?|HQCD|SACD|Hybrid SACD|\d+" Vinyl|Vinyl|Cassette|MiniDisc|8cm CD)$/;
/** Release groups whose audio isn't the studio song, or that aren't music. */
const EXCLUDED_SECONDARY = new Set(["Live", "Remix", "DJ-mix", "Interview", "Audiobook", "Spokenword", "Audio drama", "Field recording", "Demo"]);

export interface GuideEdition {
  id: string;
  date: string | null;
  country: string | null;
  formats: string[];
  trackCount: number | null;
  disambiguation: string;
  /** Tracks this edition has that the standard tracklist doesn't (e.g. bonus tracks). */
  extra: string[];
  /** Number of standard-tracklist tracks this edition lacks. */
  missing: number;
  standard: boolean;
}

export interface GuideAlbum {
  rgId: string;
  title: string;
  year: string | null;
  standardTracks: number;
  editions: GuideEdition[];
  /** Further physical editions with exactly the standard tracklist, not listed. */
  moreStandard: number;
}

export interface GuidePlanItem {
  rgId: string;
  rgTitle: string;
  releaseId: string;
  date: string | null;
  country: string | null;
  formats: string[];
  trackCount: number;
  songs: string[];
}

export interface GuidePlan {
  items: GuidePlanItem[];
  totalTracks: number;
  extraTracks: number;
  covered: number;
  uncoverable: string[];
  optimal: boolean;
}

export interface GuideData {
  slug: string;
  mbid: string;
  retrieved: string;
  releaseCount: number;
  topSongs: Array<{ title: string; records: number }>;
  plans: { fewestRecords: GuidePlan; fewestExtra: GuidePlan } | null;
  albums: GuideAlbum[];
}

interface Track {
  key: string; // song identity: title base, studio/variant only
  fullKey: string; // folded *recording* title (editions may print translated titles)
  title: string; // as printed on this release
  recTitle: string;
  recordingId: string;
  number: string;
  medium: number;
  format: string | null;
  isSong: boolean;
}

function tracksOf(r: MbRelease): Track[] {
  const out: Track[] = [];
  for (const m of r.media ?? []) {
    for (const t of m.tracks ?? m.track ?? []) {
      const rec = t.recording;
      const recTitle = rec?.title ?? t.title;
      const parts = splitTitle(recTitle);
      const cls = combineClasses([parts.versionClass, classifyText(rec?.disambiguation ?? "")]);
      out.push({
        key: parts.base,
        fullKey: fold(recTitle),
        title: t.title,
        recTitle,
        recordingId: rec?.id ?? "",
        number: t.number,
        medium: m.position,
        format: m.format ?? null,
        isSong: cls === "studio" || cls === "variant",
      });
    }
  }
  return out;
}

const usable = (r: MbRelease) => {
  const rg = r["release-group"];
  if ((rg["secondary-types"] ?? []).some((s) => EXCLUDED_SECONDARY.has(s))) return false;
  return !/karaoke/i.test(`${r.title} ${rg.title}`);
};
const isPhysical = (r: MbRelease) => combinedKind((r.media ?? []).map((m) => m.format ?? null)) === "physical";
const formatsOf = (r: MbRelease) => [...new Set((r.media ?? []).map((m) => m.format ?? "Unknown format"))];
const byDate = (a: { date: string | null }, b: { date: string | null }) => (a.date ?? "9999").localeCompare(b.date ?? "9999");

export function analyzeArtist(slug: string, mbid: string, releaseCount: number, releases: MbRelease[], retrieved: string): GuideData {
  const rel = releases.filter((r) => r.status === "Official" && usable(r));
  const tracks = new Map(rel.map((r) => [r.id, tracksOf(r)]));

  // 1. Best-known songs. Signals: distinct release groups with a physical
  //    release containing the song, ignoring box sets (they repeat whole albums
  //    and inflate early album tracks), plus a bonus when the song was the
  //    title of a physical single.
  const groupsBySong = new Map<string, Set<string>>();
  const singles = new Set<string>();
  const titleVotes = new Map<string, Map<string, number>>();
  const firstDate = new Map<string, string>();
  for (const r of rel) {
    const rg = r["release-group"];
    const ts = tracks.get(r.id)!;
    // Physical records only (these pages are about what to own), and no box sets.
    if (!isPhysical(r) || (r["track-count"] ?? ts.length) > MAX_COUNTED_TRACKS) continue;
    if (rg["primary-type"] === "Single") for (const part of rg.title.split(/\s+\/\s+/)) singles.add(splitTitle(part).base);
    for (const t of ts) {
      if (!t.isSong || !t.key) continue;
      (groupsBySong.get(t.key) ?? groupsBySong.set(t.key, new Set()).get(t.key)!).add(rg.id);
      const votes = titleVotes.get(t.key) ?? titleVotes.set(t.key, new Map()).get(t.key)!;
      votes.set(t.recTitle, (votes.get(t.recTitle) ?? 0) + 1);
      const d = r.date ?? "9999";
      if (d < (firstDate.get(t.key) ?? "9999")) firstDate.set(t.key, d);
    }
  }
  const score = (k: string, g: Set<string>) => g.size + (singles.has(k) ? SINGLE_BONUS : 0);
  const top = [...groupsBySong.entries()]
    .filter(([, g]) => g.size >= 2)
    .sort((a, b) => score(b[0], b[1]) - score(a[0], a[1]) || b[1].size - a[1].size || (firstDate.get(a[0]) ?? "9999").localeCompare(firstDate.get(b[0]) ?? "9999") || a[0].localeCompare(b[0]))
    .slice(0, TOP_SONGS);
  const topIndex = new Map(top.map(([k], i) => [k, i]));
  // Show the plain title ("Automatic", not "Automatic -Album Edit-") when the catalogue has one.
  const display = (k: string) => {
    const votes = [...titleVotes.get(k)!.entries()];
    const plain = votes.filter(([title]) => splitTitle(title).tags.length === 0);
    return (plain.length ? plain : votes).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]![0];
  };
  const topSongs = top.map(([k, g]) => ({ title: display(k), records: g.size }));

  // 2. Purchase plans over physical album/EP editions (same planner as the tool).
  let plans: GuideData["plans"] = null;
  if (top.length) {
    const groups = new Map<string, AlbumCandidate>();
    for (const r of rel) {
      const rg = r["release-group"];
      if (rg["primary-type"] !== "Album" && rg["primary-type"] !== "EP") continue;
      if (!isPhysical(r)) continue;
      const seen = new Set<number>();
      const appearances: ReleaseAppearance[] = [];
      for (const t of tracks.get(r.id)!) {
        const i = topIndex.get(t.key);
        if (i === undefined || !t.isSong || seen.has(i)) continue;
        seen.add(i);
        appearances.push({ inputIndex: i, recordingId: t.recordingId, confidence: "high", versionClass: "studio", trackNumber: t.number, mediumPosition: t.medium, mediumFormat: t.format, trackTitle: t.title });
      }
      if (!appearances.length) continue;
      const info = releaseInfo(r);
      const edition: Edition = { release: info, appearances, formats: formatsOf(r), formatKind: "physical" };
      const g = groups.get(rg.id) ?? {
        releaseGroupId: rg.id,
        title: rg.title,
        artistCredit: info.artistCredit,
        isVariousArtists: false,
        primaryType: rg["primary-type"] ?? null,
        secondaryTypes: rg["secondary-types"] ?? [],
        firstYear: null,
        editions: [],
      };
      g.editions.push(edition);
      groups.set(rg.id, g);
    }
    const toGuide = (p: PurchasePlan): GuidePlan => ({
      items: p.items.map((it) => ({
        rgId: it.album.releaseGroupId,
        rgTitle: it.album.title,
        releaseId: it.edition.release.id,
        date: it.edition.release.date,
        country: it.edition.release.country,
        formats: it.edition.formats,
        trackCount: it.trackCount,
        songs: it.covers.map((i) => topSongs[i]!.title),
      })),
      totalTracks: p.totalTracks,
      extraTracks: p.extraTracks,
      covered: p.covered.length,
      uncoverable: p.uncoverable.map((i) => topSongs[i]!.title),
      optimal: p.optimal,
    });
    const indices = top.map((_, i) => i);
    const opts = { formats: "physical", includeSingles: false, includeVariousArtists: true, verifiedOnly: true, timeBudgetMs: 3000 } as const;
    plans = {
      fewestRecords: toGuide(planPurchase([...groups.values()], indices, { ...opts, objective: "fewest-albums" })),
      fewestExtra: toGuide(planPurchase([...groups.values()], indices, { ...opts, objective: "fewest-extra-tracks" })),
    };
  }

  // 3. Studio albums and EPs: compare physical editions with the most common tracklist.
  const albums: GuideAlbum[] = [];
  const studio = new Map<string, MbRelease[]>();
  for (const r of rel) {
    const rg = r["release-group"];
    // Studio albums and EPs (many J-pop acts release EPs, e.g. YOASOBI); short ones drop out below.
    if ((rg["primary-type"] !== "Album" && rg["primary-type"] !== "EP") || (rg["secondary-types"] ?? []).length || !isPhysical(r)) continue;
    (studio.get(rg.id) ?? studio.set(rg.id, []).get(rg.id)!).push(r);
  }
  for (const [rgId, all] of studio) {
    const eds = all.filter((r) => (r.media ?? []).some((m) => AUDIO_FORMAT.test(m.format ?? "")));
    if (!eds.length) continue;
    const sig = (r: MbRelease) => [...new Set(tracks.get(r.id)!.map((t) => t.fullKey))].sort().join("\u0000");
    const counts = new Map<string, MbRelease[]>();
    for (const r of eds) (counts.get(sig(r)) ?? counts.set(sig(r), []).get(sig(r))!).push(r);
    const [stdSig, stdEds] = [...counts.entries()].sort(
      (a, b) => b[1].length - a[1].length || (a[1].map((r) => r.date ?? "9999").sort()[0] ?? "").localeCompare(b[1].map((r) => r.date ?? "9999").sort()[0] ?? ""),
    )[0]!;
    const stdKeys = new Set(stdSig.split("\u0000"));
    if (stdKeys.size < MIN_ALBUM_TRACKS) continue;
    const rows: GuideEdition[] = [];
    const row = (r: MbRelease, standard: boolean): GuideEdition => {
      const ts = tracks.get(r.id)!;
      const keys = new Set(ts.map((t) => t.fullKey));
      const extra = [...new Map(ts.filter((t) => !stdKeys.has(t.fullKey)).map((t) => [t.fullKey, t.title])).values()];
      return {
        id: r.id,
        date: r.date ?? null,
        country: r.country ?? null,
        formats: formatsOf(r).filter((f) => formatKind(f) !== "digital"),
        trackCount: r["track-count"] ?? ts.length,
        disambiguation: r.disambiguation ?? "",
        extra,
        missing: [...stdKeys].filter((k) => !keys.has(k)).length,
        standard,
      };
    };
    const stdSorted = [...stdEds].sort((a, b) => byDate({ date: a.date ?? null }, { date: b.date ?? null }));
    rows.push(row(stdSorted[0]!, true));
    const others = eds.filter((r) => sig(r) !== stdSig).map((r) => row(r, false)).sort(byDate);
    rows.push(...others.slice(0, MAX_ROWS - 1));
    const first = eds.map((r) => r.date).filter((d): d is string => !!d).sort()[0] ?? null;
    albums.push({
      rgId,
      title: eds[0]!["release-group"].title,
      year: first ? first.slice(0, 4) : null,
      standardTracks: stdKeys.size,
      editions: rows,
      moreStandard: stdEds.length - 1,
    });
  }
  albums.sort((a, b) => (a.year ?? "9999").localeCompare(b.year ?? "9999") || a.title.localeCompare(b.title));

  return { slug, mbid, retrieved, releaseCount, topSongs, plans, albums };
}
