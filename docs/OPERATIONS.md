# Operations

## Local development

```bash
npm install
npm run dev          # builds public/app.js and runs wrangler dev on http://localhost:8787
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

## SEO and the site's address

The public URL `https://kickoff.jonathanjp0516.workers.dev/` is written in `public/index.html` (canonical, Open Graph, JSON-LD), `public/robots.txt` and `public/sitemap.xml`. If you move to a custom domain, update all three, then submit the sitemap in Google Search Console. A custom domain also ranks and shares better than a `workers.dev` address.

`public/og-image.png` (social share preview) and `public/apple-touch-icon.png` are generated from `scripts/og/` with `npm run images`. Cloudflare prepends its own AI "content signals" comments to `robots.txt`; that's expected.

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
