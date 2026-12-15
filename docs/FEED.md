# Discover live feed (free)

## What is live and what is not
Everything in the live part is free and automatic (GitHub Actions, no AI, no card).
| Part | How it is made | How often |
|---|---|---|
| **Trending today** in each Discover section | Public news searches (Google News RSS). The same story reported by several outlets is merged into one card with "Covered by N outlets", and the most covered stories come first. Only the headline, publisher and link are kept; every card opens the original article | Every 6 hours |
| **Latest sales and market reports** | The newest ranking articles for the previous months (for example "Top 10 best selling cars in October 2026"), found by search and filtered by month and wording. The full table is read at the source, so no numbers are copied | Every 6 hours |
| Latest headlines strip | Used when a section has no trending items yet | Every 6 hours |
| Saved reference tables (the ranked tables with numbers) | Built into the app, or written by hand in `feed/curated.json`. They show their month. **When the live feed works and a table is older than about 75 days, the app folds it away under "Saved reference table (older, may be out of date)"**, so stale numbers are never the first thing people see | Optional (see docs/AUTO-TABLES.md for an automatic, paid-key version) |
| **AI pictures on story cards** | Generated automatically on Cloudflare's free image AI from a generic scene for each story (docs/AI-IMAGES.md) | Every 6 hours, new stories only |
| Seven category pictures (optional) | Your own or AI-generated illustrations in `feed/img/` (docs/IMAGE-PROMPTS.md), used as the fallback look | When you add them |

Why the numbered tables cannot be built free and automatically: model-by-model monthly sales figures exist only inside news articles, not in any free data feed. Reading them automatically needs either an AI with web search (not free) or scraping individual websites (breaks without warning and is often against their terms). So the free design links to the newest reports instead of copying their numbers.

The headlines refresh without a new app release: the app downloads one small file, `feed.json`, from your website. If the website cannot be reached the app shows the last saved copy, then the built-in snapshot.

## One-time setup
1. Put the website live on Cloudflare. The website is built by `node scripts/build-site.js` into a folder called `site`. That folder does not exist in GitHub: the build creates it. So the Cloudflare **root directory must stay empty (the repository top level)**. Never set it to `site`.
   - **Cloudflare Pages (simplest):** Workers & Pages > Create > Pages > Connect to Git. Build command `node scripts/build-site.js`. Build output directory `site`. Root directory empty. No deploy command. Address: `https://PROJECT.pages.dev`.
   - **Cloudflare Workers (the newer Git setup that asks for a deploy command):** Build command `node scripts/build-site.js`. Deploy command `npx wrangler deploy`. Root directory empty (or `/`). The file `wrangler.jsonc` in this project tells it to publish the `site` folder; its `name` must equal your Worker's name. Address: `https://NAME.ACCOUNT.workers.dev`.
   The feed is then at `https://YOUR-ADDRESS/feed/feed.json`.
2. In GitHub create the workflow file `.github/workflows/feed.yml` (it is in the project zip; if the upload skipped the hidden folder, use Add file > Create new file and paste it).
3. Edit `.github/workflows/android.yml`: under `push:` after `branches: [main]` add
   ```
       paths-ignore:
         - 'feed/**'
   ```
   so feed updates do not start app builds.
4. In `www/feed-config.js` set `window.VV_FEED = 'https://YOUR-SITE.pages.dev/feed/feed.json';` and build the app again. (If you use your own domain, also add it to `connect-src` and `img-src` at the top of `www/index.html`.)
5. Actions > Refresh Discover feed > Run workflow once. Read the run summary: it lists every search with ok or FAILED. Cloudflare redeploys by itself after the feed file is committed.
6. In the next Build Android app run, the Setup check shows **Discover live feed: Reachable. Updated ...**.

## Updating the tables (monthly)
Edit `feed/curated.json`. Anything under `sections` replaces the built-in table of that section. Example:
```
{ "v": 1,
  "sections": {
    "cars": { "asof": "Nov 2026",
      "ai": "One or two sentences in your own words.",
      "src": [["Autocar India", "https://www.autocarindia.com/"]],
      "items": [["Maruti Suzuki Baleno", "Best sellers", {"Nov 2026 sales": "25,392", "vs Nov 2025": "+93%"}, 25392]] } },
  "images": { "car": "img/car.jpg" } }
```
Item format: `[name, "tag1,tag2", {label: value, ...}, optionalNumberForTheBar]`. Tags must match the section's sub-categories (cars: Best sellers, Budget, Performance; bikes: Commuter, Sport, Classic, Offroad; ev: Electric, Petrol; ins: Private, Public; launch: Electric, Luxury, Economy, SUV). Write summaries in your own words and keep the source links.

## Rules that keep it safe and free of copyright problems
- Only headlines (title, publisher, link) are used. No article text and no photos from news sites are copied.
- The app treats the feed as untrusted: markup is removed, only https links are kept, pictures must come from your own website, and lists are size-limited.
- Facts and figures are fine to publish with their source and date; do not paste paragraphs from articles.

## Limits
- GitHub scheduled runs can be late by several minutes. Cloudflare Pages' free plan allows a few hundred builds a month; four feed updates a day is well within that.
- A search can fail or return nothing. The run summary shows which; the feed builder keeps the previous headlines and still publishes your table updates.
- This is a first version: Google News results vary and I could not run it against the live service from the build environment, so read the first run summary.

## If the app says "Snapshot" (version 1.12 and later)
The line under Discover now states the reason, for example "Could not reach the live feed (HTTP 404)". Also open the developer tools (tap the version text in More > About 7 times), then Setup check > Run checks: the row **Discover feed** tests the address from the phone itself.
| Message | Meaning | Fix |
|---|---|---|
| Live feed not connected | `VV_FEED` is empty in the installed build | Set it in www/feed-config.js, build, install |
| The live feed has not been filled yet | The address works but feed.json still has `"updated": null` | Run Actions > Refresh Discover feed; read the run summary |
| Could not reach the live feed (HTTP 404) | Wrong address, or the website was deployed without the feed folder | Open the address in a browser; redeploy the website |
| Could not reach the live feed (Unable to resolve host or timeout) | No internet, or the address is misspelled | Check the address and the connection |
From version 1.12 the phone app downloads the feed through Android's own networking, so the website does not need special browser permission headers for the app. The `/feed/*` header block is kept for a browser version.
