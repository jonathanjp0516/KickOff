/**
 * Share links: the song list travels in the URL fragment (#...), which
 * browsers never send to the server, so sharing stores nothing anywhere.
 *
 * Format: #s=1.<base64url(deflate-raw("artist\ttitle\n..."))>[&m=<rank mode>]
 */
import { MAX_TRACKS, parsePastedList } from "./parse";
import type { RankMode } from "./rank";
import type { InputTrack } from "./types";

const VERSION = "1";
/** Decompressed size cap: far above 200 songs, far below anything harmful. */
export const MAX_SHARE_BYTES = 64 * 1024;
const MODES: RankMode[] = ["balanced", "coverage", "density"];

function toBase64Url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(s: string): Uint8Array<ArrayBuffer> {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) throw new Error("bad encoding");
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

async function pipe(bytes: Uint8Array<ArrayBuffer>, stream: CompressionStream | DecompressionStream, limit = Infinity): Promise<Uint8Array<ArrayBuffer>> {
  const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      throw new Error("too large");
    }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  return out;
}

/** Tabs and newlines inside names would break the line format. */
const clean = (s: string) => s.replace(/[\t\r\n]+/g, " ").trim();

export async function encodeShare(tracks: InputTrack[], mode?: RankMode): Promise<string> {
  const text = tracks
    .slice(0, MAX_TRACKS)
    .map((t) => `${clean(t.artist)}\t${clean(t.title)}`)
    .join("\n");
  const packed = await pipe(new Uint8Array(new TextEncoder().encode(text)), new CompressionStream("deflate-raw"));
  return `s=${VERSION}.${toBase64Url(packed)}${mode && mode !== "balanced" ? `&m=${mode}` : ""}`;
}

export interface SharedList {
  tracks: InputTrack[];
  mode?: RankMode;
}

/** Returns null when the fragment holds no share; throws when it is damaged. */
export async function decodeShare(hash: string): Promise<SharedList | null> {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const s = params.get("s");
  if (!s) return null;
  const dot = s.indexOf(".");
  if (dot < 0 || s.slice(0, dot) !== VERSION) throw new Error("unknown share version");
  const bytes = await pipe(fromBase64Url(s.slice(dot + 1)), new DecompressionStream("deflate-raw"), MAX_SHARE_BYTES);
  const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes);
  const tracks = parsePastedList(text).tracks;
  if (!tracks.length) throw new Error("empty share");
  const m = params.get("m") as RankMode | null;
  return { tracks, ...(m && MODES.includes(m) ? { mode: m } : {}) };
}
