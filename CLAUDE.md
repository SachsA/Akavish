# Working agreement for Claude on Akavish

Read this first. These are standing instructions for **every** change made to this
repo — follow them without being asked.

> **Mirrored file:** [`AGENTS.md`](./AGENTS.md) holds the same agreement for Codex.
> If you change one, change the other — they must not drift.

## 1. After ANY change, update & verify ALL docs/config (not just `.md`)

Sweep this whole set every time and fix anything stale — commands, paths, ports,
URLs, script names, env vars, versions:

- **Markdown:** `README.md` (root: the public showcase, short, with its
  diagram and figures), `docs/development.md` (setup, search, MCP, monitoring,
  analytics, CI, and the full diagram), `CONTRIBUTING.md`, `apps/cms/README.md`,
  `DEPLOYMENT.md`, the two private files below (`PROGRESS.md`, `COSTS.md`),
  `apps/cms/CLAUDE.md`, and any other `.md`.
- **Private files, never committed:** `PROGRESS.md` (status, backlog, gotchas)
  and `COSTS.md` (bills) sit at the repo root of the owner's Mac, gitignored
  since 2026-12-26: the repo is public. Update them there on every change like
  the rest; when they're missing (a fresh clone), say so rather than recreate
  them. Nothing personal (addresses, bills, private messages quoted) goes in a
  tracked file, a comment, a test or a commit message.
- **Env templates:** `apps/web/.env.example`, `apps/cms/.env.example`,
  `apps/mobile/.env.example` — must list every `process.env.*` / `EXPO_PUBLIC_*`
  the code actually reads, and match the DEPLOYMENT env reference tables.
- **`.gitignore`** (root + each app) — secrets ignored; `.env.example`, migrations,
  and the root `pnpm-lock.yaml` tracked.
- **`package.json` scripts** (root + apps) — if a script is added/renamed/removed,
  update every doc that references it, and vice-versa.
- **CI / infra:** `.github/workflows/ci.yml`, `docker-compose.yml`, `turbo.json`,
  `pnpm-workspace.yaml`, `next.config.ts`, `tsconfig*` — keep commands/settings/comments accurate.
- **Scripts:** `scripts/*.sh`, `apps/cms/scripts/*.mjs` — headers + usage strings.
- **Code comments** describing behaviour (e.g. `payload.config.ts` push note,
  the `vitest.setup.ts` localhost guard) — keep them true.
- **Legal pages:** adding any third-party service that can see visitor data means
  adding it to `apps/web/src/lib/legal.ts` (`PROCESSORS`) **in the same commit** —
  both the EN and FR privacy pages render that list, so they stay in sync
  automatically. Bump `LEGAL_LAST_UPDATED` when the substance changes. Changing
  Sentry's `dataCollection`, enabling Session Replay, or adding cookies that
  aren't strictly necessary all invalidate what `/privacy` currently promises.

- **Mobile catch-up list:** the app is parked. Every reader-facing feature
  added to the website gets a row in `PROGRESS.md` §7 "Catch up with the
  website", so the app can catch up in one go when it's picked up again.

Cross-check that any command/port/URL/script/version stated in one place matches
reality everywhere (a grep sweep beats eyeballing). Keep `PROGRESS.md` (done +
backlog) and the READMEs in sync with the real code state. **Doc upkeep is part of
"done."**

## 2. Tell the user which kind of push it is

- **🟠 Migration push** — only when a **DB-shape change** is made, i.e. editing a
  collection in `apps/cms/src/collections/` (add/remove field, change type, add a
  collection/relationship/index). On an auth collection, `verify`,
  `loginWithUsername`, `useAPIKey` and `useSessions` also change the shape.
  Touching a collection file is **not** by itself a migration: runtime-only
  config (access control, hooks, admin options, `auth.forgotPassword` email
  templates) adds no columns. When unsure, run `pnpm migrate:create check` — an
  empty up/down proves there's nothing to migrate; delete it and push 🟢.
  Then, before committing:
  ```bash
  cd apps/cms && pnpm migrate:create <name> && pnpm migrate
  ```
  Railway's pre-deploy runs `pnpm migrate` on prod. `pnpm migrate` is
  non-destructive (incremental); only `migrate:fresh` / `reset:db` wipe.
- **🟢 Normal push** — everything else (frontend `apps/web`, config, docs, bug
  fixes). Publishing articles is data via `/admin`, no code.

## 3. Always give the exact commit message(s)

End every change with a ready-to-paste command, e.g.:

```bash
git add -A && git commit -m "<type>: <summary>" && git push
```

If a dependency changed, remind the user to run `pnpm install` and commit the
updated **root** `pnpm-lock.yaml` (CI uses `--frozen-lockfile` and will fail otherwise).

---

## Project context (quick reference)

- **Monorepo** (Turborepo + pnpm): `apps/web` (Next.js, Vercel, :3000),
  `apps/cms` (Payload, Railway, :3001), `apps/mobile` (Expo), `packages/*`.
