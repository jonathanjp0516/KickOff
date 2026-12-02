/**
 * Ranking. Deliberately takes ONLY music metadata: there is no parameter
 * through which retailer, affiliate or price data could influence order.
 */
import type { AlbumCandidate, Edition } from "./types";

export type RankMode = "coverage" | "density" | "balanced";
export type FormatFilter = "physical" | "physical-or-unknown" | "any";

export interface RankOptions {
  mode: RankMode;
  formats: FormatFilter;
  includeSingles: boolean;
  includeVariousArtists: boolean;
  /** Count medium-confidence matches (edits/mixes, unverified entries). */
  includeMedium: boolean;
  minMatches: number;
}

export const DEFAULT_RANK_OPTIONS: RankOptions = {
  mode: "balanced",
  formats: "physical-or-unknown",
  includeSingles: false,
  includeVariousArtists: true,
  includeMedium: true,
  minMatches: 1,
};

export interface EditionMetrics {
  edition: Edition;
  matchedInputs: number[];
  matchedCount: number;
  highCount: number;
  /** matched / album track count (null when MB lacks a track count). */
  albumDensity: number | null;
}

export interface RankedAlbum extends EditionMetrics {
  album: AlbumCandidate;
  /** matched / number of songs the user entered. */
  inputCoverage: number;
  score: number;
  /** Other allowed editions, best first. */
  otherEditions: EditionMetrics[];
  /** True if allowed editions differ in how many input songs they contain. */
  editionsVary: boolean;
  /** Input songs (indices) that were resolved but are not on this edition. */
  missingResolvedInputs: number[];
}

export function editionAllowed(e: Edition, o: Pick<RankOptions, "formats">): boolean {
  if (o.formats === "physical") return e.formatKind === "physical";
  if (o.formats === "physical-or-unknown") return e.formatKind !== "digital";
  return true;
}

export function editionMetrics(e: Edition, o: Pick<RankOptions, "includeMedium">): EditionMetrics {
  const apps = e.appearances.filter((a) => o.includeMedium || a.confidence === "high");
  const matchedCount = apps.length;
  const tc = e.release.trackCount;
  return {
    edition: e,
    matchedInputs: apps.map((a) => a.inputIndex),
    matchedCount,
    highCount: apps.filter((a) => a.confidence === "high").length,
    albumDensity: tc && tc > 0 ? Math.min(1, matchedCount / tc) : null,
  };
}

/** "1997" sorts after "1997-06-16": vaguely dated editions are less identifiable. */
export const sortableDate = (d: string | null) => (d ? (d + "-99-99").slice(0, 10) : "9999");

const KIND_ORDER = { physical: 0, unknown: 1, digital: 2 } as const;

function compareEditions(a: EditionMetrics, b: EditionMetrics): number {
  return (
    b.matchedCount - a.matchedCount ||
    b.highCount - a.highCount ||
    KIND_ORDER[a.edition.formatKind] - KIND_ORDER[b.edition.formatKind] ||
    (b.albumDensity ?? 0) - (a.albumDensity ?? 0) ||
    sortableDate(a.edition.release.date).localeCompare(sortableDate(b.edition.release.date)) ||
    a.edition.release.id.localeCompare(b.edition.release.id)
  );
}

function score(m: EditionMetrics, mode: RankMode): number {
  const d = m.albumDensity ?? 0;
  switch (mode) {
    case "coverage":
      return m.matchedCount;
    case "density":
      return d;
    case "balanced": {
      // Matches weighted by density: 10/10 -> 10, 16/20 -> 12.8, 3/100 -> 0.09.
      // Uncertain (medium) matches count half here; displayed counts stay exact.
      const effective = m.highCount + 0.5 * (m.matchedCount - m.highCount);
      return effective * d;
    }
  }
}

export function rankAlbums(
  albums: AlbumCandidate[],
  totalInputs: number,
  resolvedInputs: number[],
  o: RankOptions = DEFAULT_RANK_OPTIONS,
): RankedAlbum[] {
  const minMatches = o.mode === "density" ? Math.max(o.minMatches, Math.min(2, totalInputs)) : o.minMatches;
  const out: RankedAlbum[] = [];

  for (const album of albums) {
    if (!o.includeSingles && album.primaryType === "Single") continue;
    if (!o.includeVariousArtists && album.isVariousArtists) continue;
    const metrics = album.editions
      .filter((e) => editionAllowed(e, o))
      .map((e) => editionMetrics(e, o))
      .filter((m) => m.matchedCount > 0)
      .sort(compareEditions);
    const best = metrics[0];
    if (!best || best.matchedCount < minMatches) continue;
    const onEdition = new Set(best.matchedInputs);
    out.push({
      ...best,
      album,
      inputCoverage: totalInputs ? best.matchedCount / totalInputs : 0,
      score: score(best, o.mode),
      otherEditions: metrics.slice(1),
      editionsVary: metrics.some((m) => m.matchedCount !== best.matchedCount),
      missingResolvedInputs: resolvedInputs.filter((i) => !onEdition.has(i)),
    });
  }

  const secondary: RankMode = o.mode === "density" ? "coverage" : "density";
  return out.sort(
    (a, b) =>
      b.score - a.score ||
      score(b, secondary) - score(a, secondary) ||
      b.highCount - a.highCount ||
      // Prefer an artist's own album over a compilation on exact ties.
      Number(a.album.secondaryTypes.includes("Compilation")) - Number(b.album.secondaryTypes.includes("Compilation")) ||
      (a.album.firstYear ?? "9999").localeCompare(b.album.firstYear ?? "9999") ||
      a.album.releaseGroupId.localeCompare(b.album.releaseGroupId),
  );
}
