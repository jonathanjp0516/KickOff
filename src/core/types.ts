/**
 * Domain types. Everything here is in-memory and request-scoped:
 * no type in this file is ever persisted server-side.
 */

/** One song the user says they like. */
export interface InputTrack {
  artist: string;
  title: string;
  /** Optional album hint from CSV exports; used only for display today. */
  album?: string;
  /** Where the line came from, for error messages ("line 4"). */
  sourceRef?: string;
}

/** Version family of a recording, derived from title tags + MB disambiguation. */
export type VersionClass =
  | "studio" // plain / original / remaster
  | "variant" // same performance, different edit or mix (radio edit, mono, Atmos...)
  | "live"
  | "remix"
  | "instrumental" // instrumental, karaoke, backing track, a cappella
  | "acoustic" // acoustic, unplugged, stripped, piano version...
  | "demo"
  | "rerecording" // re-recorded, "Taylor's Version"...
  | "other"; // commentary, interview, sped-up, etc.

export type Confidence = "high" | "medium";

/** A recording accepted as a match for an input track. */
export interface AcceptedRecording {
  recordingId: string;
  title: string;
  disambiguation: string;
  lengthMs: number | null;
  versionClass: VersionClass;
  confidence: Confidence;
  /** Why this confidence was assigned, as a code + parameters (translatable). */
  why: Reason;
  /** The same explanation rendered in English (logs, CLI, reports). */
  reason: string;
}

export type ReasonCode =
  | "version-exact" // requested non-studio version, exact title {cls, n}
  | "version-unverified" // requested non-studio version, performance unverified {cls}
  | "loose-title" // matched only after ignoring brackets {title}
  | "primary" // reference recording {n}, variant adds {label}
  | "own-album" // studio recording on the artist's own album {album}
  | "variant" // different edit or mix {label}
  | "same-length" // separate entry, matching length {len, ref}
  | "length-unknown"
  | "length-differs"; // {len, ref}

export interface Reason {
  code: ReasonCode;
  params: Record<string, string | number>;
  /** Matched through a performance name ("is person"). */
  alias?: { credited: string; name: string };
}

export interface RejectedRecordingSummary {
  versionClass: VersionClass | "artist-mismatch" | "title-mismatch";
  count: number;
}

/** Physical format grouping used for filtering and display. */
export type FormatKind = "physical" | "digital" | "unknown";

/** A release (specific edition) on which an input track appears. */
export interface ReleaseAppearance {
  inputIndex: number;
  recordingId: string;
  confidence: Confidence;
  versionClass: VersionClass;
  /** Track number as printed, e.g. "7" or "A3". */
  trackNumber: string;
  mediumPosition: number;
  mediumFormat: string | null;
  trackTitle: string;
}

export interface ReleaseInfo {
  id: string;
  title: string;
  artistCredit: string;
  isVariousArtists: boolean;
  status: string | null;
  date: string | null;
  country: string | null;
  disambiguation: string;
  trackCount: number | null;
  releaseGroupId: string;
  releaseGroupTitle: string;
  primaryType: string | null;
  secondaryTypes: string[];
}

export interface TrackResolution {
  inputIndex: number;
  input: InputTrack;
  status: "matched" | "not-found" | "only-other-versions" | "error";
  accepted: AcceptedRecording[];
  rejected: RejectedRecordingSummary[];
  /** Number of MusicBrainz recordings the search returned. */
  searchedCount: number;
  message?: string;
}

export interface Edition {
  release: ReleaseInfo;
  appearances: ReleaseAppearance[];
  formats: string[];
  formatKind: FormatKind;
}

/** A release group ("the album") with every edition that contains input tracks. */
export interface AlbumCandidate {
  releaseGroupId: string;
  title: string;
  artistCredit: string;
  isVariousArtists: boolean;
  primaryType: string | null;
  secondaryTypes: string[];
  firstYear: string | null;
  editions: Edition[];
}
