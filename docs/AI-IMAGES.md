# Automatic AI pictures for Discover (free)

Each top story card (trending today, newest reports, latest headlines) gets a small AI-generated illustration, made automatically every 6 hours and refreshed as the stories change.

## How it works
- The publishing workflow looks at the stories in the feed and makes pictures for the most important ones that do not have one yet (at most 6 per run). Each picture is made **once**, saved in `feed/img/gen/`, and reused by every card of that story.
- The picture is made by Cloudflare's image AI (FLUX.1 schnell). Cloudflare's free plan includes 10,000 "neurons" a day with no credit card. One picture costs roughly 60 neurons, so the free allowance is about 170 pictures a day; this uses a handful.
- **The prompt describes only a generic scene** chosen from the story's topic, for example "an electric car plugged in at a modern charging station", "a large protective shield over a car on a road" or "a motorcycle on an open scenic highway", plus a fixed style (flat illustration, indigo and cyan) and the rules *no text, no logos, no brand names, no license plates, no people, generic unbranded design*. Headline words, brand names and model names are never sent. So a picture never shows a real brand or pretends to be a specific model.
- Cards show the picture with the small label "AI illustration". If a picture cannot load, it simply disappears and the card still works.
- Pictures are not copied from the publishers' pages (those photos are copyrighted). Pictures of stories that left the feed more than 5 days ago are deleted, so the folder stays small.

## One-time setup (uses the Cloudflare token you already made)
1. Cloudflare dashboard > your profile icon > My Profile > API Tokens > find the token used for publishing > **Edit**.
2. Add the permissions **Account > Workers AI > Read** and **Account > Workers AI > Edit** (add both) to that same token. Save. The GitHub secret `CLOUDFLARE_API_TOKEN` keeps working because the token value does not change.
3. The secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` are the ones from docs/CLOUDFLARE-DEPLOY.md; nothing else to add.
4. Run Actions > "Refresh Discover feed and publish website". In the run summary the section **Story pictures** lists each picture: `created`, `failed`, or `stopped`.

## Reading the summary
| Result | Meaning |
|---|---|
| created (NN KB) | A new picture was made and will be published in this run |
| stopped: Cloudflare refused the token | The token lacks the Workers AI permissions (step 2) |
| stopped: free allowance used up | Today's 10,000 neurons are gone; the rest are made in later runs |
| skipped: CLOUDFLARE_API_TOKEN ... not set | No pictures are made; existing ones are still shown |
| failed: ... | That picture failed; others continue |

## Limits you should know
- These are generic illustrations of the topic. They will not look like the real car or bike in the story, which is why they are labelled and never use brand names.
- AI picture quality varies. If one looks wrong, delete its file from `feed/img/gen/` in GitHub; the next run makes it again. The same story always starts from the same random seed, so the new picture may look similar.
- Terms for AI images can differ by country and tool. Cloudflare's FLUX.1 schnell terms apply; read them (link on Cloudflare's model page) and keep a note that the pictures are AI-made.
- I could not run the live Cloudflare call from the build environment. The first run's summary is the real test.
