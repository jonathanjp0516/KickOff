import type { ParseIssue } from "../core/parse";
import type { Reason, VersionClass } from "../core/types";
import type { Dict, Key } from "./en";

export type Params = Record<string, string | number>;

/**
 * Fill `{name}` placeholders. A "one|other" string picks its form from the
 * `n` parameter; single-form strings (Japanese, Chinese) are used as-is.
 */
export function fmt(d: Dict, key: Key, params: Params = {}): string {
  let s = d[key];
  if ("n" in params && s.includes("|")) {
    const [one, other] = s.split("|");
    s = Number(params.n) === 1 ? one! : (other ?? one!);
  }
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m));
}

/** Look up a key that may not exist (MusicBrainz types we haven't seen). */
export function tryKey(d: Dict, key: string): string | undefined {
  return (d as Record<string, string>)[key];
}

export const versionLabel = (cls: VersionClass | string, d: Dict) => tryKey(d, `version.${cls}`) ?? String(cls);

/** Release-group type ("Album", "Compilation", ...) in the page language. */
export const releaseTypeLabel = (t: string, d: Dict) => tryKey(d, `rtype.${t}`) ?? t;

/** Country / region name: MusicBrainz pseudo-codes from the dictionary, ISO codes via Intl. */
export function regionLabel(code: string | null | undefined, lang: string, d: Dict): string {
  if (!code) return "";
  const own = tryKey(d, `region.${code}`);
  if (own) return own;
  try {
    return new Intl.DisplayNames([lang], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** Medium format ("12\" Vinyl", "Cassette", ...) in the page language; others unchanged. */
export function formatLabel(f: string, d: Dict): string {
  const inch = /^(\d+)" Vinyl$/.exec(f);
  if (inch) return fmt(d, "fmt.inchVinyl", { n: inch[1]! });
  switch (f) {
    case "Vinyl":
      return fmt(d, "fmt.vinyl");
    case "Cassette":
      return fmt(d, "fmt.cassette");
    case "Digital Media":
      return fmt(d, "fmt.digital");
    case "Unknown format":
      return fmt(d, "fmt.unknown");
    default:
      return f;
  }
}

export function formatReason(r: Reason, d: Dict): string {
  const p: Params = { ...r.params };
  if (typeof p.cls === "string") p.cls = versionLabel(p.cls, d);
  let s = fmt(d, `reason.${r.code}` as Key, p);
  if (r.code === "primary" && p.label !== undefined) s += fmt(d, "reason.primaryLabel", { label: p.label });
  if (r.alias) s += fmt(d, "reason.alias", r.alias);
  return s;
}

export function formatIssue(i: ParseIssue, d: Dict): string {
  switch (i.code) {
    case "unsplittable":
      return fmt(d, "parse.unsplittable", { line: i.line, text: i.text });
    case "capped":
      return fmt(d, "parse.capped", { max: i.max, n: i.n });
    case "csv-empty":
      return fmt(d, "parse.csvEmpty");
    case "csv-no-columns":
      return fmt(d, "parse.csvNoColumns");
    case "csv-missing":
      return fmt(d, "parse.csvMissing", { row: i.row });
  }
}
