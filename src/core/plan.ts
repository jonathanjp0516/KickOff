/**
 * Purchase plan: which editions to buy so that every song that *can* be
 * covered is covered. A weighted set-cover problem, solved exactly by
 * branch and bound within a time budget (greedy result otherwise).
 *
 * Like ranking, this takes only music metadata: no prices or retailer data.
 */
import { editionAllowed, sortableDate, type RankOptions } from "./rank";
import type { AlbumCandidate, Edition } from "./types";

export type PlanObjective = "fewest-albums" | "fewest-extra-tracks";

export interface PlanOptions extends Pick<RankOptions, "formats" | "includeSingles" | "includeVariousArtists"> {
  objective: PlanObjective;
  /** Use only high-confidence matches (default true). */
  verifiedOnly: boolean;
  /** Stop searching for a proof of optimality after this long. */
  timeBudgetMs: number;
}

export const DEFAULT_PLAN_OPTIONS: Omit<PlanOptions, "objective"> = {
  formats: "physical-or-unknown",
  includeSingles: false,
  includeVariousArtists: true,
  verifiedOnly: true,
  timeBudgetMs: 200,
};

/** Track count assumed when MusicBrainz has none (a pessimistic album length). */
export const UNKNOWN_TRACK_COUNT = 30;

export interface PlanItem {
  album: AlbumCandidate;
  edition: Edition;
  /** Input songs on this edition (indices). */
  covers: number[];
  trackCount: number;
  trackCountKnown: boolean;
}

export interface PurchasePlan {
  objective: PlanObjective;
  items: PlanItem[];
  /** Input songs the plan covers. */
  covered: number[];
  /** Identified songs no allowed edition contains (with current filters). */
  uncoverable: number[];
  /** Subset of `uncoverable` that allowed editions contain with uncertain matches only. */
  uncoverableOnlyUncertain: number[];
  /** Songs on more than one planned item. */
  duplicates: number[];
  totalTracks: number;
  /** Tracks bought that are not on the user's list, duplicates included. */
  extraTracks: number;
  /** True when some planned edition has no track count in MusicBrainz. */
  tracksEstimated: boolean;
  /** True when branch and bound proved no better plan exists. */
  optimal: boolean;
}

interface Cand {
  album: AlbumCandidate;
  edition: Edition;
  set: number[]; // sorted input indices
  bits: bigint;
  tracks: number;
  known: boolean;
}

type Cost = [number, number];
const lt = (a: Cost, b: Cost) => a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]);
const add = (a: Cost, b: Cost): Cost => [a[0] + b[0], a[1] + b[1]];
const popcount = (x: bigint) => {
  let n = 0;
  for (; x; x &= x - 1n) n++;
  return n;
};

