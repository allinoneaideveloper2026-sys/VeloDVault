# Automatic Discover tables (OPTIONAL, needs a paid-capable Google key)

You do **not** need this. The free default (docs/FEED.md) already keeps every Discover section live with trending stories and links to the newest sales reports, and folds old tables away. This page describes an optional extra that fills the numbered tables automatically; it needs a Google AI Studio key with billing linked.

The headlines already refresh by themselves (docs/FEED.md). The tables (best-selling cars, bikes, electric scooters, launches, insurers) can refresh themselves too, but they need Google's AI with web search to read the monthly reports, because there is no free official model-wise sales feed.

## What it does
- Every 6 hours the publishing workflow runs `scripts/build-tables.js` first. Only when a table is out of date (a newer month should exist) does it ask Google, and at most about twice a day, at most 8 times per month, so cost and quota stay tiny.
- It asks for the **previous calendar month** (in December: November), and falls back to the month before if that one is not published yet. Launches ask for the coming month. Insurer claim ratios are yearly, so they are checked about every 3 months.
- The answer is **checked before it is shown**: it must be JSON with a matching month label, at least 5 or 6 valid rows, whole numbers in a believable range, no duplicates, https source links, and Google must report that the answer came from web search results that include the cited site. A wrong-month, empty, doubtful or estimated answer is thrown away.
- If anything fails, **the previous table stays**, with its own "Tables as of ..." date. The app never shows an invented number.
- The summary sentence is written by the script from the validated numbers, not by the AI. Every table shows "Compiled automatically ... check the sources" and the source links.

## One-time setup (needs a Google account with billing linked)
Google's web-search answers are not included in the plain free key (they answer "quota exceeded" for it). They are available on a key whose project has billing enabled, and Google's price page lists a free allowance of search requests each month that this use stays far below (about ten requests a month). Prices and allowances change, so check https://ai.google.dev/pricing before you start, and you can set a spending alert in Google Cloud.
1. Go to https://aistudio.google.com and create an API key. Choose or create a project for it.
2. In that project's billing settings, link a billing account (Google Cloud billing). This unlocks the search tool.
3. In GitHub: Settings > Secrets and variables > Actions > New repository secret, name `GEMINI_API_KEY`, value: the key.
4. Optional: if Google retires the default model name, add a repository **variable** (not a secret) `GEMINI_MODEL` with the model you want. The script tries your variable first, then `gemini-2.5-flash`, then `gemini-flash-latest`.
5. Run Actions > "Refresh Discover feed and publish website". In the run summary the section **Discover tables** shows, per table, `updated`, `rejected: ...` or `kept the previous table`.

## Without a key
Nothing breaks: the summary says the key is not set, and the tables stay as they are (the built-in snapshot or whatever is in `feed/curated.json`). You can still edit `feed/curated.json` by hand (docs/FEED.md); a hand-made section is replaced automatically when a newer month is found.

## Reading the summary
| Result | Meaning |
|---|---|
| updated (N rows, model X) | The table was replaced and will be published in this run |
| rejected: not published yet | The month's ranking is not out; it tries the previous month, then waits |
| rejected: the answer was for a different month | The AI answered with other data; ignored |
| rejected: not based on web search results | Search was not used; ignored |
| stopped: quota used up or web search not enabled | The key has no billing or no allowance left: see step 2 |
| waiting / paused | Attempt limits (11 hours between tries, 8 tries a month) |

## Limits you should know
- A table is only as good as the reports it reads. Sites publish figures a few days into the month and numbers can be revised.
- Figures are wholesale dispatches for cars and bikes, and may be registrations for electric scooters; the note on each table says so.
- The checks reduce the chance of a wrong table; they cannot guarantee it. That is why every table links its sources and shows its month.
- I could not run the live Google call from the build environment. The first run's summary is the real test.
