# Operations

## Local development

```bash
npm install
npm run dev          # builds the pages and public/app.js, runs wrangler dev on http://localhost:8787
npm run check        # typecheck (browser + worker) and all tests (offline, no network)
npm run spike        # Phase 0 scenarios: replays recorded responses, fetches only misses
npm run spike:refresh   # re-record all fixtures from live MusicBrainz (~90 s)
npm run cli -- my-playlist.csv --mode coverage   # try a real list from the terminal
```

Tests never touch the network: `test/fixtures/mb/` holds pruned real MusicBrainz responses recorded by the spike. Refresh them when changing the pruning shape, or periodically to track upstream data edits. If an expectation then fails, it's either a real regression or a MusicBrainz edit, so read the generated report.

## Configuration (`wrangler.jsonc`)

| Setting | Purpose |
|---|---|
| `vars.MB_USER_AGENT` | `AppName/version ( contact-url-or-email )`, as MusicBrainz requires. Set to the GitHub repository URL; bump the version on releases. |
| `durable_objects` `MB_GATE` | Global upstream pacer (1 req / 1.1 s). One instance, holds no stored state. |
| `ratelimits` `CLIENT_LIMITER` | 60 uncached lookups per minute per IP. Remove the block to disable. |
| `assets.run_worker_first: ["/api/*"]` | Static files are served without running Worker code. |
| `public/_headers` | CSP (`default-src 'self'`), no referrer, nosniff. |

There are no secrets. OAuth integrations (Phase 3) would run in the browser with PKCE and need no server secret.

## Languages, SEO and the site's address

Pages exist in English (`/`), Traditional Chinese (`/zh-TW/`) and Japanese (`/ja/`). `npm run build` generates them from `site/index.html` and the dictionaries in `src/i18n/`, together with `public/sitemap.xml`. These generated files are git-ignored, and Cloudflare's build runs the same command.

- **Site address**: `SITE_URL` in `src/i18n/site.ts`, used for canonical, hreflang, Open Graph, JSON-LD and the sitemap. It also appears in `public/robots.txt`. If you move to a custom domain, change both, then resubmit the sitemap in Google Search Console.
- **Wording**: edit `src/i18n/en.ts`, `zh-TW.ts` and `ja.ts`. The type system and `test/i18n.test.ts` reject a missing key, a mismatched `{placeholder}` or an untranslated sentence.
- **Adding a language**: copy a dictionary, add an entry to `LOCALES` and `EXAMPLES` in `src/i18n/site.ts` and to `TEXT` in `scripts/og/build-images.ts`, then run `npm run images`.
- **Share images**: `public/og-image*.png` and `apple-touch-icon.png` are generated from `scripts/og/` with `npm run images`, then committed.
- **Donation button**: set `DONATION.url` and `DONATION.platform` in `src/i18n/site.ts`. While `url` is empty, the block is not rendered. It's a compact row above the footer: a joke label (`donate.joke1`–`joke4`, picked at random on each load), the platform name, and a one-line note that it's a tip, not a purchase, which unlocks nothing and never affects results. It's a plain link with no third-party script.
- **robots.txt**: Cloudflare prepends its own AI "content signals" comments to `robots.txt`; that's expected.

## Artist guide pages

`<lang>/artist/<slug>/` pages (plus the `<lang>/artists/` index and links on the home page) are rendered at build time from `content/artists/<slug>.json`. That data is committed, so builds never call MusicBrainz.

- **Refresh the data** (every month or two): `npm run content`. It browses each artist's official releases at about 1 request every 1.5 s and caches the pages in `.cache/mb-browse/`, so a rerun only fetches what's missing. Delete the cache to force fresh data. A full run for 28 artists takes about 15 minutes.
- **Add an artist**: run `npx tsx scripts/content/resolve-artists.ts "<name>"` and check the candidates by hand, because the top hit can be the wrong artist (e.g. "LiSA" returns Lisa Stansfield). Add an entry to `src/content/artists.ts` with the MBID, the MusicBrainz name and the name readers search for in each language. Then run `npm run content -- <slug>`.
- **What a page shows**:
  - the 10 best-known songs: release groups with a physical release that contain the song (studio versions only, box sets over 40 tracks excluded), with a bonus for songs that were the title of a physical single;
  - buying plans for those songs over physical albums and EPs, using the tool's planner;
  - for each studio album with at least 6 tracks, its physical audio editions compared with the most common tracklist.
- Pages state that "most-released" is a rough sign of popularity, not sales.

## Deploy and rollback

```bash
npx wrangler login
npm run deploy                 # build + wrangler deploy
npx wrangler deployments list
npx wrangler rollback          # back to the previous version
```

After deploying, check that `GET /api/health` returns `{"ok":true}`, and that `/api/recordings?title=Karma%20Police&artist=Radiohead` returns `x-cache: miss` the first time and `hit` after that.

## Costs (check current Cloudflare pricing)

- Static assets: free and unmetered.
- Worker requests: only `/api/*`. Each looked-up song is 1–3 requests. The free plan's daily request allowance covers thousands of playlists a day, and the paid plan is about USD 5/month.
- Durable Object: one instance, called only on cache misses. SQLite-backed DOs are available on the free plan within its limits.
- Cache API: free.
- MusicBrainz: free for non-commercial use. Budget for a MetaBrainz supporter tier before monetising (see ARCHITECTURE.md §2).

## Limits and failure modes

- Throughput on cache misses is about 1 song per second **globally**. Under load, the gate answers 503 after 20 s of queue, and the client backs off and retries (and tells the user). If this becomes a problem, the answer is a self-hosted mirror, not more parallelism.
- The Cache API is per data centre and evictable. Popular songs stay warm. If hit rates are poor, add the optional D1 `mb_cache` table.
- An input list is capped at 200 songs, and a CSV file at 2 MB.

## Maintenance checklist (monthly, ~15 min)

1. `npm run spike:refresh` and read `docs/PHASE0_REPORT.md` for regressions.
2. `npm outdated` and update wrangler and workers-types. Run `npm run check`.
3. Check the MusicBrainz API announcements for rate-limit or format changes.
