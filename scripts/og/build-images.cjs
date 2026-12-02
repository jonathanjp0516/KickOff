// Renders public/og-image.png (1200x630) and public/apple-touch-icon.png (180x180).
// Run: node scripts/og/build-images.cjs   (uses the preinstalled Playwright Chromium)
const { chromium } = require("playwright");
const path = require("node:path");
(async () => {
  const root = path.resolve(__dirname, "../..");
  const b = await chromium.launch();
  const og = await b.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await og.goto("file://" + path.join(__dirname, "og-image.html"));
  await og.screenshot({ path: path.join(root, "public/og-image.png") });
  const icon = await b.newPage({ viewport: { width: 180, height: 180 }, deviceScaleFactor: 1 });
  const svg = require("node:fs").readFileSync(path.join(root, "public/favicon.svg"), "utf8").replace("<svg ", '<svg width="180" height="180" ');
  await icon.setContent(`<body style="margin:0;background:#fbfaf7">${svg}</body>`);
  await icon.screenshot({ path: path.join(root, "public/apple-touch-icon.png") });
  await b.close();
  console.log("wrote public/og-image.png and public/apple-touch-icon.png");
})();
