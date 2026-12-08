/**
 * Build: every static page in every language, sitemap.xml, and the browser
 * bundle. Run by `npm run build` (also on Cloudflare Workers Builds).
 *
 * Pages:
 *   /, /zh-TW/, /ja/                          tool (site/index.html)
 *   <lang>/artists/                           artist guide index (site/page.html)
 *   <lang>/artist/<slug>/                     one guide per artist with data in content/artists/
 *
 * Outputs are git-ignored: public/index.html, public/{zh-TW,ja}/, public/artist(s)/,
 * public/sitemap.xml, public/app.js.
 */
import { build } from "esbuild";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fmt } from "../src/i18n/format";
import { DONATION, LOCALES, SITE_URL, type Locale } from "../src/i18n/site";
import { guideMain, homeGuidesBlock, indexMain, loadGuides, type Guide } from "./guides";

const PUBLIC = "public";

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** A page that exists in every language; `path` gives its URL path per language. */
export interface PageKind {
  path: (l: Locale) => string;
}
export const HOME: PageKind = { path: (l) => l.path };
export const ARTISTS: PageKind = { path: (l) => `${l.path}artists/` };
export const artistPage = (slug: string): PageKind => ({ path: (l) => `${l.path}artist/${slug}/` });

const abs = (p: string) => `${SITE_URL}${p}`;

function alternates(kind: PageKind, indent: string): string {
  const lines = LOCALES.flatMap((l) => l.hreflang.map((h) => `${indent}<link rel="alternate" hreflang="${h}" href="${abs(kind.path(l))}">`));
  lines.push(`${indent}<link rel="alternate" hreflang="x-default" href="${abs(kind.path(LOCALES[0]!))}">`);
  return lines.join("\n");
}

interface HeadMeta {
  title: string;
  ogDescription: string;
  jsonLd: Record<string, unknown>;
}

function headBlock(l: Locale, kind: PageKind, meta: HeadMeta): string {
  const url = abs(kind.path(l));
  return [
    `  <link rel="canonical" href="${url}">`,
    alternates(kind, "  "),
    `  <meta property="og:type" content="website">`,
    `  <meta property="og:site_name" content="Playlist to Album">`,
    `  <meta property="og:locale" content="${l.ogLocale}">`,
    ...LOCALES.filter((o) => o !== l).map((o) => `  <meta property="og:locale:alternate" content="${o.ogLocale}">`),
    `  <meta property="og:title" content="${esc(meta.title)}">`,
    `  <meta property="og:description" content="${esc(meta.ogDescription)}">`,
    `  <meta property="og:url" content="${url}">`,
    `  <meta property="og:image" content="${SITE_URL}/${l.ogImage}">`,
    `  <meta property="og:image:width" content="1200">`,
    `  <meta property="og:image:height" content="630">`,
    `  <meta property="og:image:alt" content="${esc(l.dict["meta.ogImageAlt"])}">`,
    `  <meta name="twitter:card" content="summary_large_image">`,
    `  <script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", url, inLanguage: l.code, ...meta.jsonLd }).replace(/</g, "\\u003c")}</script>`,
  ].join("\n");
}

function langNav(l: Locale, kind: PageKind): string {
  const links = LOCALES.map(
    (o) => `<a href="${kind.path(o)}" lang="${o.code}" hreflang="${o.code}"${o === l ? ' aria-current="page"' : ""}>${o.label}</a>`,
  );
  return `    <nav class="lang-nav" aria-label="${esc(l.dict["lang.label"])}">${links.join("")}</nav>`;
}

function donateBlock(l: Locale): string {
  if (!DONATION.url) return "";
  const d = l.dict;
  const via = fmt(d, "donate.via", { platform: DONATION.platform });
  // joke1 is the static default; the browser swaps in a random joke on load.
  return `  <aside class="donate" aria-label="${esc(d["donate.label"])}">
    <a class="donate-link" href="${esc(DONATION.url)}" rel="noopener" target="_blank"><span class="donate-joke">${esc(d["donate.joke1"])}</span> <span class="donate-via">${esc(via)}</span></a>
    <p class="donate-note">${esc(d["donate.note"])}</p>
  </aside>`;
}

