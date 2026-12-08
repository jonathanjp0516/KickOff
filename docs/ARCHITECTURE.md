# Playlist to Album: architecture, risks and plan

Status: Phase 0 done, Phase 1 MVP implemented and running locally. Last updated 2026-11-19.

## 1. Architecture proposal

```
 Browser (static page + ~24 KB JS)                Cloudflare Worker (/api/* only)          musicbrainz.org
 ┌────────────────────────────────┐   GET /api/   ┌──────────────────────────────┐        ┌──────────────┐
 │ parse input (paste/CSV/manual) │──recordings──▶│ validate → build MB query    │        │  WS/2 JSON   │
 │ matching engine (src/core)     │   artists     │ Cache API (shared, 7–30 d)   │        │  ≤1 req/s    │
 │ ranking + rendering            │   release/:id │ per-IP limiter (cache misses)│        └──────▲───────┘
 │ list never leaves the page     │◀──pruned JSON─│ MbGate Durable Object ───────┼─paced──────────┘
 └────────────────────────────────┘               └──────────────────────────────┘
```

Decisions:

- **One deployable**: a Worker with static assets. No microservices, no database, no queue.
- **The browser runs the engine.** Matching, aggregation and ranking are pure TypeScript in `src/core/`, bundled for the browser. The server never receives the playlist. It only sees individual artist and title lookups, and nothing links them to a person.
- **The Worker is a narrow, caching gateway**, not an open proxy. Clients send `title`/`artist` (or an artist MBID), and the Worker builds the only three query shapes the product uses. Responses are pruned (often from over 1 MB to tens of KB) and cached with the Cache API, so popular songs cost zero upstream calls.
- **Global upstream pacing** goes through one Durable Object (`MbGate`), which holds no stored state. Every cache miss from every isolate passes through it at 1 request per 1.1 s, with backoff on 503. If the queue is longer than 20 s, it answers 503 and the client retries. A per-IP rate limit (60 uncached lookups per minute) stops one user from starving everyone else.
- **Reranking is instant.** Changing the ranking mode or filters re-runs `rankAlbums` locally, with no new requests.
- **Pluggable sources.** `MetadataSource` has a browser implementation (`ApiSource`), a direct one (`DirectMbSource`, used by the Worker and Node scripts), and a caching wrapper. A future self-hosted MusicBrainz mirror or a Discogs source plugs in at the same point.
- **Pluggable inputs.** `InputProvider` returns plain `{artist, title}` pairs. A later Spotify or Apple Music importer would run its short-lived OAuth in the browser (PKCE), read one playlist, discard the token, and hand over pairs. Nothing else changes.

**Is persistent storage required? No, not for the MVP.** Nothing user-related is stored. The only reusable state is the metadata cache, which the Cache API covers for free (per data centre and evictable, which is acceptable for a cache). D1 becomes useful only for Phase 3 retailer data, or if cache hit rates turn out to matter more than expected (see §3).

## 2. Data sources and commercial-licensing risk

