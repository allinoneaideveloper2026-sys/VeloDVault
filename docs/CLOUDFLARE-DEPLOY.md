# Publish the website from GitHub (no dependence on Cloudflare's Git connection)

Why: Cloudflare's own "build when GitHub changes" link can stop working without any message (the website then stays on an old copy: old headlines, no new pages). With this setup GitHub builds the website and sends it to Cloudflare itself, every 6 hours and whenever you change a website file.

## One-time setup (about 10 minutes)
1. **Cloudflare token.** Cloudflare dashboard > your profile icon (top right) > My Profile > API Tokens > Create Token > use the template **Edit Cloudflare Workers** > Continue to summary > Create Token. Copy the token now (it is shown once).
2. **Account ID.** Cloudflare dashboard > Workers & Pages (overview page). The Account ID is shown on the right side. Copy it.
3. **Two GitHub secrets.** In your repo: Settings > Secrets and variables > Actions > New repository secret.
   - Name `CLOUDFLARE_API_TOKEN`, value: the token.
   - Name `CLOUDFLARE_ACCOUNT_ID`, value: the account ID.
4. **Workflow file.** Make sure `.github/workflows/feed.yml` is the new version (from the project zip, or paste it in GitHub: open the file > pencil > replace everything > Commit).
5. **Check the Worker name.** `wrangler.jsonc` has `"name": "velodvault"`. It must be the same as your Worker's name in Cloudflare (your address begins with that name: velodvault.ACCOUNT.workers.dev). If it differs, a second Worker with a new address would be created.
6. **Run it once.** Actions > Refresh Discover feed and publish website > Run workflow. Open the run summary: it should say **Website published** and show your address.
7. Open `https://YOUR-ADDRESS/feed/feed.json`: the `"updated"` date should be from the last few hours.

## After that
Nothing to do. Every 6 hours GitHub refreshes the headlines, commits the feed file, rebuilds the website and publishes it. Changing a policy page, `feed/curated.json` or a picture in `feed/img/` also republishes within a minute or two.

## If a run says "Website not published"
The two secrets are missing or misspelled (names are case-sensitive). The feed file is still refreshed in GitHub, but the live website is not updated.

## If a run fails at "Publish the website to Cloudflare"
Open that step. Usual causes: the token was created without the Workers template, the account ID is wrong, or the Worker name in wrangler.jsonc differs from the one in Cloudflare.
You can keep Cloudflare's own Git connection too; both can publish.
