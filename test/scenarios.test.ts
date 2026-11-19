/**
 * Offline replay of the Phase 0 scenarios against recorded, real MusicBrainz
 * responses (test/fixtures/mb, refreshed by `npm run spike -- --refresh`).
 */
import { describe, expect, it } from "vitest";
import { runMatch } from "../src/core/engine";
import { DEFAULT_RANK_OPTIONS, rankAlbums } from "../src/core/rank";
import { offlineSource } from "../scripts/lib/node-sources";
import { SCENARIOS } from "./scenarios";

const source = offlineSource("test/fixtures/mb");

describe.each(SCENARIOS)("$name", (sc) => {
  it.each(sc.expect)("$description", async (ex) => {
    const run = await runMatch(source, sc.tracks);
    expect(run.resolutions.filter((r) => r.status === "error")).toEqual([]);
    const ranked = rankAlbums(run.albums, sc.tracks.length, run.resolvedInputs, { ...DEFAULT_RANK_OPTIONS, ...sc.rank });
    expect(ex.check(ranked, run)).toBe(true);
  });
});

describe("evidence", () => {
  it("every match carries a recording id, track number and a reason", async () => {
    const sc = SCENARIOS.find((s) => s.id === "studio-album")!;
    const run = await runMatch(source, sc.tracks);
    for (const r of run.resolutions) for (const a of r.accepted) expect(a.reason.length).toBeGreaterThan(10);
    const ranked = rankAlbums(run.albums, sc.tracks.length, run.resolvedInputs);
    const ok = ranked[0]!;
    expect(ok.edition.appearances.map((a) => a.trackNumber).sort()).toEqual(["1", "10", "2", "5", "6"]) // Airbag, No Surprises, Paranoid Android, Let Down, Karma Police;
    expect(ok.missingResolvedInputs).toEqual([5]); // Creep is not on OK Computer
  });
});
