import { describe, expect, it } from "vitest";
import { renderPage, renderSitemap } from "../scripts/build";
import { readFileSync } from "node:fs";
import { en, type Key } from "../src/i18n/en";
import { fmt, formatIssue, formatLabel, formatReason, regionLabel, releaseTypeLabel } from "../src/i18n/format";
import { DONATION, LOCALES } from "../src/i18n/site";
import type { Reason } from "../src/core/types";

const placeholders = (s: string) => [...new Set(s.match(/\{\w+\}/g) ?? [])].sort();

describe.each(LOCALES.filter((l) => l.code !== "en"))("$code dictionary", (l) => {
  it("has exactly the English keys", () => {
    expect(Object.keys(l.dict).sort()).toEqual(Object.keys(en).sort());
  });
  it.each(Object.keys(en) as Key[])("%s uses the same placeholders", (k) => {
    // Plural English strings repeat placeholders across forms; compare the sets.
    expect(placeholders(l.dict[k])).toEqual(placeholders(en[k]));
  });
  it("does not leave English sentences untranslated", () => {
    const same = (Object.keys(en) as Key[]).filter(
      (k) => l.dict[k] === en[k] && /[a-z]{4,} [a-z]{3,}/.test(en[k]) && !k.startsWith("rtype.") && k !== "input.pastePlaceholder",
    );
    expect(same).toEqual([]);
  });
  it("keeps the same HTML tags in Html strings", () => {
    const tags = (s: string) => (s.match(/<\/?[a-z]+/g) ?? []).sort();
    for (const k of Object.keys(en) as Key[]) if (k.endsWith("Html")) expect(tags(l.dict[k]), k).toEqual(tags(en[k]));
  });
});

describe("formatting", () => {
  it("picks English plural forms from n", () => {
    expect(fmt(en, "ui.planRecords", { n: 1 })).toBe("1 record");
    expect(fmt(en, "ui.planRecords", { n: 3 })).toBe("3 records");
  });
  it("renders reasons with translated version classes and alias notes", () => {
    const r: Reason = { code: "version-exact", params: { cls: "live", n: 2 }, alias: { credited: "SawanoHiroyuki[nZk]", name: "澤野弘之" } };
    expect(formatReason(r, en)).toBe(
      "Exact title match for the requested live version (2 official releases). Credited as “SawanoHiroyuki[nZk]”, which MusicBrainz records as the same person as 澤野弘之.",
    );
    const ja = LOCALES.find((l) => l.code === "ja")!.dict;
    expect(formatReason(r, ja)).toContain("ライブ");
    expect(formatReason({ code: "primary", params: { n: 5, label: "US version" } }, en)).toContain("MusicBrainz labels it “US version”");
  });
  it("renders parse issues", () => {
    const zh = LOCALES.find((l) => l.code === "zh-TW")!.dict;
    expect(formatIssue({ code: "csv-missing", row: 3 }, zh)).toBe("第 3 行：缺少歌手或歌名。");
  });
  it("names regions in the page language", () => {
    const ja = LOCALES.find((l) => l.code === "ja")!.dict;
    expect(regionLabel("JP", "ja", ja)).toBe("日本");
    expect(regionLabel("XE", "ja", ja)).toBe("ヨーロッパ");
    expect(regionLabel(null, "en", en)).toBe("");
    expect(releaseTypeLabel("Compilation", ja)).toBe("コンピレーション");
    expect(releaseTypeLabel("SomethingNew", ja)).toBe("SomethingNew");
    expect(formatLabel('12" Vinyl', ja)).toBe("12インチ アナログ盤");
    expect(formatLabel("Cassette", LOCALES.find((l) => l.code === "zh-TW")!.dict)).toBe("卡帶");
    expect(formatLabel('7" Vinyl', en)).toBe('7" Vinyl');
    expect(formatLabel("SHM-CD", ja)).toBe("SHM-CD");
  });
});

describe("generated pages", () => {
  const template = readFileSync("site/index.html", "utf8");
  it.each(LOCALES)("$code page is complete and cross-linked", (l) => {
    const html = renderPage(template, l);
    expect(html).not.toMatch(/\{\{/);
    expect(html).toContain(`<html lang="${l.code}">`);
    expect(html).toContain(`<link rel="canonical" href="https://kickoff.jonathanjp0516.workers.dev${l.path}">`);
    for (const o of LOCALES) for (const h of o.hreflang) expect(html).toContain(`hreflang="${h}" href="https://kickoff.jonathanjp0516.workers.dev${o.path}"`);
    expect(html).toContain('hreflang="x-default"');
    expect(html).toContain(`<meta property="og:locale" content="${l.ogLocale}">`);
    expect(html).toContain(`<title>${l.dict["meta.title"].replace(/&/g, "&amp;")}</title>`);
    const ld = JSON.parse(/<script type="application\/ld\+json">(.*?)<\/script>/s.exec(html)![1]!);
    expect(ld.inLanguage).toBe(l.code);
    expect(html).toContain('src="/app.js"');
  });
  it("hides the donation section while no link is configured", () => {
    const saved = { ...DONATION };
    Object.assign(DONATION, { url: "", platform: "" });
    try {
      expect(renderPage(template, LOCALES[0]!)).not.toContain("donate-link");
    } finally {
      Object.assign(DONATION, saved);
    }
  });
  it("links the donation button to Ko-fi on every page", () => {
    for (const l of LOCALES) expect(renderPage(template, l)).toContain('href="https://ko-fi.com/jonathanjp0516" rel="noopener"');
  });
  it.each(LOCALES)("$code file picker text comes from the page language, not the browser", (l) => {
    const html = renderPage(template, l);
    expect(html).toContain(`<label for="csv" class="file-button">${l.dict["input.csvChoose"]}</label>`);
    expect(html).toContain(`<span id="csv-name" class="muted">${l.dict["input.csvNone"]}</span>`);
  });
  it.each(LOCALES)("$code shows the donation note beside the button once a link is set", (l) => {
    const saved = { ...DONATION };
    Object.assign(DONATION, { url: "https://example.org/donate", platform: "Example" });
    try {
      const html = renderPage(template, l);
      // The honest note is part of the same compact block, right next to the button.
      const block = /<aside class="donate"[\s\S]*?<\/aside>/.exec(html)![0];
      expect(block).toContain(l.dict["donate.note"]);
      expect(block).toContain(l.dict["donate.joke1"]);
      expect(block).toContain(fmt(l.dict, "donate.via", { platform: "Example" }));
      expect(html).toContain('href="https://example.org/donate" rel="noopener"');
    } finally {
      Object.assign(DONATION, saved);
    }
  });
  it("sitemap lists every language with alternates", () => {
    const xml = renderSitemap();
    expect(xml.match(/<url>/g)).toHaveLength(LOCALES.length);
    expect(xml.match(/hreflang="x-default"/g)).toHaveLength(LOCALES.length);
  });
});