- **DB:** PostgreSQL. Local dev → **Postgres in Docker** (`docker compose up -d`,
  default `DATABASE_URL` in `apps/cms/.env.example`); live → **Neon** (URL only in
  Railway's variables). There is no hosted dev database and no Railway dev
  environment any more — both were removed in Nov 2026. `pnpm seed` fills a
  local DB with an admin + sample articles (refuses any non-localhost DB).
- **Schema:** versioned **migrations** (`push: false`), not push mode. See
  `DEPLOYMENT.md` §5.
- **Auth:** Clerk (readers, web; `@clerk/nextjs` 7, Core 3, since 2026-12-25: the sign-out redirect is on `ClerkProvider`, not `UserButton`; French strings Clerk lacks in `lib/clerk-fr.ts`) · Payload auth (CMS editors).
- **Roles:** CMS users are admin / editor / writer (`apps/cms/src/access/roles.ts`:
  writers draft under their own author profile and can't publish). Readers
  (Clerk) get a `readers` row in the CMS with a role that is their badge
  (Owner: one account only, Admin, Moderator, Author, Reader), their saved
  articles (`bookmarks`) and followed games (`game-follows`), via
  `apps/cms/src/lib/readers.ts`, and their game list (`game-entries`,
  `game-runs`: `apps/cms/src/lib/game-list.ts`, any game from IGDB through
  `game-create.ts`; web *Mon backlog* `/account/game-list`, *Add to my
  backlog* on game pages, `/api/my-games*`, `lib/my-games.ts`; V2: players'
  ratings and reviews on game pages `lib/game-reviews.ts`, `/api/game-reviews*`,
  backlog alerts `lib/game-alerts.ts`, DLC `games.parentGame`; V3: public
  profiles `/u/<handle>`, follows and friends (`reader-follows`), *Mon année*
  and its picture, reader search: `lib/reader-social.ts`,
  `src/social/year-card.tsx`, web `components/readers/`, `/api/reader-follows`,
  `/api/readers/*`). The web reaches it server to server with
  `READER_API_SECRET` after checking the Clerk session
  (`apps/web/src/lib/readers.ts`, `/api/bookmarks`, `/api/follows`,
  `/account`); Clerk's
  webhook (`/api/clerk/webhook`) syncs profiles and deletes on account deletion.
- **Comments:** `apps/cms/src/lib/comments.ts` (rules, moderation, reports to
  the Discord moderation channel `MODERATION_DISCORD_WEBHOOK_URL`) behind
  `/api/comments*` on the web (`components/Comments.tsx`). Kill switch:
  `/admin` → Community settings. Every write needs a verified email.
  Replies and likes notify the comment's author, grouped per comment
  (`lib/comment-notify.ts`, bell and push, switches in Preferences). A
  reader's own comments: `/account/comments` (20 at a time, `listMyComments`).
- **Languages (EN + FR):** pages live under
  `apps/web/src/app/[locale]`; English at the bare path, French under `/fr`
  (same slugs). Every interface string goes in `lib/i18n/messages/en.ts` and
  `fr.ts` (same keys, tested), never inline. Internal links: `import Link from
  '@/components/LocaleLink'` (never `next/link`), except `?page=` links, which
  are plain `<a>` built with `localHref` (`Pagination.tsx`, see PROGRESS
  gotchas). Dates: `<DateText>` or
  `lib/i18n/dates.ts` (🇬🇧 / 🇺🇸 / 🇫🇷). Server pages call
  `setRequestLocale((await params).locale)` then `getMessages()`; metadata uses
  `alternates(locale, path)` for canonical + hreflang. Client components use
  `useI18n()`. The proxy handles `/en` redirects and the first-visit language.
  Article text is translated in the CMS (`apps/cms/src/lib/translate.ts`, job
  `translateArticle` on publish / English change, `fr` group on Articles);
  the web swaps it in with `localizeArticle` (`lib/i18n/content.ts`) and shows
  English with a notice until it exists. Live showcase pages stay English
  until the live ends, then get translated once. RSS: `/feed.xml` and
  `/fr/feed.xml` (`lib/feed.ts`).
- **Game pages' details** (2026-12-10): description (ours, Haiku from IGDB and
  Steam), time to beat (IGDB) and achievements (Steam, Akavish rarity tiers)
  filled and refreshed by the `gameDetails` task (CMS `lib/game-details.ts`).
  Never HowLongToBeat, never PSN or Xbox lists (no official API).
- **Hook line** (2026-12-10): cards show `article.hook` (CMS `lib/hook.ts`,
  `hook` / `fr.hook`), else the excerpt. Never clickbait: one rule text,
  `HOOK_RULE`, for the scout and the `hookArticle` job; keep it honest.
- **Page cache (ISR):** pages are cached (`revalidate = 300` for home and
  sections, `3600` for the rest, dropped at once by `/api/revalidate`). Never read `cookies()`, `headers()`, `searchParams`
  or a server Clerk helper in a page or the layout: it makes it per-request
  for everyone. Auth UI is client-side (`HeaderAuth`); list pages take `?page`
  as a path param (the proxy rewrites it, `list.tsx` + `page/[n]`); dynamic
  slugs export `generateStaticParams() { return [] }`.
- **Search:** since 2026-12-22 `/api/search` asks the CMS's search first
  (`/api/reader-api/search/articles`, `apps/cms/src/search/semantic-search.ts`):
  by meaning on `/search` and for the MCP (`search_articles`, and
  `semantic_search` with passages), "Read next" closest in meaning first, by
  keywords for the header's
  suggestions (`suggest=1`) and when nothing is close in meaning (`MIN_SCORE`).
  If it fails, the older path: the CMS (Postgres `ILIKE`) by default and
  switches to Meilisearch when `MEILISEARCH_HOST` is set (indexing hooks in the
  CMS). Meilisearch failures fall back to the CMS. Currently running on the
  fallback — Meilisearch Cloud has no free tier. The CMS path matches title,
  excerpt, game name and tag names (and the French versions); the header
  suggests games + articles as you type, `/search` shows the matching games
  first, then the articles, filters by section and game and highlights
  matches (`lib/search-query.ts`). Games are matched by name and initials in
  memory ("GTA" → Grand Theft Auto VI, `lib/game-match.ts`), and the articles
  about the best matches count as results.
- **MCP server** (2026-12-21, in main): `POST /api/mcp`
  (`apps/web/src/app/api/mcp/route.ts`), public, read-only, stateless
  Streamable HTTP with JSON answers (no sessions, no SSE, no Redis), 60
  requests a minute per IP. SDK v2 (`@modelcontextprotocol/server`, tests
  with `@modelcontextprotocol/client`): the 2026-07-28 era through
  `createMcpHandler`, the 2025 era (`initialize`) through our own stateless
  transport (`isLegacyRequest` decides); `route.test.ts` checks both. Tools in `apps/web/src/lib/mcp/` (articles,
  games, events; `server.ts` registers them): they read the CMS
  through `lib/payload.ts` like the public pages, never with a secret.
  Article search shares `lib/article-search.ts` with `/api/search`.
  No esport match tool, and never add one that returns PandaScore data
  (its free plan forbids passing it to third parties): PROGRESS → Known
  notes. The footer credits PandaScore on every page (its terms, art. 6.4):
  keep that line. Release
  dates are credited "Akavish (official announcements) + IGDB.com"
  (`RELEASE_SOURCE`), output text without em dashes. A new tool: its file, `server.ts`, the list in
  `route.test.ts`, the MCP section of `docs/development.md` and the public page
  (`app/[locale]/mcp/page.tsx`, `TOOLS`). Listed in the official MCP
  Registry as `gg.akavish/akavish` (`apps/web/server.json`): `docs/development.md`
  → MCP server → Registry.
- **Private MCP server** (2026-12-23): `https://cms.akavish.gg/mcp` on the
  CMS (`apps/cms/src/mcp/`), the owner's newsroom tools: scout stories, a
  draft from a story or from text, drafts, a translation again. OAuth with
  Clerk (`@clerk/mcp-tools/fetch`, audience-bound tokens), then only
  `MCP_OWNER_CLERK_ID`; off (404) without its env vars. Never add a tool that
  publishes, deletes or edits a published article; every write calls
  `audit` (Discord, `#monitoring`); outside text goes under `untrusted`.
  `docs/development.md` → Private MCP server.
- **Monitoring** (2026-12-23): the CMS task `monitoring` every 5 min
  (`apps/cms/src/monitoring/`): checks for what stops without an error (scout
  silent, sources, index, French, queues, social posts, silent scheduled
  tasks, spend, a skipped deploy), alerts in `#monitoring`
  (`notifyOps`, `SCOUT_DISCORD_MONITORING_CHANNEL_ID`) said once, every 6 h,
  and when fixed; Monday health summary; a healthchecks.io ping each run. A
  new scheduled task gets its last good run recorded on its own
  (`withLastRun`): give it a limit in `TASK_SILENT_MS`. Ops messages (jobs,
  audits) go through `notifyOps`, not the scout's `notify`.
- **Analytics** (2026-12-25): our own, no cookie, in Neon. Web tracker
  `lib/analytics-client.ts` (+ `components/Analytics.tsx`, `data-akv-article`
  / `data-akv-minutes` / `data-akv-end` on the article page) → `/api/e` → CMS
  `src/analytics/` (`ingest.ts` cleans every field, `rollup.ts` nightly,
  `stats.ts` for the admin page `/admin/analytics`, the MCP's `site_stats` and
  the Monday summary). Never tie the visitor id to an account or store an IP
  (CNIL exemption); staff left out; raw 90 days, totals 25 months. Nothing is
  sent before the reader's first gesture (`onHuman`, Vercel's script waits for
  it too: robots in a real browser), never on `scroll` alone. A new
  event: its type in `EVENT_TYPES` and `cleanEvent`, a column if needed, and
  `/privacy` (FR and EN) if it's a new kind of data.
