/**
 * Recording resolution: input track -> accepted MusicBrainz recordings ->
 * official releases containing them.
 *
 * Accuracy rules (see docs/ARCHITECTURE.md §4):
 *  - artist must match a credited artist (name, credit string or alias), or the
 *    artist MBID when we resolved one;
 *  - title must match after folding and removing version tags;
 *  - live / remix / instrumental / acoustic / demo / re-recorded versions are
 *    never treated as the studio original (and vice versa);
 *  - only releases with status "Official" are used.
 */
import { MAX_ARTIST_IDS, VARIOUS_ARTISTS_ID, creditString, type RecordingQuery, type MbRecording, type MbRecordingSearch, type MbRelease } from "./mb";
import { classifyText, combineClasses, fold, foldArtist, inputArtistNames, queryArtist, needsTermQuery, splitTitle, titleSearchVariants } from "./normalize";
import type { MetadataSource } from "./source";
import type {
  AcceptedRecording,
  Confidence,
  InputTrack,
  RejectedRecordingSummary,
  ReleaseAppearance,
  ReleaseInfo,
  TrackResolution,
  VersionClass,
} from "./types";

/** Release-group secondary types whose audio is not the recording as released. */
const EXCLUDED_SECONDARY = new Set(["DJ-mix", "Interview", "Audiobook", "Spokenword", "Audio drama", "Field recording"]);

/** Same-master heuristic: separate MB recording entries within this length are "very likely identical". */
export const SAME_MASTER_TOLERANCE_MS = 4000;

export interface ResolvedTrack {
  resolution: TrackResolution;
  appearances: Array<{ release: ReleaseInfo; appearance: ReleaseAppearance }>;
}

/**
 * An artist plus the names MusicBrainz records as the same person
 * ("is person": e.g. SawanoHiroyuki[nZk] is a performance name of 澤野弘之).
 */
async function performanceNames(source: MetadataSource, id: string, name: string) {
  const ids = [id];
  const notes = new Map<string, string>();
  try {
    const a = await source.getArtist(id);
    for (const r of a.relations ?? []) {
      if (r.type !== "is person" || ids.includes(r.artist.id) || ids.length >= MAX_ARTIST_IDS) continue;
      ids.push(r.artist.id);
      notes.set(r.artist.id, `Credited as "${r.artist.name}", which MusicBrainz records as the same person as ${name}.`);
    }
  } catch {
    // Relations are an enhancement; fall back to the artist alone.
  }
  return { ids, notes };
}

export function releaseInfo(r: MbRelease): ReleaseInfo {
  const ac = r["artist-credit"];
  const rg = r["release-group"];
  return {
    id: r.id,
    title: r.title,
    artistCredit: creditString(ac),
    isVariousArtists:
      !!ac?.some((c) => c.artist.id === VARIOUS_ARTISTS_ID) || fold(creditString(ac)) === "various artists",
    status: r.status ?? null,
    date: r.date || null,
    country: r.country || null,
    disambiguation: r.disambiguation ?? "",
    trackCount: r["track-count"] ?? null,
    releaseGroupId: rg.id,
    releaseGroupTitle: rg.title,
    primaryType: rg["primary-type"] ?? null,
    secondaryTypes: rg["secondary-types"] ?? [],
  };
}

function artistMatches(rec: MbRecording, wanted: string[], artistIds?: string[]): boolean {
  const ac = rec["artist-credit"] ?? [];
  if (artistIds?.length) return ac.some((c) => artistIds.includes(c.artist.id));
  const names = new Set<string>([foldArtist(creditString(ac))]);
  for (const c of ac) {
    names.add(foldArtist(c.name));
    names.add(foldArtist(c.artist.name));
    for (const a of c.artist.aliases ?? []) names.add(foldArtist(a.name));
  }
  return wanted.some((w) => names.has(w));
}

function isKaraokeRelease(r: ReleaseInfo): boolean {
  return /karaoke/.test(fold(`${r.title} ${r.releaseGroupTitle} ${r.artistCredit}`));
}

/** A release of the artist's own studio album (not a compilation, live album, etc.). */
function isOwnStudioAlbum(r: MbRelease): boolean {
  const rg = r["release-group"];
  return rg["primary-type"] === "Album" && !(rg["secondary-types"] ?? []).length && !r["artist-credit"]?.some((c) => c.artist.id === VARIOUS_ARTISTS_ID);
}

function isUsableRelease(r: MbRelease): boolean {
  if (r.status !== "Official") return false;
  const sec = r["release-group"]["secondary-types"] ?? [];
  return !sec.some((s) => EXCLUDED_SECONDARY.has(s));
}

function versionFamily(c: VersionClass): "studio" | VersionClass {
  return c === "variant" ? "studio" : c;
}

