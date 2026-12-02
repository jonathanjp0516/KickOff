/**
 * Input adapters. Every input path produces InputTrack[]; future Spotify /
 * Apple Music importers implement the same `InputProvider` shape and return
 * plain artist/title pairs (no tokens or IDs leave the provider).
 */
import { en } from "../i18n/en";
import { formatIssue } from "../i18n/format";
import type { InputTrack } from "./types";

export interface InputProvider {
  readonly id: string;
  readonly label: string;
  load(): Promise<InputTrack[]>;
}

/** Input problems as codes, so the UI can show them in any language. */
export type ParseIssue =
  | { code: "unsplittable"; line: number; text: string }
  | { code: "capped"; max: number; n: number }
  | { code: "csv-empty" }
  | { code: "csv-no-columns" }
  | { code: "csv-missing"; row: number };

export interface ParseResult {
  tracks: InputTrack[];
  issues: ParseIssue[];
  /** The same issues in English (CLI, logs). */
  errors: string[];
}

export const MAX_TRACKS = 200;

// ---------------------------------------------------------------------------
// Pasted lists
// ---------------------------------------------------------------------------

/**
 * Accepts one song per line in any of these shapes:
 *   Artist - Title          Artist – Title          Artist － Title (full width)
 *   Title by Artist
 *   Artist<TAB>Title
 *   1. Artist - Title       (numbering is stripped)
 */
export function parsePastedList(text: string): ParseResult {
  const tracks: InputTrack[] = [];
  const issues: ParseIssue[] = [];
  const lines = text.split(/\r?\n/);
  lines.forEach((raw, i) => {
    const line = raw.replace(/^\s*(?:\d+[.)]|[-*•])\s+/, "").trim();
    if (!line || line.startsWith("#")) return;
    const ref = `line ${i + 1}`;
    let m: RegExpExecArray | null;
    if (line.includes("\t")) {
      const [a, t] = line.split("\t").map((s) => s.trim());
      if (a && t) return void tracks.push({ artist: a, title: t, sourceRef: ref });
    }
    // Spaced dash, en/em dash, full-width hyphen (－), horizontal bar (―) or minus sign.
    if ((m = /^(.+?)\s+[-\u2013\u2014\u2015\u2212\uFF0D]\s+(.+)$/.exec(line))) {
      return void tracks.push({ artist: m[1]!.trim(), title: m[2]!.trim(), sourceRef: ref });
    }
    if ((m = /^(.+)\s+by\s+(.+)$/i.exec(line))) {
      return void tracks.push({ artist: m[2]!.trim(), title: m[1]!.trim(), sourceRef: ref });
    }
    issues.push({ code: "unsplittable", line: i + 1, text: line });
  });
  return finish(tracks, issues);
}

// ---------------------------------------------------------------------------
// CSV (RFC 4180-ish). Header detection covers common playlist exports.
// ---------------------------------------------------------------------------

export function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  const delim = detectDelimiter(text);
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === delim) {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((f) => f.trim() !== ""));
}

function detectDelimiter(text: string): string {
  const first = text.split(/\r?\n/, 1)[0] ?? "";
  const counts = [",", ";", "\t"].map((d) => [d, first.split(d).length] as const);
  return counts.sort((a, b) => b[1] - a[1])[0]![0];
}

// English exports (e.g. Exportify), plus Japanese and Traditional Chinese headers.
const ARTIST_HEADERS = [
  "artist name(s)", "artist name", "artist", "artists", "artist(s)", "performer", "interpret",
  "アーティスト", "アーティスト名", "歌手", "歌手名", "演奏者", "藝人", "演出者", "演唱者",
];
const TITLE_HEADERS = [
  "track name", "title", "track", "song", "name", "song name", "track title", "titel",
  "曲名", "タイトル", "楽曲名", "トラック名", "歌名", "歌曲", "歌曲名稱", "標題",
];
const ALBUM_HEADERS = ["album name", "album", "album title", "アルバム", "アルバム名", "專輯", "專輯名稱"];

function findCol(header: string[], names: string[]): number {
  const h = header.map((x) => x.trim().toLowerCase().replace(/^﻿/, ""));
  for (const n of names) {
    const i = h.indexOf(n);
    if (i >= 0) return i;
  }
  return -1;
}

export function parseCsv(text: string): ParseResult {
  const rows = parseCsvRows(text.replace(/^﻿/, ""));
  const issues: ParseIssue[] = [];
  if (!rows.length) return withEnglish([], [{ code: "csv-empty" }]);
  const header = rows[0]!;
  let ai = findCol(header, ARTIST_HEADERS);
  let ti = findCol(header, TITLE_HEADERS);
  const li = findCol(header, ALBUM_HEADERS);
  let body = rows.slice(1);
  if (ai < 0 || ti < 0) {
    // No recognised header: assume "artist,title" columns.
    if (header.length >= 2) {
      ai = 0;
      ti = 1;
      body = rows;
    } else {
      return withEnglish([], [{ code: "csv-no-columns" }]);
    }
  }
  const tracks: InputTrack[] = [];
  body.forEach((r, i) => {
    const artist = (r[ai] ?? "").trim();
    const title = (r[ti] ?? "").trim();
    const row = i + (body === rows ? 1 : 2);
    const ref = `row ${row}`;
    if (!artist || !title) {
      issues.push({ code: "csv-missing", row });
      return;
    }
    tracks.push({ artist, title, ...(li >= 0 && r[li]?.trim() ? { album: r[li]!.trim() } : {}), sourceRef: ref });
  });
  return finish(tracks, issues);
}

// ---------------------------------------------------------------------------

/** Remove exact duplicates (case/space-insensitive) and enforce the size cap. */
function finish(tracks: InputTrack[], issues: ParseIssue[]): ParseResult {
  const seen = new Set<string>();
  const out: InputTrack[] = [];
  for (const t of tracks) {
    const key = `${t.artist}\u0000${t.title}`.toLowerCase().replace(/\s+/g, " ");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(t);
  }
  if (out.length > MAX_TRACKS) {
    issues.push({ code: "capped", max: MAX_TRACKS, n: out.length });
    out.length = MAX_TRACKS;
  }
  return withEnglish(out, issues);
}

function withEnglish(tracks: InputTrack[], issues: ParseIssue[]): ParseResult {
  return { tracks, issues, errors: issues.map((i) => formatIssue(i, en)) };
}

export function mergeInputs(...lists: InputTrack[][]): ParseResult {
  return finish(lists.flat(), []);
}
