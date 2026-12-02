/**
 * Purchase-plan solver. Synthetic candidates (test doubles, never shown as
 * real data) plus brute-force cross-checks of optimality.
 */
import { describe, expect, it } from "vitest";
import { DEFAULT_PLAN_OPTIONS, planPurchase, type PlanObjective, type PlanOptions } from "../src/core/plan";
import type { AlbumCandidate, Confidence, Edition } from "../src/core/types";

let ids = 0;
function edition(rg: string, trackCount: number | null, songs: number[], o: { format?: string; conf?: Confidence } = {}): Edition {
  const id = `rel-${++ids}`;
  return {
    release: {
      id, title: rg, artistCredit: "Artist", isVariousArtists: false, status: "Official", date: "2000-01-01", country: "GB",
      disambiguation: "", trackCount, releaseGroupId: rg, releaseGroupTitle: rg, primaryType: "Album", secondaryTypes: [],
    },
    appearances: songs.map((i, n) => ({
      inputIndex: i, recordingId: `rec-${i}`, confidence: o.conf ?? "high", versionClass: "studio",
      trackNumber: String(n + 1), mediumPosition: 1, mediumFormat: o.format ?? "CD", trackTitle: `Song ${i}`,
    })),
    formats: [o.format ?? "CD"],
    formatKind: o.format === "Digital Media" ? "digital" : "physical",
  };
}
const album = (rg: string, editions: Edition[], extra: Partial<AlbumCandidate> = {}): AlbumCandidate => ({
  releaseGroupId: rg, title: rg, artistCredit: "Artist", isVariousArtists: false, primaryType: "Album", secondaryTypes: [],
  firstYear: "2000", editions, ...extra,
});
const opts = (objective: PlanObjective, o: Partial<PlanOptions> = {}): PlanOptions => ({ ...DEFAULT_PLAN_OPTIONS, objective, timeBudgetMs: 5000, ...o });
const titles = (p: { items: { album: AlbumCandidate }[] }) => p.items.map((i) => i.album.title).sort();
const range = (n: number) => Array.from({ length: n }, (_, i) => i);

describe("the two objectives", () => {
  // Songs 0-5. A box set holds all six in 60 tracks; two studio albums of 10 tracks hold three each.
  const albums = [
    album("Box", [edition("Box", 60, range(6))]),
    album("First", [edition("First", 10, [0, 1, 2])]),
    album("Second", [edition("Second", 10, [3, 4, 5])]),
  ];
  it("fewest albums buys the box set", () => {
    const p = planPurchase(albums, range(6), opts("fewest-albums"));
    expect(titles(p)).toEqual(["Box"]);
    expect([p.totalTracks, p.extraTracks, p.optimal]).toEqual([60, 54, true]);
  });
  it("fewest extra tracks buys the two albums", () => {
    const p = planPurchase(albums, range(6), opts("fewest-extra-tracks"));
    expect(titles(p)).toEqual(["First", "Second"]);
    expect([p.totalTracks, p.extraTracks]).toEqual([20, 14]);
  });
});

describe("coverage details", () => {
  it("reports songs no allowed edition contains", () => {
    const albums = [album("A", [edition("A", 10, [0, 1])]), album("D", [edition("D", 10, [2], { format: "Digital Media" })])];
    const p = planPurchase(albums, [0, 1, 2, 3], opts("fewest-albums", { formats: "physical" }));
    expect(p.covered).toEqual([0, 1]);
    expect(p.uncoverable).toEqual([2, 3]);
    expect(p.uncoverableOnlyUncertain).toEqual([]); // song 2 exists only digitally, song 3 nowhere
  });
  it("uses only verified matches unless asked", () => {
    const albums = [album("A", [edition("A", 10, [0])]), album("U", [edition("U", 10, [1], { conf: "medium" })])];
    const strict = planPurchase(albums, [0, 1], opts("fewest-albums"));
    expect(strict.uncoverable).toEqual([1]);
    expect(strict.uncoverableOnlyUncertain).toEqual([1]);
    expect(planPurchase(albums, [0, 1], opts("fewest-albums", { verifiedOnly: false })).uncoverable).toEqual([]);
  });
  it("can buy two editions of one album when each has a song the other lacks", () => {
    const albums = [album("A", [edition("A", 12, [0, 1]), edition("A", 12, [0, 2])])];
    const p = planPurchase(albums, [0, 1, 2], opts("fewest-albums"));
    expect(p.items).toHaveLength(2);
    expect(p.duplicates).toEqual([0]);
  });
  it("prefers the edition with the bonus track over the plain one", () => {
    const plain = edition("RAM", 13, [0, 1, 2]);
    const jp = edition("RAM", 14, [0, 1, 2, 3]);
    const p = planPurchase([album("RAM", [plain, jp])], [0, 1, 2, 3], opts("fewest-extra-tracks"));
    expect(p.items.map((i) => i.edition.release.id)).toEqual([jp.release.id]);
  });
  it("assumes a long album when the track count is unknown, and says so", () => {
    const p = planPurchase([album("X", [edition("X", null, [0])])], [0], opts("fewest-extra-tracks"));
    expect(p.tracksEstimated).toBe(true);
    expect(p.totalTracks).toBe(30);
  });
  it("handles nothing to cover", () => {
    const p = planPurchase([], [0], opts("fewest-albums"));
    expect([p.items.length, p.uncoverable, p.optimal]).toEqual([0, [0], true]);
  });
});