| Source | What we'd use | Licence / terms | Risk |
|---|---|---|---|
| **MusicBrainz core data** (recordings, releases, tracklists, formats, release groups) | Everything in the MVP | Core data is **CC0** (public domain). Attribution is not legally required, but we give it anyway. | Low for the data itself. |
| **MusicBrainz web service** (musicbrainz.org/ws/2) | Live lookups | Rate limit about 1 request/s per IP. A meaningful User-Agent with contact details is required. MetaBrainz asks **commercial users to become paying supporters**, and treats any revenue, affiliate income included, as commercial. | **Medium.** Fine for development and a non-commercial beta. **Before affiliate links go live: register at metabrainz.org/supporters and agree a tier** (they have tiers for small and early-stage projects; confirm current terms with them). |
| MusicBrainz supplementary data (annotations, tags, ratings) | Not used | CC BY-NC-SA | Avoided on purpose. |
| **Cover Art Archive** images | Not used | Images are copyrighted by rights holders | Avoided. If added later, hotlink thumbnails with attribution only after a legal review. |
| **Self-hosted MusicBrainz mirror** (data dumps + replication) | Phase 2+ option | Dumps are CC0. The live replication feed needs an access token, and commercial use needs supporter status. | Removes rate limits, but needs a VM with Postgres (about 100+ GB) and upkeep. That goes against "low maintenance", so only do it if traffic requires it. |
| Discogs API | Candidate cross-check for formats, Japanese editions (OBI, catalogue numbers), and marketplace links | Data dumps are CC0. The API has its own terms of use (rate limits, attribution, restrictions on images). | Medium. Review the API terms before use. Useful as a Phase 3 retailer and edition source. |
| Spotify Web API (import) | Phase 3 | The developer terms restrict commercial use and combining with other data, and new apps have stricter quota rules. | **High** for a monetised product. Treat as optional. CSV exports made by the user avoid it entirely. |
| Apple MusicKit (import) | Phase 3 | Needs a paid Apple Developer membership and has its own terms. | Medium. |

Bottom line: the metadata is legally clean, and the upstream *service* use is what needs a commercial agreement. The architecture keeps all MusicBrainz access behind `MetadataSource`, so moving to a mirror or a paid arrangement means changing one class.

## 3. Minimal schema

**MVP: no database.** These are the in-memory, request-scoped types (`src/core/types.ts`):

```
InputTrack        { artist, title, album?, sourceRef? }
TrackResolution   { inputIndex, status: matched|not-found|only-other-versions|error,
                    accepted: AcceptedRecording[], rejected: {versionClass,count}[] }
AcceptedRecording { recordingId, title, disambiguation, lengthMs, versionClass, confidence: high|medium, reason }
ReleaseInfo       { id, title, artistCredit, isVariousArtists, status, date, country,
                    disambiguation, trackCount, releaseGroupId, primaryType, secondaryTypes[] }
ReleaseAppearance { inputIndex, recordingId, confidence, versionClass, trackNumber, mediumPosition, mediumFormat }
Edition           { release, appearances[], formats[], formatKind: physical|digital|unknown }
AlbumCandidate    { releaseGroupId, title, artistCredit, primaryType, secondaryTypes[], firstYear, editions[] }
```

The cache is key → pruned MusicBrainz JSON (`recording__<title>__<artist|arid-…>`, `artist__<name>`, `release__<mbid>`), with a version prefix so it can be invalidated in bulk.

**Phase 3 (only when needed), on D1.** Retailer data is kept strictly apart from music metadata and is never read by the ranking:

```sql
-- metadata cache that survives evictions (optional)
CREATE TABLE mb_cache (key TEXT PRIMARY KEY, body TEXT NOT NULL, fetched_at INTEGER NOT NULL);

-- retailer offers, keyed by MusicBrainz release MBID or barcode; separate table, separate code path
CREATE TABLE retailer_offer (
  release_mbid TEXT, barcode TEXT, retailer TEXT NOT NULL, url TEXT NOT NULL,
  is_affiliate INTEGER NOT NULL, checked_at INTEGER NOT NULL, in_stock INTEGER,  -- NULL = unknown
  PRIMARY KEY (retailer, url)
);
```

No table holds playlists, sessions, users or tokens.

## 4. Recording-to-release matching algorithm

For each input track, usually 1 upstream call (`src/core/match.ts`). A song that isn't found costs at most 3, or up to 10 when its title has look-alike characters or punctuation inside words:

