import { describe, expect, it } from "vitest";
import { classifyText, fold, inputArtistNames, needsTermQuery, queryArtist, splitTitle, titleSearchVariants, titleTerms } from "../src/core/normalize";

describe("fold", () => {
  it("unifies typographic punctuation and diacritics", () => {
    expect(fold("Fearless (Taylor’s Version)")).toBe(fold("Fearless (Taylor's Version)"));
    expect(fold("Beyoncé")).toBe("beyonce");
    expect(fold("Ob‐La‐Di, Ob‐La‐Da")).toBe("ob la di ob la da");
    expect(fold("Simon & Garfunkel")).toBe("simon and garfunkel");
    expect(fold("宇多田ヒカル")).toBe("宇多田ヒカル");
  });
});

describe("splitTitle", () => {
  it("strips remaster suffixes as studio", () => {
    const p = splitTitle("Bohemian Rhapsody - Remastered 2011");
    expect(p.base).toBe("bohemian rhapsody");
    expect(p.versionClass).toBe("studio");
    expect(p.queryTitle).toBe("Bohemian Rhapsody");
  });
  it("drops feat. credits", () => {
    expect(splitTitle("Get Lucky (feat. Pharrell Williams and Nile Rodgers)").base).toBe("get lucky");
    expect(splitTitle("Get Lucky feat. Pharrell").base).toBe("get lucky");
  });
  it.each([
    ["Karma Police (Live)", "live"],
    ["Hotel California - Live 1994", "live"],
    ["Love Story (Taylor's Version)", "rerecording"],
    ["Love Story (Taylor’s version)", "rerecording"],
    ["Love Story (Digital Dog remix)", "remix"],
    ["First Love -Original Karaoke", "instrumental"],
    ["Love Story (stripped)", "acoustic"],
    ["First Love -Demo Version-", "demo"],
    ["Bitter Sweet Symphony (radio edit)", "variant"],
    ["Bitter Sweet Symphony", "studio"],
  ])("%s -> %s", (title, cls) => {
    expect(splitTitle(title).versionClass).toBe(cls);
  });
  it("keeps neutral parentheticals in the base but not the core", () => {
    const p = splitTitle("(I Can't Get No) Satisfaction");
    expect(p.base).toBe("i cant get no satisfaction");
    expect(p.core).toBe("satisfaction");
  });
  it("does not split hyphenated words", () => {
    expect(splitTitle("Ob-La-Di, Ob-La-Da").base).toBe("ob la di ob la da");
  });
  it("a live title is never equal to the studio base + live class", () => {
    expect(splitTitle("Karma Police (Live)").base).toBe(splitTitle("Karma Police").base);
    expect(splitTitle("Karma Police (Live)").versionClass).not.toBe(splitTitle("Karma Police").versionClass);
  });
});

describe("classifyText (MusicBrainz disambiguation)", () => {
  it.each([
    ["live, 2008‐08‐25: Hollywood Bowl, Los Angeles, CA, USA", "live"],
    ["instrumental with background vocals", "instrumental"],
    ["Dolby Atmos mix", "variant"],
    ["original", "studio"],
    ["US version", "variant"],
    ["", null],
    ["Nürburg", null],
  ])("%s -> %s", (d, cls) => expect(classifyText(d)).toBe(cls));
});

describe("artists", () => {
  it("keeps full and first-segment names", () => {
    expect(inputArtistNames("Daft Punk, Pharrell Williams")).toEqual(["daft punk pharrell williams", "daft punk"]);
    expect(inputArtistNames("Earth, Wind & Fire")).toContain("earth wind and fire");
    expect(inputArtistNames("The Verve")).toEqual(["verve"]);
  });
  it("queries with the first credited artist", () => {
    expect(queryArtist("Daft Punk, Pharrell Williams")).toBe("Daft Punk");
    expect(queryArtist("Jay-Z feat. Rihanna")).toBe("Jay-Z");
    expect(queryArtist("Simon & Garfunkel")).toBe("Simon & Garfunkel");
  });
});

describe("Phase 1 end-to-end findings", () => {
  it.each([
    ["Let Down (Thom 4track)", "demo"],
    ["Get Lucky (DMC Hotmix)", "remix"],
  ])("%s -> %s", (title, cls) => expect(splitTitle(title).versionClass).toBe(cls));
});

describe("look-alike characters (Phase 1: Hiroyuki Sawano titles)", () => {
  it("compares mixed-script and stylised spellings equal", () => {
    expect(splitTitle("βios").base).toBe(splitTitle("βίος").base);
    expect(splitTitle("sh0ut").base).toBe(splitTitle("shØut").base);
    expect(splitTitle("E.M.A").base).toBe(splitTitle("E・M・A").base);
  });
  it("keeps genuinely different titles apart", () => {
    expect(splitTitle("βίος").base).not.toBe(splitTitle("βίος-δ").base);
    expect(splitTitle("Song 2").base).toBe("song 2"); // standalone digits are untouched
    expect(splitTitle("1979").base).toBe("1979");
  });
  it("offers search spellings only when they differ", () => {
    expect(titleSearchVariants("sh0ut")).toEqual(["shout"]);
    expect(titleSearchVariants("βios")).toEqual(["βιοσ"]);
    expect(titleSearchVariants("Karma Police")).toEqual([]);
    expect(titleSearchVariants("Song 2")).toEqual([]);
  });
  it("uses an every-word query only for punctuation inside words", () => {
    expect(needsTermQuery("E.M.A")).toBe(true);
    expect(needsTermQuery("YouSeeBIGGIRL/T:T")).toBe(true);
    expect(needsTermQuery("Karma Police")).toBe(false);
    expect(needsTermQuery("Don't Stop Me Now")).toBe(true); // harmless: only tried if the phrase found nothing
    expect(titleTerms("YouSeeBIGGIRL/T:T")).toEqual(["YouSeeBIGGIRL", "T", "T"]);
  });
  it("treats anime TV-size edits as a different edit", () => {
    expect(splitTitle("&Z (TV size)").versionClass).toBe("variant");
    expect(classifyText("DJ-mixed: MiX ~SACRA MUSIC~")).toBe("remix");
  });
});
