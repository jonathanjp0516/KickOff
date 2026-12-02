/**
 * Site-wide settings shared by the page generator and the browser code.
 */
import { en, type Dict } from "./en";
import { ja } from "./ja";
import { zhTW } from "./zh-TW";

/** Public address. Also update public/robots.txt if it changes (see docs/OPERATIONS.md). */
export const SITE_URL = "https://kickoff.jonathanjp0516.workers.dev";

export interface Locale {
  code: "en" | "zh-TW" | "ja";
  /** URL path of this language's page. */
  path: string;
  /** hreflang values pointing at this page (Hong Kong readers also get Traditional Chinese). */
  hreflang: string[];
  ogLocale: string;
  /** Name of the language in itself, for the switcher. */
  label: string;
  /** Share image under public/. */
  ogImage: string;
  dict: Dict;
}

export const LOCALES: Locale[] = [
  { code: "en", path: "/", hreflang: ["en"], ogLocale: "en_US", label: "English", ogImage: "og-image.png", dict: en },
  { code: "zh-TW", path: "/zh-TW/", hreflang: ["zh-TW", "zh-HK"], ogLocale: "zh_TW", label: "繁體中文", ogImage: "og-image-zh-TW.png", dict: zhTW },
  { code: "ja", path: "/ja/", hreflang: ["ja"], ogLocale: "ja_JP", label: "日本語", ogImage: "og-image-ja.png", dict: ja },
];

export function localeOf(lang: string | null | undefined): Locale {
  return LOCALES.find((l) => l.code === lang) ?? LOCALES[0]!;
}

/**
 * Donation link. Leave `url` empty to hide the donation section entirely.
 * It is a plain link: no third-party widget or script is loaded.
 */
export const DONATION: { url: string; platform: string } = {
  url: "https://ko-fi.com/jonathanjp0516",
  platform: "Ko-fi",
};

/** Example list per language (songs verified against MusicBrainz). */
export const EXAMPLES: Record<Locale["code"], string[]> = {
  en: [
    "Radiohead - Karma Police",
    "Radiohead - Paranoid Android",
    "Radiohead - No Surprises",
    "Radiohead - Let Down",
    "Radiohead - Creep",
    "Daft Punk - Get Lucky",
    "Daft Punk - Instant Crush",
    "Daft Punk - Horizon",
  ],
  "zh-TW": ["周杰倫 - 晴天", "周杰倫 - 東風破", "周杰倫 - 以父之名", "周杰倫 - 三年二班", "周杰倫 - 七里香"],
  ja: [
    "宇多田ヒカル - First Love",
    "宇多田ヒカル - Automatic",
    "Daft Punk - Get Lucky",
    "Daft Punk - Instant Crush",
    "Daft Punk - Lose Yourself to Dance",
    "Daft Punk - Horizon",
  ],
};
