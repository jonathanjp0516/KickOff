/**
 * Artist guide pages: HTML for the guide, the index and the home-page list,
 * from the committed data in content/artists/<slug>.json.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { GuideData, GuidePlan } from "../src/content/analyze";
import { GUIDE_ARTISTS, type GuideArtist } from "../src/content/artists";
import { encodeShare } from "../src/core/share";
import { fmt, formatLabel, regionLabel } from "../src/i18n/format";
import type { Locale } from "../src/i18n/site";

export interface Guide {
  artist: GuideArtist;
  data: GuideData;
}

const DATA = "content/artists";
/** Extra tracks listed per edition; the rest are counted ("… +18"). */
const MAX_EXTRA = 8;
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const mb = (kind: string, id: string) => `https://musicbrainz.org/${kind}/${id}`;
const guidePath = (l: Locale, slug: string) => `${l.path}artist/${slug}/`;
const indexPath = (l: Locale) => `${l.path}artists/`;

/** Guides with data, in the order of GUIDE_ARTISTS; artists without data are skipped. */
export function loadGuides(dir = DATA): Guide[] {
  return GUIDE_ARTISTS.flatMap((artist) => {
    const file = join(dir, `${artist.slug}.json`);
    if (!existsSync(file)) return [];
    const data = JSON.parse(readFileSync(file, "utf8")) as GuideData;
    return data.topSongs.length ? [{ artist, data }] : [];
  });
}

const nameIn = (l: Locale, g: Guide) => g.artist.names[l.code];

function editionLabel(l: Locale, e: { date: string | null; country: string | null; disambiguation?: string }): string {
  const q = (s: string) => (l.code === "en" ? `“${s}”` : `「${s}」`);
  return [e.date ?? l.dict["ui.dateUnknown"], regionLabel(e.country, l.code, l.dict), e.disambiguation && q(e.disambiguation)].filter(Boolean).join(" · ");
}

function planCard(l: Locale, p: GuidePlan, title: string): string {
  const d = l.dict;
  const items = p.items
    .map(
      (it) => `<li>
          <div class="item-title"><a href="${mb("release", it.releaseId)}" rel="noopener">${esc(it.rgTitle)}</a></div>
          <div class="muted">${esc(editionLabel(l, it))} · ${esc(it.formats.map((f) => formatLabel(f, d)).join(" + "))} · ${esc(fmt(d, "ui.planTracks", { n: it.trackCount }))}</div>
          <div class="songs-on">${esc(fmt(d, "ui.planYourSongs", { list: it.songs.join(d["ui.listSep"]) }))}</div>
        </li>`,
    )
    .join("\n        ");
  return `<div class="plan">
      <h3>${esc(title)}</h3>
      <p class="stats"><strong>${esc(fmt(d, "ui.planRecords", { n: p.items.length }))}</strong>${esc(
        fmt(d, "ui.planStats", { tracks: p.totalTracks, extra: p.extraTracks, covered: p.covered }),
      )}${p.optimal ? `<span class="badge ok">${esc(d["ui.planBest"])}</span>` : ""}</p>
      <ol>
        ${items}
      </ol>
    </div>`;
}