1. **Normalise the input.** Fold Unicode and diacritics, unify typographic quotes and dashes, `&`→`and`. For comparisons, also map look-alike characters onto one Latin skeleton: Greek letters, `ø`/`Ø`, `ß`, and a zero inside a word that has letters (`βios` = `βίος`, `sh0ut` = `shØut`). Split the title into a *base* plus *tags* (bracketed segments and dash suffixes such as `- Remastered 2011` or `-Strings Mix-`). Remaster tags and `feat.` tags are dropped. Tags are classified into a **version class**: studio, variant (edit/mix), live, remix, instrumental/karaoke, acoustic, demo, re-recording, other. The input's own tags set the *intent* ("Hotel California (Live)" means live only).
2. **Query**: `recording:"<title>" AND artist:"<first artist>" AND status:official AND video:false` with `limit=100`. One request returns each recording together with **all** its releases, including release group type, status, country, date, track count, medium format and track number. That is enough to rank without fetching each release.
3. **Fallbacks.** If nothing matched, retry with look-alike spellings (`sh0ut`→`shout`; a word mixing Greek and Latin is written fully in Greek, `βios`→`βιοσ`). For punctuation inside words (`E.M.A` stored as `E・M・A`), also try an every-word query instead of the phrase. If the artist name found nothing, search the artist by name or alias (for example "Utada Hikaru" → 宇多田ヒカル), add its MusicBrainz performance names ("is person": 澤野弘之 → SawanoHiroyuki[nZk]), and repeat the queries with `arid:`.
4. **Filter recordings.** The artist must match a credited artist (name, credit string, alias, or MBID). The title base must match exactly; matching only after removing all brackets is accepted but marked uncertain. The version class must belong to the same family as the intent. A recording whose official releases are *all* Live release groups is reclassified as live, because many live takes carry no label.
5. **Pick a reference recording.** Prefer the one on the artist's own studio album (Album, no secondary type), then an unlabelled one, then the most widely released.
6. **Assign confidence per accepted recording.**
   - **high**: the reference recording, any studio-class recording on the artist's own studio album, or another unlabelled entry within ±4 s of the reference (MusicBrainz often has duplicate, unmerged entries for one master).
   - **medium**: a different edit or mix, a different length, a loose title match, or a non-studio intent without an exact title. Each one carries a human-readable reason.
7. **Filter releases.** Only status Official. Drop DJ-mix, interview, audiobook and karaoke releases. For *medium* evidence only, also drop live or remix release groups, and drop releases credited to a different non-VA artist (this caught a cover that MusicBrainz attributes to Daft Punk).
8. **Aggregate.** Group appearances into edition (release), then album (release group). For each edition, keep the best evidence per input song.
9. **Rank** (`src/core/rank.ts`, which takes no retailer input):
   - Edition choice: within each album, filter editions by format and type, then pick the best (most matches, more verified, physical before unknown before digital, higher density, fully dated before vaguely dated). Flag the album when editions differ.
   - Metrics: matched count, **input coverage** (matched ÷ songs entered), **album density** (matched ÷ album track count), verified versus uncertain counts, and the songs missing from that edition.
   - Modes: **coverage** (most of my songs), **density** (highest share of the album; at least 2 matches), and **balanced** (default; effective matches × density, where uncertain matches count half).
   - Example: a 10/10 album scores 10, 10, 100%; a 16/20 album scores 16, 12.8, 80%. Coverage picks the second, density picks the first, balanced picks the second, and the numbers on both cards show the difference.
   - Songs that are not on an album are shown as "not in your list", never as negative signals.

### Purchase plan ("what to buy to cover my list")

`src/core/plan.ts`, browser-side, no extra upstream requests. A weighted set-cover problem over editions:

- **Candidates**: every edition allowed by the format, single and compilation filters, with the input songs it contains. By default only verified (high-confidence) matches count. Two editions of one album may both be bought when each has a song the other lacks.
- **Objectives** (lexicographic):
  - *fewest records*: number of records, then total tracks;
  - *fewest tracks not on the list*: total tracks, then number of records. Since the covered songs are fixed, minimising total tracks is the same as minimising tracks not on the list, and duplicates count as waste.
- **Solver**:
  1. Dominance pruning: drop an edition when another covers a superset with no more tracks.
  2. Greedy initial solution.
  3. Exact branch and bound: branch on the uncovered song with fewest candidates, with a fractional lower bound, and a 200 ms budget. The UI says "best possible" only when optimality was proven.