- **Semantic search** (being built since 2026-12-22, PROGRESS → Semantic
  search): `article_chunks` (pgvector + full text, our own table, written in
  SQL) filled every minute by the `semanticIndex` job
  (`apps/cms/src/search/semantic-index.ts`, Voyage `voyage-4`, EN and FR
  passages). Local and CI Postgres must be `pgvector/pgvector:pg17`. The
  queries the searches are judged on: `src/search/eval-queries.ts`.
  Ranking with a filter: `ORDER BY score DESC`, never `<=>` alone, which goes
  through the HNSW index before the filter and can find nothing.
- **SEO:** `/sitemap.xml` (every page, both languages) and `/news-sitemap.xml`
  (Google News: articles of the last 48 hours, `lib/news-sitemap.ts`), both in
  `robots.txt`; `NewsArticle` JSON-LD on articles, large image previews.
  The sitemap (2.4 MB) holds an hour and its reads are never pinged
  (`TAGS.sitemap`, 2026-12-10): never put it back on the `articles` tag.
  Search Console / Publisher Center setup: `DEPLOYMENT.md` §6.8.
- **Games library:** `/games` filters every game by console, year, month,
  studio / publisher, genre, out / upcoming, letter (in the browser,
  `lib/game-library.ts`, filters in the URL). A game has *releases* (consoles
  + date + precision day / month / quarter / year / TBA, one row per group of
  consoles released together); `platforms` and `releaseDate` are computed
  from them, never edit those. Consoles are *Platforms* documents (since
  2026-11-18: slug, name, short label, family, position, aliases, release,
  tag), each with its page `/platform/<slug>`; a release links to them. The
  web gets the list from the CMS (`fetchAllPlatforms`) and passes it to
  `lib/platforms.ts` / `lib/game-library.ts` helpers. Studios and publishers
  are *Companies* with their page `/company/<slug>`. The scout fills all
  this from official news on *Publier* (`scout/game-facts.ts`), and creates
  a console the news names for the first time (a PS6 reveal: `consoles` in
  the draft and live tools, or a game announced on it); rumours never touch
  a game page.
  Readers reach console and company pages from game pages, the `/games`
  consoles row, the search (`searchEntities`, `lib/entity-match.ts`) and
  article tag chips that stand for one (`fetchTagPages`).