export function planPurchase(
  albums: AlbumCandidate[],
  resolvedInputs: number[],
  o: PlanOptions,
  now: () => number = () => Date.now(),
): PurchasePlan {
  const wanted = new Set(resolvedInputs);
  const bit = (i: number) => 1n << BigInt(i);

  // 1. Candidates: every allowed edition with at least one wanted song.
  let cands: Cand[] = [];
  for (const album of albums) {
    if (!o.includeSingles && album.primaryType === "Single") continue;
    if (!o.includeVariousArtists && album.isVariousArtists) continue;
    for (const edition of album.editions) {
      if (!editionAllowed(edition, o)) continue;
      const set = [
        ...new Set(edition.appearances.filter((a) => wanted.has(a.inputIndex) && (!o.verifiedOnly || a.confidence === "high")).map((a) => a.inputIndex)),
      ].sort((a, b) => a - b);
      if (!set.length) continue;
      const tc = edition.release.trackCount;
      const known = !!tc && tc >= set.length;
      cands.push({ album, edition, set, bits: set.reduce((b, i) => b | bit(i), 0n), tracks: known ? tc! : Math.max(UNKNOWN_TRACK_COUNT, set.length), known });
    }
  }

  // Songs present on allowed editions only through uncertain matches.
  const anyEvidence = new Set<number>();
  if (o.verifiedOnly) {
    for (const album of albums) {
      if ((!o.includeSingles && album.primaryType === "Single") || (!o.includeVariousArtists && album.isVariousArtists)) continue;
      for (const e of album.editions) if (editionAllowed(e, o)) for (const a of e.appearances) anyEvidence.add(a.inputIndex);
    }
  }

  // 2. Dominance: drop A if some B covers a superset with no more tracks. Each
  //    item costs (1 album, n tracks), so swapping A for B never hurts either
  //    objective. Ties keep the better-documented edition.
  cands.sort(
    (a, b) =>
      b.set.length - a.set.length ||
      a.tracks - b.tracks ||
      Number(b.known) - Number(a.known) ||
      Number(b.edition.formatKind === "physical") - Number(a.edition.formatKind === "physical") ||
      sortableDate(a.edition.release.date).localeCompare(sortableDate(b.edition.release.date)) ||
      a.edition.release.id.localeCompare(b.edition.release.id),
  );
  const kept: Cand[] = [];
  for (const c of cands) {
    if (!kept.some((k) => (c.bits & ~k.bits) === 0n && k.tracks <= c.tracks)) kept.push(c);
  }
  cands = kept;

  const universe = cands.reduce((u, c) => u | c.bits, 0n);
  const uncoverable = resolvedInputs.filter((i) => !(universe & bit(i)));
  const cost = (c: Cand): Cost => (o.objective === "fewest-albums" ? [1, c.tracks] : [c.tracks, 1]);

  // 3. Greedy upper bound.
  const greedy: Cand[] = [];
  let left = universe;
  while (left) {
    let best: Cand | null = null;
    let bestVal = -1;
    for (const c of cands) {
      const n = popcount(c.bits & left);
      if (!n) continue;
      const val = o.objective === "fewest-albums" ? n * 1e6 - c.tracks : n / c.tracks;
      if (val > bestVal) {
        bestVal = val;
        best = c;
      }
    }
    greedy.push(best!);
    left &= ~best!.bits;
  }
  let bestSet = greedy;
  let bestCost = greedy.reduce<Cost>((s, c) => add(s, cost(c)), [0, 0]);

  // 4. Branch and bound: branch on the uncovered song with fewest candidates.
  const coveringIdx = new Map<number, Cand[]>();
  for (const c of cands) for (const i of c.set) (coveringIdx.get(i) ?? coveringIdx.set(i, []).get(i)!).push(c);

  const deadline = now() + o.timeBudgetMs;
  let timedOut = false;
  let nodes = 0;

  const lowerBound = (rem: bigint): number => {
    // Fractional bound on the primary cost.
    const r = popcount(rem);
    if (o.objective === "fewest-albums") {
      let maxCover = 0;
      for (const c of cands) maxCover = Math.max(maxCover, popcount(c.bits & rem));
      return Math.ceil(r / maxCover);
    }
    let minRatio = Infinity;
    for (const c of cands) {
      const n = popcount(c.bits & rem);
      if (n) minRatio = Math.min(minRatio, c.tracks / n);
    }
    return Math.ceil(r * minRatio - 1e-9);
  };

  const chosen: Cand[] = [];
  const search = (rem: bigint, cur: Cost): void => {
    if (timedOut) return;
    if (++nodes % 256 === 0 && now() > deadline) {
      timedOut = true;
      return;
    }
    if (!rem) {
      if (lt(cur, bestCost)) {
        bestCost = cur;
        bestSet = [...chosen];
      }
      return;
    }
    const lb = cur[0] + lowerBound(rem);
    if (lb > bestCost[0] || (lb === bestCost[0] && cur[1] >= bestCost[1])) return;

    let pivot = -1;
    let pivotN = Infinity;
    for (let x = rem, i = 0; x; x >>= 1n, i++) {
      if (!(x & 1n)) continue;
      const n = coveringIdx.get(i)!.length;
      if (n < pivotN) {
        pivotN = n;
        pivot = i;
      }
    }
    const options = [...coveringIdx.get(pivot)!].sort((a, b) => popcount(b.bits & rem) - popcount(a.bits & rem) || a.tracks - b.tracks);
    for (const c of options) {
      chosen.push(c);
      search(rem & ~c.bits, add(cur, cost(c)));
      chosen.pop();
    }
  };
  search(universe, [0, 0]);

  // 5. Report.
  const counts = new Map<number, number>();
  for (const c of bestSet) for (const i of c.set) counts.set(i, (counts.get(i) ?? 0) + 1);
  const items = [...bestSet]
    .sort((a, b) => b.set.length - a.set.length || a.tracks - b.tracks)
    .map((c) => ({ album: c.album, edition: c.edition, covers: c.set, trackCount: c.tracks, trackCountKnown: c.known }));
  const covered = [...counts.keys()].sort((a, b) => a - b);
  const totalTracks = items.reduce((s, i) => s + i.trackCount, 0);
  return {
    objective: o.objective,
    items,
    covered,
    uncoverable,
    uncoverableOnlyUncertain: uncoverable.filter((i) => anyEvidence.has(i)),
    duplicates: [...counts].filter(([, n]) => n > 1).map(([i]) => i).sort((a, b) => a - b),
    totalTracks,
    extraTracks: totalTracks - covered.length,
    tracksEstimated: items.some((i) => !i.trackCountKnown),
    optimal: !timedOut,
  };
}
