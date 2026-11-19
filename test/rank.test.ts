/**
 * Ranking semantics on small synthetic candidates. These are test doubles,
 * not presented anywhere as real catalogue data.
 */
import { describe, expect, it } from "vitest";
import { DEFAULT_RANK_OPTIONS, rankAlbums, type RankOptions } from "../src/core/rank";
import type { AlbumCandidate, Confidence, Edition } from "../src/core/types";

function edition(id: string, rg: string, trackCount: number, matched: number[], o: Partial<{ format: string; conf: Confidence; date: string; country: string }> = {}): Edition {
  return {
    release: {
      id, title: rg, artistCredit: "Artist", isVariousArtists: false, status: "Official", date: o.date ?? "2000-01-01",
      country: o.country ?? "GB", disambiguation: "", trackCount, releaseGroupId: rg, releaseGroupTitle: rg,
      primaryType: "Album", secondaryTypes: [],
    },
    appearances: matched.map((i, n) => ({
      inputIndex: i, recordingId: `rec-${i}`, confidence: o.conf ?? "high", versionClass: "studio",
      trackNumber: String(n + 1), mediumPosition: 1, mediumFormat: o.format ?? "CD", trackTitle: `Song ${i}`,
    })),
    formats: [o.format ?? "CD"],
    formatKind: o.format === "Digital Media" ? "digital" : "physical",
  };
}

function album(rg: string, editions: Edition[], extra: Partial<AlbumCandidate> = {}): AlbumCandidate {
  return { releaseGroupId: rg, title: rg, artistCredit: "Artist", isVariousArtists: false, primaryType: "Album", secondaryTypes: [], firstYear: "2000", editions, ...extra };
}

const range = (a: number, b: number) => Array.from({ length: b - a }, (_, i) => a + i);
const TOTAL = 30;
const ALL = range(0, TOTAL);
// Album A: 10 tracks, all 10 in the playlist. Album B: 20 tracks, 16 in the playlist.
const A = album("A", [edition("a1", "A", 10, range(0, 10))]);
const B = album("B", [edition("b1", "B", 20, range(10, 26))]);
const opts = (o: Partial<RankOptions>) => ({ ...DEFAULT_RANK_OPTIONS, ...o });

describe("10/10 album vs 16/20 album", () => {
  it("metrics distinguish them", () => {
    const [a, b] = ["A", "B"].map((id) => rankAlbums([A, B], TOTAL, ALL, opts({ mode: "coverage" })).find((r) => r.album.title === id)!);
    expect([a!.matchedCount, a!.albumDensity, a!.inputCoverage]).toEqual([10, 1, 10 / 30]);
    expect([b!.matchedCount, b!.albumDensity, b!.inputCoverage]).toEqual([16, 0.8, 16 / 30]);
  });
  it("coverage mode prefers B, density mode prefers A", () => {
    expect(rankAlbums([A, B], TOTAL, ALL, opts({ mode: "coverage" }))[0]!.album.title).toBe("B");
    expect(rankAlbums([A, B], TOTAL, ALL, opts({ mode: "density" }))[0]!.album.title).toBe("A");
  });
  it("balanced mode scores 10 vs 12.8", () => {
    const r = rankAlbums([A, B], TOTAL, ALL, opts({ mode: "balanced" }));
    expect(r.map((x) => [x.album.title, x.score])).toEqual([["B", 12.8], ["A", 10]]);
  });
});

describe("filters and editions", () => {
  it("density mode needs at least 2 matches (a 1-track single is not a 100% hit)", () => {
    const single = album("S", [edition("s1", "S", 1, [0])]);
    expect(rankAlbums([single, B], TOTAL, ALL, opts({ mode: "density" })).map((r) => r.album.title)).toEqual(["B"]);
  });
  it("singles are hidden unless requested", () => {
    const single = album("S", [edition("s1", "S", 2, [0, 1])], { primaryType: "Single" });
    expect(rankAlbums([single], TOTAL, ALL, opts({}))).toHaveLength(0);
    expect(rankAlbums([single], TOTAL, ALL, opts({ includeSingles: true }))).toHaveLength(1);
  });
  it("picks the edition with the most matches (e.g. a Japanese bonus track) and flags variance", () => {
    const rg = album("RAM", [edition("eu", "RAM", 13, [0, 1, 2]), edition("jp", "RAM", 14, [0, 1, 2, 3], { country: "JP" })]);
    const r = rankAlbums([rg], 4, [0, 1, 2, 3], opts({}))[0]!;
    expect(r.edition.release.id).toBe("jp");
    expect(r.editionsVary).toBe(true);
    expect(r.otherEditions.map((e) => e.edition.release.id)).toEqual(["eu"]);
  });
  it("physical-only filter skips digital editions and may pick a weaker physical one", () => {
    const rg = album("X", [edition("dig", "X", 10, [0, 1, 2], { format: "Digital Media" }), edition("cd", "X", 10, [0, 1])]);
    expect(rankAlbums([rg], 3, [0, 1, 2], opts({ formats: "physical" }))[0]!.edition.release.id).toBe("cd");
    expect(rankAlbums([rg], 3, [0, 1, 2], opts({ formats: "any" }))[0]!.edition.release.id).toBe("dig");
  });
  it("medium-confidence matches can be excluded, and count half in balanced mode", () => {
    const sure = album("Sure", [edition("s", "Sure", 10, [0, 1])]);
    const unsure = album("Unsure", [edition("u", "Unsure", 10, [2, 3], { conf: "medium" })]);
    expect(rankAlbums([sure, unsure], 5, range(0, 5), opts({ mode: "balanced" }))[0]!.album.title).toBe("Sure");
    expect(rankAlbums([sure, unsure], 5, range(0, 5), opts({ includeMedium: false })).map((r) => r.album.title)).toEqual(["Sure"]);
  });
  it("lists resolved input songs missing from the chosen edition", () => {
    const r = rankAlbums([A], TOTAL, [0, 1, 15], opts({}))[0]!;
    expect(r.missingResolvedInputs).toEqual([15]);
  });
});
