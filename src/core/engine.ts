import { buildAlbums } from "./aggregate";
import { resolveTrack, type ResolvedTrack } from "./match";
import type { MetadataSource } from "./source";
import type { AlbumCandidate, InputTrack, TrackResolution } from "./types";

export interface MatchRun {
  resolutions: TrackResolution[];
  albums: AlbumCandidate[];
  /** Indices of input tracks with at least one accepted recording. */
  resolvedInputs: number[];
}

/**
 * Resolve tracks one at a time (upstream allows ~1 req/s, so parallelism
 * buys nothing and risks throttling) and aggregate into album candidates.
 */
export async function runMatch(
  source: MetadataSource,
  tracks: InputTrack[],
  onProgress?: (done: number, total: number, last: TrackResolution) => void,
  signal?: AbortSignal,
): Promise<MatchRun> {
  const resolved: ResolvedTrack[] = [];
  for (let i = 0; i < tracks.length; i++) {
    if (signal?.aborted) break;
    const r = await resolveTrack(source, tracks[i]!, i);
    resolved.push(r);
    onProgress?.(i + 1, tracks.length, r.resolution);
  }
  const resolutions = resolved.map((r) => r.resolution);
  return {
    resolutions,
    albums: buildAlbums(resolved),
    resolvedInputs: resolutions.filter((r) => r.status === "matched").map((r) => r.inputIndex),
  };
}
