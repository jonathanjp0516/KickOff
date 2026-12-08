/**
 * Artist guides: analysis on real MusicBrainz browse data (Daft Punk, recorded
 * by `npm run content`), and page rendering.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { analyzeArtist } from "../src/content/analyze";
import { GUIDE_ARTISTS } from "../src/content/artists";
import type { MbReleaseBrowse } from "../src/core/mb";
import { splitTitle } from "../src/core/normalize";
import { decodeShare } from "../src/core/share";
import { LOCALES } from "../src/i18n/site";
import { ARTISTS, HOME, artistPage, renderContentPage, renderPage, renderSitemap } from "../scripts/build";
import { guideMain, homeGuidesBlock, indexMain, type Guide } from "../scripts/guides";

const browse = JSON.parse(readFileSync("test/fixtures/browse/daft-punk.json", "utf8")) as MbReleaseBrowse;
const MBID = "056e4f3e-d505-4dad-8ec1-d04f521cbb56";
const data = analyzeArtist("daft-punk", MBID, browse["release-count"], browse.releases, "2026-12-08");

describe("analyzeArtist (Daft Punk, real data)", () => {
  it("finds ten most-released songs, studio versions only, with plain titles", () => {
    expect(data.topSongs).toHaveLength(10);
    expect(data.topSongs.map((s) => s.title)).toContain("One More Time");
    // No version tags such as "(Live)" or "-Album Edit-" ("Alive" is a real title).
    expect(data.topSongs.filter((s) => splitTitle(s.title).tags.length)).toEqual([]);
    for (let i = 1; i < data.topSongs.length; i++) expect(data.topSongs[i - 1]!.records).toBeGreaterThanOrEqual(data.topSongs[i]!.records);
  });
  it("plans cover all ten songs with physical editions, provably optimally", () => {
    for (const p of [data.plans!.fewestRecords, data.plans!.fewestExtra]) {
      expect(p.covered).toBe(10);
      expect(p.uncoverable).toEqual([]);
      expect(p.optimal).toBe(true);
      expect(new Set(p.items.flatMap((i) => i.songs))).toEqual(new Set(data.topSongs.map((s) => s.title)));
    }
  });
  it("flags the Japanese bonus track on Random Access Memories", () => {
    const ram = data.albums.find((a) => a.title === "Random Access Memories")!;
    const jp = ram.editions.find((e) => e.country === "JP" && e.date === "2013-05-22")!;
    expect(jp.extra).toEqual(["Horizon"]);
    expect(jp.missing).toBe(0);
    expect(ram.editions[0]!.standard).toBe(true);
  });
  it("does not mistake translated track titles for different songs", () => {
    const discovery = data.albums.find((a) => a.title === "Discovery")!;
    expect(discovery.editions.filter((e) => !e.standard && e.missing > 0)).toEqual([]);
  });
  it("leaves out video-only and very short releases typed as albums", () => {
    const titles = data.albums.map((a) => a.title);
    expect(titles).not.toContain("Daft Punk - Unchained"); // Blu-ray documentary
    expect(titles).not.toContain("Translucence"); // 4 tracks
    expect(data.albums.every((a) => a.standardTracks >= 6)).toBe(true);
  });
});

describe("guide pages", () => {
  const guide: Guide = { artist: GUIDE_ARTISTS.find((a) => a.slug === "daft-punk")!, data };
  const shell = readFileSync("site/page.html", "utf8");

  it.each(LOCALES)("$code guide page is complete, canonical and cross-linked", async (l) => {
    const kind = artistPage("daft-punk");
    const html = renderContentPage(shell, l, kind, await guideMain(l, guide));
    const url = `https://kickoff.jonathanjp0516.workers.dev${kind.path(l)}`;
    expect(html).not.toMatch(/\{\{/);
    expect(html).toContain(`<html lang="${l.code}">`);
    expect(html).toContain(`<link rel="canonical" href="${url}">`);
    for (const o of LOCALES) expect(html).toContain(`href="https://kickoff.jonathanjp0516.workers.dev${kind.path(o)}"`);
    expect(html).toContain(guide.artist.names[l.code]);
    expect(html).toContain("Horizon");
    expect(html).toContain(`https://musicbrainz.org/artist/${MBID}`);
    const ld = JSON.parse(/<script type="application\/ld\+json">(.*?)<\/script>/s.exec(html)![1]!);
    expect(ld["@type"]).toBe("WebPage");
    expect(ld.about.sameAs).toBe(`https://musicbrainz.org/artist/${MBID}`);
  });

  it("the call-to-action opens the top songs in the tool", async () => {
    const l = LOCALES.find((x) => x.code === "ja")!;
    const html = (await guideMain(l, guide)).main;
    const href = /class="cta" href="([^"]+)"/.exec(html)![1]!;
    expect(href.startsWith("/ja/#s=1.")).toBe(true);
    const shared = await decodeShare(href.slice(href.indexOf("#")));
    expect(shared!.tracks.map((t) => t.title)).toEqual(data.topSongs.map((s) => s.title));
    expect(shared!.tracks.every((t) => t.artist === "Daft Punk")).toBe(true);
  });

  it("index, home links and sitemap include the guide in every language", () => {
    for (const l of LOCALES) {
      expect(indexMain(l, [guide]).main).toContain(`href="${l.path}artist/daft-punk/"`);
      expect(homeGuidesBlock(l, [guide])).toContain(`href="${l.path}artist/daft-punk/"`);
      expect(renderPage(readFileSync("site/index.html", "utf8"), l, [guide])).toContain(`href="${l.path}artists/"`);
    }
    const xml = renderSitemap([HOME, ARTISTS, artistPage("daft-punk")]);
    expect(xml.match(/<url>/g)).toHaveLength(3 * LOCALES.length);
    expect(xml).toContain("<loc>https://kickoff.jonathanjp0516.workers.dev/ja/artist/daft-punk/</loc>");
  });
});
