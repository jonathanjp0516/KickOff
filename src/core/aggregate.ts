import { combinedKind } from "./formats";
import type { ResolvedTrack } from "./match";
import type { AlbumCandidate, Edition, ReleaseAppearance } from "./types";

const CONF_RANK = { high: 2, medium: 1 } as const;

/**
 * Group appearances by release (edition) and release group (album).
 * Pure and deterministic; no ranking happens here.
 */
export function buildAlbums(tracks: ResolvedTrack[]): AlbumCandidate[] {
  const editions = new Map<string, Edition & { _byInput: Map<number, ReleaseAppearance>; _formats: Set<string | null> }>();

  for (const t of tracks) {
    for (const { release, appearance } of t.appearances) {
      let ed = editions.get(release.id);
      if (!ed) {
        ed = { release, appearances: [], formats: [], formatKind: "unknown", _byInput: new Map(), _formats: new Set() };
        editions.set(release.id, ed);
      }
      ed._formats.add(appearance.mediumFormat);
      const prev = ed._byInput.get(appearance.inputIndex);
      if (!prev || CONF_RANK[appearance.confidence] > CONF_RANK[prev.confidence]) {
        ed._byInput.set(appearance.inputIndex, appearance);
      }
    }
  }

  const groups = new Map<string, AlbumCandidate>();
  for (const ed of editions.values()) {
    const fm = [...ed._formats];
    const edition: Edition = {
      release: ed.release,
      appearances: [...ed._byInput.values()].sort(
        (a, b) => a.mediumPosition - b.mediumPosition || trackOrder(a.trackNumber) - trackOrder(b.trackNumber),
      ),
      formats: [...new Set(fm.map((f) => f ?? "Unknown format"))],
      formatKind: combinedKind(fm),
    };
    const r = ed.release;
    let g = groups.get(r.releaseGroupId);
    if (!g) {
      g = {
        releaseGroupId: r.releaseGroupId,
        title: r.releaseGroupTitle,
        artistCredit: r.artistCredit,
        isVariousArtists: r.isVariousArtists,
        primaryType: r.primaryType,
        secondaryTypes: r.secondaryTypes,
        firstYear: null,
        editions: [],
      };
      groups.set(r.releaseGroupId, g);
    }
    g.editions.push(edition);
    const y = r.date?.slice(0, 4) ?? null;
    if (y && (!g.firstYear || y < g.firstYear)) g.firstYear = y;
  }
  return [...groups.values()];
}

function trackOrder(n: string): number {
  // "7", "A3", "B12" -> sortable number
  const m = /^([A-Za-z]*)(\d+)/.exec(n);
  if (!m) return 0;
  const side = m[1] ? m[1].toUpperCase().charCodeAt(0) - 64 : 0;
  return side * 1000 + Number(m[2]);
}
