import type { MbArtist, MbArtistSearch, MbRecordingSearch, MbRelease, RecordingQuery } from "./mb";

/**
 * Where metadata comes from. Implementations:
 *  - ApiSource (browser) -> this product's Worker, which caches and rate-limits.
 *  - DirectMbSource (Node scripts/tests) -> musicbrainz.org with a 1 req/s pacer.
 * A future self-hosted MusicBrainz mirror is just another implementation.
 */
export interface MetadataSource {
  searchRecordings(q: RecordingQuery): Promise<MbRecordingSearch>;
  searchArtists(name: string): Promise<MbArtistSearch>;
  getRelease(id: string): Promise<MbRelease>;
  /** Artist with its performance-name ("is person") relations. */
  getArtist(id: string): Promise<MbArtist>;
}
