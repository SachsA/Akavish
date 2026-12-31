# Akavish: development guide

How the project is laid out, how to run it, and how its bigger parts work. The
overview is in the [README](../README.md); production setup in
[DEPLOYMENT.md](../DEPLOYMENT.md); the CMS in detail in
[apps/cms/README.md](../apps/cms/README.md).

## Stack

| Layer    | Tech                                                                |
| -------- | ------------------------------------------------------------------- |
| Web      | Next.js 16 (App Router) + TypeScript + Tailwind 4 — runs on **:3000** |
| CMS      | Payload 3 (standalone Next.js app) — runs on **:3001**              |
| Mobile   | React Native + Expo + expo-router                                   |
| Database | PostgreSQL on Neon                                                  |
| Auth     | Clerk (readers, web + mobile) · Payload auth (CMS editors)          |
| Search   | CMS/Postgres by default · Meilisearch when configured               |
| Storage  | Cloudflare R2                                                       |
| Email    | Resend (sending) · Cloudflare Email Routing (receiving)             |
| Monitoring | Vercel Web Analytics (traffic) · Sentry (errors + performance) · UptimeRobot (uptime) |
| Hosting  | Vercel Pro (web) + Railway (CMS) + Expo EAS (mobile, later)         |
| Esport data | PandaScore (free plan): matches, competitions, teams, players  |
| AI scout | Claude API (Haiku triage, Sonnet drafts) + a Discord bot            |
| Socials  | Discord webhook · Meta Graph API (Facebook, Instagram) · TikTok Content Posting API · X (ready, off) |
| Monorepo | Turborepo + pnpm workspaces                                         |

## Structure

```
akavish/
├── apps/
│   ├── web/          # Next.js frontend (:3000) — pages (EN at /, FR at /fr) + API routes that proxy the CMS
│   ├── cms/          # Standalone Payload CMS (:3001) — admin + REST/GraphQL API
│   └── mobile/       # Expo — iOS & Android
├── packages/
│   ├── types/        # Shared TypeScript types
│   ├── api-client/   # Shared API client (web & mobile consume same backend)
│   └── ui/           # Shared React components
├── infra/
│   └── backup-trigger/ # Cloudflare Worker that starts the nightly DB backup on time
├── scripts/          # Repo-level shell scripts (clean)
├── docker-compose.yml # Local Postgres + Meilisearch
├── turbo.json
├── pnpm-workspace.yaml # Workspaces, onlyBuiltDependencies, security overrides (single source — no nested copies)
└── tsconfig.base.json
```

Conventions: **one lockfile** (`pnpm-lock.yaml` at the root — npm/yarn and nested
lockfiles are gitignored), **one Prettier config** (root `.prettierrc`), and every
workspace exposes a `type-check` script so CI covers apps _and_ shared packages.

### How the pieces talk

