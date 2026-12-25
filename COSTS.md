# What Akavish costs

Monthly running costs, in USD (about the same in EUR). **Update this file
whenever a paid service is added, a plan changes or a real bill comes in**
(replace an estimate with the real figure and its date). Exact amounts live in
each dashboard; the figures marked *est.* are estimates.

Last updated: 2026-11-23.

## Paying now

Real bills checked with Alex on 2026-11-23. French VAT (20 %) is added where
the provider charges it, so a "25 $" plan shows up as 30 $ on the card.

| Service | What it does | How it's billed | Per month | Notes |
| --- | --- | --- | --- | --- |
| Domain `akavish.gg` | The site's address | **yearly** (Porkbun) | ~4.2 | 50.80 $ paid on 2026-08-17, renews each August |
| Vercel | The website (`akavish.gg`) | **Pro since 2026-11-23**: 20 $ every month (on the 23rd) | 20 | The 20 $ include 20 $ of usage credit; only usage beyond it is billed on top. First day: 0.44 $ used. Image optimisation stays off (`DEPLOYMENT.md` §4b), pushes that don't touch the site don't build (§3), Observability Plus off and an over-credit budget with email alerts since 2026-11-30 (§3), 10 $ then 30 $ since 2026-12-05 (alerts only: usage past it is still billed) YouTube thumbnails (2026-12-11): served from `/api/yt-thumb/<id>` (one function call per video and CDN region, then cached a year, ~25 KB each): cents a month. MCP server (`/api/mcp`, 2026-12-21): one function call per request, 60 a minute per IP at most, no paid service behind it. |
| Clerk | Reader accounts | **monthly** (on the 10th) | 30 | 30 $ paid on 2026-11-10 (Pro, 25 $ + VAT). Taken for the production setup: social sign-in (OAuth) and no more "Development" label. Also covers the private MCP's OAuth and MFA (2026-12-23, nothing extra). Needed, stays |
| Railway | CMS + AI scout (`cms.akavish.gg`) | Hobby: 5 $ minimum a month with 5 $ of usage included, then usage (on the 25th) | ~16 | Invoices: 6 $ (Aug), 1 $ (Sep), 6 $ (Oct). November's (Nov 25) is the first with the scout on all month. **Dec 25: 16.03 $** incl. VAT (13.36 $ before VAT): memory 9.76 $ (about 1 GB around the clock: Next + Payload and its job queues), network 2.36 $ (~46 GB out: Neon is elsewhere, so every query counts, plus Vercel and the APIs), CPU 1.24 $, plan 5 $ taken back by the included usage. First full month with semantic search, monitoring, social posts, the MCP and The Game Awards' live mode. Could shave a few $ by capping Node's memory (risky for the big jobs); not done |
| Neon | Postgres | **Launch since 2026-11-19**: usage only, no fixed fee (on the 1st) | ~0-5 | 0.01 $ for Nov 19-23 (24.7 compute hours). Moved off Free after the 5 GB transfer cap was hit (`DEPLOYMENT.md`) |
| Anthropic API | Scout (triage, drafts, live, recaps, describing and picking game images), French translations, esport descriptions (since 2026-12-02) | **prepaid credit**, auto top-up when the balance runs low | ~10-20 | 9.58 $ spent Nov 1-23, launch week and live rehearsal included. The 24 $ of Nov 10 was credit bought (20 $ + VAT), not a monthly fee. Capped in code: `SCOUT_MONTHLY_BUDGET_USD` (50) + `TRANSLATE_MONTHLY_BUDGET_USD` (30) + `ESPORT_DESC_MONTHLY_BUDGET_USD` (10), and 50 $/month in the console (all of them together). Game pages (2026-12-10): a description by Haiku per game (~0.001 $, rewritten only when IGDB's or Steam's text changes), about 0.30 $ once for the existing ~320, then cents a month; IGDB and Steam are free. Hook lines (2026-12-10): ~0.002 $ an article with Haiku, about 1 $ once for the existing ones, then a few cents a month (most come with the scout's draft), under the translations' cap. Esport descriptions: ~0.00021 $ each with Haiku (measured), ~6 $ once for the ~28,800 existing players, teams, competitions and editions (Dec 2-4), then under 1 $ a month |
| **Total** | | | **~70-85** | |

Not counted above: Alex's own Claude subscription (Pro, 21.60 € a month with
VAT, on the 29th), used to build the site.

## Free for now