- **Unknown track count**: assumed to be 30 and labelled as an estimate.
- **Songs that cannot be covered** are reported in two groups: "only uncertain matches" (tick to include) and "no record with these filters".
- **No prices or retailer data.** A cost-based plan is a separate Phase 3 feature and must stay independent of the ranking.

### Spotify import (data export, no API)

Spotify's 2026 rules limit Development-mode/Personal apps to non-commercial use by the owner plus 5 allowlisted Premium users. A public "log in with Spotify" button therefore needs Business-tier approval (registered company + KYB). Until then, import uses Spotify's own **Download your data** ZIP:

- It's read in the browser with a minimal ZIP reader (`src/core/unzip.ts`, `DecompressionStream`), and nothing is uploaded.
- `src/core/import-spotify.ts` recognises files by shape, not name, because Spotify documents contents but not keys. It reads:
  - playlists (episodes and local files are skipped);
  - liked songs;
  - streaming history, both the account and extended formats, turned into "most played" (plays of 30 s or more, top 50).
- **Verify against a real export when one is available**: the fixtures in `test/fixtures/spotify/` are synthetic.

### Artist guides (SEO)

Search engines send traffic to pages that answer concrete questions ("which 宇多田ヒカル best-of to buy", "Random Access Memories 国内盤 ボーナストラック"). Guides answer them from MusicBrainz data, in all three languages:

- **Data**: `scripts/content/collect.ts` browses each artist's official releases, and `src/content/analyze.ts` (pure, tested on real recorded data) computes three things:
  - the most-released songs, using the tool's version classification;
  - buying plans, using the tool's planner;
  - edition differences for each studio album, compared by recording title because editions may print translated titles. Video-only and very short "albums" are excluded.
- **Committed data, static pages**: the JSON is committed and pages are rendered at build time with hreflang, canonical, `WebPage` JSON-LD and sitemap entries. No requests are made at build or view time.
- **Honesty**: every page links its MusicBrainz sources and retrieval date, says popularity is approximate, and makes no availability claims.

### Share links

The list and rank mode are deflate-compressed into the URL fragment (`#s=1.…`), which browsers never send to the server. Opening a link fills the list and runs it. Decoding is capped at 64 KB.

### Languages

- **Separate pages per language** (`/`, `/zh-TW/`, `/ja/`) are rendered at build time, so search engines index each language. Client-side switching would only expose English. The pages are tied together with hreflang (`zh-HK` readers are pointed at the Traditional Chinese page), `og:locale` and per-language JSON-LD and share images.
- **The browser UI** reads `<html lang>` and takes every string from the same dictionary. The core never emits prose for the UI: match explanations are `Reason` codes with parameters, and input problems are `ParseIssue` codes. Both are rendered per language, and English renderings are kept for the CLI and reports.
- **Localised details**: country names come from `Intl.DisplayNames` (`JP` → 日本 / 台灣 / Japan), and release types and common formats are translated (オムニバス, 群星合輯, アナログ盤, 黑膠). CJK pages use CJK font stacks so Han characters get the right regional glyphs.
- **Asian input**: full-width separators (`－`, `―`) are accepted, CSV headers can be Japanese or Chinese (アーティスト, 曲名, 歌手, 歌名), and the katakana long-vowel mark `ー` is never treated as a separator.
- **No automatic redirects.** A reader whose browser prefers another available language sees a one-line suggestion in the top bar. It appears in a fixed-height slot, so the page doesn't shift.

## 5. Implementation plan and acceptance criteria