const CLASS_LABEL: Record<VersionClass, string> = {
  studio: "studio",
  variant: "edit/mix",
  live: "live",
  remix: "remix",
  instrumental: "instrumental/karaoke",
  acoustic: "acoustic/alternate arrangement",
  demo: "demo/outtake",
  rerecording: "re-recording",
  other: "other version",
};
export const versionLabel = (c: VersionClass) => CLASS_LABEL[c];

const secs = (ms: number) => `${Math.round(ms / 1000)}s`;

/**
 * Pure function: interpret one recording-search response for one input track.
 */
export function resolveFromSearch(
  input: InputTrack,
  inputIndex: number,
  search: MbRecordingSearch,
  opts: {
    artistIds?: string[];
    /** Performance names: credited id -> how to explain it to the user. */
    aliasNotes?: Map<string, string>;
  } = {},
): ResolvedTrack {
  const inParts = splitTitle(input.title);
  const intent = versionFamily(inParts.versionClass);
  const wantedArtists = inputArtistNames(input.artist);

  const rejected = new Map<RejectedRecordingSummary["versionClass"], number>();
  const reject = (k: RejectedRecordingSummary["versionClass"]) => rejected.set(k, (rejected.get(k) ?? 0) + 1);

  interface Cand {
    rec: MbRecording;
    cls: VersionClass;
    loose: boolean;
    releases: MbRelease[];
  }
  const cands: Cand[] = [];

  for (const rec of search.recordings) {
    const releases = (rec.releases ?? []).filter(isUsableRelease);
    if (!releases.length) continue; // nothing official to own
    if (!artistMatches(rec, wantedArtists, opts.artistIds)) {
      reject("artist-mismatch");
      continue;
    }
    const rp = splitTitle(rec.title);
    let loose = false;
    if (rp.base !== inParts.base) {
      if (rp.core && rp.core === inParts.core) loose = true;
      else {
        reject("title-mismatch");
        continue;
      }
    }
    let cls = combineClasses([rp.versionClass, classifyText(rec.disambiguation ?? "")]);
    // Metadata gap: many live recordings carry no "live" disambiguation. If every
    // official release containing the recording is a Live release group, infer live.
    if (versionFamily(cls) === "studio" && releases.every((r) => (r["release-group"]["secondary-types"] ?? []).includes("Live"))) {
      cls = "live";
    }
    if (versionFamily(cls) !== intent) {
      reject(cls);
      continue;
    }
    cands.push({ rec, cls, loose, releases });
  }

  // Primary (reference) recording: prefer the one on the artist's own studio
  // albums, then the most widely released. Phase 1 finding: by release count
  // alone, Daft Punk's "Get Lucky" radio edit (on dozens of compilations) beat
  // the album version.
  const albumCount = (c: Cand) => c.releases.filter(isOwnStudioAlbum).length;
  const primary = [...cands].sort(
    (a, b) =>
      Number(albumCount(b) > 0) - Number(albumCount(a) > 0) ||
      Number(b.cls === "studio") - Number(a.cls === "studio") ||
      b.releases.length - a.releases.length,
  )[0];
  const primaryLen = primary?.rec.length ?? null;

  const accepted: AcceptedRecording[] = [];
  const appearances: ResolvedTrack["appearances"] = [];

  for (const c of cands) {
    let confidence: Confidence = "medium";
    let reason: string;
    const len = c.rec.length ?? null;
    if (intent !== "studio") {
      if (c === primary && fold(c.rec.title) === fold(input.title)) {
        confidence = "high";
        reason = `Exact title match for the requested ${versionLabel(c.cls)} version (${c.releases.length} official release${c.releases.length === 1 ? "" : "s"}).`;
      } else reason = `Matching ${versionLabel(c.cls)} version; the specific performance is not verified.`;
    } else if (c.loose) {
      reason = `Title matches only after ignoring bracketed text ("${c.rec.title}").`;
    } else if (c === primary) {
      confidence = "high";
      reason = `Most widely released recording of this song by this artist (${c.releases.length} official release${c.releases.length === 1 ? "" : "s"}).`;
      if (c.cls === "variant") reason += ` MusicBrainz labels it "${c.rec.disambiguation || c.rec.title}".`;
    } else if (c.cls === "studio" && albumCount(c) > 0) {
      confidence = "high";
      const alb = c.releases.find(isOwnStudioAlbum)!;
      reason = `Studio recording on the artist's own album "${alb["release-group"].title}".`;
    } else if (c.cls === "variant") {
      reason = `Different edit or mix: "${c.rec.disambiguation || c.rec.title}".`;
    } else if (len !== null && primaryLen !== null && Math.abs(len - primaryLen) <= SAME_MASTER_TOLERANCE_MS) {
      confidence = "high";
      reason = `Separate MusicBrainz entry with matching length (${secs(len)} vs ${secs(primaryLen)}); very likely the same recording.`;
    } else {
      reason =
        len === null || primaryLen === null
          ? "Same title and artist, but track length is unknown, so it may be a different recording."
          : `Same title and artist, but length differs (${secs(len)} vs ${secs(primaryLen)}); probably a different edit or recording.`;
    }

    const aliasNote = (c.rec["artist-credit"] ?? []).map((a) => opts.aliasNotes?.get(a.artist.id)).find(Boolean);
    if (aliasNote) reason += ` ${aliasNote}`;

    accepted.push({
      recordingId: c.rec.id,
      title: c.rec.title,
      disambiguation: c.rec.disambiguation ?? "",
      lengthMs: len,
      versionClass: c.cls,
      confidence,
      reason,
    });

    const recArtistIds = (c.rec["artist-credit"] ?? []).map((a) => a.artist.id);
    for (const rel of c.releases) {
      const info = releaseInfo(rel);
      if (isKaraokeRelease(info)) continue;
      if (confidence === "medium") {
        // An uncertain "studio" match on a live or remix album is most likely an
        // unlabelled live take / remix (Phase 0: Eagles, Hell Freezes Over).
        if (intent === "studio" && info.secondaryTypes.some((t) => t === "Live" || t === "Remix")) continue;
        // Release credited to a different, specific artist: likely a cover that
        // MusicBrainz attributes to the original artist (Phase 0: "Get Lucky").
        const relIds = new Set((rel["artist-credit"] ?? []).map((a) => a.artist.id));
        if (!info.isVariousArtists && relIds.size && !recArtistIds.some((id) => relIds.has(id))) continue;
      }
      for (const m of rel.media ?? []) {
        for (const t of m.track ?? m.tracks ?? []) {
          appearances.push({
            release: info,
            appearance: {
              inputIndex,
              recordingId: c.rec.id,
              confidence,
              versionClass: c.cls,
              trackNumber: t.number,
              mediumPosition: m.position,
              mediumFormat: m.format ?? null,
              trackTitle: t.title,
            },
          });
        }
      }
    }
  }

  const rejectedList = [...rejected.entries()].map(([versionClass, count]) => ({ versionClass, count }));
  const hasVersionRejects = rejectedList.some((r) => r.versionClass !== "artist-mismatch" && r.versionClass !== "title-mismatch");
  return {
    resolution: {
      inputIndex,
      input,
      status: accepted.length ? "matched" : hasVersionRejects ? "only-other-versions" : "not-found",
      accepted,
      rejected: rejectedList,
      searchedCount: search.recordings.length,
    },
    appearances,
  };
}

