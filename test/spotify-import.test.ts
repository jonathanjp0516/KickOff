import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parseSpotifyFiles } from "../src/core/import-spotify";
import { listZip, readJsonEntries } from "../src/core/unzip";

const DIR = "test/fixtures/spotify";
const files = readdirSync(DIR)
  .filter((f) => f.endsWith(".json"))
  .map((name) => ({ name, text: readFileSync(join(DIR, name), "utf8") }));

describe("Spotify export parsing", () => {
  const { sources, unrecognized } = parseSpotifyFiles(files);
  const by = (kind: string, name = "") => sources.find((s) => s.kind === kind && s.name === name);

  it("reads playlists, skipping podcasts, local files, duplicates and empty playlists", () => {
    expect(by("playlist", "通勤")?.tracks).toEqual([
      { artist: "宇多田ヒカル", title: "First Love", album: "First Love" },
      { artist: "Daft Punk", title: "Horizon", album: "Random Access Memories" },
    ]);
    expect(by("playlist", "Empty")).toBeUndefined();
  });
  it("reads liked songs from the library", () => {
    expect(by("library")?.tracks.map((t) => t.title)).toEqual(["晴天", "Karma Police"]);
  });
  it("ranks the most played songs across both history formats, ignoring skips (<30 s) and podcasts", () => {
    // Both have 2 counted plays (Song 2: 1 in each history format; its 5 s and 4 s skips don't count),
    // so total listening time breaks the tie: Karma Police 521 s, Song 2 360 s.
    expect(by("top")?.tracks.map((t) => t.title)).toEqual(["Karma Police", "Song 2"]);
  });
  it("orders playlists first, then library, then most played", () => {
    expect(sources.map((s) => s.kind)).toEqual(["playlist", "playlist", "library", "top"]);
  });
  it("reports files it does not understand", () => {
    expect(unrecognized).toEqual(["Userdata.json"]);
  });
  it("survives malformed JSON", () => {
    expect(parseSpotifyFiles([{ name: "x.json", text: "{oops" }]).unrecognized).toEqual(["x.json"]);
  });
});

describe("ZIP reading", () => {
  it("reads JSON entries from a ZIP made by the standard zip tool (deflate and stored)", async () => {
    const tmp = mkdtempSync(join(tmpdir(), "spotify-zip-"));
    try {
      const zip = join(tmp, "my_spotify_data.zip");
      // A folder inside the ZIP, like Spotify's export; README stored uncompressed (-0 via -n).
      execFileSync("zip", ["-q", "-r", "-n", ".md", zip, "."], { cwd: resolve(DIR) });
      const buf = new Uint8Array(readFileSync(zip));
      expect(listZip(buf).map((e) => e.name).sort()).toContain("README.md");
      const entries = await readJsonEntries(buf);
      expect(entries.map((e) => e.name).sort()).toEqual(files.map((f) => f.name).sort());
      const parsed = parseSpotifyFiles(entries);
      expect(parsed.sources.map((s) => s.kind)).toEqual(["playlist", "playlist", "library", "top"]);
      const readme = listZip(buf).find((e) => e.name === "README.md")!;
      expect(new TextDecoder().decode(await readme.read())).toContain("Synthetic files");
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
  it("rejects files that are not ZIPs", () => {
    expect(() => listZip(new Uint8Array(100))).toThrow(/not a ZIP/);
  });
});