| Phase | Deliverable | Acceptance criteria | Status |
|---|---|---|---|
| 0 | Feasibility spike (`npm run spike`) | ≥ 90% of expectations pass on 11 hard scenarios using live data; gaps documented | **Done: 23/23** (`docs/PHASE0_REPORT.md`) |
| 1a | Engine: normalise, match, aggregate, rank | Unit tests cover version classes, CSV/paste parsing, ranking semantics (10/10 vs 16/20), and edition choice; offline replay of recorded real responses | **Done: 115 tests** |
| 1b | Worker API: cache, gate, limiter | Allowlisted routes only; the cache answers repeats without upstream calls; upstream ≤ 1 req/s globally; 503/429 propagate with Retry-After | **Done** (unit tests, plus manual checks under `wrangler dev`) |
| 1c | UI | A user pastes songs and sees albums with type, year, edition, format, counts, percentages, exact tracks, confidence, and MusicBrainz links; reranks without refetching; no third-party requests (CSP `default-src 'self'`) | **Done** (Playwright run against live data) |
| 1d | Purchase plan (fewest records / fewest tracks not on the list) | Matches brute force on 300 random instances; valid on every recorded scenario; 50 songs × 300 editions under 0.5 s; uncoverable songs explained | **Done** |
| 1e | Traditional Chinese and Japanese | Every key translated with matching placeholders (enforced by tests); pages indexable per language with hreflang; Lighthouse 100 on `/` and `/ja/`; full flow verified in each language | **Done** |
| 2 | Deploy | `wrangler deploy` with a real User-Agent contact; health check; rollback tested; cost reviewed after 30 days | Next |
| 2 | Quality loop | 20 real user playlists (CSV) run through `npm run cli`, with every top-3 result checked by hand; target ≥ 90% "correct album, correct confidence" | Next |
| 3 | Integrations | Only after Phase 2 shows the engine is useful: CSV export guides, browser-side Spotify import (PKCE, no refresh token), Discogs edition cross-check, retailer links in a separate table with an affiliate disclosure, donation link | Later |

## 6. Phase 0 findings and known gaps

What the spike showed (scenarios in `test/scenarios.ts`, live output in `docs/PHASE0_REPORT.md`):

- **Feasible with one request per song.** The filtered recording search returns enough release data to rank albums. A 50-song list costs about 50 upstream requests the first time (about 1 minute at the polite rate) and nothing on repeats.
- **Duplicate recording entries are common.** Karma Police has 17 official-release recordings for one studio master. The length tolerance and the "on the artist's studio album" rule keep these as verified matches without accepting live takes.
- **Live takes without a label exist** (Eagles). Fixed with two rules: a recording found only on live releases is classified live, and uncertain matches on live albums are dropped.
- **Release count misleads.** Radio edits on compilations outnumber album versions (Get Lucky), so the reference recording is chosen by studio-album presence first.
- **Covers can be credited to the original artist** in MusicBrainz (a Stringdusters EP credited "Get Lucky" to Daft Punk). Filtered when the evidence is uncertain and the release credit disagrees.
- **Japanese editions work** whenever MusicBrainz lists the JP release. Bonus tracks surface as "editions differ" and the best edition is selected automatically. *Gap:* MusicBrainz often lacks Japan-only pressings such as SHM-CD reissues and OBI variants, and releases titled in Japanese script are found only through the artist MBID fallback.
- **Format metadata is incomplete.** Some releases have no medium format and are shown as "format not recorded". The default filter includes them, labelled. *Gap:* medium formats appear in search results only for the media containing matched tracks.
- **Search returns at most 100 recordings per page.** For extremely common titles, the studio master could in theory fall outside page 1. This hasn't happened in testing, because the `status:official` filter keeps results small (11–30). Monitor with the CLI.
- **Availability cannot be inferred.** A release existing says nothing about whether it can be bought. The UI says so explicitly, and purchase links are deferred to Phase 3.
- **Stylised titles** (Hiroyuki Sawano: `βios`, `sh0ut`, `E.M.A`) fail an exact phrase search because streaming and MusicBrainz spell them differently. Fixed with look-alike comparison keys, fallback spellings, an every-word query, and performance-name artists. Even on a single release, the track title (`sh0ut`) can differ from the recording title (`shØut`).
- **Anime "TV size" edits** are classified as a different edit, not the studio recording.
- **Classical music** (work, performer and conductor credits) is out of scope for the MVP heuristics.