// ---------------------------------------------------------------------------
// Brute force on random instances: the solver must match the true optimum.
// ---------------------------------------------------------------------------
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomInstance(seed: number, songs: number, n: number) {
  const r = rng(seed);
  return range(n).map((k) => {
    const set = range(songs).filter(() => r() < 0.3);
    if (!set.length) set.push(Math.floor(r() * songs));
    return album(`A${k}`, [edition(`A${k}`, set.length + Math.floor(r() * 15), set)]);
  });
}

function bruteForce(albums: AlbumCandidate[], songs: number[], objective: PlanObjective): [number, number] {
  const cands = albums.map((a) => ({ set: new Set(a.editions[0]!.appearances.map((x) => x.inputIndex)), tracks: a.editions[0]!.release.trackCount! }));
  const coverable = songs.filter((s) => cands.some((c) => c.set.has(s)));
  let best: [number, number] = [Infinity, Infinity];
  for (let mask = 0; mask < 1 << cands.length; mask++) {
    const chosen = cands.filter((_, i) => mask & (1 << i));
    if (!coverable.every((s) => chosen.some((c) => c.set.has(s)))) continue;
    const tracks = chosen.reduce((t, c) => t + c.tracks, 0);
    const cost: [number, number] = objective === "fewest-albums" ? [chosen.length, tracks] : [tracks, chosen.length];
    if (cost[0] < best[0] || (cost[0] === best[0] && cost[1] < best[1])) best = cost;
  }
  return best;
}

describe("optimality (brute-force cross-check)", () => {
  for (const objective of ["fewest-albums", "fewest-extra-tracks"] as const) {
    it(`${objective}: matches brute force on 150 random instances`, () => {
      for (let seed = 1; seed <= 150; seed++) {
        const songs = range(10);
        const albums = randomInstance(seed, songs.length, 12);
        const p = planPurchase(albums, songs, opts(objective));
        expect(p.optimal).toBe(true);
        const got: [number, number] = objective === "fewest-albums" ? [p.items.length, p.totalTracks] : [p.totalTracks, p.items.length];
        expect(got, `seed ${seed}`).toEqual(bruteForce(albums, songs, objective));
        expect([...p.covered, ...p.uncoverable].sort((a, b) => a - b), `seed ${seed}`).toEqual(songs);
      }
    });
  }
});

describe("performance", () => {
  it("50 songs x 300 editions finishes within budget, and says when it could not prove optimality", () => {
    const albums = randomInstance(42, 50, 300);
    const t0 = Date.now();
    const p = planPurchase(albums, range(50), opts("fewest-extra-tracks", { timeBudgetMs: 300 }));
    expect(Date.now() - t0).toBeLessThan(800);
    expect(p.covered).toHaveLength(50);
    // A clock that is always past the deadline forces the greedy fallback.
    let t = 0;
    const late = planPurchase(albums, range(50), opts("fewest-albums", { timeBudgetMs: 0 }), () => (t += 1000));
    expect(late.optimal).toBe(false);
    expect(late.covered).toHaveLength(50);
  });
});