/**
 * Full resolution for one input track:
 *  1. name-based query with the title as typed, then with look-alike spellings
 *     ("sh0ut" -> "shout", "βios" -> "βιοσ") and, for titles with punctuation
 *     inside words ("E.M.A"), an every-word query, until something matches;
 *  2. if the artist name found nothing, an alias-aware artist lookup plus its
 *     MusicBrainz performance names ("is person"), and an MBID-based query
 *     for each title spelling.
 * Usually 1 upstream request. Titles needing no fallback spellings cost at
 * most 3 when nothing matches; the worst case (several spellings) is 10.
 */
export async function resolveTrack(source: MetadataSource, input: InputTrack, inputIndex: number): Promise<ResolvedTrack> {
  const title = splitTitle(input.title).queryTitle;
  const titles: Array<Pick<RecordingQuery, "title" | "matchTerms">> = [
    { title },
    ...titleSearchVariants(title).map((t) => ({ title: t })),
    ...(needsTermQuery(title) ? [{ title, matchTerms: true }] : []),
  ];
  try {
    const tried: ResolvedTrack[] = [];
    for (const t of titles) {
      const r = resolveFromSearch(input, inputIndex, await source.searchRecordings({ ...t, artist: queryArtist(input.artist) }));
      if (r.resolution.status === "matched") return r;
      tried.push(r);
    }

    const artistMiss = tried.some(
      (r) => r.resolution.searchedCount === 0 || r.resolution.rejected.some((x) => x.versionClass === "artist-mismatch"),
    );
    if (artistMiss) {
      const artists = await source.searchArtists(queryArtist(input.artist));
      const top = artists.artists[0];
      if (top && (top.score ?? 0) >= 90) {
        const { ids, notes } = await performanceNames(source, top.id, top.name);
        for (const t of titles) {
          const r = resolveFromSearch(input, inputIndex, await source.searchRecordings({ ...t, artistIds: ids }), {
            artistIds: ids,
            aliasNotes: notes,
          });
          if (r.resolution.status === "matched") return r;
          tried.push(r);
        }
      }
    }
    // Nothing matched: report the most informative attempt.
    return tried.find((r) => r.resolution.status === "only-other-versions") ?? tried.find((r) => r.resolution.searchedCount > 0) ?? tried[0]!;
  } catch (err) {
    return {
      resolution: {
        inputIndex,
        input,
        status: "error",
        accepted: [],
        rejected: [],
        searchedCount: 0,
        message: err instanceof Error ? err.message : String(err),
      },
      appearances: [],
    };
  }
}