| Service | What it does | Free limit to watch |
| --- | --- | --- |
| Cloudflare | DNS, R2 media (`media.akavish.gg`) + backups, email routing | R2: 10 GB storage free, no egress fees |
| Resend | Newsletter confirmation emails, CMS password resets, replies as hello@akavish.gg from Gmail (since 2026-12-21) | 100 emails/day |
| PandaScore | Esport schedules, results, tournaments (scout step 4, since 2026-11-24), competitions and their past editions (since 2026-11-27) | Free plan: 1,000 requests an hour (we use ~210 since Dota 2: ~170 for matches and brackets, ~40 for the competitions, tier S to C, and the teams' rosters; a history read ~60 pages once per new tier or game), no detailed stats. Paid plans start at 400 €/month per game: not needed. Liquipedia's data API (49 $/month per data type and game) was ruled out |
| Sentry | Error tracking | Free tier's events/month (5,000 errors, 5 million spans: traces sampled at 2% since 2026-12-01, the spans ran out on 11-30) |
| UptimeRobot | Uptime checks (web + CMS) | Free plan |
| healthchecks.io | Dead-man's switches: the nightly backup, and the CMS's monitoring pings every 5 min (since 2026-12-23) | Free plan (20 checks) |
| Our own analytics (Neon) | The site's audience measurement, since 2026-12-25: events in our database, 90 days raw then daily totals | Cents: a few tens of MB on Neon's storage (Launch plan), the CPU already up for the jobs; a few tens of thousands of `/api/e` calls a month inside Vercel's credit |
| GitHub API | The monitoring's deploy check, every 10 min with a read-only token (since 2026-12-23) | Free (5,000 requests an hour; ~600 a day used) |
| GitHub | Code, CI, backup workflow | Free. Private since 2026-12-01 (it was public: prospecting emails quoted it): Actions count then, 2,000 free minutes a month; November used ~1,800 (218 CI pushes of ~5-7 min, Dependabot, the nightly backup), ~1,450 once docs-only pushes skip CI. Watch Settings → Billing → Actions if pushes pile up |
| Discord | Scout bot, channels, new articles on the public channel (webhook) | Free |
| Voyage AI | Embeddings of the articles for the semantic search (since 2026-12-22, voyage-4) | 200 million free tokens, then 0.06 $ per million: the ~800 articles in two languages are ~3 million tokens, each new article a few thousand. Logged in Scout usage (purpose `embeddings`), outside the scout's budget. Each search on `/search` (and each MCP search) embeds the query too: ~10 tokens, not logged, a million searches = 10 million tokens. Without a payment method Voyage allows 3 requests and 10,000 tokens a minute (the indexing stays under it) |
| Meta Graph API | New articles on the Facebook Page and Instagram (since 2026-12-08) | Free; Instagram: 100 API posts a day per account |
| TikTok Content Posting API | New articles on TikTok when picked on the Discord card (since 2026-12-08) | Free; about 15 posts a day per account |

## Coming when we turn them on

| What | For | Estimated cost |
| --- | --- | --- |
| X API | Scout step 3 (leakers), "Sign in with X", new articles on X (ready, off) | Pay per use, ~0.005 $ per post read: ~20-90 $/month for about 30 accounts. Posting: ~0.20 $ a post with a link, capped at 20 $/month in code (*Social settings*), big news only |
| Meilisearch Cloud | Faster, typo-tolerant search (+ French index) | Usage based, probably ~30 $/month and up (exact price in their console) |
| Resend paid | Sending the newsletter past ~100 emails/day | ~20 $/month |
| Staging | A copy of the site to test on | ~5-10 $/month (Railway service + Neon branch) |
| Mobile app stores | Publishing the app | Apple 99 $/year, Google Play 25 $ once |
| Legal review | Legal pages checked by a lawyer | One-off |

With the X API and the newsletter: plan on ~120-170 $/month.

## Log

- 2026-12-17: game lists V3 (profiles, follows, Mon année). No new service and no AI. The profile and year pages are rendered per visit (per viewer, never cached) and kept out of search engines, links to them `nofollow`, so crawlers have no reason to walk them; the year picture is drawn by the CMS on Railway (sharp, cached in memory and an hour in browsers).
- 2026-12-16: game lists. Searching any game and creating its page use IGDB (free, the same Twitch app). A page a reader adds gets its description by Haiku like any game (~0.001 $), at most 20 new pages a day per reader, under the translations' cap.
- 2026-11-26: game images for the scout's covers: IGDB (free, a Twitch app) and Steam (free); Haiku describes up to 12 images per game per week and picks the cover, about 0.02 $ per game a week and a fraction of a cent per draft, inside the scout's budget. Images stored on R2 (a few MB a week).
- 2026-11-24: esport data from PandaScore's free plan (Liquipedia's API would have been ~500 $/month for results + transfers on 5 games).
- 2026-11-23: real bills in: Railway ~6 $ (not 10-15), Neon ~0 so far (not ~20), Anthropic ~10-20 $, domain 50.80 $/year, and Clerk Pro 30 $/month since 2026-11-10 (was listed as free; needed for OAuth in production).
- 2026-12-07: YouTube Data API for the trailers of showcase recaps: free (10,000 units a day, the scout stops at 8,000; a recap uses a few hundred to ~2,000 the first times, while it finds the studios' channels).
- 2026-12-07: Claude prompt caching on (instructions and tool cached; drafts, triage, translations, descriptions 5 min, live mode 1 h). Expected 2 to 4 $ a month saved at today's volume; the cost logged per call now counts cache reads and writes at their own price.
- 2026-12-15: usage ~1.25 $ a day on average since the 12-10 changes (11/12 1.43, 12/12 1.02, 13/12 0.78, 14/12 1.75 $), on target. ~38 $ for a full month (20 $ plan + ~18 $). Over 24 h the player pages were 56 % of the ISR write units (136K of 241K, 23K different pages, robots reading each about once): not cached any more, built on each visit (a few cents of function time instead). Expected ~10 $ a month less.
- 2026-12-10: usage ~1.60 to 1.80 $ a day since the 12-07 fix (ISR writes 0.64 to 1 $ of it, 180K to 300K write units a day; Dec 5-6 were 3.35 to 3.92 $). Expected ~50 to 60 $ a month all in (20 $ plan, its 20 $ credit, 30 to 40 $ over). Measured in prod: the esport pings drive a third to a half of the writes (the two days the esport sync was down, 12-07 evening to 12-09 morning, were the lowest), every publication about a quarter (it rewrote every list and the 2.4 MB sitemap). Cut the same day, nothing visible to readers: a live match's score no longer pings its teams' and players' pages (start and end still do), the sitemap holds an hour off the `articles` tag. Expected: 10 to 15 $ a month less. Observability → ISR (project, not Usage) over the last 24 h, in units written: player pages 155K, team pages 55K (~90 %, robots crawling ~30,000 of them a day), articles 19K, competitions 2.9K, sitemap 2.2K, the rest negligible. So team and player pages now hold two days instead of one (`CACHE.roster`; every change is pinged, the timer only catches a lost ping): about 8 $ a month less again (3 days would add ~2 $, 7 days ~5 $, with a page wrong longer after a lost ping).
- 2026-12-07: ISR writes traced to the player and team pages (~95 % of them: robots, and every article save made them all stale). Those pages now hold a day and are refreshed only when what they show changes (PROGRESS, "esport pages a day, pinged"). Expected: ISR writes from ~2 $ to a few tens of cents a day.
- 2026-12-05: Vercel budget alert at 75 % of the 10 $ over-credit budget (7.51 $ of on-demand usage twelve days into the cycle, most of it before the 11-30 cuts); budget raised to 30 $ by Alex, still alerts only.
- 2026-11-30: Vercel usage at 16.46 $ of the 20 $ credit a week into the cycle (Observability events 5.24 $, ISR writes 1.14M 4.58 $, build CPU 2.28 $, functions ~4 $), rising since the esport pages of 11-27 (thousands of pages crawled day and night, 150 KB to 1.9 MB each, regenerated every 5 min). Cut: no link prefetch, entity pages cached 15 min to 1 h, the Teams / Players / Competitions lists light (first 60 per level, tier C and older competitions on demand: 0.3 to 0.6 MB instead of 1 to 2 MB), one cache refresh per esport retag instead of one per article. Observability Plus (1.20 $ per million events) turned off; player pages out of the sitemap; AI training crawlers refused in robots.txt.
- 2026-11-23: Vercel Hobby → Pro (20 $/month). First day: 0.38 $ of usage, 0.31 $ of it build minutes, so pushes that don't touch the site no longer build it (`DEPLOYMENT.md` §3).
- 2026-11-19: site cache refresh made targeted, timers 5 min / 1 h (Vercel ISR writes were at 137K of 200K, CPU at 2h23 of 4h): stays on Hobby.
- 2026-11-19: Neon Free → Launch (5 GB transfer cap reached on day 9 after launch).
- 2026-11-18: Vercel image optimisation turned off (75 % of the 5,000 free transformations used in a week); images now come straight from R2.
