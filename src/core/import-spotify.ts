/**
 * Spotify "Download your data" import. Runs entirely in the browser: the
 * files never leave the page.
 *
 * Spotify's support pages describe the export's contents but not its file or
 * key names, so recognition is by shape, accepting the key variants seen in
 * Account-data and Extended-streaming-history exports:
 *  - playlists:  { playlists: [{ name, items: [{ track: { trackName, artistName } }] }] }
 *  - library:    { tracks: [{ artist, track }] }
 *  - history:    [{ artistName, trackName, msPlayed }]
 *                [{ master_metadata_album_artist_name, master_metadata_track_name, ms_played }]
 */
import type { InputTrack } from "./types";

export type SourceKind = "playlist" | "library" | "top";

export interface ImportSource {
  id: string;
  kind: SourceKind;
  /** Playlist name (empty for library / top-played; the UI labels those). */
  name: string;
  tracks: InputTrack[];
}

export interface SpotifyImport {
  sources: ImportSource[];
  /** JSON files that matched no known shape (shown to help diagnose). */
  unrecognized: string[];
}

/** Spotify counts a play after 30 seconds. */
export const MIN_PLAY_MS = 30_000;
export const TOP_PLAYED = 50;

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === "object" && x !== null && !Array.isArray(x);
const str = (...xs: unknown[]) => {
  for (const x of xs) if (typeof x === "string" && x.trim()) return x.trim();
  return undefined;
};

function trackOf(x: unknown): InputTrack | null {
  if (!isObj(x)) return null;
  const title = str(x.trackName, x.track, x.master_metadata_track_name, x.track_name, x.name);
  const artist = str(x.artistName, x.artist, x.master_metadata_album_artist_name, x.artist_name);
  if (!title || !artist) return null;
  const album = str(x.albumName, x.album, x.master_metadata_album_album_name);
  return { artist, title, ...(album ? { album } : {}) };
}

function dedupe(tracks: InputTrack[]): InputTrack[] {
  const seen = new Set<string>();
  return tracks.filter((t) => {
    const k = `${t.artist}\u0000${t.title}`.toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

interface Play {
  artist: string;
  title: string;
  ms: number;
}

function historyOf(data: unknown): Play[] | null {
  if (!Array.isArray(data) || !data.length) return null;
  const plays: Play[] = [];
  let looksLikeHistory = false;
  for (const e of data) {
    if (!isObj(e)) return null;
    const ms = typeof e.msPlayed === "number" ? e.msPlayed : typeof e.ms_played === "number" ? e.ms_played : null;
    if (ms === null) return null;
    looksLikeHistory = true;
    const t = trackOf(e);
    if (t) plays.push({ artist: t.artist, title: t.title, ms }); // podcasts have no track/artist name
  }
  return looksLikeHistory ? plays : null;
}

export function parseSpotifyFiles(files: Array<{ name: string; text: string }>): SpotifyImport {
  const sources: ImportSource[] = [];
  const unrecognized: string[] = [];
  const plays: Play[] = [];
  let library: InputTrack[] = [];
  let n = 0;

  for (const f of files) {
    let data: unknown;
    try {
      data = JSON.parse(f.text);
    } catch {
      unrecognized.push(f.name);
      continue;
    }
    if (isObj(data) && Array.isArray(data.playlists)) {
      for (const p of data.playlists) {
        if (!isObj(p) || !Array.isArray(p.items)) continue;
        // Items wrap the track ({ track: {...}, episode, localTrack }); episodes and local files are skipped.
        const tracks = dedupe(p.items.map((it) => trackOf(isObj(it) && isObj(it.track) ? it.track : it)).filter((t): t is InputTrack => !!t));
        if (tracks.length) sources.push({ id: `p${n++}`, kind: "playlist", name: str(p.name) ?? "", tracks });
      }
      continue;
    }
    if (isObj(data) && Array.isArray(data.tracks)) {
      library = library.concat(data.tracks.map(trackOf).filter((t): t is InputTrack => !!t));
      continue;
    }
    const h = historyOf(data);
    if (h) {
      plays.push(...h);
      continue;
    }
    unrecognized.push(f.name);
  }

  if (library.length) sources.push({ id: "library", kind: "library", name: "", tracks: dedupe(library) });

  if (plays.length) {
    const tally = new Map<string, { t: InputTrack; count: number; ms: number }>();
    for (const p of plays) {
      if (p.ms < MIN_PLAY_MS) continue;
      const k = `${p.artist}\u0000${p.title}`.toLowerCase();
      const e = tally.get(k) ?? { t: { artist: p.artist, title: p.title }, count: 0, ms: 0 };
      e.count++;
      e.ms += p.ms;
      tally.set(k, e);
    }
    const top = [...tally.values()].sort((a, b) => b.count - a.count || b.ms - a.ms).slice(0, TOP_PLAYED);
    if (top.length) sources.push({ id: "top", kind: "top", name: "", tracks: top.map((e) => e.t) });
  }

  // Playlists by name, then library, then most played.
  const order: Record<SourceKind, number> = { playlist: 0, library: 1, top: 2 };
  sources.sort((a, b) => order[a.kind] - order[b.kind] || a.name.localeCompare(b.name));
  return { sources, unrecognized };
}