export async function guideMain(l: Locale, g: Guide) {
  const d = l.dict;
  const name = nameIn(l, g);
  const data = g.data;
  const title = fmt(d, "guide.metaTitle", { artist: name });
  const description = fmt(d, "guide.metaDescription", { artist: name });
  const share = await encodeShare(data.topSongs.map((s) => ({ artist: g.artist.mbName, title: s.title })));

  const top = data.topSongs.map((s) => `<li>${esc(s.title)} <span class="muted">${esc(fmt(d, "guide.topCount", { n: s.records }))}</span></li>`).join("\n      ");

  let plans = `<p class="note">${esc(d["guide.planNone"])}</p>`;
  if (data.plans && data.plans.fewestRecords.items.length) {
    const key = (p: GuidePlan) => p.items.map((i) => i.releaseId).sort().join();
    const same = key(data.plans.fewestRecords) === key(data.plans.fewestExtra);
    plans = `<div class="plans">
    ${same ? planCard(l, data.plans.fewestRecords, d["ui.planSame"]) : `${planCard(l, data.plans.fewestRecords, d["ui.planFewestRecords"])}\n    ${planCard(l, data.plans.fewestExtra, d["ui.planFewestExtra"])}`}
    </div>`;
  }

  const albums = data.albums
    .map((a) => {
      const rows = a.editions
        .map((e) => {
          const extra = e.standard
            ? `<span class="muted">${esc(d["guide.standard"])}</span>`
            : [e.extra.length ? esc(e.extra.slice(0, MAX_EXTRA).join(d["ui.listSep"]) + (e.extra.length > MAX_EXTRA ? ` … +${e.extra.length - MAX_EXTRA}` : "")) : "", e.missing ? `<span class="muted">${esc(fmt(d, "guide.missing", { n: e.missing }))}</span>` : ""]
                .filter(Boolean)
                .join("<br>");
          return `<tr><td><a href="${mb("release", e.id)}" rel="noopener">${esc(editionLabel(l, e))}</a></td><td>${esc(e.formats.map((f) => formatLabel(f, d)).join(" + "))}</td><td class="num-col">${e.trackCount ?? "?"}</td><td>${extra}</td></tr>`;
        })
        .join("\n          ");
      return `<section class="guide-album">
      <h3><a href="${mb("release-group", a.rgId)}" rel="noopener">${esc(a.title)}</a>${a.year ? ` <span class="muted">(${a.year})</span>` : ""}</h3>
      <div class="table-wrap"><table class="editions">
        <thead><tr><th>${esc(d["guide.colEdition"])}</th><th>${esc(d["guide.colFormat"])}</th><th>${esc(d["guide.colTracks"])}</th><th>${esc(d["guide.colExtra"])}</th></tr></thead>
        <tbody>
          ${rows}
        </tbody>
      </table></div>
      ${a.moreStandard ? `<p class="note">${esc(fmt(d, "guide.moreStandard", { n: a.moreStandard }))}</p>` : ""}
    </section>`;
    })
    .join("\n    ");

  const main = `<nav class="crumbs"><a href="${l.path}">Playlist to Album</a> › <a href="${indexPath(l)}">${esc(d["guide.indexShort"])}</a> › ${esc(name)}</nav>
  <h1>${esc(fmt(d, "guide.h1", { artist: name }))}</h1>
  <p class="lead">${esc(fmt(d, "guide.intro", { artist: name, n: data.releaseCount }))}</p>
  <p class="cta-row"><a class="cta" href="${l.path}#${share}">${esc(d["guide.cta"])}</a> <span class="muted">${esc(d["guide.ctaNote"])}</span></p>

  <section class="panel">
    <h2>${esc(d["guide.topHeading"])}</h2>
    <p class="muted">${esc(fmt(d, "guide.topNote", { artist: name }))}</p>
    <ol class="top-songs">
      ${top}
    </ol>
  </section>

  <section class="panel">
    <h2>${esc(d["guide.planHeading"])}</h2>
    <p class="muted">${esc(d["guide.planIntro"])}</p>
    ${plans}
  </section>

  ${
    data.albums.length
      ? `<section class="panel">
    <h2>${esc(d["guide.albumsHeading"])}</h2>
    <p class="muted">${esc(d["guide.albumsIntro"])}</p>
    ${albums}
  </section>`
      : ""
  }

  <p class="source muted">${fmt(d, "guide.sourceHtml", { mb: mb("artist", data.mbid), date: data.retrieved })}</p>`;

  return {
    title,
    description,
    main,
    jsonLd: {
      "@type": "WebPage",
      name: title,
      description,
      about: { "@type": "Thing", name: g.artist.mbName, sameAs: mb("artist", data.mbid) },
      isPartOf: { "@type": "WebSite", name: "Playlist to Album" },
    },
  };
}

export function indexMain(l: Locale, guides: Guide[]) {
  const d = l.dict;
  const items = guides
    .map(
      (g) =>
        `<li><a href="${guidePath(l, g.artist.slug)}">${esc(nameIn(l, g))}</a> <span class="muted">${esc(fmt(d, "guide.indexAlbums", { n: g.data.albums.length }))}</span></li>`,
    )
    .join("\n      ");
  const title = d["guide.indexTitle"];
  const description = fmt(d, "guide.indexDescription", { n: guides.length });
  return {
    title,
    description,
    main: `<nav class="crumbs"><a href="${l.path}">Playlist to Album</a> › ${esc(d["guide.indexShort"])}</nav>
  <h1>${esc(title)}</h1>
  <p class="lead">${esc(d["guide.indexIntro"])}</p>
  <section class="panel">
    <ul class="guide-list">
      ${items}
    </ul>
  </section>`,
    jsonLd: { "@type": "CollectionPage", name: title, description },
  };
}

/** Links on the tool's home page (internal links help search engines find the guides). */
export function homeGuidesBlock(l: Locale, guides: Guide[]): string {
  if (!guides.length) return "";
  const d = l.dict;
  const links = guides.map((g) => `<a href="${guidePath(l, g.artist.slug)}">${esc(nameIn(l, g))}</a>`).join(" · ");
  return `  <section class="panel guides-home" aria-labelledby="guides-h">
    <h2 id="guides-h">${esc(d["guide.homeHeading"])}</h2>
    <p>${links}</p>
    <p><a href="${indexPath(l)}">${esc(d["guide.homeMore"])}</a></p>
  </section>`;
}
