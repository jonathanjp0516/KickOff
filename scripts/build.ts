/**
 * Build: per-language pages from site/index.html, sitemap.xml, and the
 * browser bundle. Run by `npm run build` (also on Cloudflare Workers Builds).
 *
 * Outputs (git-ignored): public/index.html, public/zh-TW/index.html,
 * public/ja/index.html, public/sitemap.xml, public/app.js.
 */
import { build } from "esbuild";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fmt } from "../src/i18n/format";
import { DONATION, LOCALES, SITE_URL, type Locale } from "../src/i18n/site";

const PUBLIC = "public";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const url = (l: Locale) => `${SITE_URL}${l.path}`;

function alternates(indent: string): string {
  const lines = LOCALES.flatMap((l) => l.hreflang.map((h) => `${indent}<link rel="alternate" hreflang="${h}" href="${url(l)}">`));
  lines.push(`${indent}<link rel="alternate" hreflang="x-default" href="${url(LOCALES[0]!)}">`);
  return lines.join("\n");
}

function headBlock(l: Locale): string {
  const d = l.dict;
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: "Playlist to Album",
    url: url(l),
    inLanguage: l.code,
    description: d["meta.description"],
    applicationCategory: "MusicApplication",
    operatingSystem: "Any",
    browserRequirements: "Requires JavaScript",
    isAccessibleForFree: true,
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    image: `${SITE_URL}/${l.ogImage}`,
  };
  return [
    `  <link rel="canonical" href="${url(l)}">`,
    alternates("  "),
    `  <meta property="og:type" content="website">`,
    `  <meta property="og:site_name" content="Playlist to Album">`,
    `  <meta property="og:locale" content="${l.ogLocale}">`,
    ...LOCALES.filter((o) => o !== l).map((o) => `  <meta property="og:locale:alternate" content="${o.ogLocale}">`),
    `  <meta property="og:title" content="${esc(d["meta.title"])}">`,
    `  <meta property="og:description" content="${esc(d["meta.ogDescription"])}">`,
    `  <meta property="og:url" content="${url(l)}">`,
    `  <meta property="og:image" content="${SITE_URL}/${l.ogImage}">`,
    `  <meta property="og:image:width" content="1200">`,
    `  <meta property="og:image:height" content="630">`,
    `  <meta property="og:image:alt" content="${esc(d["meta.ogImageAlt"])}">`,
    `  <meta name="twitter:card" content="summary_large_image">`,
    `  <script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, "\\u003c")}</script>`,
  ].join("\n");
}

function langNav(l: Locale): string {
  const links = LOCALES.map((o) =>
    o === l
      ? `<a href="${o.path}" lang="${o.code}" hreflang="${o.code}" aria-current="page">${o.label}</a>`
      : `<a href="${o.path}" lang="${o.code}" hreflang="${o.code}">${o.label}</a>`,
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

export function renderPage(template: string, l: Locale): string {
  const special: Record<string, string> = {
    lang: l.code,
    head: headBlock(l),
    langNav: langNav(l),
    donate: donateBlock(l),
  };
  return template.replace(/\{\{(@?)([\w.-]+)\}\}/g, (_m, at: string, key: string) => {
    if (at) {
      if (!(key in special)) throw new Error(`unknown block {{@${key}}}`);
      return special[key]!;
    }
    const v = (l.dict as Record<string, string>)[key];
    if (v === undefined) throw new Error(`missing key ${key} for ${l.code}`);
    return key.endsWith("Html") ? v : esc(v);
  });
}

export function renderSitemap(): string {
  const urls = LOCALES.map(
    (l) => `  <url>
    <loc>${url(l)}</loc>
${LOCALES.flatMap((o) => o.hreflang.map((h) => `    <xhtml:link rel="alternate" hreflang="${h}" href="${url(o)}"/>`)).join("\n")}
    <xhtml:link rel="alternate" hreflang="x-default" href="${url(LOCALES[0]!)}"/>
  </url>`,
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
  for (const l of LOCALES) {
    const html = renderPage(template, l);
    write(join(PUBLIC, l.path, "index.html"), html);
  }
  write(join(PUBLIC, "sitemap.xml"), renderSitemap());
  await build({
    entryPoints: ["src/client/main.ts"],
    bundle: true,
    format: "esm",
    target: "es2020",
    minify: true,
    sourcemap: true,
    outfile: join(PUBLIC, "app.js"),
  });
  console.log(`built ${LOCALES.map((l) => l.path).join(" ")} sitemap.xml app.js`);
}

// Run only when executed directly (tests import the render functions).
if (process.argv[1] && /build\.ts$/.test(process.argv[1])) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