/** Fill a template: {{key}} from the dictionary (escaped unless *Html), {{@block}} from `blocks`. */
function fill(template: string, l: Locale, blocks: Record<string, string>): string {
  return template.replace(/\{\{(@?)([\w.-]+)\}\}/g, (_m, at: string, key: string) => {
    if (at) {
      if (!(key in blocks)) throw new Error(`unknown block {{@${key}}}`);
      return blocks[key]!;
    }
    const v = (l.dict as Record<string, string>)[key];
    if (v === undefined) throw new Error(`missing key ${key} for ${l.code}`);
    return key.endsWith("Html") ? v : esc(v);
  });
}

export function renderPage(template: string, l: Locale, guides: Guide[] = []): string {
  const d = l.dict;
  return fill(template, l, {
    lang: l.code,
    head: headBlock(l, HOME, {
      title: d["meta.title"],
      ogDescription: d["meta.ogDescription"],
      jsonLd: {
        "@type": "WebApplication",
        name: "Playlist to Album",
        description: d["meta.description"],
        applicationCategory: "MusicApplication",
        operatingSystem: "Any",
        browserRequirements: "Requires JavaScript",
        isAccessibleForFree: true,
        offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
        image: `${SITE_URL}/${l.ogImage}`,
      },
    }),
    langNav: langNav(l, HOME),
    donate: donateBlock(l),
    guides: homeGuidesBlock(l, guides),
  });
}

/** A content page (guide or index) in the shared shell site/page.html. */
export function renderContentPage(shell: string, l: Locale, kind: PageKind, p: { title: string; description: string; main: string; jsonLd: Record<string, unknown> }): string {
  return fill(shell, l, {
    lang: l.code,
    title: esc(p.title),
    description: esc(p.description),
    head: headBlock(l, kind, { title: p.title, ogDescription: p.description, jsonLd: p.jsonLd }),
    langNav: langNav(l, kind),
    home: HOME.path(l),
    main: p.main,
    donate: donateBlock(l),
  });
}

export function renderSitemap(kinds: PageKind[] = [HOME]): string {
  const urls = kinds.flatMap((k) =>
    LOCALES.map(
      (l) => `  <url>
    <loc>${abs(k.path(l))}</loc>
${LOCALES.flatMap((o) => o.hreflang.map((h) => `    <xhtml:link rel="alternate" hreflang="${h}" href="${abs(k.path(o))}"/>`)).join("\n")}
    <xhtml:link rel="alternate" hreflang="x-default" href="${abs(k.path(LOCALES[0]!))}"/>
  </url>`,
    ),
  );
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls.join("\n")}
</urlset>
`;
}

function write(path: string, content: string) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

async function main() {
  const template = readFileSync("site/index.html", "utf8");
  const shell = readFileSync("site/page.html", "utf8");
  const guides = loadGuides();
  for (const l of LOCALES) {
    write(join(PUBLIC, HOME.path(l), "index.html"), renderPage(template, l, guides));
    if (!guides.length) continue;
    write(join(PUBLIC, ARTISTS.path(l), "index.html"), renderContentPage(shell, l, ARTISTS, indexMain(l, guides)));
    for (const g of guides) {
      const kind = artistPage(g.artist.slug);
      write(join(PUBLIC, kind.path(l), "index.html"), renderContentPage(shell, l, kind, await guideMain(l, g)));
    }
  }
  const kinds = [HOME, ...(guides.length ? [ARTISTS, ...guides.map((g) => artistPage(g.artist.slug))] : [])];
  write(join(PUBLIC, "sitemap.xml"), renderSitemap(kinds));
  await build({
    entryPoints: ["src/client/main.ts"],
    bundle: true,
    format: "esm",
    target: "es2020",
    minify: true,
    sourcemap: true,
    outfile: join(PUBLIC, "app.js"),
  });
  console.log(`built ${kinds.length} pages × ${LOCALES.length} languages, sitemap.xml, app.js`);
}

// Run only when executed directly (tests import the render functions).
if (process.argv[1] && /build\.ts$/.test(process.argv[1])) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
