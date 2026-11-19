import type { FormatKind } from "./types";

/**
 * MusicBrainz medium formats. Physical formats are the ones a person can own
 * on a shelf. "Download Card" is a physical object but carries no audio, so it
 * counts as digital. CD-R is kept physical but labelled (often on-demand).
 */
const DIGITAL = new Set(["Digital Media", "Download Card", "USB Flash Drive", "Download"]);
const PHYSICAL_PATTERNS = [
  /\bCD\b/, /CD-R/, /SACD/, /SHM-CD/, /Blu-spec/, /HQCD/, /HDCD/, /DualDisc/, /MiniDisc/,
  /Vinyl/, /\d+"/, /Cassette/, /DVD/, /Blu-ray/, /Cartridge/, /Shellac/, /Flexi-disc/, /Reel-to-reel/,
  /DCC/, /Hybrid SACD/, /Enhanced CD/, /Copy Control CD/, /8cm CD/, /Data CD/, /UMD/, /LaserDisc/, /Playbutton/,
];

export function formatKind(format: string | null | undefined): FormatKind {
  if (!format) return "unknown";
  if (DIGITAL.has(format)) return "digital";
  if (PHYSICAL_PATTERNS.some((re) => re.test(format))) return "physical";
  return "unknown";
}

/** Combine medium formats of one release: physical wins over unknown over digital. */
export function combinedKind(formats: Array<string | null | undefined>): FormatKind {
  const kinds = formats.map(formatKind);
  if (kinds.includes("physical")) return "physical";
  if (kinds.includes("unknown") || kinds.length === 0) return "unknown";
  return "digital";
}

/** Short family label for filter chips: CD, Vinyl, Cassette, Other physical, Digital. */
export function formatFamily(format: string | null | undefined): string {
  if (!format) return "Unknown";
  if (/Vinyl|^\d+"/.test(format)) return "Vinyl";
  if (/CD|SACD/.test(format)) return "CD";
  if (/Cassette/.test(format)) return "Cassette";
  const k = formatKind(format);
  return k === "physical" ? "Other physical" : k === "digital" ? "Digital" : "Unknown";
}
