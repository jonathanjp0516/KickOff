/**
 * Renders the share images (1200x630) for every language plus the
 * apple-touch-icon. Latin text uses the system font; CJK glyphs fall back to
 * a font of the page's language (correct regional glyph forms).
 * Run: npm run images   (uses the preinstalled Playwright Chromium)
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { LOCALES, type Locale } from "../../src/i18n/site";

const TEXT: Record<Locale["code"], { line: string; tags: string; font: string }> = {
  en: { line: "Find the CDs and vinyl that contain the songs you already love.", tags: "CD · Vinyl · Compilations · Editions", font: "system-ui, sans-serif" },
  ja: { line: "好きな曲が入ったCD・レコードを探す。", tags: "CD · レコード · ベスト盤 · 国内盤", font: 'system-ui, "Hiragino Sans", "Noto Sans JP", "IPAPGothic", sans-serif' },
  "zh-TW": { line: "找出收錄你愛歌的 CD 與黑膠。", tags: "CD · 黑膠 · 合輯 · 發行版", font: 'system-ui, "PingFang TC", "Noto Sans TC", "WenQuanYi Zen Hei", sans-serif' },
};

// The container's preinstalled Playwright resolves through require(), not ESM import.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const { chromium } = createRequire(import.meta.url)("playwright") as { chromium: any };

const root = join(import.meta.dirname, "../..");
const template = readFileSync(join(import.meta.dirname, "og-image.html"), "utf8");

const browser = await chromium.launch();
for (const l of LOCALES) {
  const x = TEXT[l.code];
  const html = template
    .replace('<html>', `<html lang="${l.code}">`)
    .replace("font-family: system-ui, -apple-system, \"Segoe UI\", sans-serif;", `font-family: ${x.font};`)
    .replace("Find the CDs and vinyl that contain the songs you already love.", x.line)
    .replace("CD · Vinyl · Compilations · Editions", x.tags);
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await page.setContent(html);
  await page.screenshot({ path: join(root, "public", l.ogImage) });
  console.log(`wrote public/${l.ogImage}`);
}
const svg = readFileSync(join(root, "public/favicon.svg"), "utf8").replace("<svg ", '<svg width="180" height="180" ');
const icon = await browser.newPage({ viewport: { width: 180, height: 180 }, deviceScaleFactor: 1 });
await icon.setContent(`<body style="margin:0;background:#fbfaf7">${svg}</body>`);
await icon.screenshot({ path: join(root, "public/apple-touch-icon.png") });
await browser.close();
console.log("wrote public/apple-touch-icon.png");
