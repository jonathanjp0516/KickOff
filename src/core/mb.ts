/**
 * MusicBrainz web-service shapes (subset) plus pruning and query building.
 * Pruned objects keep MusicBrainz field names, so the engine accepts either a
 * raw response or a pruned one.
 */
import { escapePhrase, titleTerms } from "./normalize";

export const MB_BASE = "https://musicbrainz.org/ws/2";
export const VARIOUS_ARTISTS_ID = "89ad4ac3-39f7-470e-963a-56509c546377";

export interface MbArtistCredit {
  name: string;
  joinphrase?: string;
  artist: { id: string; name: string; aliases?: Array<{ name: string }> };
}

export interface MbTrack {
  number: string;
  title: string;
  length?: number | null;
  recording?: { id: string; title: string; length?: number | null; disambiguation?: string };
}

export interface MbMedium {
  position: number;
  format?: string | null;
  "track-count": number;
  "track-offset"?: number;
  track?: MbTrack[];
  tracks?: MbTrack[];
}

export interface MbReleaseGroup {
  id: string;
  title: string;
  "primary-type"?: string | null;
  "secondary-types"?: string[];
}

export interface MbRelease {
  id: string;
  title: string;
  status?: string | null;
  date?: string;
  country?: string;
  disambiguation?: string;
  "track-count"?: number;
  barcode?: string | null;
  "artist-credit"?: MbArtistCredit[];
  "release-group": MbReleaseGroup;
  media?: MbMedium[];
}

export interface MbRecording {
  id: string;
  title: string;
  disambiguation?: string;
  length?: number | null;
  video?: boolean | null;
  "artist-credit"?: MbArtistCredit[];
  releases?: MbRelease[];
}

export interface MbRecordingSearch {
  count: number;
  offset?: number;
  recordings: MbRecording[];
}

/** Artist lookup, reduced to the "is person" relations (performance names). */
export interface MbArtist {
  id: string;
  name: string;
  relations?: Array<{ type: string; direction?: string; artist: { id: string; name: string } }>;
}

export interface MbArtistSearch {
  count: number;
  artists: Array<{ id: string; name: string; score?: number; disambiguation?: string; country?: string }>;
}

// ---------------------------------------------------------------------------
// Query building — the only query shapes this product ever sends upstream.
// ---------------------------------------------------------------------------

export interface RecordingQuery {
  title: string;
  artist?: string;
  /** One artist, or an artist plus its performance names (MusicBrainz "is person"). */
  artistIds?: string[];
  /** Require every word of the title instead of the exact phrase. */
  matchTerms?: boolean;
}

const MBID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const isMbid = (s: string) => MBID_RE.test(s);

export function recordingSearchQuery(q: RecordingQuery): string {
  const terms = q.matchTerms ? titleTerms(q.title).slice(0, 12) : [];
  const parts = [
    terms.length ? `recording:(${terms.map((t) => `+"${escapePhrase(t)}"`).join(" ")})` : `recording:"${escapePhrase(q.title)}"`,
  ];
  if (q.artistIds?.length) {
    if (q.artistIds.length > MAX_ARTIST_IDS || !q.artistIds.every(isMbid)) throw new Error("invalid artist id");
    const ids = q.artistIds.map((id) => `arid:${id}`);
    parts.push(ids.length === 1 ? ids[0]! : `(${ids.join(" OR ")})`);
  } else if (q.artist) {
    parts.push(`artist:"${escapePhrase(q.artist)}"`);
  }
  // Only recordings that appear on at least one official release; no videos.
  parts.push("status:official", "video:false");
  return parts.join(" AND ");
}

export function recordingSearchUrl(q: RecordingQuery, limit = 100): string {
  const p = new URLSearchParams({ query: recordingSearchQuery(q), fmt: "json", limit: String(limit) });
  return `${MB_BASE}/recording?${p}`;
}

export function artistSearchUrl(name: string): string {
  const n = escapePhrase(name);
  const p = new URLSearchParams({ query: `artist:"${n}" OR alias:"${n}"`, fmt: "json", limit: "5" });
  return `${MB_BASE}/artist?${p}`;
}

export const MAX_ARTIST_IDS = 5;

export function artistLookupUrl(id: string): string {
  if (!isMbid(id)) throw new Error("invalid artist id");
  return `${MB_BASE}/artist/${id}?inc=artist-rels&fmt=json`;
}