The **CMS** (Payload, port 3001) owns the content and the database. It exposes a
REST API at `http://localhost:3001/api`. The **web** app (port 3000) is a thin
frontend: its server components fetch published articles from the CMS via
`CMS_URL` and render them, cached (5 min for lists, 1 h for the rest; esport
team pages two days and pinged, player pages not cached at all (built on each
visit, 2026-12-15), competitions, editions and the esport lists 1 h;
links don't prefetch, to keep the Vercel bill down); the CMS
pings the web's `/api/revalidate` after each public change with the cache tags
of what changed, so only those pages rebuild and new articles show at once. The **mobile** app hits the same CMS API. Newsletter
sign-ups go from the web's `/api/newsletter` to the CMS, which stores them and
sends the confirmation email through Resend (`apps/cms/README.md` →
Newsletter). The **AI scout** runs inside the CMS too: it reads games news
feeds, groups and scores stories with Claude, drafts the best ones (with a
cover and the official videos), and asks
for a Publish / Edit / Reject click in a private Discord channel (`apps/cms/README.md` → AI scout).
Every new article is then **posted on the socials** (Discord, Facebook,
Instagram, TikTok when picked on the Discord card), once, a few minutes after
it goes out (`apps/cms/README.md` → Social networks).
**Esport** data comes from PandaScore's free API, read by the CMS: matches every
10 minutes (Results, Calendar, brackets), and every hour the competitions, their
editions, teams, lineups and players for CS2, Valorant, LoL, R6 Siege, Rocket
League and Dota 2, tier S to C (`apps/cms/README.md` → Esport data). The web
has a page per competition, edition, stage, team and player, Teams and Players
tabs, and links every team, player, competition and edition an esport article
names.
Published news also keeps the **games library** current: release dates per
console, studios and publishers (`/games`, `/game/<slug>`, `/company/<slug>`, `/platform/<slug>`). Reader auth
(login/signup) is handled by **Clerk** on the web; CMS editors log into Payload
admin separately, as admin, editor or writer. A reader account saves articles
and follows games (listed on `/account`, with the news of those games), keeps a backlog (*Mon backlog*: playing, up next, to play, wishlist, finished, dropped, rated and reviewed on the game pages, and the playthroughs year by year, any game from IGDB) shown on a public profile (`/u/<handle>`, each part to everyone, friends or only them, with *Mon année*), follows other readers (friends when it's mutual), comments under articles (replies, likes, reports) and
carries a role badge (Owner, Admin, Mod, Author); the CMS keeps those in
`readers`, `bookmarks`, `game-follows`, `game-entries`, `game-runs`, `reader-follows` and `comments` (`apps/cms/README.md` → Reader accounts,
Game lists, Comments; `DEPLOYMENT.md` §6.5b, §6.5c).
AI assistants read the public content through the web's **MCP server**
(`/api/mcp`, read-only, see [MCP server](#mcp-server) below).

In production, with the services around them:

```mermaid
flowchart LR
  reader([Reader]) --> web
  agent([AI assistant · MCP]) -->|/api/mcp, read-only| web
  editor([Editor]) --> cms
  phone([Mobile app · Expo]) -->|REST| cms

  subgraph vercel [Vercel]
    web[Web · Next.js<br/>akavish.gg]
  end
  subgraph railway [Railway]
    cms[CMS · Payload<br/>cms.akavish.gg]
  end

  web -->|REST, server side| cms
  cms -->|revalidate after a change| web
  web -->|reader login| clerk[Clerk]
  cms --> db[(Postgres · Neon)]
  cms -->|uploads| media[(R2 · media, public)]
  cms -->|password resets, newsletter confirmations| resend[Resend]
  cms -->|AI scout: triage, drafts| claude[Claude API]
  cms -->|AI scout: digests, drafts| discord[Discord · private channel]
  discord -->|Publish / Edit / Reject| cms
  cms -->|new articles| socials[Discord · Facebook · Instagram · TikTok]
  web -. errors .-> sentry[Sentry]
  cms -. errors .-> sentry

  gha[GitHub Actions] -->|nightly pg_dump| backups[(R2 · backups, private)]
  gha -->|ping| hc[healthchecks.io]
  db -.-> gha
  uptime[UptimeRobot] -. every 5 min .-> web
  uptime -. every 5 min .-> cms
```

Solid arrows are requests; dotted ones are monitoring and backups. Setup for
each service: [DEPLOYMENT.md](../DEPLOYMENT.md).

## Getting started

### Prerequisites

**Required**

- **Node 22 LTS (≥ 22.13)** — a `.nvmrc` pins 22, so `nvm use` is enough. The
  mobile app (Expo 58) requires ≥ 22.13; web and CMS also run on Node 20.
  Avoid Node 25+: Payload/Next can run out of heap memory on it.
  No nvm? Install Node 22 directly: `brew install node@22` (macOS) then
  `brew link --overwrite --force node@22`.
- **pnpm 10** — the exact version is pinned in `package.json#packageManager`, so
  `corepack enable` (ships with Node) installs the right one automatically.
  Otherwise: `npm i -g pnpm@10`. pnpm 9 is no longer supported — the repo relies
  on `onlyBuiltDependencies` in `pnpm-workspace.yaml`, which pnpm 9 ignores.
- **Docker** — `docker compose up -d` at the repo root starts the local
  **Postgres** (the CMS's dev database) and Meilisearch. The default
  `DATABASE_URL` in `apps/cms/.env.example` already points at it. Production runs
  on Neon, whose credentials never go in a local `.env`.

> `pnpm reset:db` needs no extra tooling — it uses the `pg` driver bundled with
> the CMS (no `psql` required).

**External accounts you'll need (free tiers are fine to start)**

- **Clerk** — for reader login/signup. Create an app at
  [clerk.com](https://clerk.com), grab the publishable + secret keys.
- **Meilisearch** — search. Integrated; run it locally with Docker (free,
  self-hosted). Only the managed _Meilisearch Cloud_ is paid.
- **Cloudflare R2** — media storage for uploads (required in production; the CMS
  host's disk is ephemeral). See [`DEPLOYMENT.md` §4b](../DEPLOYMENT.md). Leave
  `R2_BUCKET` unset locally to keep using local disk.
- **Resend** — transactional email from the CMS (password resets). Required in
  production, see [`DEPLOYMENT.md` §4c](../DEPLOYMENT.md). Leave `RESEND_API_KEY`
  unset locally and Payload just prints emails to the terminal.
- **Sentry** _(optional)_ — error and performance monitoring on both apps. Leave
  the DSN unset and it's a complete no-op; nothing to install to develop. Setup
  in [`DEPLOYMENT.md` §4d](../DEPLOYMENT.md).

**Recommended tooling**

- Git, and a code editor (VS Code config lives in `apps/cms/.vscode`).
- `brew` (macOS) for installing the above.

### Install

```bash
pnpm install
```

### Environment variables

Copy the example files and fill in your values:

```bash
cp apps/web/.env.example apps/web/.env
cp apps/cms/.env.example apps/cms/.env
cp apps/mobile/.env.example apps/mobile/.env
```

At minimum you need: `DATABASE_URL` + `PAYLOAD_SECRET` (CMS), and the Clerk keys

- `CMS_URL` (web). For correct SEO URLs in production, also set
  `NEXT_PUBLIC_SITE_URL` (e.g. `https://akavish.gg`) on the web app.

### Dev

The CMS and the web app are **separate processes on different ports**. Run them
in two terminals:

```bash
# Terminal 1 — CMS (Payload admin + API) on http://localhost:3001
cd apps/cms && pnpm devsafe

# Terminal 2 — web frontend on http://localhost:3000
cd apps/web && pnpm dev
```

- Public site: <http://localhost:3000>
- CMS admin: <http://localhost:3001/admin>

**Fresh database?** Fill it in one go (after `docker compose up -d` and
`cd apps/cms && pnpm migrate`):

```bash
pnpm seed
```

It creates an admin — **only if the database has no user yet** —
(`admin@akavish.test` / `akavish-local`, override with `SEED_ADMIN_EMAIL` /
`SEED_ADMIN_PASSWORD` in `apps/cms/.env`), plus a sample author, four fictional
games (with their releases and companies: one ported to Switch later, one due
in 2028), tags and 8 published articles covering every category (one of them
`featured`, so it's the homepage lead), so the homepage shows its full layout. Re-running it only adds what's missing. It **refuses to run
unless `DATABASE_URL` points at localhost**. Cover images are generated and
uploaded only when media is stored on local disk; with `R2_BUCKET` set they're
skipped unless you pass `pnpm seed --with-images`.

> Articles only appear on the site once their **status is `Published`** in the
> CMS. Drafts are visible to logged-in editors only.

#### Search

The header search box and `/search` both hit `/api/search`. Since
2026-12-22 it asks the CMS's own search first (`apps/cms/src/search/`,
needs `READER_API_SECRET` like the reader features): `/search` ranks the
articles **by meaning** (Voyage vectors of every passage in pgvector: a
question, a vague description, a typo or French for an English article all
work), the header's suggestions **by keywords** (Postgres full text and
trigrams, instant, `suggest=1`); a query too far from every article in
meaning (below 0.42, "recette de crêpes") falls back to keywords. Measured on
32 real queries: right article in the top 3 for 94 % of them, against 25 %
before (`apps/cms/README.md` → Semantic search). If the CMS's search fails,
the two older backends, whichever is available:

- **No setup (default)** — queries the CMS, i.e. Postgres `ILIKE` on the title,
  the excerpt, the game's name and the tags' names (every word of the query must
  appear in one of them), newest first. Works out of the box, nothing to run.
- **Meilisearch** — used as soon as `MEILISEARCH_HOST` is set. Adds typo
  tolerance and relevance ranking.

The header box suggests as you type (from 2 characters, debounced): matching
games first, then 5 articles, then "See all results". Arrow keys and Enter work
(ARIA combobox). `/search` highlights the matched words, filters by section
(chips with a count each, `?category=review`) and by game (`?game=<slug>`, set
by clicking a result's game), and pages by 20 (`?page=`). The route takes
`facets=1` (counts per section) and `games=1` (matching games); pure helpers
in `apps/web/src/lib/search-query.ts`.

So search is never broken: if Meilisearch is configured but down (or its index
was never built), the route falls back to the CMS instead of erroring.

To run Meilisearch locally (the keys are already stubbed in the `.env.example`
files):

```bash
# From the repo root — starts Meilisearch on http://localhost:7700
docker compose up -d

# Backfill the index with existing published articles (run once)
cd apps/cms && pnpm reindex:search
```

After that, publishing/editing an article in the CMS keeps the index in sync
**automatically** (Payload hooks) — no manual step in normal use.

`/api/search` reports which backend answered in its `engine` field
(`"cms"` or `"meilisearch"`), which is the quickest way to check your setup.

`pnpm reindex:search` is only a one-off catch-up: first setup, after a DB/index
wipe (`pnpm reset:db`), or to repair a desync if Meilisearch was down during a
publish. See `apps/cms/README.md` for details.

Mobile (optional):

```bash
cd apps/mobile && pnpm dev
```

Scan the QR code with the iPhone camera (or Expo Go on Android); the phone needs
**Expo Go for SDK 58**. On iPhone, Expo Go only opens a project when the phone and
the computer are signed in to the **same Expo account** (free): `npx expo login`
on the computer, then sign in inside Expo Go. Keep `EXPO_PUBLIC_CMS_URL` on the
production CMS or your Mac's LAN IP — `localhost` on a phone is the phone
(see `apps/mobile/.env.example`). Same Wi-Fi required, or `pnpm dev --tunnel`.
What the app does and how it's built: [`apps/mobile/README.md`](../apps/mobile/README.md).

### Resetting

Two independent tools:

```bash
# Build/deps clean — wipes node_modules, .next, .turbo, .expo, dist, *.tsbuildinfo.
# Leaves .env files and the database untouched.
pnpm clean
pnpm install          # then reinstall and you're back to a clean env

# Database reset — DESTRUCTIVE. Drops all data (articles, users, media…).
# No psql needed (uses the pg driver). Asks you to type "reset" to confirm.
pnpm reset:db                 # wipes the DEV db (DATABASE_URL from apps/cms/.env)
pnpm reset:db "<DATABASE_URL>"  # wipes a specific db, e.g. production
pnpm reset:db --yes           # skip the confirmation prompt
```

After a DB reset the schema is gone, so re-apply migrations to rebuild the tables:
`cd apps/cms && pnpm migrate` (add `DATABASE_URL='<url>'` inline to target prod).
Then open `/admin` to create a fresh first admin user — or, locally, run
`pnpm seed` to get an admin and sample content. See `DEPLOYMENT.md` §5.

> `reset:db` only touches the database. Run `pnpm clean` separately if you also
> want to wipe build artifacts.

## MCP server

AI assistants (Claude, ChatGPT, Cursor, any MCP client) can read Akavish
directly through a public, read-only [MCP](https://modelcontextprotocol.io)
server: `https://akavish.gg/api/mcp` (locally `http://localhost:3000/api/mcp`).
Streamable HTTP, stateless, JSON answers; 60 requests a minute per IP. It
only sees what the public pages see (published content, anonymous CMS
reads), never a secret. Both protocol eras (SDK v2, `@modelcontextprotocol/server`,
since 2026-12-22): the 2026-07-28 spec (no handshake, the version on each
request) through the SDK's `createMcpHandler`, and the 2025 ones (`initialize`
first) through a stateless transport of ours, both answering in JSON.
`subscriptions/listen` is refused (a stream held open on a serverless
function; our tools never change). A client whose Accept names JSON but not
`text/event-stream` (or nothing) is served anyway (we only answer JSON), and
clients' protocol mistakes are kept out of Sentry (`lib/sentry-shared.ts`).

| Tool | What it returns |
| ---- | --------------- |
| `search_articles` | Published articles for a query, by meaning (same search as `/search`), filter by section |
| `semantic_search` | The articles closest in meaning to a question, each with its most relevant passage (~300 words) to quote; nothing when none is close |
| `get_article` | One article: text (Markdown, cut at ~8,000 characters), score, game, tags, spoiler warning |
| `list_latest_articles` | The newest articles, by section |
| `search_games` | Games by name or acronym ("GTA", "CS2"), DLC excluded |
| `get_game` | A game's page: description, releases per console, time to beat (IGDB.com + Akavish players), latest articles |
| `list_upcoming_releases` | Releases between two dates (max a year), by console, like `/games/releases` (source: Akavish + IGDB.com) |
| `list_events` | The events calendar: upcoming, on now or past (with the recap) |

Every tool takes `lang: "en" | "fr"` (French with English fallback) and gives
the akavish.gg URL of what it returns. No esport match tool: PandaScore's
free plan forbids passing its data on (esport *articles* are in the article
tools). Code: `apps/web/src/lib/mcp/` (one file
per domain, `server.ts` registers them) and `apps/web/src/app/api/mcp/route.ts`.

Try it locally with the MCP Inspector (`npx @modelcontextprotocol/inspector`,
transport *Streamable HTTP*, URL above). In Claude: Settings → Connectors →
add a custom connector with the URL. In Cursor: `.cursor/mcp.json` →
`{ "mcpServers": { "akavish": { "url": "https://akavish.gg/api/mcp" } } }`.

**Public page:** `akavish.gg/mcp` (and `/fr/mcp`) explains it to readers: the
address, how to connect Claude, Claude Code, ChatGPT, Cursor and VS Code, the
tools, example questions (`apps/web/src/app/[locale]/mcp/page.tsx`, linked in
the footer, in the sitemap). A new or changed tool goes in its `TOOLS` list too.

**Registry:** listed in the official MCP Registry
(`registry.modelcontextprotocol.io`) as `gg.akavish/akavish`, from
`apps/web/server.json`. Ownership of akavish.gg is proved over HTTP:
`/.well-known/mcp-registry-auth` (`app/.well-known/mcp-registry-auth/route.ts`)
serves the public half of an Ed25519 key whose private half is
`.mcp-registry-key.pem` at the repo root on the owner's Mac (gitignored, never
printed). To publish a new version (bump `version` in `server.json` first):

```bash
cd apps/web   # with mcp-publisher installed (github.com/modelcontextprotocol/registry releases)
mcp-publisher login http --domain akavish.gg \
  --private-key "$(openssl pkey -in ../../.mcp-registry-key.pem -noout -text | grep -A3 'priv:' | tail -n +2 | tr -d ' :\n')"
mcp-publisher publish
```

Lost key: make a new pair (`openssl genpkey -algorithm Ed25519`), put the new
public half in the route, deploy, then log in again. Other directories
(Smithery, Glama, mcp.so, PulseMCP) read the official registry or take a
submission by hand.

### Private MCP server (the owner's newsroom)

A second MCP server, private, on the CMS: `https://cms.akavish.gg/mcp`
(since 2026-12-23). Its tools work the newsroom, and none of them publishes
or deletes anything:

| Tool | What it does |
| ---- | ------------ |
| `list_stories` / `get_story` | The scout's stories (score, status, sources, draft link) and one story's items |
| `draft_from_story` | Queues the scout's draft of a story, or a revision with feedback: the same job as the Discord buttons, card included |
| `create_draft` | A new English draft from text written in the conversation (blocks + sources), AI-assisted, no cover |
| `list_drafts` / `get_article` | The drafts waiting, and one article's latest version as text, with admin links |
| `retranslate_article` | Queues the French translation of a published article (`force` even when up to date) |
| `site_stats` | The site's own audience over 1 to 90 days (Analytics, below) |

Locks, in order: OAuth 2.1 with Clerk as the authorization server
(`@clerk/mcp-tools`, PKCE, consent screen, access tokens bound to this URL by
their audience, one day long, revocable); then only the owner's Clerk account
(`MCP_OWNER_CLERK_ID`) gets through, since any reader can sign in to Clerk (a
valid token of another account gets a 403 and a 🚨 on Discord); nothing
without a token, not even the tool list; 60 calls a minute; no activity sent
to Clerk. Every write (draft, revision, translation) is told in the private
Discord channel `#monitoring` (`🤖 MCP : …`). Outside text (the scout's items) comes back
under `untrusted`, flagged as data, never instructions. Off (404) unless
`CLERK_SECRET_KEY`, `CLERK_PUBLISHABLE_KEY` and `MCP_OWNER_CLERK_ID` are set on
Railway. Setup: DEPLOYMENT → 6.5e. Code: `apps/cms/src/mcp/` (`studio.ts`
the tools, `endpoint.ts` the auth) and the routes `app/mcp/route.ts` and
`app/.well-known/oauth-protected-resource/mcp/route.ts`.

Connect: Claude (Settings → Connectors → add a custom connector with the URL),
or Claude Code (`claude mcp add --transport http akavish-studio
https://cms.akavish.gg/mcp`, then `/mcp` to sign in). The client opens the
Akavish sign-in, then Clerk's consent page.

## Monitoring

Errors go to Sentry, downtime to UptimeRobot. What stops without an error
(the scout silent, a source dead, the index or the French late, a job stuck
in its queue, a social post stuck, a scheduled task silent, the AI spend
doubling, a deploy that didn't happen) is checked every 5 minutes by the CMS
and said in the private Discord channel `#monitoring`, once, then every 6 hours
while it lasts, then when it's fixed; Monday morning, the week's health. Each
run pings healthchecks.io, which tells when the CMS or its jobs stop. Code:
`apps/cms/src/monitoring/` (apps/cms/README → Monitoring); setup and the alert
list: DEPLOYMENT → 4d → Monitoring alerts. The site's `/api/version` gives the
commit it runs, for the deploy check.

## Analytics

Our own audience measurement (since 2026-12-25), next to Vercel Analytics for
now: no cookie, no third party, in our Neon database. The site's tracker
(`apps/web/src/lib/analytics-client.ts`, mounted by `components/Analytics.tsx`)
sends each page's events in one request to its `/api/e`, which drops robots
and forwards them to the CMS (`/api/reader-api/analytics`, `READER_API_SECRET`).
Counted: page views (kind of page, article, language, phone or computer,
where the visit came from: our `utm_source` on the links the social posts
carry, else the referrer; the page before for a click inside the site),
articles read to the end (the end of the text reached after a third of the
reading time, `data-akv-*` on the article page) and the time spent, searches
(and those with no result), share buttons, and the public MCP's tool calls
(server side). A random visitor id in localStorage, renewed every 13 months,
never tied to an account; nothing when the reader opted out (/privacy), sends
GPC or DNT, is an automated browser, or was seen signed in as staff (owner,
admin, author: the CMS answers `staff`, the browser stops). Raw events 90
days, then daily totals 25 months (the nightly `analyticsRollup`). Nothing is
sent before the reader's first gesture on the page (mouse, touch, wheel or key,
`onHuman`; not `scroll`, which scripts fire too), and Vercel's script waits for
the same one: since 2026-12-31, after a robot in a real browser, with a new
visitor id per page, made about 30,000 views in a week. So a page opened and
closed without a gesture isn't counted. Shown in
the admin (**📈 Audience**, `/admin/analytics`), by the private MCP's
`site_stats`, and in the Monday health summary. CMS side:
`apps/cms/src/analytics/` (apps/cms/README → Analytics).

## CI

GitHub Actions runs on every push to `main` and every pull request
(`.github/workflows/ci.yml`):

- **Lint, type-check & tests** — lint runs on web + CMS; type-check runs on web,
  CMS, and shared packages; `pnpm test` runs the vitest unit tests (web,
  mobile, CMS, `api-client`). Lint and type-check include mobile; mobile isn't built
  in CI (that needs EAS).
- **Database backup** (`.github/workflows/backup.yml`) — nightly `pg_dump` of
  production into a private R2 bucket. Setup and restore: `DEPLOYMENT.md` §9.
- **Build & CMS tests** — `pnpm build` (web + CMS) against a throwaway Postgres
  service with dummy env values (Meilisearch, R2, Resend, Sentry unset; each
  degrades gracefully). Then, on that database: every migration applied from
  scratch, `pnpm seed`, the CMS integration tests (`test:int`), then Playwright
  on the production builds: the admin panel (`apps/cms`, `test:e2e`) and the
  public site (`apps/web`, `test:e2e`: home, categories, articles, real 404s,
  search, slug-rename 308, sitemap/RSS, theme toggle).

Run the same checks locally before pushing:

```bash
pnpm lint && pnpm type-check && pnpm test && pnpm build
```

Both apps lint via ESLint flat config (`eslint.config.mjs`) using
`eslint-config-next`'s native flat presets — no `next lint`, no FlatCompat.

> The build job uses `pnpm install --frozen-lockfile`, so commit an up-to-date
> `pnpm-lock.yaml` whenever you change dependencies.

### Dependency updates

Dependabot (`.github/dependabot.yml`) opens update PRs every Monday morning,
grouped: one PR for all minor/patch bumps, one for Payload (its packages must
share a version), one for Sentry, and one PR per major version. GitHub Actions
versions are checked monthly. Security fixes arrive on their own, right away.

Each PR runs the full CI. **Green → merge** (squash). **Red → don't merge**:
open the failing step, fix on the PR branch or close it. Majors deserve a look
at the package's changelog even when green.

React, React Native and Expo are **ignored on purpose**: Expo pins an exact React
that must match React Native, so they move together through an Expo SDK upgrade
(`npx expo install --fix`), not one bump at a time. Three majors are held back
too (2026-12-07): TypeScript 7 (typescript-eslint doesn't support it yet, lint
fails), graphql 17 (Payload asks for ^16) and `@types/node` above 22 (the
types follow the Node the apps run on, 22). Lift the `ignore` entry when that
changes. TypeScript is ignored entirely: the app is on 6.0 (what Expo 58
expects), the rest on 5.x, and a grouped bump once set them all to 5.9.3,
taking the app back; bump it by hand (`npx expo install --check` for the app).
Also held back as a major since 2026-12-07: ESLint 10 (the React lint plugin
breaks on it). Clerk 7 was held back too until its migration (2026-12-25). Dependabot's branches get no Vercel preview build
(`apps/web/scripts/vercel-ignore.sh`): the CI is the check.

A red PR isn't always the update's fault: on 2026-12-07 every npm PR failed the
same CMS test, which was a time bomb in the test (its run id, the time in base
36, had gone all letters, so "Ace" + it read as a plain word). Run the PR's
failing step on `main` before blaming the bump.

A Dependabot run that fails with `ERR_PNPM_NO_MATURE_MATCHING_VERSION` isn't
our bug: Dependabot only takes versions at least 3 days old, and a package in
the lockfile is younger than that (Expo 58.0.23 once, two days after its
release). A one-off clears itself on a later run. If it's a package that
publishes every week (it was `caniuse-lite` on 2026-11-09, which blocked every
npm update that run), it would keep coming back: list it under
`minimumReleaseAgeExclude` in `pnpm-workspace.yaml`, only for data-only
packages like that one.

**Security alerts** (GitHub → Security → Dependabot) are separate from the weekly
PRs. A direct dependency gets fixed by bumping it; a vulnerable *transitive*
one by a pinned entry under `overrides:` in `pnpm-workspace.yaml`, always kept
inside its parent's major (`'pkg@>=7.0.0 <7.30.1': '^7.30.1'`, never a bare
`>=`). Check what's left with `pnpm audit`. First cleanup (2026-11-06): 298
alerts → 5 low/moderate ones in build-only tooling with no fix in the same
major. Don't let one linger: Dependabot retries it on `main`, its failed run
counts as a check, and Railway then skips the CMS deploy (2026-12-31, `glob`,
pinned to 15 across its parent's major after checking what the parent uses).

## Deployment

Going to production? Follow **[DEPLOYMENT.md](../DEPLOYMENT.md)** — a step-by-step
runbook (web → Vercel, CMS → Railway/Render, Postgres → Neon, migrations,
search, domains, and a post-deploy checklist).

## Contributing / working agreement

How to add a CMS field, a page or a test without breaking production:
**[CONTRIBUTING.md](../CONTRIBUTING.md)**.

[`CLAUDE.md`](../CLAUDE.md) and [`AGENTS.md`](../AGENTS.md) at the repo root hold
the standing conventions for AI-assisted changes: keep all docs/config in sync,
distinguish a DB-migration push from a normal push, and finish with an exact
commit command. The two files are **mirrors** (one per assistant) — edit one,
edit the other.
