# Playlist to Album

Enter songs you like and find the **physical albums** (CDs, vinyl, compilations and specific editions) that contain them, ranked by how well each album covers your list, with evidence you can check.

> Streaming helps people discover music. This helps them find the records worth owning.

- In English, 繁體中文 and 日本語 (`/`, `/zh-TW/`, `/ja/`).
- Input: paste, type, CSV, or Spotify's official "Download your data" ZIP (read in the browser).
- Share links: the list travels in the link's `#fragment`, never stored on the server.
- Artist guides (`/artist/<slug>/`): which records hold an artist's best-known songs and how album editions differ.
- No accounts, cookies, analytics or trackers. Your list is processed in your browser.
- Real data only: every result links to its MusicBrainz release and release group.
- Live, remix, karaoke, demo and re-recorded versions are never treated as the studio original. Uncertain matches are marked and explained.
- "What to buy" plans: the fewest records, or the fewest tracks not on your list, that together cover your songs.
- Ranking and plans can never be influenced by shops or affiliate links: the code has no input for them.

![Result card](docs/screenshot-results.png)

## Quick start

```bash
npm install
npm run dev     # http://localhost:8787
npm run check   # typecheck + offline tests
```

## Layout

```
src/core/      matching engine (pure TS, runs in the browser and Node)
  normalize.ts   folding, title/version-tag parsing, artist names
  match.ts       recording resolution + confidence rules
  aggregate.ts   releases → editions → albums
  rank.ts        metrics and ranking modes (no retailer input, by design)
  plan.ts        purchase plans: exact weighted set cover (branch and bound)
  parse.ts       paste / CSV / manual input; InputProvider for future imports
  mb.ts          MusicBrainz query building + response pruning
src/worker/    Cloudflare Worker: /api routes, cache, MbGate Durable Object
src/content/   artist-guide analysis and the list of guide artists
content/       committed guide data (npm run content)
src/i18n/      en / zh-TW / ja dictionaries, formatting, site settings (URL, donation link)
src/client/    browser UI (no framework)
site/          page template; `npm run build` renders one page per language
public/        static assets
scripts/       build.ts, spike.ts (Phase 0), cli.ts, og/ (share images)
test/          unit tests + recorded real MusicBrainz responses
docs/          ARCHITECTURE.md, OPERATIONS.md, PHASE0_REPORT.md
```

Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the design, the licensing risk assessment and the matching algorithm, and [docs/OPERATIONS.md](docs/OPERATIONS.md) for deploying and maintenance.

Metadata: [MusicBrainz](https://musicbrainz.org) (core data CC0).
