/**
 * Phase 0 feasibility scenarios. The same list drives:
 *   - `npm run spike`: live MusicBrainz queries, writes docs/PHASE0_REPORT.md and
 *     refreshes the recorded responses in test/fixtures/mb/
 *   - `npm test`: offline replay of those recorded (real) responses.
 *
 * Expectations describe what a knowledgeable listener would accept as correct.
 */
import type { RankedAlbum, RankOptions } from "../src/core/rank";
import type { MatchRun } from "../src/core/engine";
import { DEFAULT_PLAN_OPTIONS, planPurchase, type PlanObjective } from "../src/core/plan";
import type { InputTrack } from "../src/core/types";

const t = (artist: string, title: string): InputTrack => ({ artist, title });

export interface Expectation {
  description: string;
  check: (ranked: RankedAlbum[], run: MatchRun) => true | string;
}

export interface Scenario {
  id: string;
  name: string;
  challenge: string;
  tracks: InputTrack[];
  rank?: Partial<RankOptions>;
  expect: Expectation[];
}

const top = (r: RankedAlbum[]) => r[0];
const plan = (run: MatchRun, objective: PlanObjective) => planPurchase(run.albums, run.resolvedInputs, { ...DEFAULT_PLAN_OPTIONS, objective });
const titleOf = (r: RankedAlbum | undefined) => (r ? `${r.album.title} (${r.matchedCount} matches)` : "nothing");

