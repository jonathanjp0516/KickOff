import type { VersionClass } from "./types";

/**
 * Text folding used for every comparison: Unicode-normalise, strip diacritics,
 * unify typographic punctuation (MusicBrainz uses ’ and ‐ heavily), lowercase,
 * drop punctuation, collapse whitespace. Non-Latin scripts are preserved.
 */
export function fold(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/[‘’‚‛`´′]/g, "'")
    .replace(/[‐-―−]/g, "-")
    .replace(/&/g, " and ")
    .replace(/'/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

// ---------------------------------------------------------------------------
// Look-alike characters. Streaming services and MusicBrainz often spell
// stylised titles differently: "sh0ut" (zero) vs "shØut" (O with stroke),
// "βios" (Greek beta + Latin "ios") vs "βίος" (all Greek). Comparison keys map
// such characters onto one Latin skeleton; search fallbacks rewrite the query.
// ---------------------------------------------------------------------------

/** Greek -> Latin, chosen by visual similarity where a look-alike exists. */
const GREEK_TO_LATIN: Record<string, string> = {
  α: "a", β: "b", γ: "y", δ: "d", ε: "e", ζ: "z", η: "n", θ: "th", ι: "i", κ: "k", λ: "l", μ: "m",
  ν: "v", ξ: "x", ο: "o", π: "p", ρ: "p", σ: "s", ς: "s", τ: "t", υ: "u", φ: "ph", χ: "x", ψ: "ps", ω: "w",
};
/** Latin letters NFKD does not decompose. */
const LATIN_SPECIAL: Record<string, string> = { ø: "o", æ: "ae", œ: "oe", ß: "ss", đ: "d", ł: "l", ı: "i", þ: "th", ð: "d" };

const GREEK_RE = /\p{Script=Greek}/u;
const LATIN_RE = /\p{Script=Latin}/u;

/**
 * Comparison key over folded text: Greek and special Latin letters become
 * plain Latin, and a zero inside a word that also has letters becomes "o".
 * Used only for equality checks, never displayed.
 */
export function skeleton(folded: string): string {
  return folded
    .split(" ")
    .map((tok) => {
      let t = [...tok].map((c) => GREEK_TO_LATIN[c] ?? LATIN_SPECIAL[c] ?? c).join("");
      if (/\p{L}/u.test(t) && /\d/.test(t)) t = t.replace(/0/g, "o");
      return t;
    })
    .join(" ");
}

/** Latin look-alikes of Greek letters, for rewriting mixed-script words. */
const LATIN_TO_GREEK: Record<string, string> = {
  a: "α", b: "β", e: "ε", i: "ι", k: "κ", n: "η", o: "ο", p: "ρ", s: "σ", t: "τ", u: "υ", v: "ν", x: "χ", y: "γ",
};

/**
 * Alternative spellings to search for when the title as typed finds nothing.
 * MusicBrainz search folds accents and Ø->o itself, but not digits or mixed
 * scripts. Returns variants other than `title`, most likely first.
 */
export function titleSearchVariants(title: string): string[] {
  const words = title.split(/(\s+)/);
  // "sh0ut" -> "shout": zero inside a word that also has letters.
  const deZero = words.map((w) => (/\p{L}/u.test(w) && /0/.test(w) ? w.replace(/0/g, "o") : w)).join("");
  // "βios" -> "βιοσ": a word mixing Greek and Latin is written fully in Greek.
  const greek = words
    .map((w) => (GREEK_RE.test(w) && LATIN_RE.test(w) ? [...w].map((c) => LATIN_TO_GREEK[c.toLowerCase()] ?? c).join("") : w))
    .join("");
  return [...new Set([deZero, greek])].filter((v) => v !== title);
}

/**
 * Punctuation inside a word ("E.M.A", "YouSeeBIGGIRL/T:T") makes the search
 * engine tokenise differently from the stored title ("E・M・A"), and a phrase
 * ending in a stopword ("a") then matches nothing. Such titles get one extra
 * every-word-required query; exact title comparison still happens locally.
 */
export function needsTermQuery(title: string): boolean {
  return /[\p{L}\p{N}][^\p{L}\p{N}\s]+[\p{L}\p{N}]/u.test(title);
}

export function titleTerms(title: string): string[] {
  return title.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

export function foldArtist(s: string): string {
  return fold(s).replace(/^the /, "");
}

/** Lucene-escape a value placed inside a double-quoted phrase. */
export function escapePhrase(s: string): string {
  return s.replace(/[\\"]/g, (m) => `\\${m}`);
}

// ---------------------------------------------------------------------------
// Title tags: "(Live)", "[Remastered 2011]", " - Radio Edit", " -Demo Version-"
// ---------------------------------------------------------------------------

export interface TitleParts {
  /** Folded title with version tags removed but neutral parentheticals kept. */
  base: string;
  /** Folded title with *all* bracketed / dash segments removed (looser key). */
  core: string;
  /** Raw tag segments found (bracketed or dash suffix). */
  tags: string[];
  /** Version class implied by the tags. */
  versionClass: VersionClass;
  /** Display/query title: original with version + feat tags stripped. */
  queryTitle: string;
}

const BRACKET_RE = /\s*[([]([^()[\]]*)[)\]]/g;
// " - Radio Edit", " – Live", or MusicBrainz/JP style " -Strings Mix-"
const DASH_SUFFIX_RE = /\s+[-‐-―]\s*([^-‐-―].*?)\s*[-‐-―]?\s*$/;

const FEAT_RE = /^(feat\.?|ft\.?|featuring|with)\s/i;

/**
 * Ordered keyword rules. First match wins, so more specific rules come first
 * ("remix" before "mix", "first take" before "take").
 */
const VERSION_RULES: Array<[VersionClass, RegExp]> = [
  ["rerecording", /\b(taylors version|re ?recorded|re ?recording|rerecord|new recording|from the first take|first take)\b/],
  ["live", /\b(live|en vivo|ao vivo|in concert|concert version|live version)\b/],
  ["remix", /\b(remix|remixed|rmx|rework|reworked|dub|drumless|mashup|hotmix|megamix|mixed|club mix|vip mix|bootleg mix)\b/],
  ["instrumental", /\b(instrumental|karaoke|backing track|a ?cappella|acapella|minus one|off vocal|inst)\b/],
  ["acoustic", /\b(acoustic|unplugged|stripped|piano version|orchestral|symphonic|strings? mix|strings? version)\b/],
  ["demo", /\b(demo|4 ?track|four track|home recording|rough mix|work tape|early version|alternate take|alt take|outtake|take \d+|rehearsal)\b/],
  ["other", /\b(commentary|interview|voice memo|sped up|slowed|nightcore|reverb|8d|snippet|excerpt|reprise|medley|cover|tribute)\b/],
  ["studio", /\b(remaster|remastered|original|album version|lp version|original version|original mix)\b/],
  ["variant", /\b(tv size|tv version|tv edit|short size|movie size|game size|edit|radio edit|single version|single edit|mono|stereo|mix|extended|clean|explicit|dirty|censored|short version|long version|version|atmos|binaural|spatial)\b/],
];

/** Classify free text (tags and/or MB disambiguation). Returns null if no keyword. */
export function classifyText(text: string): VersionClass | null {
  const f = fold(text);
  if (!f) return null;
  for (const [cls, re] of VERSION_RULES) if (re.test(f)) return cls;
  return null;
}

const SEVERITY: Record<VersionClass, number> = {
  studio: 0,
  variant: 1,
  live: 3,
  remix: 3,
  instrumental: 3,
  acoustic: 3,
  demo: 3,
  rerecording: 3,
  other: 3,
};

/** Combine classes from several tags: the most "different" one wins. */
export function combineClasses(classes: Array<VersionClass | null>): VersionClass {
  let best: VersionClass = "studio";
  for (const c of classes) {
    if (c && SEVERITY[c] > SEVERITY[best]) best = c;
    // prefer first-seen among equally severe non-studio classes
  }
  return best;
}

export function splitTitle(title: string): TitleParts {
  const tags: string[] = [];
  let rest = title.trim();

  // Peel dash suffixes and brackets repeatedly: "Song (feat. X) - Remastered 2011"
  for (let guard = 0; guard < 4; guard++) {
    const dash = DASH_SUFFIX_RE.exec(rest);
    if (dash && dash.index > 0 && dash[1]) {
      tags.push(dash[1].trim());
      rest = rest.slice(0, dash.index);
      continue;
    }
    break;
  }

  let neutralKept = rest;
  let coreOnly = rest;
  const bracketTags: string[] = [];
  rest.replace(BRACKET_RE, (_m, inner: string) => {
    bracketTags.push(inner.trim());
    return "";
  });
  tags.push(...bracketTags);

  // Build "base": remove bracket segments that are version tags or feat credits,
  // keep neutral ones ("(I Can't Get No) Satisfaction").
  neutralKept = rest.replace(BRACKET_RE, (m, inner: string) => {
    const t = inner.trim();
    if (FEAT_RE.test(t) || classifyText(t) !== null) return "";
    return m;
  });
  coreOnly = rest.replace(BRACKET_RE, "");
  // Inline "feat. X" without brackets: "Song feat. X"
  const inlineFeat = /\s(feat\.?|ft\.?|featuring)\s.+$/i;
  neutralKept = neutralKept.replace(inlineFeat, "");
  coreOnly = coreOnly.replace(inlineFeat, "");

  const versionTags = tags.filter((t) => !FEAT_RE.test(t));
  const versionClass = combineClasses(versionTags.map(classifyText));

  const neutralDashTags = tags
    .slice(0, tags.length - bracketTags.length)
    .filter((t) => !FEAT_RE.test(t) && classifyText(t) === null);
  const base = fold([neutralKept, ...neutralDashTags].join(" "));

  return {
    base: skeleton(base),
    core: skeleton(fold(coreOnly)),
    tags,
    versionClass,
    queryTitle: neutralKept.replace(/\s+/g, " ").trim() || title.trim(),
  };
}

// ---------------------------------------------------------------------------
// Artists
// ---------------------------------------------------------------------------

/**
 * Candidate names for an input artist string. Playlist exports often join
 * several artists ("Daft Punk, Pharrell Williams" or "A feat. B"). We keep the
 * full string (for "Earth, Wind & Fire", "Simon & Garfunkel") and the first
 * segment.
 */
export function inputArtistNames(artist: string): string[] {
  const full = foldArtist(artist);
  const first = artist.split(/\s*(?:[,;/]|\bfeat\.?\b|\bft\.?\b|\bfeaturing\b|\s[xX×]\s)\s*/)[0] ?? artist;
  const names = new Set([full, foldArtist(first)]);
  names.delete("");
  return [...names];
}

/** Artist string to send in the search query (first credited artist). */
export function queryArtist(artist: string): string {
  const first = artist.split(/\s*(?:;|\bfeat\.?\b|\bft\.?\b|\bfeaturing\b)\s*/i)[0] ?? artist;
  // Keep commas: they may be part of a name. Search is phrase-based and tolerant.
  const seg = first.split(/\s*,\s*/);
  return (seg.length > 1 && seg[0] ? seg[0] : first).trim();
}
