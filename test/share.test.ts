import { describe, expect, it } from "vitest";
import { decodeShare, encodeShare, MAX_SHARE_BYTES } from "../src/core/share";

const tracks = [
  { artist: "宇多田ヒカル", title: "First Love" },
  { artist: "Daft Punk", title: "Horizon" },
  { artist: "周杰倫", title: "晴天" },
  { artist: "Queen", title: "Bohemian Rhapsody - Remastered 2011" },
];

describe("share links", () => {
  it("round-trips a list with CJK text and the rank mode", async () => {
    const hash = await encodeShare(tracks, "coverage");
    expect(hash).toMatch(/^s=1\.[A-Za-z0-9_-]+&m=coverage$/);
    const back = await decodeShare(`#${hash}`);
    expect(back?.tracks.map((t) => [t.artist, t.title])).toEqual(tracks.map((t) => [t.artist, t.title]));
    expect(back?.mode).toBe("coverage");
  });
  it("omits the default mode and keeps links short", async () => {
    const many = Array.from({ length: 200 }, (_, i) => ({ artist: "Radiohead", title: `Song number ${i}` }));
    const hash = await encodeShare(many);
    expect(hash).not.toContain("&m=");
    expect(hash.length).toBeLessThan(2500);
  });
  it("sanitises tabs and newlines inside names", async () => {
    const back = await decodeShare(await encodeShare([{ artist: "A\tB", title: "C\nD" }]));
    expect(back?.tracks).toMatchObject([{ artist: "A B", title: "C D" }]);
  });
  it("ignores fragments without a share and rejects damaged ones", async () => {
    expect(await decodeShare("")).toBeNull();
    expect(await decodeShare("#top")).toBeNull();
    await expect(decodeShare("#s=1.not*valid")).rejects.toThrow();
    await expect(decodeShare("#s=9.AAAA")).rejects.toThrow(/version/);
    await expect(decodeShare("#s=1.AAAA")).rejects.toThrow();
  });
  it("ignores an unknown rank mode", async () => {
    const hash = (await encodeShare(tracks)) + "&m=evil";
    expect((await decodeShare(hash))?.mode).toBeUndefined();
  });
  it("refuses decompression bombs", async () => {
    // 1 MB of a repeated line compresses to a few KB but must not be expanded.
    const bomb = await encodeShare([]).then(async () => {
      const big = new TextEncoder().encode("A\tB\n".repeat(256 * 1024));
      const cs = new Blob([big]).stream().pipeThrough(new CompressionStream("deflate-raw"));
      const buf = new Uint8Array(await new Response(cs).arrayBuffer());
      let s = "";
      for (const x of buf) s += String.fromCharCode(x);
      return "s=1." + btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    });
    expect(bomb.length).toBeLessThan(MAX_SHARE_BYTES);
    await expect(decodeShare(bomb)).rejects.toThrow(/too large/);
  });
});