export const SCENARIOS: Scenario[] = [
  {
    id: "studio-album",
    name: "Studio album: Radiohead, OK Computer",
    challenge: "Five songs from one album plus one from another; compilations also contain some of them.",
    tracks: [
      t("Radiohead", "Karma Police"),
      t("Radiohead", "Paranoid Android"),
      t("Radiohead", "No Surprises"),
      t("Radiohead", "Let Down"),
      t("Radiohead", "Airbag"),
      t("Radiohead", "Creep"),
    ],
    expect: [
      {
        description: "Top result is OK Computer with all 5 of its songs",
        check: (r) => (top(r)?.album.title === "OK Computer" && top(r)?.matchedCount === 5) || `got ${titleOf(top(r))}`,
      },
      {
        description: "Purchase plan, fewest albums: one release with all 6 songs",
        check: (_r, run) => {
          const p = plan(run, "fewest-albums");
          return (p.items.length === 1 && p.covered.length === 6 && p.optimal) || `${p.items.length} items covering ${p.covered.length}`;
        },
      },
      {
        description: "Purchase plan, fewest extra tracks: OK Computer plus a release with Creep, fewer tracks in total",
        check: (_r, run) => {
          const p = plan(run, "fewest-extra-tracks");
          const few = plan(run, "fewest-albums");
          return (
            (p.items.some((i) => i.album.title === "OK Computer" && i.covers.length === 5) &&
              p.covered.length === 6 &&
              p.totalTracks < few.totalTracks &&
              p.optimal) ||
            `${p.items.map((i) => i.album.title).join(" + ")} (${p.totalTracks} tracks)`
          );
        },
      },
      {
        description: "Pablo Honey (Creep) is found",
        check: (r) => r.some((x) => x.album.title === "Pablo Honey") || "Pablo Honey missing",
      },
    ],
  },
  {
    id: "japanese-edition",
    name: "Japanese edition bonus track: Daft Punk, Random Access Memories",
    challenge: '"Horizon" is a bonus track on the Japanese CD edition only.',
    tracks: [
      t("Daft Punk", "Get Lucky"),
      t("Daft Punk", "Instant Crush"),
      t("Daft Punk", "Lose Yourself to Dance"),
      t("Daft Punk", "Horizon"),
    ],
    expect: [
      {
        description: "Top result is Random Access Memories",
        check: (r) => top(r)?.album.title === "Random Access Memories" || `got ${titleOf(top(r))}`,
      },
      {
        description: "The album version of Get Lucky on the album is a verified (high-confidence) match",
        check: (r) => {
          const x = top(r);
          const a = x?.edition.appearances.find((a) => a.trackTitle === "Get Lucky");
          return a?.confidence === "high" || `Get Lucky confidence ${a?.confidence}`;
        },
      },
      {
        description: "Best edition is a Japanese release containing all 4, and editions are flagged as varying",
        check: (r) => {
          const x = top(r);
          if (!x) return "no result";
          return (x.matchedCount === 4 && x.edition.release.country === "JP" && x.editionsVary) ||
            `best edition ${x.edition.release.country} with ${x.matchedCount}, vary=${x.editionsVary}`;
        },
      },
    ],
  },
  {
    id: "rerecording",
    name: "Re-recordings: Taylor Swift, Fearless vs Fearless (Taylor's Version)",
    challenge: "The 2021 re-recordings share titles with the 2008 originals.",
    tracks: [t("Taylor Swift", "Love Story"), t("Taylor Swift", "You Belong With Me"), t("Taylor Swift", "Fifteen")],
    expect: [
      {
        description: "Top result is the original Fearless",
        check: (r) => top(r)?.album.title === "Fearless" || `got ${titleOf(top(r))}`,
      },
      {
        description: "No Taylor's Version release group is credited with these (original) songs",
        check: (r) => {
          const bad = r.find((x) => /taylor.s version/i.test(x.album.title));
          return !bad || `found ${bad.album.title}`;
        },
      },
    ],
  },
  {
    id: "rerecording-explicit",
    name: "Re-recordings, asked for explicitly",
    challenge: "When the user lists the Taylor's Version, only re-recordings may match.",
    tracks: [t("Taylor Swift", "Love Story (Taylor's Version)"), t("Taylor Swift", "Fifteen (Taylor's Version)")],
    expect: [
      {
        description: "Top result is Fearless (Taylor's Version)",
        check: (r) => /taylor.s version/i.test(top(r)?.album.title ?? "") || `got ${titleOf(top(r))}`,
      },
    ],
  },
  {
    id: "live-vs-studio",
    name: "Live vs studio: Eagles, Hotel California",
    challenge: "A famous live re-recording (Hell Freezes Over) and many live bootlegs exist.",
    tracks: [t("Eagles", "Hotel California"), t("Eagles", "New Kid in Town"), t("Eagles", "Life in the Fast Lane")],
    expect: [
      {
        description: "Top result is the studio album Hotel California",
        check: (r) => top(r)?.album.title === "Hotel California" || `got ${titleOf(top(r))}`,
      },
      {
        description: "No release group with secondary type Live appears in results",
        check: (r) => {
          const live = r.find((x) => x.album.secondaryTypes.includes("Live"));
          return !live || `found live album ${live.album.title}`;
        },
      },
    ],
  },
  {
    id: "live-explicit",
    name: "Live version, asked for explicitly",
    challenge: "User wants a live recording; studio albums must not match.",
    tracks: [t("Eagles", "Hotel California (Live)")],
    rank: { includeVariousArtists: false },
    expect: [
      {
        description: "Every matched recording is classified live",
        check: (_r, run) =>
          run.resolutions[0]?.accepted.every((a) => a.versionClass === "live") ||
          "non-live recording accepted",
      },
      {
        description: "Every album shown contains an actual live recording (e.g. a deluxe edition's live bonus track)",
        check: (r) => {
          const bad = r.find((x) => x.edition.appearances.some((a) => a.versionClass !== "live"));
          return !bad || `${bad.album.title} matched via a non-live recording`;
        },
      },
    ],
  },
  {
    id: "compilation",
    name: "Various-artists compilation: Britpop singles",
    challenge: "Songs by five different artists; only compilations can contain several.",
    tracks: [
      t("The Verve", "Bitter Sweet Symphony"),
      t("Blur", "Song 2"),
      t("Oasis", "Wonderwall"),
      t("Pulp", "Common People"),
      t("Supergrass", "Alright"),
    ],
    rank: { mode: "coverage" },
    expect: [
      {
        description: "Top result is a various-artists compilation with at least 3 of the 5 songs",
        check: (r) => (top(r)?.album.isVariousArtists && (top(r)?.matchedCount ?? 0) >= 3) || `got ${titleOf(top(r))}`,
      },
    ],
  },
  {
    id: "non-latin-artist",
    name: "Non-Latin artist name: Utada Hikaru",
    challenge: "MusicBrainz credits the artist as 宇多田ヒカル; the user types the romanised name.",
    tracks: [t("Utada Hikaru", "First Love"), t("Utada Hikaru", "Automatic")],
    expect: [
      {
        description: "Both songs resolve (via artist alias lookup)",
        check: (_r, run) => run.resolvedInputs.length === 2 || `resolved ${run.resolvedInputs.length}/2`,
      },
      {
        description: "Top result is the album First Love with both songs",
        check: (r) => (top(r)?.album.title === "First Love" && top(r)?.matchedCount === 2) || `got ${titleOf(top(r))}`,
      },
    ],
  },
  {
    id: "stylised-titles",
    name: "Stylised titles: Hiroyuki Sawano",
    challenge:
      'Streaming spellings differ from MusicBrainz: "βios" vs "βίος", "sh0ut" (zero) vs "shØut", "E.M.A" vs "E・M・A"; ' +
      "vocal tracks are credited to the performance name SawanoHiroyuki[nZk].",
    tracks: [
      t("澤野弘之", "βios"),
      t("Hiroyuki Sawano", "sh0ut"),
      t("SawanoHiroyuki[nZk], Tielle, Gemie", "sh0ut"),
      t("澤野弘之", "E.M.A"),
      t("澤野弘之", "&Z"),
      t("澤野弘之", "YouSeeBIGGIRL/T:T"),
    ],
    rank: { mode: "coverage" },
    expect: [
      {
        description: "All six inputs resolve",
        check: (_r, run) => run.resolvedInputs.length === 6 || `resolved ${run.resolvedInputs.length}/6: missing ${run.resolutions.filter((r) => r.status !== "matched").map((r) => r.input.title).join(", ")}`,
      },
      {
        description: '"sh0ut" resolves to the studio "shØut", never the live, DJ-mixed or instrumental versions',
        check: (_r, run) => {
          const acc = run.resolutions.filter((r) => r.input.title === "sh0ut").flatMap((r) => r.accepted);
          const bad = acc.find((a) => !["studio", "variant"].includes(a.versionClass) || a.title !== "shØut");
          return (acc.length > 0 && !bad) || `accepted ${bad?.title} (${bad?.versionClass} ${bad?.disambiguation})`;
        },
      },
      {
        description: '"&Z (TV size)" is never counted as the verified studio recording',
        check: (_r, run) => {
          const tv = run.resolutions.flatMap((r) => r.accepted).find((a) => /tv size/i.test(a.title));
          return !tv || (tv.versionClass === "variant" && tv.confidence === "medium") || `${tv.versionClass}/${tv.confidence}`;
        },
      },
      {
        description: "Top result is a physical [nZk] best-of containing both sh0ut and &Z",
        check: (r, run) => {
          const x = top(r);
          const titles = new Set(x?.edition.appearances.map((a) => run.resolutions[a.inputIndex]!.input.title));
          return (
            (/BEST OF VOCAL WORKS \[nZk\] 2/.test(x?.album.title ?? "") && x?.edition.formatKind === "physical" && titles.has("sh0ut") && titles.has("&Z")) ||
            `got ${titleOf(x)}`
          );
        },
      },
    ],
  },
  {
    id: "greatest-hits",
    name: "Greatest hits vs studio albums: Queen",
    challenge: "Five hits from four studio albums; a compilation by the artist covers all of them.",
    tracks: [
      t("Queen", "Bohemian Rhapsody"),
      t("Queen", "Don't Stop Me Now"),
      t("Queen", "Somebody to Love"),
      t("Queen", "We Are the Champions"),
      t("Queen", "Another One Bites the Dust"),
    ],
    rank: { mode: "coverage", includeVariousArtists: false },
    expect: [
      {
        description: "Top coverage result contains all 5 songs and is a Queen compilation",
        check: (r) =>
          ((top(r)?.matchedCount ?? 0) === 5 && !!top(r)?.album.secondaryTypes.includes("Compilation")) || `got ${titleOf(top(r))}`,
      },
    ],
  },
  {
    id: "messy-input",
    name: "Messy streaming-style titles",
    challenge: 'Spotify-style suffixes ("- Remastered 2011", "feat.") and multi-artist fields.',
    tracks: [
      t("Queen", "Bohemian Rhapsody - Remastered 2011"),
      t("Daft Punk, Pharrell Williams, Nile Rodgers", "Get Lucky (feat. Pharrell Williams and Nile Rodgers)"),
    ],
    expect: [
      {
        description: "Both songs resolve to studio recordings",
        check: (_r, run) => run.resolvedInputs.length === 2 || `resolved ${run.resolvedInputs.length}/2`,
      },
    ],
  },
];