export function pruneArtist(a: MbArtist): MbArtist {
  return {
    id: a.id,
    name: a.name,
    relations: (a.relations ?? [])
      .filter((r) => r.type === "is person" && r.artist)
      .map((r) => ({ type: r.type, direction: r.direction, artist: { id: r.artist.id, name: r.artist.name } })),
  };
}

/** All official releases credited to an artist, with tracklists (MusicBrainz returns ~25–100 per page). */
export function releaseBrowseUrl(artistId: string, offset: number): string {
  if (!isMbid(artistId)) throw new Error("invalid artist id");
  const p = new URLSearchParams({ artist: artistId, status: "official", inc: "recordings release-groups media", limit: "100", offset: String(offset), fmt: "json" });
  return `${MB_BASE}/release?${p}`;
}

export interface MbReleaseBrowse {
  "release-count": number;
  "release-offset": number;
  releases: MbRelease[];
}

export function releaseLookupUrl(id: string): string {
  if (!isMbid(id)) throw new Error("invalid release id");
  return `${MB_BASE}/release/${id}?inc=recordings+artist-credits+release-groups&fmt=json`;
}

// ---------------------------------------------------------------------------
// Pruning: shrink payloads (often >1 MB) to what the engine reads.
// ---------------------------------------------------------------------------

function pruneCredit(ac: MbArtistCredit[] | undefined, withAliases: boolean): MbArtistCredit[] | undefined {
  return ac?.map((c) => ({
    name: c.name,
    ...(c.joinphrase ? { joinphrase: c.joinphrase } : {}),
    artist: {
      id: c.artist.id,
      name: c.artist.name,
      ...(withAliases && c.artist.aliases?.length
        ? { aliases: dedupe(c.artist.aliases.map((a) => a.name)).map((name) => ({ name })) }
        : {}),
    },
  }));
}

function dedupe<T>(xs: T[]): T[] {
  return [...new Set(xs)];
}

function pruneMedium(m: MbMedium): MbMedium {
  const tracks = m.track ?? m.tracks;
  return {
    position: m.position,
    format: m.format ?? null,
    "track-count": m["track-count"],
    ...(m["track-offset"] !== undefined ? { "track-offset": m["track-offset"] } : {}),
    ...(tracks
      ? {
          track: tracks.map((t) => ({
            number: t.number,
            title: t.title,
            length: t.length ?? null,
            ...(t.recording
              ? {
                  recording: {
                    id: t.recording.id,
                    title: t.recording.title,
                    length: t.recording.length ?? null,
                    disambiguation: t.recording.disambiguation ?? "",
                  },
                }
              : {}),
          })),
        }
      : {}),
  };
}

export function pruneRelease(r: MbRelease): MbRelease {
  return {
    id: r.id,
    title: r.title,
    status: r.status ?? null,
    ...(r.date ? { date: r.date } : {}),
    ...(r.country ? { country: r.country } : {}),
    ...(r.disambiguation ? { disambiguation: r.disambiguation } : {}),
    ...(r["track-count"] !== undefined ? { "track-count": r["track-count"] } : {}),
    ...(r.barcode ? { barcode: r.barcode } : {}),
    "artist-credit": pruneCredit(r["artist-credit"], false),
    "release-group": {
      id: r["release-group"].id,
      title: r["release-group"].title,
      "primary-type": r["release-group"]["primary-type"] ?? null,
      "secondary-types": r["release-group"]["secondary-types"] ?? [],
    },
    media: r.media?.map(pruneMedium),
  };
}

export function pruneRecordingSearch(s: MbRecordingSearch): MbRecordingSearch {
  return {
    count: s.count,
    recordings: s.recordings.map((r) => ({
      id: r.id,
      title: r.title,
      disambiguation: r.disambiguation ?? "",
      length: r.length ?? null,
      "artist-credit": pruneCredit(r["artist-credit"], true),
      releases: r.releases?.map(pruneRelease),
    })),
  };
}

export function pruneArtistSearch(s: MbArtistSearch): MbArtistSearch {
  return {
    count: s.count,
    artists: s.artists.map((a) => ({
      id: a.id,
      name: a.name,
      score: a.score,
      disambiguation: a.disambiguation,
      country: a.country,
    })),
  };
}

export function creditString(ac: MbArtistCredit[] | undefined): string {
  if (!ac?.length) return "";
  return ac.map((c) => c.name + (c.joinphrase ?? "")).join("").trim();
}
