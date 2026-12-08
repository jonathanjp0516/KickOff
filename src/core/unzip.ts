/**
 * Minimal ZIP reader for the Spotify export: lists entries from the central
 * directory and inflates the ones asked for with DecompressionStream
 * ("deflate-raw"), which browsers and Node provide. No ZIP64, no encryption.
 */
export interface ZipEntry {
  name: string;
  size: number;
  read(): Promise<Uint8Array>;
}

export const MAX_ENTRY_BYTES = 100 * 1024 * 1024;

export function listZip(buf: Uint8Array<ArrayBuffer>): ZipEntry[] {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  // End of central directory: signature 0x06054b50 within the last 64 KB + 22 bytes.
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65_557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("not a ZIP file");
  const count = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  if (p === 0xffffffff || count === 0xffff) throw new Error("ZIP64 files are not supported");

  const entries: ZipEntry[] = [];
  const decoder = new TextDecoder();
  for (let i = 0; i < count; i++) {
    if (p + 46 > buf.length || view.getUint32(p, true) !== 0x02014b50) throw new Error("damaged ZIP directory");
    const flags = view.getUint16(p + 8, true);
    const method = view.getUint16(p + 10, true);
    const compSize = view.getUint32(p + 20, true);
    const size = view.getUint32(p + 24, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const local = view.getUint32(p + 42, true);
    const name = decoder.decode(buf.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    if (name.endsWith("/")) continue;

    entries.push({
      name,
      size,
      async read() {
        if (flags & 1) throw new Error("encrypted ZIP entries are not supported");
        if (size > MAX_ENTRY_BYTES) throw new Error("entry too large");
        if (view.getUint32(local, true) !== 0x04034b50) throw new Error("damaged ZIP entry");
        const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
        const data = buf.subarray(start, start + compSize);
        if (method === 0) return data;
        if (method !== 8) throw new Error(`unsupported compression method ${method}`);
        const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
        const out = new Uint8Array(await new Response(stream).arrayBuffer());
        if (out.length > MAX_ENTRY_BYTES) throw new Error("entry too large");
        return out;
      },
    });
  }
  return entries;
}

/** JSON files of a ZIP, decoded as text. */
export async function readJsonEntries(buf: Uint8Array<ArrayBuffer>): Promise<Array<{ name: string; text: string }>> {
  const out: Array<{ name: string; text: string }> = [];
  for (const e of listZip(buf)) {
    if (!/\.json$/i.test(e.name) || e.size > MAX_ENTRY_BYTES) continue;
    out.push({ name: e.name, text: new TextDecoder().decode(await e.read()) });
  }
  return out;
}