- **CI:** `.github/workflows/ci.yml` — lint web/CMS/mobile, type-check
  web/CMS/mobile/shared packages, unit tests (`pnpm test`: vitest in web,
  mobile, CMS and api-client), then build web + CMS (mobile isn't built — that needs EAS) and,
  on a throwaway Postgres: migrations from scratch, `pnpm seed`, CMS integration
  tests (`test:int`) and Playwright on the admin and the public site. Dependabot
  (`.github/dependabot.yml`) opens grouped update PRs weekly; React/RN/Expo are
  ignored on purpose (they move with Expo SDK upgrades). `.github/workflows/backup.yml` dumps the prod DB nightly
  to a private R2 bucket and pings healthchecks.io, which emails if a night is
  missed; a Cloudflare Worker (`infra/backup-trigger/`) triggers it on time
  because GitHub's cron runs hours late (`DEPLOYMENT.md` §9). Uses `pnpm install
  --frozen-lockfile` on Node 22.
  A failed Dependabot *update* run on `main` (a transitive package it can't
  fix) also counts as a check: Railway then skips the CMS deploy even with a
  green CI. Pin the package in `overrides`, don't leave the alert open.
- **Live:** web = `akavish.gg` (canonical apex; `www` 308s to it), CMS =
  `cms.akavish.gg`. DNS on Cloudflare; the platform URLs
  (`akavish-web-puce.vercel.app`, `akavish-production.up.railway.app`) still work
  but nothing should link to them. Mail via Cloudflare Email Routing
  (`hello@` / `tips@` / `privacy@`, receive-only).
- **Shared data mapping:** the Payload → `Article` mapper lives in
  `@akavish/api-client/payload` and is used by both web (`lib/payload.ts`) and
  mobile. Article categories and reading time are shared too:
  `packages/api-client/src/{categories,reading-time}.ts` (the web's `lib/`
  files re-export them); categories must match the CMS `category` options.
- **Mobile:** a reading app (tabs, article screen, sections), described in
  `apps/mobile/README.md`. Expo Router routes in `apps/mobile/app/`, the rest in
  `apps/mobile/src/` (relative imports). Same dark palette as the web
  (`src/theme.ts`). Pure helpers in `src/lib` have vitest tests.
- **Docker (fallback only):** `apps/web/Dockerfile`, `apps/cms/Dockerfile`, built
  from the repo root; `NEXT_OUTPUT=standalone` is set only there (Vercel/Railway
  unchanged). `DEPLOYMENT.md` §10.
- **Secrets:** rotation runbook and rotation log in `DEPLOYMENT.md` §8.
- **Costs:** `COSTS.md` (private, §1) lists what the site costs each month (paid, free with
  limits, coming). Update it whenever a paid service or a plan changes, or a
  real bill replaces an estimate.
- **Status / roadmap:** single source of truth is **`PROGRESS.md`** (private, §1). Deployment
  runbook is **`DEPLOYMENT.md`**.
- **Media:** uploads go to Cloudflare R2 via `@payloadcms/storage-s3` (the CMS
  host's disk is ephemeral), served from `media.akavish.gg`. Set `R2_*` on the
  CMS; unset `R2_BUCKET` falls back to local disk. `alwaysInsertFields: true`
  keeps the media schema identical with or without R2: a migration generated
  without it once broke prod's media API. See `DEPLOYMENT.md` §4b and §5.
- **Email:** two separate things — the CMS **sends** via Resend
  (`@payloadcms/email-resend`, `RESEND_API_KEY` unset → console fallback,
  `DEPLOYMENT.md` §4c); Cloudflare Email Routing only **receives**
  (`DEPLOYMENT.md` §6.6).
- **AI scout:** `apps/cms/src/scout/`, the `scoutTick` job (every 5 min, queue
  `scout`, off unless `SCOUT_ENABLED=true`). Step 1 = observation: RSS → Haiku
  grouping + score → Discord digests at 8 am / 8 pm, budget caps. Step 2 =
  Sonnet **draft** articles (`aiAssisted`) validated on Discord by a bot
  (Publish / Edit → V2 / Reject, endpoint `/api/scout/discord`, `scoutDraft`
  job), automatic drafts off unless *Scout settings → draftsEnabled*. Never
  publish without the owner's click, nor without a cover: official source's
  `og:image`, else a still of an official video it links (not one a recent
  article about the game wears), else a fresh image of the game: never one of
  the covers of its last 10 articles, the one whose Haiku description fits the
  story (`game-images.ts`: the game's official images found online, IGDB with
  `IGDB_CLIENT_ID` / `IGDB_CLIENT_SECRET` then Steam, join its *Other images*
  once a week, 12 at a time, described by Haiku from the picture), else a
  press source's `og:image` credited to the outlet (Alex's call, 2026-11-26),
  else the game's image used least lately (`media.ts`). *Autre image* on the
  Discord card runs the same order without the current cover; editors run the
  look online for one game now with `POST /api/scout/game-images`;
  esport photos (players included) from the organisers' own galleries, with a
  detailed **Credit** on the media: "Subject, Event · Photographer /
  Organiser" (shown "… · Photo: …" under the cover, `lib/photo-credit.ts`),
  photographer left out when unknown (Alex's call, 2026-12-01; PROGRESS
  "Known notes"), never Liquipedia's; esport cards say which photo to find (`photo_hint`);
  official YouTube videos go in a *Watch* section. Tags and game: the
  model picks existing ones and may create what's missing (at most 2 tags, a
  game only with its official title; cleaned up if the draft is rejected).
  Automatic drafts skip news already covered (`dedupe.ts`). Every field a draft fills: `DEPLOYMENT.md` §11. Event mode
  (`live.ts`): `/live` on Discord, one live article updated every 5 min,
  auto-published only after the editor's first click, recap drafted on stop;
  `test:True` = a rehearsal (drafts only, no game changes, deleted with a button);
  live and recap check the monthly budget only. Discord channels:
  `botIn(bot, 'live' | 'budget' | 'report')` (`SCOUT_DISCORD_*_CHANNEL_ID`,
  fallback the scout channel), table in `DEPLOYMENT.md` §11. Weekly report (`report.ts`): Discord on
  Saturdays, `GET /api/scout/report` for editors. Design and steps in
  `PROGRESS.md`, setup in `DEPLOYMENT.md` §11. Fetch as an identified
  bot only (no browser User-Agent), no Reddit, X through its paid API only.
- **Images:** `next/image` with `images.unoptimized` (no Vercel quota):
  pass the Payload size that fits (`coverImageCard` for cards, `coverImage`
  = hero for an article's top, `mediaUrl(m, 'square')` for avatars), never the
  original. PROGRESS gotchas.
- **YouTube videos** (2026-12-11): every YouTube link in an article plays on
  the site (`lib/youtube.ts`, `YouTubePlayer`, `VideoLink`, `LexicalContent`):
  a "Watch" list becomes players, a recap card plays its trailer, any other
  link opens the player over the page. Nothing from Google before the click:
  thumbnails come from our own `/api/yt-thumb/<id>` (images are unoptimized,
  so never point an `<img>` at `i.ytimg.com`), the player is
  `youtube-nocookie.com`, loaded on click. `/privacy` and `PROCESSORS` say so;
  never embed a YouTube iframe directly.
- **Esport data** comes from PandaScore (`apps/cms/src/esport/`, free plan,
  `PANDASCORE_TOKEN`), never from Liquipedia pages (its terms forbid
  automated reads). `pandascore.ts` maps the API (pure, unit-tested),
  `sync.ts` saves `esport-matches` / `esport-tournaments` every 10 min. The
  site's `/esport/results`, `/esport/calendar`, `/esport/transfers` live in
  `app/[locale]/[category]/` (404 for any other section, `generateStaticParams`
  lists only esport so they stay cached); filters in `lib/esport.ts`.
  `/esport/<game>` and `/esport/transfers/<game>` (`[game]` segments,
  `dynamicParams = false`) filter by game through `ESPORT_GAME_SLUGS`; a new
  `/esport/<game>` list path also goes in the proxy's `LIST_PATH` (`?page=`).
- **Anti-spoil** (`lib/spoilers.ts`): hiding scores is CSS on
  `<html data-spoilers>` (set before paint by `RESTORE_SPOILERS` in the
  layout), never a server decision, so pages stay cached. A card that can
  give a result away gets `spoilerClasses(article.spoiler)` + `<SpoilerVeil>`;
  a score gets `.akv-score` / `.akv-mask` inside an `.akv-match` row (`.akv-live`
  while played, `.akv-won` / `.akv-lost` / `.akv-verdict` for who won); a
  bracket or standings go inside `<SpoilerZone>`. What is hidden is the
  reader's choice (2026-11-27, `SpoilerPrefs`, `components/SpoilerSettings.tsx`):
  `data-sp-off` / `data-sp-hide` on `<html>` for the parts, and
  `.akv-free` (`components/SpoilerScope.tsx`) for the games and followed-teams
  scope, read from each element's `spoilerData()` attributes. A new
  spoiler-prone element: the right class plus `spoilerData({ game, teams, match })`.
  Push notifications follow the same choices: the site copies them to the
  CMS (`notify.spoilerPrefs` via `/api/notify-settings`), `hidesResult` in
  `apps/cms/src/lib/esport-follows.ts` decides.
- **Tournament stage pages** (`/esport/tournaments/<PandaScore stage slug>`,
  a bracket each): data from `esport-tournaments.structure` (CMS sync,
  `refreshStructures`), layout in `lib/esport-tournaments.ts` (pure, tested on
  an invented 16-team bracket in `lib/fixtures/`), a link up to their competition. No
  Tournaments tab or list since 2026-11-27: it merged into Competitions
  (`/esport/tournaments[/<game>]` 308 there, `next.config.ts`).
- **Competitions** (2026-11-27, `/esport/competitions`, `[key]` = a game or
  a competition slug like `cs2-pgl-major`): CMS `esport-leagues` /
  `esport-series` / `esport-teams`, filled hourly by
  `apps/cms/src/esport/competitions-sync.ts` (pure helpers in
  `competitions.ts`: editions, winners, the names an article uses), laid out
  by `lib/esport-competitions.ts`. An article's `esportLeagues` is ticked
  automatically (title and tags, else excerpt) and editable. Winners go
  through `ChampionReveal` (anti-spoil).
- **Team pages** (2026-11-27, `/esport/teams/<slug>`, `cs2-vitality`): CMS
  `esport-teams` (every team of an S to C edition, current roster) and
  `esport-lineups` (each team's players per edition, PandaScore's
  `expected_roster`), pure helpers in `apps/cms/src/esport/teams.ts`; laid
  out by `lib/esport-teams.ts` (roster history), results in
  `components/esport/TeamMatches.tsx`. An article's `esportTeams` is ticked
  like its competitions (team names as written, capitals too). Esport
  article texts link their teams and competitions where first named
  (`lib/autolink.ts`, `LexicalContent`'s `links`); team names on Results,
  Calendar and palmarès link to their page (`fetchTeamPages`).
- **Player pages** (2026-11-27, `/esport/players/<slug>`, `zywoo`): CMS
  `esport-players` (everyone in a lineup or a current roster; a lineup's
  `members`), laid out by `lib/esport-players.ts` (career team by team,
  titles, `teamNow`). No photo. An article's `esportPlayers` is ticked
  automatically too (a plain lower-case nickname only with one of its teams
  named: `detectPlayers`); names on team pages link to players
  (`fetchPlayerPages`). The hourly `esportCompetitions` job skips itself
  while another run of it is on (payload.config.ts). Not cached since
  2026-12-15 (built on each visit, `connection()`, `CACHE.none`): robots read
  each one about once, storing them was 56 % of the ISR writes. No
  `revalidate` and no generateStaticParams on that route, or a player's page
  fails (DYNAMIC_SERVER_USAGE).
- **Trailers** (2026-12-07): showcase recaps and the live page link each
  game's official trailer, found on YouTube only on the show's, the platform
  holders' and the game's companies' channels (CMS `src/scout/youtube.ts`,
  `trailers.ts`, `YOUTUBE_API_KEY`; a Company's and an Event's
  `youtubeChannelId`). Never take a video from any other channel. Each
  trailer sits at the end of its game's line (" ▶ Trailer"), the game in bold
  linking its page (`highlightGames`); a live recap opens with "The biggest
  announcements" shown as cards with the games' images
  (`recap-highlights.ts`, web `lib/recap.ts` + `LexicalContent`), the rest by
  importance. Rewrite a live's recap: `POST /api/scout/live-recap { event }`.
- **Social networks** (2026-12-08): every article is posted once on
  Discord, Facebook, Instagram (and TikTok, X), 2 to 3 minutes after its
  first publication (CMS `src/social/`, job `socialPost`, `social-posts`,
  global `social-settings`). Never live updates, corrections or esport
  results. TikTok as a draft in the account's TikTok inbox, with the others
  and nothing to pick on the Discord card (since 2026-12-21, `TIKTOK_MODE`
  draft; TikTok refused Direct Post for an app posting to its own account),
  posted later by Alex from the app; never a logo or link on the TikTok
  image. Secrets on Railway only.
  An article's `og:image` is the CMS card (`/api/social/og/:id.jpg`), not a
  web `opengraph-image.tsx`. Instagram and TikTok: 5 minutes at least
  between two posts (`INSTAGRAM_GAP_MS`, `TIKTOK_GAP_MS` since 2026-12-23),
  never a burst, manual reposts included.
- **Esport descriptions** (2026-12-02): players, teams, competitions and
  editions get a short EN/FR description written by Haiku from our own facts
  only (CMS `src/esport/descriptions.ts`, job `esportDescriptions` every 5
  min, own cap `ESPORT_DESC_MONTHLY_BUDGET_USD`; web
  `lib/esport-description.ts`, `EsportDescriptionText`). Never a winner
  (anti-spoil); writes skip revalidation. An edition's facts say kind
  `edition` (not `series`), and the prompt bans "rated", "series" /
  "série" and "cagnotte".
- **Esport names everywhere** (2026-11-30): an article's competitions, teams
  and players are found in its whole text (title, tags, excerpt, body:
  `lexicalLines`), added on every save that changes the text (never
  removed: an editor unticks by hand), `POST /api/esport/retag` (editors)
  redoes every published article. The text links every mention
  (`lib/autolink.ts`); team names link on brackets, standings and stage
  pages too; the search suggests teams, players and competitions
  (`searchEsport`). Two teams with the same name: the more recent wins
  (aliases fix a rebrand, e.g. THE ONE ← "1win"). Old slugs with the
  PandaScore id appended 308 to the page (`fetchMovedSlug`).
- **Edition pages** (2026-11-30, `/esport/competitions/<competition>/<edition>`,
  `cs2-iem/cologne-major-2026`): `EditionView` in `competitions/views.tsx`,
  `fetchEsportEdition`. An edition's `path` and `linkNames` come from the
  hourly sync (`editionLinks` in `src/esport/competitions.ts`); a precise
  edition named anywhere links to its page (`EditionLink`, `editionHref`,
  falls back to the competition), in article texts too (`esportSeries` →
  `article.editions`, `linkify`'s `yearless`: "IEM Cologne" never takes
  "IEM Cologne 2024"; "China Kickoff" gives no "VCT China": a region then a
  phase isn't a city). Team, player, competition, edition and stage pages
  carry `EsportCrumbs` + `EntityNav` (the page's own sections, anchors) instead
  of `EsportNav`, which stays on the section pages (News, Transfers, Results,
  Calendar, Competitions list, Teams, Players).
- **Teams and Players tabs** (2026-11-30, `/esport/teams[/<game>]`,
  `/esport/players[/<game>]`; the game URL is handled by the `[slug]` page,
  no team or player slug is a game's name): `teams/index-view.tsx`,
  `players/index-view.tsx`, `fetchEsportTeamDirectory` /
  `fetchEsportPlayerDirectory`, the search and grouping in
  `lib/esport-team-directory.ts` / `lib/esport-player-directory.ts` (sorted
  with `byName`, not `localeCompare`, and country names set on the server:
  the browser must render the same list or hydration breaks).
- **Esport games** (six since 2026-11-30, Dota 2 added): adding one means
  `ESPORT_GAMES` + `PANDASCORE_SLUG` + `GAME_LABEL` (cms `src/esport/pandascore.ts`),
  `GAME_WORD` (`competitions.ts`), `ESPORT_GAME_SLUGS` (cms
  `competitions-sync.ts` and web `lib/esport.ts`), `SPOILER_GAMES`
  (`lib/esport-follows.ts`), web `ESPORT_GAME_LABEL` / `ESPORT_GAME_BADGE`,
  `GAME_SHORT` (`lib/payload.ts`), the `next.config.ts` redirects, the triage
  prompt, the blurbs (en + fr), a migration adding the value to the 7
  `enum_esport_*_game` types, and the CMS game entry (its slug).
- **Vercel cost rules** (2026-11-30, the bill tripled with the esport pages):
  `LocaleLink` doesn't prefetch unless `prefetch` is passed; a page listing
  hundreds of rows carries the first ones and fetches the rest from a
  CDN-cached route (`/api/esport-directory`, `useMinorTier`); time-based
  revalidation no shorter than the data's own refresh (lists 1 h); the
  player, team, competition and edition pages hold a day and the CMS pings
  only the ones a change touches (`TAGS.esportPlayer`…, `CACHE.entity`, CMS
  `src/esport/revalidate.ts`, 2026-12-07): never give an entity page a read
  tagged `articles` or a 5-minute timer; a batch of CMS updates passes
  `context.skipRevalidate` and refreshes the site once (`revalidateWeb`);
  the sitemap lists no player page, and robots.txt refuses the AI training
  crawlers (`AI_TRAINING_BOTS` in `app/robots.ts`).
- **Public repo** (2026-12-26, private from 2026-12-01 until then): anyone reads
  the code, the history and the Actions logs. No secret, no personal data and no
  PandaScore data in a tracked file (test fixtures use invented teams). All
  rights reserved (`LICENSE`). CI skips Markdown-only pushes (`paths-ignore`).
- **Tier C** (2026-11-30): the competitions sync reads tier S to C
  (`BIG_TIERS` in `src/esport/competitions.ts`); the web folds tier C
  (Competitions, Teams and Players tabs) and keeps it out of the sitemap;
  tier D only in Results, Calendar and the week's smaller tournaments.
- **Calendars** (2026-11-27): the events calendar `/conferences/calendar`
  (CMS `events`, `lib/events.ts`, `components/EventsCalendar.tsx`, times in
  the reader's zone) and the release calendar `/games/releases`
  (`lib/release-calendar.ts`, `components/ReleaseCalendar.tsx`, same data as
  `/games`), each a tab next to its section; the esport and events ones are
  called *Programme* / *Schedule* since 2026-12-02 (day strip `dayCounts`,
  month strip `monthStrip`). Games also has *My games*
  (`/games/followed`, 2026-12-02): personal, rendered per visit, `noindex`.
- **Formatting the web**: never run prettier on existing `apps/web` files, it
  isn't formatted with the root config and prettier rewrites hundreds of
  unrelated lines (PROGRESS → Known notes). The CMS follows the root config.
- **Loading** (2026-12-02): `components/NavigationProgress.tsx` (in the
  layout) shows `LoadingBar` from a click on a link to another page until the
  path changes (links don't prefetch since 2026-11-30). Never a
  `loading.tsx` on pages that can 404: tried that day, wrong URLs answered
  200 (CONTRIBUTING).
- **Esport follows and the bell**: CMS `src/lib/esport-follows.ts` (follows,
  notifications made by the sync and by article publishing), web
  `/api/esport-follows`, `/api/notifications`, `/api/notify-settings`, one
  shared follows store in the browser (`lib/esport-follows-store.ts`, never a
  request per button), `EsportFollowButton`, `NotificationBell`. Web push:
  CMS `src/lib/web-push.ts` (VAPID keys, off without them), web `/sw.js`
  (route, not a file: the app has no `public/`), `lib/push-client.ts`,
  `PushToggle`. A list
  of articles (sections, Transfers) uses `components/ArticlesByDate.tsx`:
  the 4 newest, then by date. The
  morning recap draft is `apps/cms/src/esport/recap.ts` (scout run, 8 am Paris),
  with each group / Swiss stage's standings computed from all its matches.
  Scout stories carry an *Esport kind*: `result` is never auto-drafted (the
  recap covers it, even a plain win at a Major; `qualification`, a team
  qualified or eliminated in a big event, any knockout match there included, is), a `transfer` draft gets the `transfers` tag (Mercato),
  the only roster tag (`ROSTER_TAG_WORDS` blocks the model creating another).
- **Jobs cut by a redeploy** (2026-12-09): every scheduled task in
  payload.config.ts uses `hooks: releaseFirst` and is listed in
  `SCHEDULED_TASKS` (`lib/job-watchdog.ts`), or a deploy can stop it for good.
  A job waiting for its time is never released (only processing or failed).
- **Followed games in the bell** (2026-12-08): a new article about a followed
  game (main or *Also covers*) notifies its followers, one line per game while
  unread (CMS `src/lib/game-notify.ts`, kind `game_article`, `notify.games`).
  Empty sections are `noindex` and out of the sitemap until their first
  article.
- **Media sizes are WebP** (`Media.ts`, `MEDIA_SIZE_FORMAT`); the original
  stays as uploaded and the site never shows it. A new size gets
  `withoutEnlargement: true` and `formatOptions: MEDIA_SIZE_FORMAT`, then
  `scripts/media-webp.mjs` makes it for the existing images.
- **Vercel builds only for the site:** `apps/web/vercel.json` →
  `scripts/vercel-ignore.sh` skips any branch but `main` (no preview
  builds), and a push that touches nothing under
  `apps/web`, `packages/` or the root package/lock files. A new path the web
  build depends on goes in that script's `git diff` list.
- **Site refresh:** the CMS pings the web's `POST /api/revalidate` after any
  public change (articles, games, tags, authors, companies, platforms, media
  edits;
  `lib/revalidate-web.ts` `tagsFor`) with the cache tags of what changed,
  `REVALIDATE_SECRET` identical on both apps. Every web CMS fetch goes through
  `cmsFetch` (`apps/web/src/lib/payload.ts`, `cms` tag) and picks a tag from
  `TAGS` (`lib/revalidate.ts`) plus a `CACHE` delay: lists `TAGS.articles`
  (5 min), one document its own tag (1 h), an entity page's articles
  `fetchArticles({ cacheTags })`. A new tag shape goes in both `TAGS`,
  `cleanTags` and `tagsFor`. Never flush everything on a save, except an
  image whose files change (`tagsFor` returns null): its old URLs are
  deleted and may be on any page.
- **Articles from Markdown:** `apps/cms/scripts/publish-articles.mjs` posts
  articles (covers, games, publish now / schedule / draft, optional
  backdated `publishedAt` for archives, `relatedGames`, review `score`, site links
  `[**Name**](/game/slug)`) over REST with a
  dedicated editor login in the gitignored `.cms-import`; scheduling goes
  through `POST /api/articles-schedule` (same job as the admin button).
  AI-drafted pieces always carry `aiAssisted`. Lists of games with dates
  start with the game in bold, then ` · ` and the short English date:
  `**Metro 2039** · Feb 4 (PS5, PC). …` (`February`, `Late 2027` without a
  day); never the date first. The scout's drafts follow the same rule.
- **Newsletter:** double opt-in sign-up, rules in `apps/cms/src/lib/newsletter.ts`
  (endpoints `/api/newsletter/*`, collection `subscribers`, int tests), web form
  `components/NewsletterSignup.tsx` → `app/api/newsletter` (rate-limited) and
  pages `/newsletter/confirm|unsubscribe`. The privacy policy (EN + FR) states
  these rules: change one, change the other. Sending issues isn't built
  (`PROGRESS.md` 🅿️).
- **Logs / limits:** server logs go through `apps/web/src/lib/log.ts` (JSON
  lines; never log IPs or search terms); public API routes use
  `lib/rate-limit.ts` (per-IP limit + CDN cache headers). `DEPLOYMENT.md` §4e.
- **Observability:** Vercel Web Analytics (`<DeferredAnalytics />` in the web layout, mounted after `load` and a first gesture,
  cookieless → no consent banner) + Sentry on both apps. Unset DSN → no-op. Web
  tunnels through `/monitoring` to survive ad blockers (excluded from the Clerk
  matcher and `robots.ts`); the CMS is server-side only. UptimeRobot probes
  `akavish.gg` and the CMS API (Keyword monitor: Payload 404s on `HEAD`).
  `DEPLOYMENT.md` §4d.
- **Adding/removing a Payload plugin or an admin component** (`src/components/admin/`): always run `pnpm generate:importmap` in
  `apps/cms` and commit the result — a stale `importMap.js` makes the admin panel
  render a blank page.
- **Known gotchas** (details in `PROGRESS.md` → gotchas):
  `.npmrc` is gitignored, so CI/Vercel/Railway install without hoisting;
  Node 22 LTS ≥ 22.13 (Expo 58 needs it;
  25 OOMs the CMS); **pnpm 10** pinned via `packageManager` — `overrides` in
  `pnpm-workspace.yaml` are security pins for transitive deps only (same major,
  `^x.y.z`); never add React there (Expo pins its own exact React, 19.3 on
  SDK 58, while Next/Payload are on 19.2). Mobile = **Expo SDK 58**; on iPhone, Expo Go needs the same
  Expo account signed in on phone and computer. Accessibility: small text on the
  dark background is `text-zinc-400` or lighter (never `zinc-500/600`), card
  images get `alt=""`, French pages pass `lang="fr"` to `ContentPage`. Light
  theme: keep writing the dark Tailwind classes (they're CSS variables that
  flip), never raw hex; green-button text is `text-on-accent`. Tailwind 4
  (since 2026-11-23): no `tailwind.config.ts`, the theme is the `@theme inline`
  block in `apps/web/src/app/globals.css`; v4 names (`shadow-xs`,
  `rounded-sm`, `outline-hidden`…) and `space-y-*` puts its margin under each
  child, so a child's own `mt-*` now counts.
