# Akavish — Progress Log

**The single source of truth for project status.** The README explains _what the
project is and how to run it_; this file tracks _what's done and what's left_.

- **[Done](#done)** — everything built so far, grouped by area.
- **[In progress / next up](#in-progress--next-up)** — what's active right now.
- **[Backlog](#backlog--everything-left-to-do)** — the full prioritized to-do
  list (pages, back-office, deployment, legal, mobile…).

Legend: ✅ done · 🚧 in progress · ⬜ not started ·
priorities **P1** (before launch) / **P2** (soon after) / **P3** (nice-to-have).

Last updated: **2026-12-16**.

---

# Done

## Foundations

| Status | Item                                   | Notes                                                    |
| ------ | -------------------------------------- | -------------------------------------------------------- |
| ✅     | Monorepo (Turborepo + pnpm workspaces) | `apps/web`, `apps/cms`, `apps/mobile`, `packages/*`      |
| ✅     | Shared `types` package                 | `Article`, `Game`, `Author`, pagination, API error types |
| ✅     | Shared `api-client` package            | Talks to the Payload REST API (web + mobile)             |
| ✅     | Shared `ui` package                    | Common React components                                  |
| ✅     | Node version pinned                    | `.nvmrc` → 22 LTS (Node 25+ caused OOM crashes)          |

## CMS (Payload, port 3001)

| Status | Item                          | Notes                                                                                                                 |
| ------ | ----------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| ✅     | Payload 3 standalone app      | Admin UI + REST/GraphQL API                                                                                           |
| ✅     | PostgreSQL adapter (Neon)     | Replaced the template's default Mongo config                                                                          |
| ✅     | Collections                   | articles, authors, games, tags, media, users                                                                          |
| ✅     | Article model                 | rich-text (Lexical), category, status, author/game/tags, SEO                                                          |
| ✅     | Drafts + versions on articles | Draft / Published / Archived                                                                                          |
| ✅     | Auto-slugs on all collections | `slugField` (auto from name/title if empty, manual-editable, `-2/-3…` on clash) now on articles, authors, games, tags |
| ✅     | Public read access control    | Articles: published-only for public; editors see all. Authors/games/tags/media: public read                           |
| ✅     | Dev script fixed              | `-p 3001` + `--max-old-space-size=8000` on `dev`/`devsafe`                                                            |
| ✅     | `serverURL` / CORS / CSRF     | serverURL → :3001, CORS/CSRF allow web origin :3000                                                                   |

## Web (Next.js, port 3000)

| Status | Item                                  | Notes                                                                               |
| ------ | ------------------------------------- | ----------------------------------------------------------------------------------- |
| ✅     | Wired to the CMS                      | `src/lib/payload.ts` fetches + maps Payload docs → shared `Article`                 |
| ✅     | `/api/articles` route                 | Proxies published articles from the CMS                                             |
| ✅     | `/api/articles/[slug]` route          | Single published article by slug (Next 15 async `params`)                           |
| ✅     | Home page feed                        | Real published articles, with empty + CMS-unreachable states                        |
| ✅     | `ArticleCard` component               | Cover, category, date, excerpt, author                                              |
| ✅     | Article detail page `/article/[slug]` | Renders Lexical content, SEO metadata, OG tags                                      |
| ✅     | Lexical → React renderer              | `LexicalContent.tsx` (headings, lists, quotes, links, inline formats)               |
| ✅     | Category pages `/[category]`          | news, leaks, reviews, esport, previews, conferences. Page 1 opens on the 4 newest whatever their date, in one row under « Latest » (since 2026-11-17, so a quiet section never starts on one lonely card), then the whole list by date, those 4 included: a heading per day while the section is busy (2+ a day on average: Today, Yesterday, then the date), per month otherwise (`autoUnit`), always per day for esport, per year for conferences. `lib/date-groups.ts`, tested |
| ✅     | Author pages `/author/[slug]`         | Profile (avatar, bio, twitter) + their published articles                           |
| ✅     | Game pages `/game/[slug]`             | Game metadata (landscape cover, consoles and genres as links into the library, developers / publishers linking their company page, one line per release: "Oct 6, 2026 · PC, Xbox Series", schema.org VideoGame) + coverage: articles whose `game` is it **or** that also cover it (`relatedGames`, e.g. conference recaps) |
| ✅     | Console pages `/platform/[slug]`      | 2026-11-18, 🟠 migration `20261118_154700_platforms_collection` (the 24 consoles and every game's links copied over, down copies them back). Consoles are CMS documents (*Platforms*): the scout creates a new one when the news names it (a PS6 reveal, a game announced on it), first in its family. The page: its release, its games coming (soonest first, 20) and its latest releases (10), a link to the library filtered on it, then the news: articles with its tag (`Platforms.tag`, linked by the migration: PC, PS5, Nintendo Switch 2, Nintendo Switch, Xbox → Xbox Series) and, while it has 30 games or fewer, articles about one of them. In the sitemap. e2e in `public.e2e.spec.ts`. **How readers get there** (same day, from Alex: "how do you reach it?"): the game page's console chips (green, like links) and its release line; the "Consoles" row on `/games` and a "PS5 page →" link when the library is filtered on a console; the search (header suggestions and `/search`: consoles and studios the query names come first, `lib/entity-match.ts`); an article's tag chip that stands for a console or a studio ("PS5", "Rockstar Games") opens that page instead of the tag page, and the tag page links to it (`fetchTagPages`). Company names on game pages are green links too |
| ✅     | Company pages `/company/[slug]`       | 2026-11-17. A studio or publisher: its games (role, first release, consoles), then the news: articles about its games or tagged with it (`Companies.tag`), paginated like the tag pages (`?page=N` → `/page/N`). schema.org Organization |
| ✅     | Tag pages `/tag/[slug]`               | Articles filtered by tag                                                            |
| ✅     | Cross-links                           | Article byline → author/game; tag chips → tag pages                                 |
| ✅     | Custom 404 / error pages              | `not-found.tsx`, `error.tsx`, `global-error.tsx`                                    |
| ✅     | Functional footer                     | Sections, About/Contact/Legal, RSS, socials — all targets now exist                 |
| ✅     | Footer pages                          | `/about`, `/contact`, plus the legal set below                                       |
| ✅     | Legal pages (EN + FR)                 | `/privacy`, `/terms`, `/legal`, in French at `/fr/privacy`, `/fr/terms`, `/fr/legal` (the old `/fr/confidentialite`, `/fr/conditions`, `/fr/mentions-legales` 308 there since the i18n branch). Both texts are written by hand (`en.tsx` / `fr.tsx` next to each `page.tsx`). Facts (processors, publisher, date) live once in `lib/legal.ts` |
| ✅     | RSS feeds                             | `/feed.xml` (English) and `/fr/feed.xml` (French, translated articles only, since 2026-11-16), latest 50 published articles (`lib/feed.ts`); `<link rel="alternate">` on the home |
| ✅     | Loading states                        | Home only (`app/(home)/loading.tsx`). The other routes dropped theirs on 2026-11-07 so `notFound()` and slug redirects answer real 404/308 statuses (see gotchas) |
| ✅     | `next/image` everywhere               | Replaced raw `<img>`; media URLs absolutised; CMS host allowed via `remotePatterns`. Since 2026-11-18 without Vercel's optimizer (`unoptimized`): each image is a size Payload made at upload (see gotchas) |
| ✅     | `tsconfig` baseUrl fix                | `@/*` alias now resolves reliably at build                                          |
| ✅     | Article page polish                   | Reading time (`lib/reading-time.ts`), share row (`ShareButtons`), "Read next" suggestions and prev/next nav (`fetchRelatedArticles` / `fetchAdjacentArticles`) |
| ✅     | Share targets                         | X, Reddit, Bluesky, WhatsApp + copy link, plus the **Web Share API** sheet where supported. No Discord/Messenger buttons on purpose: Discord has no web share intent, and Messenger's Send Dialog needs a Facebook App ID and doesn't work on mobile — the native sheet covers both |

### SEO

| Status | Item                         | Notes                                                                                      |
| ------ | ---------------------------- | ------------------------------------------------------------------------------------------ |
| ✅     | Site config + `metadataBase` | `lib/site.ts` reads `NEXT_PUBLIC_SITE_URL`; layout sets metadataBase + default canonical   |
| ✅     | `sitemap.xml`                | `app/sitemap.ts` — static pages + categories + published articles, the authors/tags that have at least one published article (empty taxonomy pages are thin content), and every game and company page (the library: each has its facts) |
| ✅     | `robots.txt`                 | `app/robots.ts` — allows all but `/api`, `/account`, `/sign-in`, `/sign-up`; links both sitemaps |
| ✅     | Google News sitemap          | 2026-11-18. `/news-sitemap.xml` (`lib/news-sitemap.ts`, tested): articles of the last 48 hours in Google News format (`news:` namespace, publication Akavish, language, date, title), English and, once translated, French; refreshed every 5 min. Plus `max-image-preview:large` / full snippets for Google (News, Discover), and `NewsArticle` with the author's page, the publisher's URL and logo, `isAccessibleForFree` |
| ✅     | Canonical URLs               | `alternates.canonical` on home, article, category, author, game, tag                       |
| ✅     | CMS `seo` fields used        | Article metadata prefers `seo.title` / `seo.description`, falls back to title/excerpt      |
| ✅     | Dynamic OG images            | Shared design in `lib/og.tsx`; site default + article, category, author, game, tag routes   |
| ✅     | JSON-LD                      | `NewsArticle` on article pages (incl. `wordCount` + `timeRequired`) + `BreadcrumbList` on every detail page. Rendered through `components/JsonLd.tsx`, which escapes `<` |

### Search (Meilisearch)

| Status | Item            | Notes                                                                                                               |
| ------ | --------------- | ------------------------------------------------------------------------------------------------------------------- |
| ✅     | CMS indexing    | `meilisearch` client + `afterChange`/`afterDelete` hooks on Articles (published → upsert, else remove); best-effort |
| ✅     | Backfill script | `pnpm reindex:search` (CMS) re-creates index settings + indexes all published articles                              |
| ✅     | Search API      | `app/api/search/route.ts` proxies queries server-side; key never exposed                                            |
| ✅     | CMS fallback    | No Meilisearch (or Meilisearch down/unindexed) → `/api/search` queries the CMS instead (Postgres `ILIKE` on title, excerpt, game name and tag names). Search never hard-fails; the response's `engine` field says which backend answered |
| ✅     | Search UI       | Header `SearchBar` + `/search` results page (robots: noindex)                                                       |
| ✅     | Search polish   | 2026-11-13 — the header suggests as you type (games, then 5 articles, then "See all results"; ARIA combobox, arrow keys), `/search` highlights matches, filters by section (chips with counts) and game, pages by 20, shows covers and dates. `/api/search` limit raised to 60/min for the suggestions (Vercel Firewall rule too) |
| ✅     | Local infra     | `docker-compose.yml` runs Meilisearch on :7700; env wired in both `.env.example`                                    |

## Auth

| Status | Item                             | Notes                                                              |
| ------ | -------------------------------- | ------------------------------------------------------------------ |
| ✅     | Clerk for readers (web)          | `ClerkProvider`, middleware, header Log in / Sign up, `UserButton` |
| ✅     | Sign-in / sign-up pages          | `/sign-in`, `/sign-up` (+ modal mode in header)                    |
| ✅     | Editor auth                      | Stays on Payload (CMS admin), separate from readers                |
| ✅     | Reader area `/account`           | 2026-11-13 — name, avatar, email, role badge, "Manage account" (Clerk's profile) and sign out, saved articles (12 a page, Remove). Linked from the avatar menu ("Saved articles"). Personal: no cache, noindex |
| ✅     | Saved articles                   | 2026-11-13 — **Save** on every article page (signed out it opens sign-in), `/api/bookmarks` (reader from Clerk's `auth()`, 60/min, `private, no-store`, same-origin only) → CMS `bookmarks`. Published articles only; an unpublished or deleted one drops off |
| ✅     | Followed games                   | 2026-11-18, 🟠 migration `20261118_085243_game_follows` (additive). **Follow** next to a game's name on its page (star; signed out it opens sign-in), `/api/follows` (same rules as `/api/bookmarks`) → CMS `game-follows` (unique per reader and game, 200 at most). `/account` shows the followed games, then the 6 latest articles about them (main game or *Also covers*), then the saved articles; the avatar menu links both (`#games`, `#saved`). A deleted game or reader takes its follows with it; `/privacy` (EN / FR) lists followed games among the data kept (and, since 11-25, the esport follows and their notifications) |
| ✅     | Game lists                       | 2026-12-16 — *Mon backlog* / *My backlog* (`/account/game-list`) and **Add to my backlog** on game pages: details in Backlog → Website (Game lists V1) |
| ✅     | Esport anti-spoil                | 2026-11-25, 🟠 migration `20261125_092756_article_spoiler` (additive). A **Hide scores** switch under the tabs of every esport page (`SpoilerToggle`): Results and Calendar show "Show" instead of each score and no winner in bold, revealed match by match; articles ticked *Gives a result away* (`spoiler`, set by the scout on finals, results and the morning recap; editable) are blurred in lists with "Result hidden" (cards, home lead and top stories, previous / next), opening one reveals it. Pure CSS on `<html data-spoilers>` set before first paint (`lib/spoilers.ts`), so pages stay cached and nothing flashes. Default: scores shown. A visitor's switch is kept on the device; a signed-in reader's switch lasts the visit, their default is on `/account#preferences` (Clerk `unsafeMetadata.hideScores`, all devices), linked from the switch ("Default setting") and, since 11-25, first in the avatar menu ("Preferences", `AccountMenu`). `/privacy` EN / FR updated. Backfill 11-25: 8 published result articles ticked by hand (297, 271, 272, 250, 183, 174, 9, 10), list OKd by Alex (295, a transfer whose title names the Masters winner, left as is) **What it hides, the reader's choice** (2026-11-27, Alex): with scores hidden, a reader picks in *Choose what is hidden* (right under the switch, gear icon, a bubble pointing there for 8 s after switching on; and in /account → Preferences): final scores, live scores, winners and eliminated (bold, *qualified* / *eliminated*, a bracket's winners), whole brackets and standings (off: the bracket shows with its scores and winners masked as set), result articles *Blur* / *Hide* (gone from the lists; the lead story and previous / next links stay blurred) / *Show*, some games only, the followed teams and matches only (signed in). Kept on the device and on the Clerk account (`unsafeMetadata.spoilerPrefs`), on `<html>` before the first paint (`data-sp-off`, `data-sp-hide`); the scope marks what stays visible once the page is up (`.akv-free`, `SpoilerScope`), hidden first. Bracket cards and standings rows are matches too now (scores masked, records `? – ?`). `SpoilerPrefs` in `lib/spoilers.ts` (tested), `components/SpoilerSettings.tsx`, rules in `globals.css`. **Push follows the choices** (2026-11-27, 🟠 migration `20261127_105652_notify_spoiler_prefs`, additive): the site sends *What to hide* to the CMS (`notify.spoilerPrefs` on the reader, cleaned by `pushSpoilers`), so when the default hides scores a result's push (and its bell line) leaves the score out while *Final scores* or *Winners* is ticked, a result article's push says "Result hidden" instead of its title (its bell line blurred) unless articles are *Show*, only for the games picked and, with *Followed teams only*, the followed teams' matches (`hidesResult`, `esport-follows.ts`, tested) |
| ✅     | Sync Clerk users → CMS           | 2026-11-13 — `readers` collection, one row per Clerk account, created on the first visit to `/account` or first Save (`READER_API_SECRET`, server to server) and kept in sync by Clerk's webhook (`/api/clerk/webhook`, Svix signature): deleting the account deletes the reader and their saved articles. `DEPLOYMENT.md` §6.5b |
| ✅     | Reader roles and badges          | 2026-11-13 — Owner (one account only), Admin, Mod, Author, Reader, set by an admin in `/admin` → Readers. A reader whose verified email is a CMS user's is linked to it and its author profile and shown as Author. Badge on `/account` and next to the name on comments |
| ✅     | Comments                         | 2026-11-13 — under every article (`components/Comments.tsx`, CMS `src/lib/comments.ts`). Verified, unbanned readers only; plain text, 2,000 characters, no images, links stay text; threads one level deep with "Replying to @name"; like / dislike (not your own), top comments by likes then oldest, replies oldest first; no editing, delete your own (a comment with replies stays as "Comment deleted"); Owner / Admin / Mod readers hide, restore and delete anyone's. Anti-spam: one every 30 s, 30 a day, no duplicates, accounts under 10 minutes old wait. **Report** (spam, harassment, illegal, other + note): once per reader, goes to `/admin` → Community → Reports and to a private Discord moderation channel (`MODERATION_DISCORD_WEBHOOK_URL`); 3 reports from different readers hide the comment until a moderator restores it. Switches: `/admin` → Community settings → *Comments on* (everything, at once) and *Comments closed* per article. Public name = Clerk username (required at sign-up since 2026-11-13). Terms (community rules, reporting) and privacy, EN + FR, and Discord added to the processors. `DEPLOYMENT.md` §6.5c. **Tested end to end in production by Alex on 2026-11-14** with two accounts (Owner + reader): posting and pacing, duplicates, replies and "Replying to", likes and sorting, report to Discord and /admin, auto-hide, hide / restore / delete, "Comment deleted", the switches and a ban |
| ✅     | Editorial roles                  | 2026-11-13 — CMS users are admin / editor / writer (`apps/cms/src/access/roles.ts`): writers draft under their own author profile (Users → *Author profile*), can't publish, can't edit published or others' articles; editors publish anything; admins also manage users, subscribers and readers. Existing accounts became admins |

## Mobile (Expo)

| Status | Item                        | Notes                         |
| ------ | --------------------------- | ----------------------------- |
| ✅     | Expo app consuming same API | Shares `api-client` + `types` |
| ✅     | Reading app                 | 2026-11-09: tabs Home / News / Leaks / Reviews / Sections, article screen, every section, pull-to-refresh, infinite scroll, share. Validated on an iPhone in Expo Go. Details in §7 |
| ⬜     | Clerk on mobile             | Parked with the app: see §7 "Catch up with the website" |
| ⬜     | Push notifications          | Expo                          |

## Docs & config

| Status | Item                       | Notes                                                                                                                                                                                                              |
| ------ | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| ✅     | Root `README.md`           | Stack, structure, ports, install/dev flow, CI — points here for status                                                                                                                                             |
| ✅     | `apps/cms/README.md`       | Akavish-specific (was the Payload blank template)                                                                                                                                                                  |
| ✅     | `.env.example` files       | web (Clerk + CMS_URL + Meili + SITE_URL), cms (Postgres + URLs + Meili)                                                                                                                                            |
| ✅     | `.gitignore`               | Secrets (`.env*`, `/.clerk/`), payload-types, media and generated build state (`*.tsbuildinfo`) — verified ignored                                                                                                  |
| ✅     | Reset scripts              | `pnpm clean` (build + deps) · `pnpm reset:db [URL]` (wipe any Postgres DB — dev by default or prod by URL; no psql, uses `pg`)                                                                                     |
| ✅     | Root `CLAUDE.md` + `AGENTS.md` | Same working agreement for Claude and Codex: docs/config sweep, migration-vs-normal push, commit messages, project quick-reference                                                                            |
| ✅     | Repo structure audit       | Removed Payload-template leftovers (`.yarnrc`, nested `docker-compose.yml`/`pnpm-workspace.yaml`, `my-route`, demo `(frontend)`, `test.env`) + stray `package-lock.json`; npm/yarn/nested lockfiles now gitignored |
| ✅     | `packages/*` covered by CI | Each shared package now has a `tsconfig.json` + `type-check` script — previously turbo silently skipped them (no scripts = never checked)                                                                          |
| ✅     | `PROGRESS.md`              | This file                                                                                                                                                                                                          |

## CI/CD

| Status | Item                  | Notes                                                                                                                                                         |
| ------ | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ✅     | GitHub Actions CI     | `.github/workflows/ci.yml` on push to `main` + every PR                                                                                                       |
| ✅     | Lint + type-check job | Lint: web, CMS + mobile. Type-check: web, CMS, mobile + all shared packages (mobile back in CI since the Expo 58 upgrade).                                   |
| ✅     | Build job             | `pnpm build` (web + CMS) with a Postgres service + dummy env, then migrations from scratch, `pnpm seed`, CMS integration tests and a Playwright admin pass |
| ✅     | ESLint flat configs   | web + cms use `eslint.config.mjs` importing `eslint-config-next`'s native flat presets (no FlatCompat, no `next lint`); web bumped to `eslint-config-next@16` |
| ✅     | Link hygiene          | Internal `<a>` → `next/link` `<Link>` across web (fixes `no-html-link-for-pages`)                                                                             |
| ✅     | `type-check` scripts  | Added to root (turbo) and CMS                                                                                                                                 |
| ✅     | CI runtime hygiene    | GitHub Actions uses Node 22 LTS plus Node-24-compatible action runtimes (`checkout@v7`, `setup-node@v7`, `pnpm/action-setup@v6.1.1`, kept current by Dependabot)                        |
| ✅     | Workspace dependency hygiene | `@akavish/ui` explicitly declares its `@akavish/types` workspace dependency, so isolated CI installs resolve it correctly                              |
| ✅     | API client type environment | `@akavish/api-client` explicitly includes DOM fetch types and Node 22 process types, so isolated CI type-checks match its web/Expo runtime contract     |
| ✅     | Security cleanup      | 2026-11-06: 298 Dependabot alerts (30 critical) → 5 low/moderate in build-only tooling. Next (web 15.5.29, CMS 16.4.5), Payload 3.93.0 (+ migration `payload_3_93`), Sentry 10.78, sharp 0.35.5, vitest 4.1.12; unused `jsdom` / `@vitejs/plugin-react` removed from the CMS; transitive fixes pinned in `pnpm-workspace.yaml` `overrides`. When Dependabot's security run fails on a transitive package ("security update not possible", e.g. vite on 2026-12-17, only vitest's), raise its override and edit the lockfile's entries for it: `pnpm install --lockfile-only` alone kept the old version and reshuffled unrelated snapshots |
| ✅     | Next 16 + Sentry 11   | 2026-11-16 (Dependabot #4, #2): web on Next 16.4.6 like the CMS, built with Turbopack. `middleware.ts` → `proxy.ts` (same `clerkMiddleware()`), `next/image` `priority` → `preload`, and `/api/revalidate` calls `revalidateTag(tag, { expire: 0 })` so a CMS change still drops the cache at once (the new `'max'` profile would serve stale once more). Sentry 11 on both apps: `withSentryConfig` imported from `@sentry/nextjs/config`, `disableLogger` → `bundleSizeOptimizations.excludeDebugStatements`; `dataCollection` unchanged. Checked with the full CI sequence locally, both Playwright suites included |
| ✅     | pnpm 10 adoption      | `packageManager` pins pnpm 10.34.5 (was 9.0.0 while the lockfile was pnpm-10-generated). `onlyBuiltDependencies` lives in `pnpm-workspace.yaml`, where pnpm 10 reads it. The dormant React `overrides` were **removed** rather than activated — see the gotcha below |

## Deployment (prep)

| Status | Item                          | Notes                                                                                                                                            |
| ------ | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| ✅     | Deployment guide              | `DEPLOYMENT.md` — web→Vercel, CMS→Railway, Neon, search, domains, checklist + env reference + schema/migrations explainer                        |
| ✅     | **Deployed & LIVE**           | Web on Vercel (`akavish.gg`) + CMS on Railway (`cms.akavish.gg`) + prod Neon DB, all serving real content 🎉 The platform URLs still resolve but nothing links to them |
| ✅     | Build resilience              | CMS fetches have an 8s timeout (`lib/payload.ts`) so a slow/down CMS never hangs the Vercel build                                                |
| ✅     | Versioned database migrations | CMS uses committed migrations with `push: false`; `pnpm migrate` is applied locally and by Railway before production deploys                     |

---

# In progress / next up

**Recommended order** — the backlog below is grouped by area; this is the order to
actually tackle it, best value-for-effort first.

| #   | Task                                | Why now                                                                                                                                                | Effort |
| --- | ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| 1   | ✅ Railway pre-deploy migrate       | Done — future schema changes reach prod automatically                                                                                                   | —      |
| 2   | ✅ **Image sizes** (`imageSizes`)   | Done — `thumbnail`/`card`/`hero`/`square` variants generated on upload; web picks the right one per context                                             | —      |
| 3   | ✅ **Custom domain + email**        | Live on `akavish.gg` (web, Vercel) + `cms.akavish.gg` (Railway), DNS on Cloudflare, DNSSEC on, env vars swapped, `www` 308s to the apex, and `hello@`/`tips@`/`privacy@` forward via Cloudflare Email Routing. Clerk production instance live since 2026-11-10, Google / Discord / Twitch sign-in since 2026-11-11, X off until the X API is paid (`DEPLOYMENT.md` §6.5) | —      |
| 4   | ✅ **Email adapter**                | Done — `@payloadcms/email-resend` wired in `payload.config.ts`; password resets are really sent, with a branded HTML template (`lib/emails/forgot-password.ts`). Off when `RESEND_API_KEY` is unset (console fallback). Setup + DNS in `DEPLOYMENT.md` §4c | —      |
| 5   | ✅ **Search works in prod**         | Done — `/api/search` falls back to the CMS (Postgres `ILIKE`) when Meilisearch isn't configured, and when it errors. The header search box was returning 503 on every page; now it works for free. `DEPLOYMENT.md` §4 | —      |
| 6   | ✅ **Article page polish**          | Done — reading time (+ `wordCount`/`timeRequired` in the JSON-LD), share row, "Read next" suggestions, prev/next nav. Suggestions fail soft: a CMS error drops them instead of breaking the page | —      |
| 7   | ✅ **Observability**                | Done — Vercel Web Analytics (cookieless, 50k events/mo free) + Sentry errors & tracing on web and CMS. Both no-op without config. `DEPLOYMENT.md` §4d | —      |
| 8   | ✅ **Legal pages**                  | Done — real `/privacy`, `/terms`, `/legal` (LCEN notice) in EN + FR, written from the actual processor list (`lib/legal.ts`). Sentry PII collection explicitly disabled so the policy is true. **Not reviewed by a lawyer** | —      |
| 9   | ✅ **Homepage layout**              | Done — masthead with real section links, lead story + "Top stories" column, one section per category. Since 2026-11-11 the sections include the lead and top stories too (a big story still shows in its own category; `sectionArticles` in `lib/home.ts`). Since 2026-11-17: 4 top stories, and each section shows its own 4 latest in one row whatever their date (fetched per category, so Reviews isn't down to the one review among the 24 newest articles). Degrades cleanly down to one article or an empty state. Skeleton in `loading.tsx` mirrors it | —      |
| 10  | ✅ **Reader-facing fallbacks**      | Done — the home and category pages showed developer instructions to the public ("Make sure the CMS is running on localhost:3001", "Publish an article in the CMS"). Now `components/StatusMessage.tsx` | —      |
| 11  | ✅ **Secret-rotation runbook**      | Done — `DEPLOYMENT.md` §8, written after the October 2026 Railway incident: inventory, order of operations, pitfalls, rotation log | —      |
| 12  | ✅ **Expo SDK upgrade**             | Done — SDK 52 → 58 (React 19.3, RN 0.88), validated on an iPhone in Expo Go. Mobile is back in CI lint + type-check. Details in §7 | —      |
| 13  | ✅ **Nightly DB backups**           | Done — `.github/workflows/backup.yml`: `pg_dump` of prod → **private** R2 bucket, 30-day lifecycle. Set up and verified on 2026-11-05 (first manual run uploaded to `akavish-backups/db/`); restore drill passed on 2026-11-06; healthchecks.io emails if a night's backup never runs; since GitHub's cron runs hours late, a Cloudflare Worker (`infra/backup-trigger/`) triggers it on time — `DEPLOYMENT.md` §9 | —      |
| 14  | ✅ **Slug redirects**               | Done — renaming a published article records the old slug (`previousSlugs`); old URLs 308 to the new one | —      |
| 15  | ✅ **Unit tests**                   | Done — vitest on the shared Payload mapper, reading time and the web ↔ CMS category list; `pnpm test`, run in CI | —      |
| 16  | ✅ **Share images everywhere**      | Done — one design (`lib/og.tsx`) for a site-wide default plus category, author, game and tag pages. Fixed the wordmark rendering as "Akav ish" | —      |
| 17  | ✅ **Local dev DB in Docker**       | Done — the Neon dev project and the Railway dev environment were deleted; local dev uses Postgres from `docker-compose.yml` | —      |
| 18  | ✅ **Seed script**                  | Done — `pnpm seed`: admin (only on an empty DB) + 8 fictional articles across all 6 categories, with author, games, tags and generated covers. Re-runnable, refuses any non-localhost `DATABASE_URL` | —      |
| 19  | ✅ **Uptime monitoring**            | Done — UptimeRobot (free, every 5 min, email alerts): HTTP probe on `akavish.gg`, Keyword probe on the CMS REST API so a DB outage counts too. Payload 404s on `HEAD`, hence Keyword, not HTTP — `DEPLOYMENT.md` §4d | —      |
| 20  | ✅ **Mobile + accessibility audit** | Done (2026-11-06) — axe-core (WCAG 2.1 AA) + iPhone 13/desktop pass on every page type, then fixed: contrast (no `text-zinc-500/600` for small text, darker Sign-up green), a swipeable section strip under the header on phones, underlined prose links, `lang="fr"` on the French pages, real cover alt text from the CMS (`coverImageAlt`) and empty alt on cards, skip link, heading order, 24 px tap targets in the footer, reduced-motion scrolling. Re-audit: 0 axe violations except the decorative 404 numeral | —      |

> **Sending vs receiving — two different things, both now in place.** Resend
> (task 4) **sends** Payload's password resets from `mail.akavish.gg`. Cloudflare
> Email Routing (task 3) only **receives**, forwarding `hello@`/`tips@`/`privacy@`
> to a personal inbox. Neither can do the other's job.

**The "do now" list is done** (#1–#20), and so is everything that could be done
without waiting (CMS tests in CI, Dependabot, previews, Docker, breadcrumbs,
homepage `featured`, contributor docs, security cleanup — 2026-11-06; light
theme, public-site e2e tests, scheduled publishing, pagination — 2026-11-07;
mobile reading app, newsletter sign-up — 2026-11-09).

**Clerk is in production since 2026-11-10** (`pk_live_…` on `akavish.gg`,
Frontend API on `clerk.akavish.gg`), with Google, Discord and Twitch sign-in
on Akavish's own OAuth apps since 2026-11-11. X sign-in is **switched off**
(credentials kept in Clerk): switch it back on when the paid X API plan is
taken, the same plan the scout's step 3 needs — `DEPLOYMENT.md` §6.5.

**In progress: the AI news scout** (section below). Steps 1 (observation) and
2 (drafts + Discord buttons) are live in production since 2026-11-10, bot set
up, whole Discord flow tested by hand on 2026-11-11 (draft, V2, Reject,
Publish). Drafts carry a cover and the official videos since 2026-11-11.

**Instant site refresh** (2026-11-11): the CMS pings `/api/revalidate` after
every public change, so a new article shows on its category page at the first
reload instead of after 30 s and a few reloads. Needs `REVALIDATE_SECRET`
(same value) on Railway and Vercel — `DEPLOYMENT.md` §4e. **Targeted since
2026-11-19:** the ping carries cache tags (the article, the lists, its games,
tags, author, studios and consoles) and only those pages rebuild; the timers
went from 30 s to 5 min (home, sections) and 1 h (everything else). The full
flush on every scout save cost ~15K Vercel ISR writes a day. **Automatic drafts are on since 2026-11-11** (threshold **50** since Nov 23,
60 before; at most 50 a day since Dec 1, 25 from Nov 20), a few days ahead of the plan; the weekend review (Nov 14-15) tunes
them, so they're ready for GTA VI on Thursday Nov 19.

Everything else waits on something:

| Waits on | Items (in the backlog below) |
| --- | --- |
| **The app being shipped** | Push notifications · store release (EAS) · app store assets · universal links |
| **Traffic** | Hosted Meilisearch |
| **Content and readers** | Everything in **🅿️ Parked**: sending the newsletter, analytics review |
| **Money / launch** | Legal review by a professional (before monetising) |

**The French version (i18n)** went live on 2026-11-16: interface, French
article translations on publish, backfill of the old ones. Plan and status in
§6.

> **The real bottleneck is content, not code.** The production CMS had zero
> articles from October 2026 until the launch batch: 11 AI-assisted articles
> (4 on GTA VI, plus Worlds, Valorant, the CS2 Major, PS Plus, the releases
> left in 2026, the 2026 review and 2027), posted with
> `apps/cms/scripts/publish-articles.mjs` on Nov 10: 6 live, 5 scheduled until Nov 16
> so the site isn't empty for GTA VI. A 12th, "GTA VI is out" (unlock times by
> region, official sources), is scheduled for Nov 18 at 11:00 UTC, the moment
> New Zealand hits midnight, and already ticked `featured`: it takes the lead
> on its own when it goes live. On Nov 11 every article (live, scheduled and
> the first scout ones) was completed: tags, game (Marathon added to *Games*),
> cover alt text, publishers, and covers for the CS2, League of Legends and
> Marathon game pages (Valorant's from the official key art Alex supplied). Drafts and sources:
> [Akavish : articles de lancement](https://claude.ai/artifact/7xqDrjALBdwL33reFUC6jf).
> On Nov 12, Alex's 33 old conference write-ups (PDFs in the gitignored
> `import-docs/`, 2022 to 2026: Xbox, PlayStation, Nintendo, Ubisoft, Summer
> Game Fest, Gamescom ONL, The Game Awards, PC Gaming Show) became 33
> *Conference* articles, every announcement in show order with its official
> trailer link, backdated to the event (`publishedAt`) so they fill the
> archive without pushing the news down. Covers are trailer stills, no real
> people. Dead links and links that pointed to the wrong video in the PDFs
> were replaced with the right official trailers (one segment left without).
> The same day 190 game pages were created from them (developer, publisher,
> platforms, genre, release date when known, a trailer still as cover, none
> for the 6 whose only stills show a real person), each game name in the
> recaps links to its page, and every recap lists under all the games it
> covers (`relatedGames`). Also on Nov 12, Alex's own Steam reviews became
> 57 *Review* articles (the long ones, from 2023 to 2026), each linked to its
> game (44 game pages created), backdated to the day he posted it, with an
> official Steam screenshot as cover and his score (`score`, out of 10: the one
> written in the review, else his HowLongToBeat rating). His HowLongToBeat
> texts can't be fetched (the site forbids automated retrieval), so he saved
> them himself: 21 more reviews went live the same evening (PS5, Xbox, Switch
> and Switch 2 games, the short ones rewritten in full prose, the Returnal DLC
> folded into the Returnal review), with 15 new game pages and official
> screenshots or trailer stills as covers, each backdated to the day Alex
> finished the game (2020 to 2026). Total: 78 reviews. After that, the AI scout keeps the
> rhythm.

| Status | Item            | Notes                                                                                                                                            |
| ------ | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| ✅     | **Media on R2** | Live — uploads go to Cloudflare R2 and are served from `media.akavish.gg` (custom domain, cached by Cloudflare); images now survive Railway redeploys. Setup documented in `DEPLOYMENT.md` §4b. |

---

# Maintenance (automated)

A scheduled Claude task runs twice a day (10:23 and 19:23, Paris time) on Alex's
Mac and does whatever is due, recorded in the gitignored
`.claude-maintenance.json` so a run missed because the Mac was off is caught up
by the next one:

- **Weekly** (from Monday): merge green Dependabot PRs (squash), investigate red
  ones, check CI on `main` and that a backup succeeded every day.
- **Monthly** (from the 2nd): security audit, fix new alerts, drop `overrides`
  pins no longer needed, re-check the tolerated alerts.
- **Every ~3 months:** remind Alex to run the restore drill (`DEPLOYMENT.md` §9).

---

# AI news scout (in progress)

**Design doc (validated by Alex, Nov 2026):**
[Akavish : scout IA (design)](https://claude.ai/artifact/RF8xyEFTqjg7MTR1Ud7j8w).
A bot inside the CMS that watches news and leak sources, groups what it reads
into stories, scores them, writes drafts and sends them to Alex on Discord.
**Nothing is published without his click.** Code: `apps/cms/src/scout/`, setup
and variables: `DEPLOYMENT.md` §11.

**Decisions:** articles in English (French with the bilingual project) ·
budget capped at 50 $/month (auto-pause + 80 % warning, 5 $/day, Anthropic
spend limit) · validation on Discord: Publish / Edit (free-text feedback → V2)
/ Reject · official sources read every 5 min, the rest every 15 · "maybe"
lists at 8 am and 8 pm Paris · esport at launch: CS2, LoL, Valorant, Rocket
League (R6 next; Fortnite, Dota 2, Overwatch, PUBG as news only) · no Reddit
(commercial use needs Reddit's written agreement) · the scout always says who
it is (no browser User-Agent, a feed that refuses it gets unticked).

| Step | Status | What |
| --- | --- | --- |
| 0. Prerequisites | ✅ 2026-11-10 | Anthropic key with spend limit, private Discord channel + webhook, Discord bot (Interactions Endpoint saved) |
| 1. Observation | ✅ live 2026-11-10 | 38 RSS feeds (42 since 2026-11-24: Dexerto LoL / R6 / RL, esports.gg; 46 since 2026-11-30: Strafe, Hotspawn, Dota 2 Steam news, Dotabuff) (all `ok` / `not modified` in production on day 1, none refused), grouping + score (Haiku), digests at 8 am / 8 pm, budget caps, weekly report on Saturdays + `/api/scout/report` (2026-11-10) |
| 2. Drafts + validation | ✅ live 2026-11-10, automatic drafts **on** since 2026-11-11 (threshold 60, 20/day) | Sonnet drafts in the CMS (draft, `aiAssisted`), Discord bot with Publish / Edit (→ V2 as a reply) / Reject, "Rédiger…" menu under each digest. Switch: `draftsEnabled` in Scout settings. **Media** (2026-11-11): a cover on every draft (official source's `og:image`, else the game's cover; press images allowed as a last resort since 2026-11-26, see Game images), official YouTube videos in a *Watch* section, an image URL field in *Modifier*, Publish refused without a cover. **Tags and game** (2026-11-11, reworked the same evening after wrong picks): 2 to 5 tags in a set order (company, platforms, theme), existing ones plus at most 2 created; the game only when the story is about it, created when missing; both cleaned up on a rejection; cover alt text from the publisher's `og:image:alt`. **Duplicates** (2026-11-11): a Haiku check skips automatic drafts of news already covered or recently rejected. **Scores and grouping** (2026-11-12, from the editor's review of a digest): new weights (significance ×0.6, +5 per outlet, official 25 / outlet 15), a richer significance guide, the triage sees 3 days of stories that matter instead of the last few hours, and items repeating an Akavish article are set aside before they become stories. Field by field: `DEPLOYMENT.md` §11 **Games library** (2026-11-17): every draft lists `game_facts`, the official dates, consoles and studios its sources give for each game (the story's, and every game of a lineup or showcase; never from a rumour). The card shows what Publish will change (🎮 Fiches jeux); on *Publier* they're merged into the games (`scout/game-facts.ts`, `mergeReleases`: per console the news wins, a vaguer date that agrees changes nothing, a new console adds a row), new games are created, studios / publishers become Companies, and the games dated go in *Also covers*. A showcase recap does the same on *Publier le résumé*. **Game images** (2026-11-26, Alex tired of seeing the same GTA VI picture and finding new ones by hand): a game's covers are never those of its last 10 articles; the scout stocks the game's official images found online once a week (IGDB artworks and screenshots, `IGDB_CLIENT_ID` / `IGDB_CLIENT_SECRET` on Railway, then Steam's screenshots), 12 at a time, each described by Haiku from the picture, into its *Other images*, and picks the one whose description fits the story; nothing fresh → a press source's `og:image` credited to the outlet (Alex's call, knowing the agency-photo risk), then the game image used least lately. **Autre image** button on every card: the next image, the text untouched (`scout/game-images.ts`, 🟠 migration `20261126_133214_game_image_library`). Pictures under 1200 px or taller than 4:3 aren't stocked; a game without a cover takes the first; `POST /api/scout/game-images { game, max }` (editors) stocks one game now, used for the image pass over the whole site on 11-26. Two games with one name (Fable 2004 / 2026) are told apart by the year in our library, else the most recent is taken; pictures wider than 2:1 aren't kept. **Category** (2026-11-18): the scout never files under Reviews or Previews (the editor's own, with a score); other outlets' reviews and Metacritic are News, forced in `cleanDraft` after three GTA VI review roundups went to Reviews (moved back to News by hand). |
| 3. Leakers + style | Later | X accounts (pay-per-use API; when it's paid, also switch X sign-in back on in Clerk, `DEPLOYMENT.md` §6.5), learning from published / rejected drafts. Then **leaker pages** (idea from a reader, 2026-11-16): one page per leaker with their claims and how each turned out (confirmed, wrong, pending), and their track record feeding the reliability of their next leaks in the score. Needs real leakers followed first |
| 4. Esport | ✅ live 2026-11-24 (4 phases) | **Source: PandaScore, free plan** (schedules, results, tournaments, rosters; 1,000 requests an hour). Liquipedia ruled out: its terms forbid reading the wiki's pages automatically, and its data API is paid for a commercial site (49 $ a month per data type and per game). Alex's choices: CS2, Valorant, LoL, R6, Rocket League; a morning recap article (tier S and A only) **and** a Results page sortable by game, tournament and date (every tier, the tier shown); Esport split into News, Results, Transfers (rosters) and Calendar, with a game filter. **Phase 1 ✅ (data):** `esport-matches` / `esport-tournaments` filled every 10 min by `src/esport/sync.ts` (running, next 7 days, last 3 days; ~150 requests an hour), `PANDASCORE_TOKEN` on Railway. **Phase 2 ✅ (site, 11-24):** Esport tabs News / Results / Transfers / Calendar (`components/EsportNav.tsx`), `/esport/results` (finished, last 3 days) and `/esport/calendar` (on now + 7 days) filtered by game, level, tournament and day in the browser (`components/EsportMatches.tsx`, `lib/esport.ts`, filters in the URL, times in the reader's zone, 120 rows then "Show more"), cached 5 min (no ping from the sync); `/esport/transfers` = esport articles tagged `transfers` (Mercato), empty until phase 4 tags them; since 11-24 laid out like every section, the 4 newest then by day (`components/ArticlesByDate.tsx`, shared with the category pages). **Follows and the bell (11-25, part 1):** a reader follows a team (star: tournament standings, the "Teams" row above a bracket, or by name on `/account#esport`), a tournament ("Follow the tournament" on its page: the whole event, all its stages, by PandaScore season) or a match (bell on a Calendar row); 🟠 migration `20261125_133556_esport_follows` (`esport-follows`, `reader-notifications`, `notify` on Readers). The sync notices a followed match starting or ending (`transitionOf`), and publishing an esport article notices a followed team named in its title or excerpt (`mentionsTeam`: full name, or a 3+ letter acronym in capitals); each becomes a notification (once per reader, `dedupeKey`, kept 30 days) shown in the header bell (signed in: unread count every 2 min, opening it marks all read, a × deletes one and « Clear all » / « Tout effacer » all of them, the reader's own only; a result's score follows the anti-spoil switch). What notifies is set in Preferences (match starts, results, news and transfers; all on). Brackets are read again once a day while their tournament is on (team ids for the stars). **Opening a match (11-25):** a whole Results / Calendar row, a match notification and a followed match on `/account` open the match on its tournament page, scrolled to the middle and lit up (`#match-<PandaScore id>`; `MatchHighlighter` sets `.akv-hl`, since Next's client links don't update `:target`); the bell closes on a click; `/account` shows a followed match's two team logos and finds its tournament page even when the follow predates it (CMS `withMatchDetails`); a followed match is dropped a day after it ended (`pruneMatchFollows`, each sync). After a reload, Next could append the fragment again when the same row was clicked (`#match-1#match-1`): the match is now read from the last `match-<id>` and the URL put back to one (`matchOfHash`, tested). The sync reads brackets before it notifies and pings the refreshed tournament pages (`esport-stage:<slug>`): a notification no longer opens an empty stage. **Part 2, web push (11-25):** *Notifications on this device* in Preferences (`PushToggle`, per browser; iPhone only from the home screen) subscribes through the service worker `/sw.js`; every bell notification is then also pushed (`apps/cms/src/lib/web-push.ts`, `web-push` 3.6.7, VAPID keys, DEPLOYMENT §6.5d), in the browser's language, a result without its score for a reader who hides scores (`notify.hideScores`, copied from the anti-spoil default); a subscription the push service drops (404 / 410) is deleted. 🟠 migration `20261125_141612_push_subscriptions`. Off until the VAPID keys are set. **Game badges (11-25):** every esport article card (lists, home, "Read next") shows over its cover's top-left corner the game (CS2, LoL, Valorant, R6 Siege, Rocket League, else the game's name) and "Transfers" / "Mercato" for roster news (`components/EsportBadges.tsx`, `esportGameOfSlug`; since 11-27 inline next to "Esport" in the home page's Top stories too, `inline`, never blurred), so an "All games" list reads at a glance; one colour per game (`ESPORT_GAME_BADGE`, also on Results, Calendar and Tournaments), the Mercato label quieter. Tabs since 11-25: News, Transfers, then Results, Calendar, Tournaments. **Tournaments and brackets (11-25):** a *Tournaments* tab (`/esport/tournaments`, by game `/esport/tournaments/cs2`): the events on now, lately or this week (big ones S/A/B first, then the others), each with its stages; one page per stage at `/esport/tournaments/<PandaScore slug>` with its bracket (a column per round, each match level with the two it comes from, upper / lower bracket / grand final apart), or for a Swiss or group stage its standings (qualified / eliminated on the CS2 Major stages) and rounds, the event's other stages as chips, links to its results and upcoming matches; Results and Calendar link each event and stage there. The sync fetches `GET /tournaments/{id}/brackets` (+ `/standings` without a bracket) for the tournaments with a new or changed match, then the never-fetched, 12 a run at most (~150 requests an hour more, `refreshStructures`), stored as `structure` on Esport tournaments (🟠 migration `20261125_104446_tournament_structure`: slug, serieId, hasBracket, structure, structureAt). With scores hidden the bracket and standings are blurred behind "Show the results" (`SpoilerZone`). `GET /api/esport/raw?tournament=<id>&kind=brackets|standings|tournament` (editors) shows PandaScore's answer. **By game (11-25):** chips All games / CS2 / Valorant / LoL / R6 Siege / Rocket League under the tabs of News and Mercato (`components/EsportGameFilter.tsx`), one cached page per game: `/esport/cs2` (paginated, `?page=` rewritten by the proxy) and `/esport/transfers/cs2`; an article counts for a game by its main game or *Also covers* (`ESPORT_GAME_SLUGS` in `lib/esport.ts` maps each to its CMS game slugs); the tabs keep the game (Mercato → `/esport/transfers/cs2`, Results and Calendar → `?game=cs2`); any other game or section is a 404; in the sitemap. **Phase 3 ✅ (recap, 11-24):** every morning from 8 am Paris, yesterday's finished matches in the tiers of *Scout settings → Esport recap tiers* (S and A by default; **S, A and B in production** since 11-24, Alex's choice) become one draft, "Esport results: Monday, November 23", sent to Discord like every draft (`src/esport/recap.ts`: a story with one item from the inactive source "Esport results (PandaScore)" whose text is the results; the draft pipeline doesn't read our own page). No big match: no recap. Off: untick *Morning esport recap*. Since 11-25 each group or Swiss stage also gets its standings (wins-losses over the whole stage: 2-0, 1-1, 0-2…, qualified / eliminated for the CS2 Major stages) in the intro and as a list; the first recap (Stage 1, day 1, article 297) was fixed by hand. 🟠 migration `20261124_153105_esport_recap`. **Phase 4 ✅ (sorting, 11-24):** triage gives each esport story a kind (*Esport kind* on Scout stories: transfer, final, result, tournament, other); a transfer's draft gets the tag `transfers` (FR "Mercato", created on first use) so it lands on `/esport/transfers`; a plain **result is never auto-drafted** (the morning recap covers it; a final or a title still is; since 11-25, Alex's choice, so is a team qualified or eliminated in a big event, kind `qualification`, 🟠 migration `20261125_131622_esport_kind_qualification`, as a spoiler; since 2026-12-02 the triage prompt insists that a plain win at a Major (an opener, a move to another Swiss pool) is a `result`, and `result` when in doubt, while every knockout match of a big event (quarterfinal, semifinal, lower bracket) is a `qualification`, after G2-Vitality, FUT-MOUZ, Spirit-Astralis and Falcons-100 Thieves each got an article on the first day of Stage 3; those 4 and 3 older ones (articles 462, 458, 457, 456, 361, 271, 272) were deleted, Alex's call, their matches being in the recaps); tournament news stays news. New feeds Dexerto LoL, Dexerto Rainbow Six, Dexerto Rocket League (count as Dexerto in the outlet bonus) and esports.gg (42 feeds); Sheep Esports, Dot Esports and esports.gg's per-game feeds refuse the scout (403), siege.gg / Inven Global / lolesports have no feed. The 11 older roster articles were tagged by hand on 11-24 (list OKd by Alex; tag id 139), and the scout's own "Roster Moves" tag (FR "Mouvements de rosters") merged into it: removed from its 14 articles and deleted, `/tag/roster-moves` → `/tag/transfers` (308, `next.config.ts`), and the draft model can no longer create a roster tag (`ROSTER_TAG_WORDS` in `draft-prompt.ts`). 🟠 migration `20261124_160303_esport_kind`. Since 2026-11-30: Dota 2 as a sixth game, competitions, teams and players from tier S to C (see §1) |
| 5. Event mode | ✅ built 2026-11-12 (migration `scout_events`), first real use at The Game Awards (Dec 10, 2026, 5 pm PT = 2 am Paris on the 11th). **Rehearsal mode** 2026-11-18 (🟠 migration `live_rehearsal`; first rehearsal on production the same day: cards, publish, undo, stop, recap all fine; fixed after it: a console the site doesn't know, like a PS6, is now created as a console page and linked (see *Console pages*), and a family alone keeps the date without consoles instead of leaving "PC" alone, and the recap names each game under one heading only): `/live start … test:True` runs every step for real (Sonnet, cards, Publier, undo, stop, recap) but its articles stay drafts, it creates or changes no game, and *Supprimer la répétition* deletes what it made. **To do before The Game Awards: a rehearsal on production** (`DEPLOYMENT.md` §11, *Rehearsal*) | `/live start <name> [image]`, `/live add <text + links>` (or `#3 …` to correct or complete entry 3), `/live image`, `/live stop`, `/live status` on Discord. One live article, short entries newest first (headline, one or two sentences, trailer and official links, link to the game's page), updated every 5 min from the editor's notes and the feeds, repeats merged, entries completed as new facts come in, new games get their page. First version validated by "Publier le live", then updates go live by themselves with "Annuler cette MAJ". On stop: "the show is over" and a recap article drafted for validation, its card listing what *Publier le résumé* will change in the games library (🎮 Fiches jeux). Live and recap calls check the monthly budget only (the daily cap, shared with drafts and translations, must not stop a show); a failed update is retried on the next run and posted on Discord (once per error per half hour). Discord split into channels (2026-11-18, `DEPLOYMENT.md` §11): `#scout-news` (digests, drafts, V2), `#scout-conferences` (everything `/live`, `SCOUT_DISCORD_LIVE_CHANNEL_ID`), `#scout-alert-budget` (`SCOUT_DISCORD_BUDGET_CHANNEL_ID`), `#scout-weekly-report` (weekly report, `SCOUT_DISCORD_REPORT_CHANNEL_ID`), `#moderation` (comment reports, its own webhook); an unset channel falls back to `#scout-news`. `DEPLOYMENT.md` §11 |

**Timeline to GTA VI (Thu Nov 19):**

- ✅ Nov 10: step 1 and step 2 live, bot set up, default author *Akavish*,
  feed statuses checked (all fine).
- ✅ Nov 10-11: the whole chain tested by hand from the "Rédiger…" menu: a
  draft, a *Modifier* (V2 as a reply), *Rejeter*, and *Publier* on a real
  story (Fairgames, its cover added in `/admin` afterwards). Fixed on the way:
  Sonnet 5.5 refusing forced tool calls, drafts without images (now a cover
  and official videos on every draft), category pages slow to refresh
  (on-demand revalidation, `REVALIDATE_SECRET` set on both apps).
- Nov 12-14: digests only. Note the stories that should have scored higher or
  lower. Draft one story with an official source (ideally a trailer) to see the
  new media on a real case: cover and its origin on the card, *Watch* links,
  *Modifier* with an image URL only.
- Nov 14 (after the Worlds final): update the Worlds article (id 9) with the
  result.
- Nov 14-15: review, from the weekly report (Discord, Saturday 8 am, or
  `cms.akavish.gg/api/scout/report`): stories per day at each threshold,
  score spread, cost, and how many automatic drafts were published or
  rejected. Already noted: the grouping split one story in two (Fairgames at
  80 and 76), and many single-source stories score 33. Tune the threshold and
  `maxDraftsPerDay`. Done early on Nov 13 from Alex's review of the day:
  +8 per extra outlet (cap 24) instead of +5 (cap 20), since news carried by
  3-5 outlets sat at 55-57 all day and was never drafted; the triage guide
  ranks big esport playoffs and finals with a top team, star statements and
  top-team roster changes at 60-75 (routine matches stay below 40); every run
  rescores the last 24 h of stories so the change applied at once. Esport
  results proper wait for step 4 (daily recaps, not one article per match).
  ✅ Nov 14, review done (weekly report + a backtest of the week's 1,175
  stories against Alex's decisions: 40 drafts, 31 published, 9 rejected, 1.49 $
  for the week). "V3": outlets not feeds (IGN France = IGN), outlet bonus
  only from significance 40 (blocks widely relayed minor news), HLTV and
  VLR.gg official for esport, esport drafts from 50. Nov 23, from Alex ("HLTV
  news weigh less than VLR's"): the model had filed 10 of HLTV's 58 stories as
  "news" (VP sign Patsi, PGL invites, the 2028 Major), against 1 of VLR's 54,
  so they missed the esport scoring; a story only HLTV or VLR carry is now
  esport (`decide` in `triage-prompt.ts`), and the prompt says so. Halving platform sites
  (Push Square, Pure Xbox, Nintendo Life) was tried and dropped: it cost two
  drafts Alex liked. The 6 "Doublon" rejections were all drafted on Nov 11
  before the duplicate check went live (17:32 UTC); none since, and it set 3
  aside by itself. Threshold stays 60, `maxDraftsPerDay` 20 (a busy day is
  18-20 at or above it). Same day, from Alex: the Nvidia CEO investigation
  (5 outlets) should have been drafted; the model had rated it 35, "not about
  games". The triage guide now ranks high-profile stories about the leaders
  and big companies of games and gaming hardware (CEO scandals, lawsuits,
  regulators, bosses leaving, console and GPU prices) at 60-75, rather than
  loosening the significance-40 rule.
- ✅ Nov 16, running-in check (since V3 on Nov 14): 8 drafts, 7 published,
  1 rejected by Alex ("Pas pertinent"), none needing a V2, all with a cover,
  about 0.25 $ a day. Quiet weekend: 8 of 107 new stories at 60 or more. But
  the duplicate check set aside 10 stories, and 5 of them wrongly: its own
  reason said "new event, not a duplicate" while it still gave the closest
  article's id (FURIA winning the BLAST Rivals final, BLG winning Worlds,
  two semifinals and a live, all against the article on an earlier match or
  the preview). Fixed: the answer now has an explicit `is_duplicate`, reason
  first, and only `true` sets a story aside; the guide says another match or
  the result of a previewed event is new news. Near miss to watch: "Jensen
  Huang weighing a return as Nvidia CEO" at 57.
- ✅ Nov 16, from a reader: in release lists, a bold "February 4: Metro 2039"
  read badly. Lists now start with the game in bold, then " · " and the short
  date ("**Metro 2039** · Feb 4"); the two articles concerned (2027, rest of
  2026) were fixed in place, the draft prompt asks for it and `toLexical`
  turns a leading `**Name**` of a list item into bold. Dates stay in English
  formats until the French version (i18n).
- ✅ Nov 11: `draftsEnabled` ticked (threshold 60, `maxDraftsPerDay` 20).
- Nov 23: threshold 60 → **50**, Alex's call for more news (the week's report:
  ~8.7 stories a day at 60, ~13.7 at 50; 87 % of drafts published). Esport
  stays at 50 (Alex): 10 under the threshold but never below 50
  (`ESPORT_MIN_THRESHOLD`). Raise it again if the rejections climb. Same day:
  the PGL Major Singapore guide (format, dates, teams) scored 46 and Alex
  wanted it, a small cup final (Tipsport RUSH Brno, 40) not: the triage guide
  now rates a big event's format and schedule 60-70; small results wait for
  step 4's daily recaps.
- Nov 11-18: running-in with automatic drafts.
- ✅ Launch article ready (Nov 11): "GTA VI is out" (id 20), scheduled for
  Nov 18, 11:00 UTC (midnight in New Zealand, the first unlock; Rockstar:
  "midnight local time … in all regions"), `featured` already ticked so it
  becomes the lead by itself.
- ✅ Nov 18-19: `maxDraftsPerDay` to 40 for launch day, back to **25** on
  Nov 20. `featured` unticked on "GTA VI: everything we know" (id 5).
- ✅ Dec 1: `maxDraftsPerDay` to **50** (Alex): the 25 were used up by
  4 pm (11 of them just after midnight, the evening's leftovers) and 12
  stories above the threshold waited, NAVI's Stage 3 qualification among
  them. Real cost on Dec 1: ~0.03 $ a draft (Sonnet) + ~0.013 $ its
  translation when published.

**AI transparency:** articles drafted by the scout carry `aiAssisted`, which
shows a one-line note under the article (web and app): "Researched and drafted
with AI assistance, then fact-checked, edited and approved by an Akavish
editor, who is responsible for it." Untick it if you rewrite the piece
yourself. Never claim a scout draft is human-written. `/terms` and
`/fr/conditions` say drafts may be AI-assisted and are always approved by a
human (EU AI Act art. 50).

---

# 🅿️ Parked — good ideas, deliberately not now

Kept here so they aren't lost. Each one only pays off with **content and
readers**, which the site doesn't have yet — revisit once publishing is regular.

| Idea | Why it waits / what it depends on |
| --- | --- |
| Newsletter: the digest | Sign-ups are live since 2026-11-09 (see §1); what waits is **sending** issues: a digest template with the per-subscriber unsubscribe link (`unsubscribeUrl(id)` in `apps/cms/src/lib/newsletter.ts`) and a `List-Unsubscribe` header, sent to `status: confirmed` only. Resend's free tier is 100 emails/day, so a list past ~100 needs its paid plan or batched sends. The AI scout can feed it Also: the confirmation email and the issues in the subscriber's language (French sign-ups from /fr), since the site is bilingual (2026-11-16). |
| Analytics review | Vercel Analytics is collecting; reading it means something once there's traffic |
| Google Reader Revenue Manager | Google's paywall / contributions / newsletter sign-up tool (Publisher Center). Not used: its snippet (`swg-basic.js` on every article) adds a Google script and its cookies, so it needs a consent banner and a privacy update first. Only if Akavish ever charges for content or asks for contributions (2026-11-18) |

---

# Backlog — everything left to do

Grouped by area. Rough priority: **P1** = needed before a public launch ·
**P2** = strongly wanted soon after · **P3** = nice-to-have / later.

## 1. Website (public frontend — `apps/web`)

### Pages & navigation

| Pri | Item                         | Notes                                                                                       |
| --- | ---------------------------- | ------------------------------------------------------------------------------------------- |
| ✅  | Newsletter sign-up           | Done (2026-11-09). Form in the footer of every page and at the end of articles: email + unticked consent box + honeypot, `/api/newsletter` (5/min per IP) → CMS `/api/newsletter/subscribe`. **Double opt-in**: a confirmation email (`lib/emails/newsletter-confirm.ts`), nobody is subscribed until they click it (`/newsletter/confirm`). Same answer whether the address is new, pending or already in, so the form can't reveal who's subscribed; one confirmation email per address per 10 min. Unsubscribe (`/newsletter/unsubscribe`, asks for a click) **deletes** the row; unconfirmed sign-ups are deleted after 30 days. Confirm token stored hashed; unsubscribe links are HMAC-signed with `PAYLOAD_SECRET`. `subscribers` collection, admins can read (editors could until 2026-11-13), nobody can add. `/privacy` (EN + FR) and the processor list updated. Tested end to end in production on 2026-11-09 (real sign-up, confirmation email via Resend, confirmed in `/admin`). Sending issues: 🅿️ Parked |
| ✅  | Single article polish        | Done — reading time in the byline, share row (X/Reddit/Bluesky/WhatsApp + native share sheet + copy link), "Read next" suggestions and prev/next navigation |
| ✅  | Auto-post each article on the socials | 2026-12-08, 🟠 migration `20261208_102306_social_posts` (additive: `social-posts`, global `social-settings`). Every article is posted once, 2 to 3 minutes after its first publication (never corrections, live updates or esport results), in English: Discord (public channel, webhook), Facebook Page (link post), Instagram (a card image: cover + headline, "link in bio"), TikTok (the same card without logo nor link, only when a visibility is picked in the TikTok block of the Discord draft card, which follows TikTok's content sharing guidelines; an article published another way gets a TikTok card of its own). X ready but off (*Social settings*: score ≥ 80, 20 $/month). Accounts created by Alex the same days (Facebook Page and Instagram in the business portfolio *akavish.gg*, Meta app *Akavish Social* Live with a system user token, TikTok app *Akavish* with Login Kit and Content Posting API, domain verified, X account). Each post is recorded (URL or error), reported in the scout channel, retried on request (`POST /api/social/post`). The footer and `/contact` link the new accounts (X and YouTube now `@akavishgg`, Instagram and TikTok `@akavish.gg`, the Facebook Page), and the articles' publisher carries them as `sameAs` (`lib/site.ts`, 2026-12-08). An article's share image (`og:image`, what Facebook, X, WhatsApp or Discord show for a link) is now its cover with the headline, drawn by the CMS (`/api/social/og/:id.jpg`), instead of a black card with the title (Alex, after the first Facebook post had no picture). `apps/cms/README.md` → Social networks, `DEPLOYMENT.md` §13 |
| ✅  | Instagram posts spaced out | 2026-12-09 (Alex: the account was blocked until a check after the reposts, ~20 posts in a few hours, 8 in one minute; "disons 5 min"). 5 minutes at least between two Instagram posts, a post too soon put off to its slot (row `queued`, an Instagram-only job then), manual retries included. Facebook, Discord unchanged. `apps/cms/README.md` → Social networks |
| ✅  | TikTok in draft mode | 2026-12-18 to 12-21, 🟢 CMS only. TikTok refused the app for production ("internal use": an app posting to its own account only can't pass), so no audit. Drafts instead: the card goes to the Akavish account's TikTok inbox (`MEDIA_UPLOAD`, `video.upload`, Sandbox keys, `cms.akavish.gg` verified in the Sandbox), Alex posts it from the app. It works, the draft just takes a long while to open after the notification (tapped too early: "Something went wrong"). Since 12-21 it goes like the other networks (Alex: no extra step on "Publier"): no TikTok block nor preview on the Discord cards, every article posted is sent as a draft with its TikTok text. Visibility, comments, music and disclosure can't be preset for a draft (TikTok honours them for Direct Post only). TikTok ticked again in *Social settings*. Direct Post kept behind `TIKTOK_MODE=direct`. `apps/cms/README.md` → Social networks, `DEPLOYMENT.md` §13 **2026-12-23:** 5 minutes between two drafts, like Instagram (`TIKTOK_GAP_MS`): drafts sent back to back (articles published in a row) failed on TikTok's side; one too soon waits for its slot (`queued`, a TikTok-only job) |
| ✅  | Events calendar | Done 2026-11-27 (idea from a friend of Alex). `/conferences/calendar` (`/fr/conferences/calendar`), a *Calendar* tab next to the Conferences recaps (`components/ConferencesNav.tsx`): on now, coming up by month, past events with our recap. Each with its kind (showcase, awards, expo, industry conference), place, start in the reader's time zone (or the date alone, or the days of a multi-day expo), a countdown ("In 13 days", in the reader's zone), *Watch live*, *Official site*, *Read our recap*; schema.org `Event` for the upcoming ones, in the sitemap. CMS collection **Events** (name, kind, start, *time known*, last day, place, stream, official site, recap article, one line EN + FR), public read, pings the `events` cache tag; 🟠 migration `20261127_092722_events`. Logic in `lib/events.ts` (tested), list in `components/EventsCalendar.tsx`. Filled on 11-27: The Game Awards 2026 (Dec 10, 5 pm PT), GDC 2027 (Mar 1-4), gamescom 2027 (Aug 23-29), Tokyo Game Show 2027 (Sep 16-20), and the 33 past conferences with their recaps (date only). Since 2026-12-01 the scout adds them itself: a story announcing a showcase's date is news and carries the event, added (or completed) on *Publier* (🟠 migration `20261201_132719_scout_event_facts`; the first case, the Devolver Direct of Dec 3 filed under Conferences, was moved to News and its event and the PC Gaming Show's added by hand) |
| ✅  | Release calendar | Done 2026-11-27 (idea from a friend). `/games/releases`, a tab next to the library (`components/GamesNav.tsx`): every upcoming release, one card per release (a later port is its own), under its month, quarter, year or TBA, soonest first (a firm date before the vaguer period around it), then the last six months' releases latest first, and a link to the older ones in the library; console filter in the browser (`?platform=ps5`). Logic in `lib/release-calendar.ts` (tested), list in `components/ReleaseCalendar.tsx`; same data as `/games`, in the sitemap |
| ✅  | My games tab and Follow feedback | Done 2026-12-02 (a friend's review: he followed a game and didn't see what it did). `/games/followed`, a third tab in Games (`components/GamesNav.tsx`): the reader's followed games and their latest 12 articles, the list that only lived on `/account`; signed out, what it's for and a sign-in button. Personal: rendered per visit, `noindex`, not in the sitemap; `/games` and `/games/releases` stay cached. Right after a click on Follow, the game page says "Added to My games: see its news" with the link (`FollowButton`) |
| ✅  | Loading bar between pages | Done 2026-12-02 (same review: "wait and blink into the new page"). Links stopped prefetching on 2026-11-30 (the Vercel bill), so a click waited for the server with nothing on screen. `components/NavigationProgress.tsx`, in the layout: a click on a link to another page of the site shows a thin bar at the top (`LoadingBar`, still under `prefers-reduced-motion`) until the path changes (15 s at most). First done as `app/[locale]/loading.tsx` and pushed: wrong URLs answered 200 instead of 404 for about an hour (`/news/cs2`, `/esport/fifa`), the e2e tests caught it, fixed the same day; the gotcha below already said so. Costs nothing |
| ✅  | Esport and events schedules read like calendars | Done 2026-12-02 (the same friend: "pas un calendar, juste une liste verticale"). *Calendar* is now **Programme** / **Schedule** (`/esport/calendar`, `/conferences/calendar`, URLs unchanged). Esport: a strip of the week's days above the matches (today marked, how many matches each, a click shows only that day; `dayCounts` in `lib/esport.ts`, tested), in place of the day menu (kept on Results). Events: the next 12 months in a strip, empty ones too, each with its count and a link to its part of the list (`monthStrip` in `lib/events.ts`, tested) |
| ✅  | Competitions: open when few, stages without a bracket as text | Done 2026-12-02 (same review: tiers are one more click when a game has few competitions; stage chips looked like buttons that go nowhere). A game with 80 competitions or fewer shows them all open, tier C and the older ones included (`opensAll`, `OPEN_ALL_MAX` in `lib/esport-competitions.ts`; LoL 71, Valorant 42, R6 38, Rocket League 20 open; CS2 206 and Dota 2 96 stay folded, like *All games*). 80 rather than the 30 first agreed: 30 opened Rocket League only. LoL's page goes from ~230 to ~400 KB. A stage without its bracket page is plain grey text, no chip |
| ✅  | Esport descriptions | Done 2026-12-02, 🟠 migration `20261202_103059_esport_descriptions` (additive). A friend found the player pages empty. Every player, team, competition and edition gets a short description in English and French under its title (and as its meta description), written by Haiku from Akavish's own data only: no scraping, nothing the model "knows", never a winner (anti-spoil), and too few facts means no description. New ones and changed facts (a transfer, a roster) within minutes, the ~29,500 existing ones in about 5 hours (500 every 5 minutes, 10 at a time, since 2026-12-02 noon; 50 before, which meant two days); same facts, no new call. ~0.00021 $ each (measured on the first 50; 0.00015 was the estimate), ~6 $ for the catch-up, under 1 $ a month after; own cap (10 $/month). Prompt v2 the same day (no "rated by Akavish", a competition isn't always a league), then v3 (the level plainly: v2 wrote "rated tier C by the esport data provider"): `PROMPT_VERSION` in each key, so those written with an older prompt are written again first. Writes don't revalidate the pages: each picks its description up on its timer. CMS `src/esport/descriptions.ts`, web `lib/esport-description.ts` (`apps/cms/README.md`). Brackets were already kept since 2026-11-24 (nothing to do) The job stalled from 13:22 that day: Payload's `not_like` (meant to find the descriptions of an older prompt) matched every doc, so each run took the same 473 up-to-date competitions and wrote nothing; then a text range on the key, which the CI's Postgres sorted differently (collation), so the CI failed and Railway, which waits for a green CI, skipped the deploy. Now no query on the key at all: an older prompt's description is redone at its re-check (a week, a day for editions); the int test checks a second run looks at nothing. On the way, 5 calls at once instead of 10, and the release of unfinished runs takes any unfinished one past 20 minutes (or older than the server), failed or not. The admin lists show a *Description* column to follow it. **Wording** (same evening, Alex OK): ~1,000 English texts said "rated tier B" / "rated at tier B on Akavish", the editions said "a Dota 2 series" (PandaScore's word) and the French "cagnotte"; the prompt now bans them, an edition's facts say `edition`, and those texts are written again (editions at their daily re-check, teams and competitions cleared by hand, ~1 $ in all). |
| ✅  | Esport competitions, upcoming and past | Done 2026-11-27, 🟠 migration `20261127_141516_esport_competitions` (additive), step 1 of the esport pages (idea from a friend, 2026-11-26; Alex: "comme la page du PSG sur Foot Mercato"). A *Competitions* tab (`/esport/competitions`, `/esport/competitions/<game>`): editions on now, coming (PandaScore lists one about a week ahead) and just finished (S and A, 45 days) with their winner, stages, dates, country and prize pool, then every competition tier S / A / B with its last winner (older ones folded). One page per competition (`/esport/competitions/<slug>`, `cs2-pgl-major`, `lol-worlds`): this edition, the palmarès (every past edition with its winner; qualifiers and regional stages folded), its news. Winners follow anti-spoil (*Winners and eliminated*, revealed one by one: `ChampionReveal`, `.akv-champ`). CMS: `esport-leagues`, `esport-series`, `esport-teams` filled every hour by `esportCompetitions` (`src/esport/competitions-sync.ts`, ~20 PandaScore requests; the whole history at a game's first run, ~35 requests: 1,232 editions, 186 competitions, 343 winners on 2026-11-27), all on the free plan (tested by hand on the real API first). Articles get *Esport competitions* (`esportLeagues`), ticked automatically from the title and tags (else the excerpt) by name, alias (editable on the competition) or a recent edition's name ("Singapore Major", "IEM Beijing", "Valorant Champions"), on create and first publish; the history run ticks the published ones once (35 of 45 in a dry run on production titles). The article page shows them as chips linking to the competition. Not done: the editions announced months ahead (not in PandaScore: see below), links inside the article text (with the team pages) **Tournaments merged in** (2026-11-27, Alex: "c'est quoi la diff entre competitions et tournament ? c'est confusing"): no Tournaments tab any more. A competition (PGL Major) has editions (Singapore 2026) and an edition stages (Stage 1, Playoffs), each stage with its bracket page (`/esport/tournaments/<slug>`, kept, linked from its edition, with "← PGL Major: every edition" back up); the tier C / D tournaments of the week fold at the bottom of Competitions; `/esport/tournaments` and `/esport/tournaments/<game>` redirect (308) to Competitions |
| ✅  | Esport team pages (step 2)   | Done 2026-11-27, 🟠 migration `20261127_155158_esport_teams` (additive; the teams' slug becomes ours, PandaScore's kept as `panda_slug`). One page per team (`/esport/teams/<slug>`, `cs2-vitality`, `lol-gen-g`), like the game pages: roster now (nickname, real name, country, role; no photo), next matches and last results (anti-spoil), titles (the editions it won; won in the last 60 days masked while winners are hidden), roster changes (periods with the same players, who joined, who left), every competition played with its lineup, news, follow button. Free plan: PandaScore's tournaments carry each team's registered players then (`expected_roster`), so the history goes back with the competitions (2,256 teams, 15,966 lineups in a dry run on the real data); the current roster from `/teams`. Team names link to their page on Results, Calendar, palmarès and team pages. Articles get *Esport teams* (`esportTeams`), ticked like the competitions (43 of 45 production titles in a dry run), chips on the article page |
| ✅  | Esport player pages (step 3) | Done 2026-11-27, 🟠 migration `20261127_162421_esport_players` (additive). One page per player (`/esport/players/<slug>`, `zywoo`, `faker`): nickname, real name, country, role (no photo), team now (the roster's, else the latest lineup's within a year), its next matches and last results, career team by team, titles (the editions its team won with it), every competition played with its teammates, news. `esport-players` (9,485 in a dry run on the real data) and each lineup's `members`, all from the lineups and rosters already read (free plan). Names link to players on team pages and between teammates; articles get *Esport players* (`esportPlayers`, chips, links in the text), a plain-word nickname only with its team named. Per-match stats stay for PandaScore's paid plan. Fix the same day: the first teams history ran twice at once (345 teams got `cs2-vitality-3455`-style slugs): the job now skips itself while another run is on, and a history run repairs those slugs |
| ✅  | Esport names everywhere      | 2026-11-30, 🟢 no migration (Alex: "possibilité de chercher, de cliquer partout, rétroactif et futur actif"). The search (header suggestions and /search) finds teams, players and competitions ("vitality", "zywoo", "worlds"; `searchEsport`). An article's competitions, teams and players are found in its whole text, not only its title and excerpt, and added on every save that changes it; every mention in the text links (not just the first); team names link on brackets, standings and the teams list of a stage too. Fixes: "1win" (PandaScore writes "1WIN", and the team plays the Major as THE ONE: alias "1win" on THE ONE, the more recent of two same-named teams wins), "Spring" / "Zeus"-style nicknames need their team named, old team and player addresses with the PandaScore id appended (the 2026-11-27 slug bug) redirect instead of a blank page. Every published esport article retagged once (`POST /api/esport/retag`) |
| ✅  | Esport edition pages and the page's own bar | 2026-11-30, 🟠 migration `20261130_111608_esport_editions` (additive). Alex: "si tu parles d'IEM on peut cliquer sur IEM et ça redirige vers tous les IEM. Mais si tu parles d'un précis, si on clique ça redirige vers le précis", and on a team page "la barre concerne ce qui est lié à zywoo". **One page per edition** (`/esport/competitions/<competition>/<edition>`, `cs2-iem/cologne-major-2026`): dates, place, prize pool, winner (anti-spoil), its stages (each to its bracket), the teams with their registered lineup (team and player links), its news, follow; in the sitemap (the last three years). A precise edition named anywhere now leads there: titles and competitions played on team and player pages, the palmarès, the edition cards, the stage page's way back up ("← IEM Cologne Major 2026") and **the article text**: "IEM Cologne 2026" → that edition, "IEM Cologne" alone → the latest Cologne, "IEM" → every IEM (the longest name wins; a yearless name never takes "IEM Cologne 2024"). CMS: each edition gets `editionSlug`, `path` and `linkNames` (its names: dated, "IEM Cologne 2026" for "Cologne Major 2026", the yearless ones only for the latest edition; a dated name two editions share goes to neither), computed by the hourly sync (`editionLinks`); articles get *Esport editions* (`esportSeries`), found in the text like the rest. **The bar under a team, player, competition, edition or stage header** is no longer the whole game's tabs (News, Transfers, Results… pointed at all of CS2): a breadcrumb (Esport › CS2 › Competitions › IEM › Cologne Major 2026) and the page's own sections (team: Roster, Matches, Titles, Roster changes, Competitions, News), then the anti-spoil switch. Per-player stats (rating, K/D) stay for PandaScore's paid plan. **2026-12-03:** "VCT China" linked to China Kickoff 2026 (the city rule took "China" for a city): a region then a phase is no longer a city, 260 editions lost such a name, and the 4 articles tied that way (485, 454, 338, 337) are untied by hand |
| ✅  | Esport Teams and Players tabs | 2026-11-30, 🟢 no migration (Alex: "dans esports je veux bien rajouter un onglet teams … on peut sélectionner le jeu et tout rechercher", then "idem un onglet joueurs"). Two tabs after Competitions: **Teams** (`/esport/teams`, `/esport/teams/<game>`): every team of a tier S, A or B competition in the last 13 months (~470), by level then name, logo, country, current roster, a search in the page (name, acronym, alias, a player's nickname: "zywoo" → Vitality). **Players** (`/esport/players`, `/esport/players/<game>`): every player of those competitions (~2,300) by their team's level then nickname, real name, team, country, role, 60 at a time per level, a search (nickname, real name, alias, team). Game chips like the other tabs, both in the sitemap; a team page's breadcrumb goes through Teams. Logic in `lib/esport-team-directory.ts` and `lib/esport-player-directory.ts` (tested; their own name order so the server and the browser agree), lists in `components/esport/TeamsDirectory.tsx` and `PlayersDirectory.tsx`. Some teams have no roster yet (PandaScore's `/teams` lists none, e.g. THE ONE): their page still shows the latest lineup |
| ✅  | Esport tier C | 2026-11-30, 🟢 no migration (Alex: "OK rajoute C alors, pour tous les jeux"; D left out: amateur cups, thousands of near-empty pages). Competitions, editions, teams, lineups and players now come from tier S to C for the five games (`BIG_TIERS`, `filter[tier]=s,a,b,c`): CCT, ESEA Advanced, regional leagues, academies. Over 13 months: +632 stages, ~+715 teams, ~+3,500 players; still the free plan (~20 more requests an hour, ~60 once for the history, read by the first run after the deploy). On the site tier C is folded: *Tier C: on now and coming* and *Tier C competitions* on Competitions, the tier C level of the Teams and Players tabs (open when searching); the smaller tournaments of the week are tier D only. Not in the sitemap (thinner pages: teams, players, competitions and editions of tier S to B only). Articles: a tier C team isn't found by a plain-word name ("Rebels"), a same-named team or player of a higher tier wins |
| ✅  | Esport news for LoL, R6, RL | 2026-11-30, 🟢 (Alex: "je n'ai jamais de news de LoL, de R6, de RL, ni transfers, ni news"). Since 11-11 the 65 esport articles were 36 CS2, 25 Valorant, 4 LoL, 0 R6, 0 RL: the Dexerto per-game feeds added on 11-24 had moved (`/feed/category/<game>/`, followed as a redirect) and post every few weeks (LoL's latest 3 weeks old, R6 August, RL September), so nothing fell in the scout's 48-hour window. Added **Strafe** (every scene, LoL rosters LCK / LCS / LEC, counts as a scene source like HLTV and VLR.gg) and **Hotspawn** (CS2, Dota 2); Dexerto URLs updated. R6 and RL stay thin: no regular feed the scout may read (siege.gg, Shift RLE, Octane: none; Reddit excluded) |
| ✅  | Dota 2, sixth esport game | 2026-11-30, 🟠 migration `20261130_140119_esport_dota2` (adds `dota2` to the 7 esport game enums). Everything the five others have: News and Transfers (`/esport/dota2`, CMS game *Dota 2*, `dota-2`, created), Results, Calendar, Competitions with editions and brackets (tier S to C, ~170 stages a year, history ~13 pages, free plan), Teams, Players, follows, anti-spoil game choice, game badge (crimson). Scout: Dota 2 in the triage prompt (The International, Riyadh Masters, PGL Wallachia, BLAST Slam, DreamLeague, ESL One), sources Dota 2 Steam news (official), Dotabuff, Hotspawn, Strafe. News stay thinner than CS2's: no HLTV-like feed for Dota (Liquipedia excluded, Dot Esports and esports.gg refuse the scout) |
| ✅  | Vercel bill: lighter esport pages | 2026-11-30, 🟢 (Alex: "ma consommation Vercel est gargantuesque", 16.46 $ of the 20 $ credit a week in, still rising on the weekend). Since the esport pages of 11-27, robots crawl thousands of pages day and night, each regenerated and cached at 150 KB to 2 MB. Done: links no longer prefetch (`LocaleLink` `prefetch` off unless asked); team and player pages cached 15 min, competition, edition and the three lists 1 h (articles still show at once: their tag); the Teams and Players tabs carry the first 60 per level, the rest, tier C and a search's rows come from `/api/esport-directory` (CDN, 1 h); the Competitions tab loads tier C and the older competitions when opened (pages 0.3 to 0.6 MB instead of 0.5 to 1.9); the esport retag refreshes the site once, not once per article. Observability Plus turned off by Alex (5.24 $ of events). Then: the player pages out of the sitemap (reachable from their team), AI training crawlers refused in robots.txt (GPTBot, ClaudeBot, CCBot, Bytespider, Amazonbot, Meta…; search engines and the AI search bots that link back stay allowed) |
| ✅  | Links inside the article text | Done 2026-11-27 with the team pages: an esport article links its teams and competitions (the ticked ones) where its text first names them, once each (every mention since 2026-11-30, editions too), never inside an editor's link (`lib/autolink.ts`, `LexicalContent` `links`), old articles too. Players with step 3 |
| ✅  | Search Console: esport editions' Event data | 2026-12-01, 🟢 (Google: "Missing field 'location'" on the edition pages' `SportsEvent`). Location (the country's `Place`, else a `VirtualLocation`), description, url, image, event status and organizer added. "Validate fix" started in Search Console by Alex the same day 2026-12-02: "Missing field 'url' (in 'organizer')", the organizer (the competition) now carries its page's URL. "Validate fix" for that one clicked by Alex on 2026-12-07. |
| ✅  | Sentry spans quota | 2026-12-01, 🟢: November used up the free plan's 5 million spans (traces at 10% on the web and 50% on the CMS, multiplied by the robots on the esport pages). Traces now at 2% on both; errors unaffected |
| P3  | R6 and Rocket League news sources | Strafe and Hotspawn cover them a little; Dexerto's per-game feeds post every few weeks. No other feed the scout may read (siege.gg, Shift RLE, Octane have none; Reddit excluded): look again from time to time |
| P3  | Competitions tab weight      | ~600 KB with the active competitions and the week's editions (the tier C and older ones already load on demand, except for a game with 80 or fewer, open since 2026-12-02: LoL ~400 KB): lighter if the bill asks for it |
| P3  | Last winner of the older competitions | The older and tier C competitions, loaded on demand since 2026-11-30, show without their last winner (the API route sends name, game, editions only) |
| ✅  | Trailers: the show named in a recap's headline | 2026-12-10, 🟢 (Alex: the Day of the Devs recap, article 635, had no trailer, "t'avais pas dit que tu l'avais corrigé ?"). The trailers come from the show's channel (found through Events), the platforms' and the games' companies'; Day of the Devs wasn't in Events and its indie publishers have no channel on record, so nothing matched. A recap now also looks for the channel its headline names (`channelFromHeadline`), and the YouTube quota is counted per Pacific day. The live mode (The Game Awards) finds the show's channel through its Events entry, as before. |
| ✅  | TGA recap and live page fixed | 2026-12-11, 🟢 CMS only (Alex, after publishing the TGA recap: the announcements and the trailers were two separate lists, "faire correspondre chaque annonce avec son trailer"). The live recap puts each trailer at the end of its announcement's line (`linkItemTrailers`, matched on the live entries' games and headlines), no more *Watch* list; a draft's showcase recap no longer repeats in *Watch* the trailers its lines carry. The live page's excerpt was the intro cut at 300 characters mid-sentence and rewritten every 5 minutes, its hook described the first announcement only: both fixed now (`liveExcerpt`, `LIVE_HOOK`). An article about one moment of a show ("opens with a GTA 6 performance by The Weeknd") was filed under Conference: triage and drafts now keep `conference` for a show as a whole (live or recap), one announcement or moment from it is filed by what it is. Fixed by hand in prod: the recap (article 706, 56 of 94 lines with their trailer, *Watch* removed), the live page's excerpt and hook (660), the GTA 6 opening article moved to News (669). `apps/cms/README.md` → Trailers |
| ✅  | Recaps: the games stand out | 2026-12-11, 🟢 CMS only (a QA friend of Alex on the TGA recap: "indigeste", "le seul truc qui ressort c'est Trailer", the game names lost in the list; IGN as the example). Alex chose: the game of each line in bold, linking its Akavish page, and a discreet " ▶ Trailer" at the end; not the "biggest reveals" block with embedded videos. `highlightGames` in `src/scout/trailers.ts`, for the live recap (games of its entries), the drafts' showcase recaps (games in bold, pages from Games) and on demand (`POST /api/scout/trailers` with `search: false`), for this recap, future ones and the past ones (redone the same day). `apps/cms/README.md` → Trailers |
| ✅  | Recaps: the biggest announcements on top | 2026-12-11, 🟢 CMS + web (Alex: "go", after his QA friend: "en un coup d'oeil tu as direct les giga annonces", "un mix des deux", "un peu de spacing entre chaque jeu, limite une image en lien au jeu pas forcément besoin d'avoir un player"). A live recap opens with "The biggest announcements": the 4 to 6 announcements players care most about, shown as cards with their game's image (cover, else another of its images, looked up online when it has none), its name linking its page, the line and ▶ Trailer; then every other announcement under its heading, the biggest first, nothing left out. More air between the lines of every Conference article's lists. No video player (no third-party embed, nothing more to say in /privacy). `POST /api/scout/live-recap { event }` writes a live's recap again (title, excerpt, hook, cover kept): done for the TGA 2026 recap. Not done for the recaps imported in November (no live entries to pick from). `apps/cms/README.md` → Trailers |
| ✅  | Social posts: a retry button | 2026-12-22, 🟢 CMS only (Alex, after TikTok answered "System error" on the Roblox article: "quand un réseau échoue, ça rajoute un bouton, si plusieurs échouent, un pour chaque"). Under a 📣 Réseaux line, one "🔁 Relancer <network>" button per failed network; a click puts that network alone back in the queue and greys the button out, the run reports in a new line. Bot messages only. `apps/cms/README.md` → Social networks |
| ✅  | Social posts: never twice | 2026-12-15, 🟢 CMS only (Alex: the Luminosity article went out twice on Discord, Facebook and Instagram; duplicates deleted by hand). Two jobs for the same article ran in the same second (see "Jobs sometimes run twice": not one job run twice); both runs read "not posted yet" before either had posted. Each network is now taken by one run before anything is sent (`claimRow` in `src/social/post.ts`: the row made as "processing" under its unique index, or switched to it only from a status it may post from), the other run skips it. Tests: two runs at once post once; a post cut mid-way is retried by hand after 15 minutes. `apps/cms/README.md` → Social networks |
| ✅  | Social posts: covers with spaces in their name | 2026-12-17, 🟢 CMS only (Alex: "GTA 6 beaten in 21 hours…" failed on Discord, `400 {"embeds":["0"]}`). Its cover was uploaded as `Screenshot 2026-12-17 at 12.27.04.png`, and the R2 URL with raw spaces made Discord refuse the whole embed. The cover URL sent to the networks is now encoded (`encodedUrl` in `src/social/post.ts`, `%` already there kept). The failed post is retried by hand. `apps/cms/README.md` → Social networks |
| ✅  | YouTube videos played on the site | 2026-12-11, 🟢 web only (Alex: "mettre le player sur l'entièreté du site", rétroactif et future proof; "yes go"). Every YouTube link in an article (157 articles, 1,032 links at the time, EN and FR) plays on the site, nothing to redo in the articles: a *Watch* list becomes players (one, or two a row), a recap's biggest announcements play their trailer in the card (the game's image when it has none), any other link (" ▶ Trailer") opens the player over the page (a new tab or no JavaScript still goes to YouTube). Click to play: until then nothing comes from Google, the thumbnail is served from our domain (`/api/yt-thumb/<id>`, CDN-cached a year: the site's images aren't optimized by Vercel, an `i.ytimg.com` thumbnail would have shown every reader to Google), then YouTube's privacy-enhanced player (`youtube-nocookie.com`). `/privacy` EN + FR: a "Videos" paragraph and YouTube (Google) in the processors. No consent banner needed: nothing is loaded before the reader asks. `lib/youtube.ts`, `components/YouTubePlayer.tsx`, `components/VideoLink.tsx` |
| ✅  | Scout: a second look at odd merges | 2026-12-10, 🟢 (Alex: no card for NAVI's win over FUT, "le bot est arrêté ?"). The scout wasn't stopped: Haiku had filed HLTV's two reports under "Minecraft Switch 2 edition gets updated control scheme" and under G2's already published semi-final story. 9 of the last 250 merges were that kind of mistake (~3 %). An item sharing no key word with its story, or an esport item and story each naming two teams the other doesn't, is asked again in a second triage call (`oddMerge` in `triage-prompt.ts`). `apps/cms/README.md` → AI scout, Triage |
| ✅  | Game pages: description, time to beat, achievements | 2026-12-10, 🟠 migration `20261210_145452_game_details` (Alex: analysis first, then "past et futur proof", times updated with time). Every game page gets a description of ours (Haiku from IGDB's summary and Steam's store text, EN + FR, never copied, no plot past the premise, an editor's text kept when locked), its time to beat (IGDB players' times, main / + extras / 100 %, from 3 players; from 1 since 2026-12-21, IGDB's and Akavish's together, Alex: back to 3 if the site takes off) and its Steam achievements in Akavish rarity tiers (bronze to diamond by the share of Steam players; hidden ones veiled; the whole list on demand). PlayStation trophies and Xbox achievements: no official API, not read; HowLongToBeat: no API, its terms rule it out. The `gameDetails` task looks at new games, at release, then weekly the first year and monthly after. Credit "IGDB.com, Steam" on the page. Same day (Alex: "go"): an old game with no date in our library gets IGDB's first release day (`releasesFromIgdb`), never over a date we have. Then (Alex: "34004.5 h" on Meccha Chameleon) the time to beat is shown only when it holds up (`plausibleTtb`: single-player mode, main story under 100 h, + extras under 200 h, 100 % under 400 h, in order and proportion; 26 of the 160 shown were absurd: live-service games and troll submissions). The page *Star Wars: Knights of the Old Republic* was about the remake but matched the 2003 game: renamed *… Remake* (its ids, date, description cleared, looked at again), the old URL 308-redirected (`next.config`). `apps/cms/README.md` → Game pages |
| ✅  | Notify the followed games | 2026-12-08, 🟠 migration `20261208_161444_game_notifications` (additive: a kind of reader notification, a switch on Readers). Asked 2026-12-02 (Alex). A new article about a game the reader follows (main game or *Also covers*) lands in the bell and by push, one line per game while unread: "New article about Elden Ring", then "3 new articles about Elden Ring" leading to the game page; one per reader and article (an article covering several of their games counts for the first), not twice when a followed team already told them, never the morning esport results; a result article is blurred, its push says "Result hidden" under anti-spoil. Switch in Preferences (*Followed games*), on by default; the Follow button's hint says it. CMS `src/lib/game-notify.ts`. Then §7 |
| ✅  | A hook line on the cards | 2026-12-10, 🟠 migration `20261210_101330_article_hooks` (Alex: "pas de putaclic, mais inviter à cliquer", past and future proof). Under a card's title, a short honest line on what the article holds, in place of the excerpt cut with "…" (`hook` / `fr.hook` on Articles, editable in /admin). Written by the scout with each draft (shown on the Discord card), translated with the article; any article published without one, and the old ones (`POST /api/hooks/backfill`), get it from Haiku (`hookArticle` job). 64 characters at most, two lines of a desktop card, three lines allowed on the narrower ones (the first ones, 100 to 115 then 72, were cut: redone with `redo`; a longer answer is asked again once, then the shorter one is kept up to 80, three lines). Never over an editor's; bait refused (`cleanHook`); esport results too (blurred for readers hiding scores); always a full stop, a quotation left open is closed. The excerpt stays for SEO, RSS, social posts, search results and the article page. `apps/cms/README.md` → Hook line |
| ✅  | Clerk 7 | 2026-12-25, 🟢 web only. @clerk/nextjs 6.39 → 7.15 (Clerk Core 3; `@clerk/localizations` 4.30 already on it). One break in our code: `UserButton` lost `afterSignOutUrl`, so the redirect after signing out moved to `<ClerkProvider afterSignOutUrl>` (the home page in the reader's language, `app/[locale]/layout.tsx`); `SignOutButton redirectUrl` stays. Nothing else we use changed (`SignInButton`/`SignUpButton` `mode="modal"`, `useAuth`, `useUser`, `useClerk`, `auth()`, `currentUser()`, `clerkMiddleware` in `proxy.ts`; no `SignedIn`/`SignedOut`, no `cacheComponents`). Dependabot's ignore on Clerk majors lifted. The CMS (private MCP) was already on `@clerk/backend` 3 Checked in prod (the sign-up modal in French): Clerk 7's sign-up password field said "Create a password", a string `frFR` doesn't have yet; `lib/clerk-fr.ts` fills it and the others a reader can meet (the bot check, a compromised password, errors), the rest falls back to English |
| ✅  | Jobs: the Discord notice says why | 2026-12-18, 🟢 CMS only (Alex: dozens of "🔧 Jobs : coupés par un redéploiement" for scoutTick and esportDescriptions since 12-17, without a redeploy: the server had been up since 16:16). Every release of a left-over run was worded as a redeploy cut. Now: *coupé par un redéploiement* only when the server restarted since, else *a échoué* with the job's error, *trop long (bloqué ?)* or *en retard*, at most once every 6 h per task and reason; `/api/jobs/health` gives the last day's failed runs with their error. Then (12-21, Alex sent the notices of 12-18 to 12-21): only *en retard*, for `scoutTick` and `esportDescriptions`, a few a day, nothing failed. A run longer than its period (descriptions to write, a tick that drafts) makes Payload create the next one for the slot after the last, already past; the watchdog counted from that slot and dropped it before it ran. Now a waiting run counts from its slot or its creation, whichever is later (`verdict`). Harmless before (nothing lost, a few minutes of delay), quiet now. `apps/cms/README.md` → Jobs cut by a redeploy |
| ✅  | Dependabot #305, plist | 2026-12-22: `plist` < 5.0.1 (recursion in its binary plist parser, high). Ours is 3.1.1, pulled only by Expo's build tooling (`simple-plist` requires ^3) for the mobile app: it reads our own `.plist` files at build time, never outside input, and nothing of it runs on the site or the CMS. Dependabot can't move it to 5 (its update runs fail), and an override to 5 could break the app's build. Dismissed as tolerable risk (Alex OK). Look again when Expo moves to `plist` 5 |
| ✅  | Flaky comments test | 2026-12-22: "the last replier of a Comment deleted can delete their account" failed one CI run in three: it waited for one of the two notifications made without waiting (the like's and the reply's), the other one landed while the account was being deleted (`reader_notifications.reader_id` can't be null). The test now waits for both. Only the test: in production a reader deleting their account at that very second would see it fail and retry |
| ✅  | Jobs sometimes run twice | Looked into 2026-12-21: no job runs twice. The scout's "doubles" (two triage calls in the same second, 54 since 12-14) are its second look at odd merges (`oddMerge`, 2026-12-10): a second, short call right after the first, by design; there were none before that commit went live (12-10 17:16 UTC), the second one always shorter. The Luminosity post of 12-15 was two `socialPost` jobs for the same article (likely two saves at once, each seeing the article go from draft to published), run side by side by the social queue; since `claimRow` each network is taken once whatever the number of jobs. And Payload claims a job in one conditional `UPDATE … WHERE processing = false` since 3.96, so two runners can't take the same one. Nothing to change; if a real double ever shows (same task, same input, two runs), Payload's `concurrency` (`exclusive` / `supersedes`, needs `enableConcurrencyControl` and a migration) is the tool |
| P3  | Esport events months ahead   | PandaScore lists an edition about a week before it starts: the big ones announced months ahead (Major 2027, Worlds 2027) aren't there. The scout could add them from the announcements to the events calendar |
| ✅  | Game lists (V1) | 2026-12-16, 🟠 migration `20261215_155657_game_lists` (additive: two collections, `Games.addedBy`, `Readers.listVisibility`). Idea from Alex 2026-12-15, shaped together the same day (his phone note, Pierre's Notion "Le Jeu Vidéal"), "go attaque la V1". **Ma liste de jeux** (`/account/game-list`, *My game list*; "Mes jeux" was already the followed games' tab): tabs En cours / Prochains (10 at most, in order, ↑ ↓) / Backlog / Envies / Historique (year by year, with the year's games and hours). The present, the future, the past. Each entry has a platform and a format (physical, digital, subscription). **Add to my list** next to Follow on every game page (Envies by default before the release, else Backlog), a dialog for list, platform, format and playthroughs. **Playthroughs**: several per game, finished or dropped; required platform, format, year, hours, rating /10, kind of run for a finished one (main, + extras, 100 %); optional day and review with a spoiler box (hidden behind « Afficher l'avis »). Dropped runs ask hours and a rating too (their hours won't count in averages, V2). The game goes to the history through its latest run, back to the backlog when none is left. **Any game**: the page's search looks in our library, then on IGDB ("Pas encore sur Akavish"); adding one creates its page from IGDB (name, first release, consoles, an official image, then description, time to beat and achievements in the background), one page per IGDB id, 20 new pages a day per reader, the page `noindex` and out of the sitemap until it has a description or an article. IGDB images are never loaded in the reader's browser. Time to finish a tab (main story, from the game's time to beat when believable). Visibility per block (current, upcoming, history, reviews: everyone / followers / only me) saved for V3 (nothing public yet). CSV export. Deleted with the account and with the game. `/privacy` EN / FR and the processors (IGDB) updated. CMS `src/lib/game-list.ts`, `game-create.ts`, `game-list-http.ts`, `collections/GameLists.ts`; web `lib/my-games.ts`, `components/games/`, `/api/my-games*`. Removed by Alex: random pick, Steam import, pasted-note import ("trop de problèmes, on peut faire ça que par le site"). Never data from HowLongToBeat (no API, its terms rule it out) **After Alex's tests** (same day, 🟠 migration `20261216_094101_game_entry_list_before`, additive): renamed **Mon backlog** / *My backlog* ("Ma liste de jeux" wasn't clear), the Backlog tab is **À faire** / *To play*, History split into **Terminés** and **Abandonnés** (each by year); the search has its own *Ajouter dans* list picker (the tab's by default), a × to clear it, and clears itself once a game is added ("X ajouté à Prochains."); *Ajouter une partie* in its own green box in the dialog; ratings by half points (8,5/10); one *Quand* field: the year, or the day ("Préciser le jour"); a × to remove a game or a playthrough right from the lists; deleting a game's last playthrough sent it back to the list it was in before (`listBefore`; replaced the same day, see V2); IGDB's erotic games (theme 42) never offered nor created, editions (`version_parent`) left out of the search |
| ✅  | Game lists V2 | 2026-12-16, 🟠 migration `20261216_101022_game_lists_v2` (additive: `game-stats`, `review-reports`, `Games.parentGame`, moderation fields on `game-runs`, two notification kinds and switches, the `gameReleaseAlerts` task). Alex's picks the same day. **Players' ratings and reviews** on every game page (*Notes des joueurs*, under the time to beat): the average of each reader's latest rating (all of them, no names) and the count, then the written reviews of readers whose *Notes et avis* is Everyone, newest first, 10 at a time, with name, badge, rating, outcome, kind, platform, hours, year; spoilers folded; your own one marked (and shown to you alone when private). **Moderation like comments**: Report once (spam, harassment, illegal, other + note) to the Discord moderation channel and /admin → Community → Review reports, hidden after the Community settings' threshold, Owner / Admin / Mod hide and restore from the page, editors in /admin (Playthroughs → Hidden). **Time to beat with the players**: finished runs by kind (main / + extras / 100 %, believable hours only: 200 / 300 / 600 h at most) averaged with IGDB's, weighted by IGDB's players and our runs, to the half hour (`blendTtb`), on the game page and in the backlog's time to finish; dropped runs never count. Stats live in `game-stats`, rewritten by the playthroughs' hooks, read by the page on its hourly timer (a playthrough never pings Vercel). **Alerts** (bell + push, two switches in Preferences → *Mon backlog*): a game in Envies out today (each morning, 07:20 UTC) and a release date announced or moved for a game in Envies or À faire (when the game is saved; not for a game already out nor a past date). **DLC as games**: the IGDB search shows "DLC de X", adding a DLC makes its game's page too and links them (*DLC / extension de* on its page, *DLC et extensions* on the game's), DLC stay out of the library, search and calendars. `/privacy` EN / FR updated. CMS `src/lib/game-reviews.ts`, `game-alerts.ts`; web `components/games/GameReviews.tsx`, `/api/game-reviews*`. Data migration `20261216_110000_game_stats_backfill` right after: the stats of the playthroughs logged before the hooks existed. Then (Alex: "il manque la review dans Add to"): the search's *Ajouter dans* also offers *Déjà joué* → Terminés / Abandonnés, which opens the playthrough form (rating, review) and the game goes in with it; on those tabs it's the default. And the game page links our own review when we wrote one (*Le test d'Akavish*: score, title, excerpt, above the time to beat; Alex: "the only way to find it was the news list") Then (Alex: deleting a fake Cyberpunk review sent it to Playing): a list and the playthroughs are independent, 🟠 migration `20261216_130653_drop_list_before` (drops V1's `listBefore`). A new run takes the game out of its list into the history; deleting or editing a run leaves a game in a list alone; a game in the history leaves the backlog with its last run. The × on a list row takes it out of that list only (its runs stay, back to the history); *Retirer de mon backlog* in the dialog removes it all Then (Alex, asked before switching accounts): 🟠 migration `20261216_154312_runs_with_dlc` (additive). A playthrough says whether it covered the DLC (*Avec les DLC*), with its total hours with them (at least the base hours); the game page's time to beat gets a fourth cell *Avec les DLC* (Akavish players only, `game-stats.withDlc`), the runs and reviews show "avec DLC (150 h)", the CSV two columns. One required date instead of year / day (the year comes from it; an old year-only run opens on January 1st). *Ajouter dans* wider (16 rem), emerald border and label And no playthrough of a game not out yet (Alex): the CMS refuses it (`not-released`: a date ahead, or TBA; `isOut`), the dialog shows *Pas encore sorti* instead of *Ajouter une partie*, and the search's Terminés / Abandonnés puts such a game in Envies ("X n'est pas encore sorti : ajouté à vos Envies") |
| ✅  | Game lists V3 | 2026-12-17, 🟠 migration `20261217_113652_reader_profiles` (`reader-follows`, `Readers.handle` with every reader's filled in, `notify.followers`, two notification kinds; the visibility value *followers* renamed *friends* in place). Alex's picks the same day ("go la V3"). **Profiles** `/u/<handle>` (the address from the public name, `-2` on a clash, redone when the name changes): open to everyone, never indexed (`noindex`, out of the sitemap, links to it `nofollow`), rendered per visit. Name, badge, since when, followers and following counts, the years in games, then *En cours et prochains*, *À faire et envies*, *Terminés et abandonnés* (by year, rating and review when shown), each block as the reader chose in *Qui peut le voir*: **Tout le monde** (default), **Amis**, **Moi seul**; a hidden block says "Réservé aux amis." or "Privé.". **Follow** anyone, no approval; following each other makes **friends**. Bell + push "X vous suit" and "X vous suit aussi : vous êtes amis" (switch *Lecteurs* in Preferences). Friends also see a friend's Friends-only reviews on the game pages; review authors link to their profile. **Mon année** `/u/<handle>/<year>`: finished, hours (DLC included), average rating, dropped, reviews written, the top 3, every finished game's cover with its rating, favourite platform (by hours), longest playthrough, busiest month; Share, Copy the link, **Download the picture**. The picture is drawn by the CMS (`src/social/year-card.tsx`, `GET /api/social/year/:handle/:year[-post][-fr].jpg`: 1200×630 for the link preview, 1080×1350 to post), from what anyone sees (no picture when the history isn't public, no ratings unless they are). **Find readers** by public name (the site search since 12-21), and on *Mon backlog*: *Voir mon profil*, *Amis et abonnés* (followers / following, friends first) and *Lecteurs avec les mêmes jeux* (most games in common, counted only through what they show to everyone, follow from there). Deleting an account deletes its follows both ways and the bells naming it. `/privacy` EN / FR updated. CMS `src/lib/reader-social.ts`; web `components/readers/`, `/u/*`, `/api/reader-follows`, `/api/readers/*`. Then (12-21, Alex's tests: all fine but nothing led to the pages): the avatar menu has *Mon profil* (`/account/profile`, to `/u/<handle>`) and *Mon année en jeux* (`/account/year`, to the latest year), in a logical order (profile, backlog, year, followed games, esport, saved, comments, preferences); Mon backlog links both; the profile shows the latest year as a big card (other years under it); readers are found in the **site search box** like everything else (*Lecteur* in the suggestions and on /search, up to 3, `/api/search`), the separate `/u` search page and its links are gone (Alex: "pas logique"); *Télécharger l'image* downloads for real (`/api/year-image`, the CMS picture passed through as an attachment: a link straight to the CMS only opened a tab) |
| P3  | Leaker pages                 | One page per leaker (claims, confirmed / wrong / pending) and their record weighing on the score of their leaks. Comes after scout step 3 (real leakers followed) |
| 🅿️  | Detailed esport stats (only if the site takes off) | Parked on purpose (Alex, 2026-11-25): "un jour, si le site marche". Per-game stats (kills, KDA, map scores by round, a player's game), clickable games, and the recaps and news written from them ("ZywOo was huge", "Vitality lost a map 13-0", "T1 had 34 kills at 17 min"). Free options don't allow it: PandaScore's free plan has results only, Riot Open Access (GRID, LoL / Valorant) is non-commercial, HLTV / VLR / Liquipedia can't be read automatically. Paid, as of 2026-11-25: PandaScore *Historical & Post-Match* from 400 € a month **per game** (we already use PandaScore: same token, same code), live stats from 1,000 €, the kill feed on *Live Pro* (quote); GRID on quote. Cheap CS2 resellers exist (Cito, 15-59 $) but their data's origin must be checked first. Start, when it's time: CS2 alone on PandaScore Historical, yearly (-10 %) |
| P2  | Legal review by a professional | The pages are written and factually accurate, but **not reviewed by a lawyer**. Worth doing before monetising (affiliate/sponsored disclosures) or if traffic grows |
| ✅  | Homepage layout pass         | Done — lead story, top stories, per-category sections (see roadmap #9). "Trending" would need view counts, not available yet |
| ✅  | Dark/light toggle            | Done (2026-11-07) — follows the OS, sun/moon switch in the header remembers the choice (no flash on reload). Components keep the dark classes; the `@theme inline` block of `globals.css` (Tailwind 4 since 2026-11-23, `tailwind.config.ts` before) maps zinc/white/emerald text to CSS variables that flip there. axe-clean in both themes, header fits from 320 px |
| ✅  | Sections in the header        | Done (2026-11-12) — the section links show from 1024 px; below that the swipeable strip of every section (was phones only, the header overflowed between 640 and 1024 px). Since 2026-11-16 all six, in Alex's order: News, Leaks, Esport, Reviews, Previews, Conferences (`NAV_SECTIONS` in the layout, also the phone strip and the footer); tighter gaps between 1024 and 1280 px so French fits |
| ✅  | Games library | 2026-11-17, 🟠 migration `20261117_095500_games_library` (additive). `/games` is the site's encyclopedia: filter by console, year, month, studio or publisher, genre, out / upcoming, letter, name, A to Z or by date ("Switch in 2019", "PS5 in November 2027"), in the browser (`components/GamesLibrary.tsx`, logic in `lib/game-library.ts`, unit-tested), filters in the URL (shareable), the page stays cached (the query is read once mounted, not with `useSearchParams`), 60 cards then "Show more". Data: Games get **releases** (one row per group of consoles released together: consoles, date, precision day / month / quarter / year / TBA; a port is its own row) from which the hook derives `platforms` and the first `releaseDate` (+ `releaseDatePrecision`); consoles one by one (`lib/platforms.ts` in the CMS and the web, kept in sync by a test), no more families. Studios and publishers are **Companies** (`/company/<slug>`, aliases for former names, optional tag). Backfill of the 262 games: releases checked by Alex line by line (2026-11-17), companies normalised (Microsoft Studios → Xbox Game Studios…). The old `platform` / `developer` / `publisher` fields were dropped once the backfill was checked (🟠 migration `20261117_104444_drop_old_game_fields`, same day). The scout keeps the library up to date (see AI scout) |
| ✅  | Games page + games first in search | Done (2026-11-16) — `/games` (`/fr/games`): every game A to Z under letters, with a row to jump, cover + year, in the header after Conferences ("Games" / "Jeux"), the phone strip, the footer and the sitemap. The search finds games by name **and initials** ("GTA" → Grand Theft Auto VI, "cod" → Call of Duty, "gta 6", "cs2", roman numerals as numbers: `lib/game-match.ts`, unit-tested, matched in memory against all games, cached 5 min) and shows them first on `/search` (12 cards, page 1), then the articles; the articles about the 5 best-matching games count as results too, whatever their title. The home's masthead lost its section pills (the header has them all); home sections follow the header order (`lib/nav.ts`) |

### UX & quality

| Pri | Item                    | Notes                                                                    |
| --- | ----------------------- | ------------------------------------------------------------------------ |
| ✅  | Covers of any shape | 2026-11-27, Alex: team logos lost their names on the 16:9 covers. A photo from 5:4 to 2:1 (12:5 until 2026-12-10, when a 2.35:1 cover of two league logos side by side lost the second one's name) still fills the box, cropped around the **focal point** set on the image in Media (it was ignored before); a square, tall or very wide picture, or a PNG not already 16:9 (mostly logos), or a picture under 900 px wide, is shown whole and never enlarged, over a blurred, darkened copy of itself (`components/CoverImage.tsx`, rule in `mediaFit` of `packages/api-client`, tested): cards, lead story and the article's top. Any image can be uploaded as a cover. Since 2026-12-10 the social cards (Instagram, TikTok, share image) follow the same rule (`wholeCover` in `social/card.tsx`) instead of always cutting the cover, and a photo whose shape is far from the card's box (16:9 in Instagram's 1080×860) is shown across its width over a blurred copy (`coverFit`; Alex: the Instagram posts lost the sides of their covers) |
| ✅  | Mobile responsive audit | Done — roadmap #20. Phones get a section strip under the header; no horizontal overflow on any page |
| ✅  | Accessibility pass      | Done — roadmap #20 (axe-core clean). Re-run the audit after big UI changes |
| ✅  | Analytics               | Vercel Web Analytics — cookieless, 50k events/month free, no consent banner needed. Enable it in the Vercel dashboard to start collecting |

## 2. SEO

Core SEO is done (see the [Done → SEO](#seo) section). Remaining:

| Pri | Item                            | Notes                                                     |
| --- | ------------------------------- | --------------------------------------------------------- |
| ✅  | OG images for non-article pages | Done — shared `lib/og.tsx`; default + category/author/game/tag |
| ✅  | Breadcrumb JSON-LD              | Done (2026-11-06) — `BreadcrumbList` on article (Home › Category › Article), category, author, game and tag pages (`lib/structured-data.ts`, unit-tested) |
| ✅  | Per-locale hreflang             | Done (2026-11-16) with the French version: every page lists its `en`, `fr` and `x-default` alternates, canonical per language, sitemap with both languages |
| ✅  | Trailers in showcase recaps | 2026-12-07, 🟠 migration `20261207_105612_youtube_channels` (additive: a *YouTube channel* on Companies and Events). Alex: the PC Gaming Show recap (article 522) had no trailer, only the full show in *Watch*: the scout only linked videos embedded in its sources. Now a conference recap, the live page and the live recap look on YouTube for each game's official trailer, on the show's channel, the platform holders' and the game's own studios' and publishers' ("faut aussi qu'il cherche sur les chaînes concernées": PlayStation, Xbox, Ubisoft, Naughty Dog, Team17…), never on another channel: " · Trailer" after each game, all of them in *Watch*. `YOUTUBE_API_KEY` on Railway (Alex, 2026-12-07, free quota). `POST /api/scout/trailers` adds them to an article already written. `apps/cms/README.md` → Trailers |
| ✅  | Claude prompt caching | 2026-12-07, 🟢 CMS only (the Claude console suggested it). Spend since 11-30: ~18 $ in 8 days, of which drafts (Sonnet) 5.87 $, translations 3.08 $, triage 1.27 $, the descriptions backfill 7.20 $ (one-off). The instructions and the tool (the same every call) are cached: 5 min for drafts, triage, duplicate checks, translations and descriptions, 1 h for the live mode (The Game Awards, Dec 10: an update every 5 min for three hours). Expected: 2 to 4 $ a month at today's volume, more on a live night. First hour in production: 17 calls, 4 read the cache; the triage, every 15 to 20 min, never did with 5 minutes, so it went to an hour the same day. `costUsd` now prices cache reads and writes (they were counted at the full input price). To check in the weekly report |
| ✅  | Vercel bill: live scores and the sitemap | 2026-12-10, 🟢 (Alex: "je trouve ça beaucoup", 1.60 to 1.80 $ a day). Measured in prod: the esport pings make a third to half of the ISR writes, each publication about a quarter (every list and the 2.4 MB sitemap rewritten at the next robot's visit). A live match's score no longer pings its teams' and players' pages (`liveTick` in `src/esport/revalidate.ts`: they still change when it starts and ends; live scores are on Results and Calendar, untouched), PandaScore's `modifiedAt` alone pings nothing, and the sitemap holds an hour on a tag of its own (`TAGS.sitemap`), new articles reaching Google through the news sitemap (5 min). Expected 10 to 15 $ a month less, nothing visible to readers. Then, Observability → ISR showing team and player pages at ~90 % of the units written (robots), they hold two days instead of one (`CACHE.roster`, Alex chose 2 over 3 or 7): ~8 $ a month less; checked first what depends on the date server-side (a never-started match leaving "next matches", the 60-day title veil, "former team" after a year: can lag two days; dates are drawn in the browser). COSTS.md |
| ✅  | Vercel bill: player pages not cached | 2026-12-15, 🟢 web only (Alex: "go faire ce réglage"). Checked in Observability: ~1.25 $ a day since the 12-10 changes, on target (~38 $ a month). The player pages were still 56 % of the ISR write units over 24 h (23K different pages, robots reading each about once). They're now built on each visit, never stored (`connection()` in the route, `CACHE.none` for the player's own reads; their team's matches stay cached, shared with the team page): a fraction of a second more on the first view, always fresh, ~10 $ a month less. The game lists of the same route (/esport/players/cs2) render per visit too, their reads still cached 5 min. COSTS.md |
| ✅  | Vercel bill: esport pages a day, pinged | 2026-12-07, 🟢 (Alex: 3.50 $ a day on Dec 5-6, ISR writes ~2 $ of it). Vercel Observability → ISR over 24 h: player pages 73K writes for 29K reads over 26K paths, teams 21K for 8.4K, i.e. ~95 % of the writes, and 37K tag revalidations against 4K timed ones. Robots crawl the player and team pages, and every article save dropped them all (their news block read the `articles` tag), their reads also expired every 5 min. Now player, team, competition and edition pages hold a day (`CACHE.entity`), every read on them carries the page's own tag (`TAGS.esportPlayer`, `esportTeam`, `esportCompetition`, `esportEdition`, `esportTeamMatches`), and the CMS pings only those a change touches: an article the pages it names, a sync save or an editor's its own pages, a match its two teams' (`src/esport/revalidate.ts`, tags gathered 10 s, 100 a ping). A ping of more than 100 tags is split instead of dropping everything. Nothing changes for readers: a page still shows a new article, roster or result within seconds. To check a few days later in Observability → ISR |
| ✅  | Sitemap and robots for the esport pages | 2026-11-30 (Vercel bill): the sitemap lists teams, competitions and editions of tier S to B (no tier C page, no player page: reachable from their team), and robots.txt refuses the AI training crawlers (`AI_TRAINING_BOTS` in `app/robots.ts`: GPTBot, ClaudeBot, CCBot, Bytespider, Amazonbot, Meta…); search engines and the AI search bots that link back stay allowed |
| ✅  | Empty sections out of Google | 2026-12-08. Search Console, 2026-12-01: `/previews` was a "Soft 404" (no preview yet, "Nothing here yet" with a 200). A section page with no article (a section, or one esport game's news like `/esport/dota2`) is `noindex, follow` and left out of the sitemap until its first one (`[category]/list.tsx`, `sitemap.ts`); the CMS down changes nothing |
| ✅  | Jobs cut by a redeploy, released everywhere | 2026-12-09 (Alex: no morning esport recap; "plus jamais de blocage"). A CMS deploy on 12-07 at 17:20 cut a running esport sync; Payload then scheduled no other one, so results, the calendar, match notifications and the recap stopped for a day and a half (the third time: the scout on 12-01, the descriptions on 12-02). Now one watchdog for every job (`lib/job-watchdog.ts`): before any scheduled task is scheduled, a dead run of any scheduled task is dropped and a queued job cut while running (translation, draft, social post, scheduled publication) is queued again, with a line in the scout channel. `GET /api/jobs/health` shows what's stuck. The sync caught up on its own (it reads the last 3 days); the missed recap and stuck translations were redone. Same day: a run waiting for its time (made before the redeploy) is no longer taken for a cut one (a false "🔧 esportCompetitions" at 11:23) |
| ✅  | Search Console coverage, 2026-12-01 | Read with Alex: 105 "Alternative page with proper canonical tag" (the `/games?company=…` filters, canonical to `/games`: expected), 356 "Discovered, not indexed" and 359 "Crawled, not indexed" (a young site and thin esport pages; the sitemap no longer lists players or tier C), 4 "Not found": an article renamed without its old slug recorded (`gta-6-reviews-arrive-…`, now `previousSlugs` of article 212, 308), `media.akavish.gg/` (the bucket's root, normal) and `/&` (a stray link, nothing to serve) |
| ✅  | Google Search Console + Google News | Done 2026-11-18 by Alex (`DEPLOYMENT.md` §6.8): `akavish.gg` verified (Domain property), `/sitemap.xml` and `/news-sitemap.xml` read with *Success* on day 1, publication verified in the Publisher Center (logos: the app icon, and the wordmark on a dark tile). Next: watch *Pages* (indexing) in Search Console |

## 3. CMS / back-office (`apps/cms`)

### Content modeling

| Pri | Item                          | Notes                                                                          |
| --- | ----------------------------- | ------------------------------------------------------------------------------ |
| ✅  | Auto `publishedAt`            | `beforeChange` hook stamps the publish date; re-saving an undated published article backfills from `createdAt`. Fixes the missing byline date, JSON-LD `datePublished`, prev/next nav and `-publishedAt` sorting |
| ✅  | Required SEO defaults         | Already covered at render time: article metadata falls back to title/excerpt when the SEO fields are empty |
| ✅  | Homepage curation             | Done (2026-11-06) — `featured` checkbox on articles (migration `article_featured`): the newest featured article is the homepage lead, else the newest article (`lib/home.ts`, tested). How-to in `apps/cms/README.md` |
| ✅  | Scheduled publishing          | Done (2026-11-07) — "Schedule Publish" in the Publish menu of a saved article (`versions.drafts.schedulePublish`), run by Payload's jobs queue every minute inside the CMS (`jobs.autoRun`). Publishing also flips `status` draft → published so the site shows it. Migration `scheduled_publish`. How-to in `apps/cms/README.md` |
| ✅  | "Archived" status works      | Fixed 2026-11-07: `status` and Payload's `_status` shared one Postgres enum (draft/published), so saving Archived failed. `status` now has its own (`enumName`, migration `editorial_status_enum`) |
| ✅  | Pagination                    | Done (2026-11-07) — category, tag, author and game pages: 24 per page, `?page=N` with Newer/Older links, canonical per page, junk or out-of-range pages are 404s (`lib/pagination.ts`, tested) |
| ✅  | Slug redirects                | Done — `previousSlugs` on Articles, filled by a hook on rename; the article page 308-redirects old URLs. No separate redirects collection needed |
| ✅  | i18n fields                   | Done (2026-11-16) differently: a **Français** group on Articles (`fr`), `altFr` on Media, `nameFr` on Tags, `bioFr` on Authors, filled by the translation on publish (§6) |
| ✅  | Review score                  | Done (2026-11-12) — `score` on Articles (reviews only, out of 10, halves allowed, migration `review_score`): shown next to the category on the article and on cards, and sent as a schema.org `Review` with its `Rating` for search engines. The mobile app doesn't show it yet Since 2026-11-18 the score is a coloured pill everywhere (`ScoreBadge`, `lib/score.ts`, tested): metallic gold with a ring for 10, green from lime at 7 to very deep at 9, amber at 5 to yellow at 6, red below (dark maroon toward 0), each a small gradient with white text, colours far apart so 7, 8 and 9 read differently; on the review, the cards and the lead story |
| ✅  | Related games                 | Done (2026-11-12) — `relatedGames` on Articles ("Also covers", migration `related_games_gallery`): a recap lists on every game page it covers. Games also get `gallery` ("Other images") for the scout's cover rotation |

### Media & storage

| Pri | Item                          | Notes                                                                   |
| --- | ----------------------------- | ----------------------------------------------------------------------- |
| ✅  | Cloudflare R2 storage adapter | Done — `@payloadcms/storage-s3` wired to R2, live in prod |
| ✅  | Image sizes / focal point     | Done — `imageSizes` (thumbnail/card/hero/square) + focal point on the `media` collection; web requests the right variant. WebP since 2026-11-23, old images converted with `scripts/media-webp.mjs` |
| ✅  | Alt text required on media    | Already the case — `alt` is `required: true` in `Media.ts`              |
| ✅  | Photo credit                  | 2026-11-16, 🟠 migration `20261116_165443_media_credit` (additive): `credit` on Media ("BLAST / Luc Bouchon"), shown under the article's cover as "Photo: …" / "Photo : …". The scout's *Modifier* form takes it with the image URL; esport drafts say which photo to find (`photo_hint`: the player for a transfer, the team lifting the trophy for a win) |

### Operational

| Pri | Item                 | Notes                                                                                                          |
| --- | -------------------- | -------------------------------------------------------------------------------------------------------------- |
| ✅  | Email adapter        | Done — `@payloadcms/email-resend` sends password resets from `mail.akavish.gg`; falls back to console logging when `RESEND_API_KEY` is unset |
| ✅  | Versioned migrations | Done — `push: false`, migrations committed, applied locally and by Railway's pre-deploy step. See `DEPLOYMENT.md` §5 |
| ✅  | Seed script          | Done — `pnpm seed` (local DBs only), see the roadmap (#18) and the README                                     |
| ✅  | Backups              | Nightly `pg_dump` → private R2 bucket via GitHub Actions; restore runbook + drill in `DEPLOYMENT.md` §9 (rehearsed 2026-11-06) |

## 4. Search (Meilisearch)

Core search is done (see the [Done → Search](#search-meilisearch) section). Remaining:

| Pri | Item                        | Notes                                                           |
| --- | --------------------------- | --------------------------------------------------------------- |
| P3  | Hosted Meilisearch for prod | No longer urgent — `/api/search` falls back to the CMS (Postgres `ILIKE`), so search works in prod for free. Upgrade when article volume makes typo tolerance and ranking worth $20+/mo (Cloud has no free tier) or self-host on Railway |
| P3  | Search-only API key         | Generate a scoped key in prod instead of reusing the master key |
| 🚧  | Semantic search (keywords vs meaning vs both) | Started 2026-12-22 (idea of 2026-12-07; Alex: "tout": a better site search, a learning write-up comparing the three, the MCP `semantic_search` tool, plus "Read next" by meaning and the scout's duplicates). Choices (Alex): pgvector on Neon, Voyage AI (`voyage-4`, 1024 dimensions, multilingual), articles cut into a header (title, excerpt, game, tags) and ~300-word passages in EN and FR, keywords = Postgres full-text + pg_trgm, judged on 32 queries written together (`apps/cms/src/search/eval-queries.ts`: exact, vague, typos, reworded, esport), only the winner kept. **Step 1 ✅ (2026-12-22), 🟠 migration `20261222_104805_semantic_search`:** `article_chunks` (pgvector + tsvector, header weighted A, trigrams on headers; outside Payload's schema), the `semanticIndex` job every minute (`src/search/semantic-index.ts`: drops unpublished articles' passages, embeds new or changed ones, only stamps unchanged ones, one Voyage request a run within `SEMANTIC_INDEX_TOKENS_PER_RUN`, 9,000 by default for Voyage's limits without a payment method, so the ~800 existing articles take some hours), `VOYAGE_API_KEY` on Railway, CI and docker on `pgvector/pgvector:pg17`. The ~800 existing articles were indexed the same day once Alex added a payment method on Voyage (the free tier's 10,000 tokens a minute had stopped it silently at 11:29; a refusal is now logged) and set `SEMANTIC_INDEX_TOKENS_PER_RUN` to 200000. **Step 2 ✅ (2026-12-22), 🟢:** the three searches in `src/search/semantic-search.ts` (keywords: full text with any word + trigrams on the headers; semantic: the query's vector against every passage; hybrid: reciprocal rank fusion), `GET /api/search/articles` and `GET /api/search/eval` (editors). **First scores (2026-12-22, 32 queries, top 3):** today's site search (ILIKE) 25 % (hit@1 22 %, MRR 0.23), keywords 72 % (MRR 0.60), **semantic 94 %** (hit@1 72 %, MRR 0.83), hybrid 91 % (MRR 0.79). Semantic's two "misses" found other right answers (other layoffs, other benchings): the expected lists were too narrow. Search time 50 ms in the database, 300 to 700 ms with Voyage's query vector. **Step 4 ✅ (2026-12-22), 🟢, Alex: "yes go":** the site's search by meaning on `/search` and the MCP's `search_articles`, keywords for the header's suggestions (no AI call a keystroke) and when nothing scores 0.42 or more in meaning (off-topic queries score 0.22 to 0.40), hybrid removed; the old ILIKE / Meilisearch path stays as the fallback. **Step 5, part 1 ✅ (2026-12-22), 🟢:** the MCP `semantic_search` tool (each article with its best passage, `/reader-api/search/passages`), "Read next" closest in meaning first (`/reader-api/search/related`, article headers, 0.5 at least, no AI call), then same game and category as before; `search_articles`' output schema accepts the new engines (it refused `semantic` since step 4). **Step 5, part 2 ✅ (2026-12-22), 🟢:** the scout's duplicates as a hint: a draft's card gets "🔁 Déjà traité ?" with the published article closest in meaning when it is 75 % or closer (`closestPublished`, one Voyage call a draft), nothing changes otherwise; the 75 % to adjust from what the cards show. The study, in French, for interviews: `docs/semantic-search-study.md` (no LinkedIn post, Alex's call; his profile's About, EN and FR, and a Projects entry for Akavish were updated with it the same day). `apps/cms/README.md` → Semantic search |

## 5. Auth & reader features

| Pri | Item                      | Notes                                                         |
| --- | ------------------------- | ------------------------------------------------------------- |
| P2  | Clerk on mobile           | Parked with the app: part of §7 "Catch up with the website" |
| ✅  | Comment notifications, grouped | 2026-12-08, 🟠 migration `20261208_141516_comment_notifications` (additive: two kinds of reader notification, two switches on Readers). Idea from friends of Alex. A reader is told in the bell (and by push if on) when someone replies to their comment or likes it, one line per comment and kind: likes "Lucas and 12 others liked your comment" (redone from the votes at each new like, moved to the top, unread again; the push replaces the previous one of that comment), replies "Lucas and 2 others replied to your comment" with the latest reply while unread, a new line once read. Never for one's own comment or a dislike. Two switches in Preferences (*Comment notifications*: replies, likes), on by default. A deleted account's name leaves others' bells. /privacy EN + FR says the author is told with your public name. CMS `src/lib/comment-notify.ts`, web `NotificationBell`, `NotifySettings`. Then §7 |
| ✅  | My comments | 2026-12-08 (Alex). *My comments* in the avatar menu and a section on `/account` (the 3 latest, "See all (N)") lead to `/account/comments` (EN + FR): the reader's comments newest first, each with its article, date, text (3 lines, "Read more"), "Reply to @name" for a reply, likes and replies, *See in the discussion* (the comment's anchor) and *Delete*; one hidden by a moderator stays visible to its author with a note, deleted ones aren't listed. 20 at a time, *See more* adds the next 20 (`/api/comments/mine`, CMS `GET /reader-api/comments/mine`, `listMyComments`), so thousands load fine. Then §7 |

## 6. Internationalization (EN + FR)

Decided with Alex on 2026-11-16: the **whole site in French**, every new
article translated as it's published and every old one translated once; the
language follows the browser on the first visit, then the reader's choice; a
small menu next to the theme switch with 🇬🇧 EN, 🇺🇸 EN and 🇫🇷 FR. The two
English entries share the same text and only change how dates are written
(16 Nov 2026 / Nov 16, 2026): translating everything into British English too
would double the cost for a difference almost nobody sees.

Built on the `i18n` branch, merged into main the same day (Alex: no waiting
for after GTA VI week).

| Status | Step | Notes |
| --- | --- | --- |
| ✅ | 1. Interface | 2026-11-16. Pages under `app/[locale]`: English at the bare path (the proxy rewrites to `/en/…`), French under `/fr/…`, same slugs. `/en/…` 308s to the bare path. First visit: `Accept-Language` decides (a French browser opening `/news` lands on `/fr/news`, crawlers send none and stay English); once the reader picks in the menu, the `NEXT_LOCALE` cookie wins (a `/fr` link still opens in French). The English date style is the `akavish-region` cookie (`US` / `GB`, guessed from the same header), applied in the browser (`<DateText>`), so pages stay the same for everyone. Signed in, the choice is also saved in Clerk (`unsafeMetadata.locale` / `.region`) and a new device picks it up. Every interface string is in `lib/i18n/messages/{en,fr}.ts` (a test checks French has every key); links go through `components/LocaleLink.tsx`; dates through `lib/i18n/dates.ts`; `hreflang` + canonical through `lib/i18n/metadata.ts`; the sitemap lists both languages with their pair. Clerk's widgets in French (`@clerk/localizations`). Legal pages: the existing hand-written French versions moved to `/fr/privacy`, `/fr/terms`, `/fr/legal` (old URLs 308). Privacy EN/FR list the two new cookies. On phones the header lost "Log in" (the sign-up modal links to sign-in) to fit the menu, in French too, down to 320 px. Unit tests `lib/i18n/i18n.test.ts`, e2e `tests/e2e/i18n.e2e.spec.ts` |
| ✅ | 2. Content | 2026-11-16, 🟠 migration `20261116_130858_french_version` (additive). Not Payload's localization (it moves every localized column into `_locales` tables, a risky migration on live data): a **Français** group on Articles (`fr`: title, excerpt, content, SEO, status, `sourceHash`, `translatedAt`) plus `altFr` on Media, `nameFr` on Tags, `bioFr` on Authors. Publishing, or changing the English of a published article, queues `translateArticle` (queue `translate`, a minute later, one job per burst of edits); Claude Sonnet translates block by block in small markup so bold, italics and links survive (`apps/cms/src/lib/translate.ts`). Hand corrections in /admin stay until the English changes. Own budget (`TRANSLATE_MONTHLY_BUDGET_USD`, 30 $), usage purpose `translate`. Web: `localizeArticle` on /fr pages; untranslated → English with a notice, canonical to the English page, not in the sitemap as /fr; "Traduit de l'anglais avec l'aide de l'IA" under translated articles (terms EN/FR say so); tag names and bios in French; search covers both languages and answers in the page's (`lang=fr`; Meilisearch, English only, is skipped for French); share images in French |
| ✅ | 3. Backfill | 2026-11-16: `POST /api/translate/backfill` (DEPLOYMENT §12) ran on tags, bios, then every published article; all articles have their French version. New ones are translated on publish |
| ✅ | Live pages | 2026-11-16, from Alex: a live showcase page (scout live mode) changes every 5 minutes, so it stays **English while live**: no translation queued while its scout event is "live" / "ending" (`isLiveArticle`), one translation queued by `runLive` when it ends. The French page says "Live en cours, en anglais : la version française sera publiée à la fin du live" (`GET /api/live-articles`, public, ids only) |
| ✅ | French RSS | 2026-11-16: `/fr/feed.xml`, linked in the French footer |
| ⏳ | Later | French Meilisearch index if it's ever switched on. Newsletter in French: with the newsletter sending (🅿️ Parked) |

## 7. Mobile (`apps/mobile`)

| Pri | Item                              | Notes                                                                                                                                                                                                                                                                 |
| --- | --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ✅  | Upgrade Expo SDK 52 → 58          | Done (Nov 2026) — Expo 58.0 / React 19.3 / RN 0.88 / TypeScript 6, Node ≥ 22.13 for the mobile app. Splash moved from `app.json#splash` to the `expo-splash-screen` plugin; ESLint 9 flat config (`eslint.config.js`); expo-router's peers (`expo-linking`, `expo-constants`, `@expo/metro-runtime`) declared explicitly; unused `expo-notifications` and `@react-navigation/native` removed (push notifications come back with the item below). `types/expo.d.ts` keeps Expo's global types available in CI, where the generated `expo-env.d.ts` doesn't exist. Validated on an iPhone in Expo Go (needs an Expo account signed in on both the phone and `npx expo login`). Back in CI lint + type-check |
| ✅  | Fix api-client ↔ Payload shape    | Done — the Payload → `Article` mapper now lives in `@akavish/api-client/payload` and both web and mobile use it. `articlesApi.list` really returns `PaginatedResponse<Article>` (mobile's `res.data` was undefined), filters to published, populates relations; `get` no longer interpolates the slug raw into the URL |
| ✅  | Reading app (feature parity)      | Done (2026-11-09). Tabs: Home (latest, newest as a lead card), News, Leaks, Reviews, Sections (all six sections + About/Contact/Privacy/Terms on the site, app version). Article screen: cover, byline with reading time, native Lexical rendering (same node coverage as the web), share sheet, "Read on akavish.gg". Every list pages 12 at a time with infinite scroll, pull-to-refresh and reader-facing error/empty states. Deep links `akavish://article/<slug>` and `akavish://category/<slug>`. Categories and reading time now come from `@akavish/api-client` (shared with the web); lists load the 960px `card` cover (`coverImageCard`), not the 1920px hero. Unit tests on the pure helpers (`apps/mobile/src/lib`). Checked by bundling for iOS, rendering every screen on an iPhone viewport through Expo's web export, then on an iPhone in Expo Go (2026-11-09). Not in it: search, reader accounts, offline cache, universal links (`akavish.gg/...` opening the app needs an associated domain, with the store release) |
| ✅  | Drop the React `paths` workaround | Done (2026-11-06) — removed from the web and CMS tsconfigs; type-check passes with and without hoisting (see gotchas) |
| ✅  | Check Babel 8 with Expo 58        | Checked 2026-12-02: with `@babel/core` / `@babel/runtime` 8.1.3 and glob 14.0.6, `npx expo export` bundles the app for Android and iOS, `@expo/fingerprint` runs, type-check and tests pass. `npx expo install --check` still asks for Babel `^7.29.7` and five Expo patch updates (expo-router 58.0.33…): taken on 2026-12-07 after Alex opened the app in Expo Go (row below). Back to `^7.29.7` only if Metro breaks there |
| P2  | Push notifications                | Expo notifications on new articles                                                                                                                                                                                                                                    |
| P3  | App store assets                  | Icons, splash, screenshots, listing copy                                                                                                                                                                                                                              |
| P3  | EAS build & submit                | iOS + Android pipelines                                                                                                                                                                                                                                               |

### Catch up with the website (parked, decided 2026-11-13)

The app stopped at the reading app of 2026-11-09; the website kept going.
**Decision (Alex): the app is parked, and when it's picked up again it first
catches up with everything below**, in one go, before anything new. Add to
this list every time the website gets a reader-facing feature.

| Website feature (since) | What the app needs |
| --- | --- |
| Reader accounts (11-10, Clerk) | Clerk Expo SDK: sign in / sign up with Google, Discord, Twitch (OAuth redirects, needs a dev build, not Expo Go) |
| Saved articles + `/account` (11-13) | Save button on the article screen, a "Saved" screen; a reader-authenticated API (today `/api/bookmarks` takes Clerk's web session: the app would send a Clerk session token) |
| Followed games (11-18), *My games* tab (12-02) | Follow button on the game screen, a "My games" screen with their news (`/api/follows`, same reader-authenticated API question as Saved), reached from the Games section like `/games/followed`; after a follow, "Added to My games" with the link |
| Game lists (12-16) | An "Add to my backlog" button on the game screen and a "My backlog" screen (tabs, Up next order, Finished and Dropped by year, × to remove, half-point ratings, playthrough form, search with IGDB, visibility, CSV), on `/api/my-games*` (`apps/web/src/lib/my-games.ts` is pure and can be shared); same reader-authenticated API question as Saved |
| Game lists V2 (12-16) | The players' rating and reviews on the game screen (report, moderate: `/api/game-reviews*`), the blended time to beat (`blendTtb` in `apps/web/src/lib/my-games.ts`, pure), the bell's `game_release` / `game_date` kinds and their two switches, DLC links on the game screen |
| Game lists V3 (12-17) | Reader profiles and *Mon année* screens (the web pages read the CMS server side: the app needs a web route for each), follow / unfollow (`/api/reader-follows`), reader search and similar readers (`/api/readers/*`), the bell's `reader_follow` / `reader_friend` kinds and the *Lecteurs* switch, the visibility value `friends`, review authors' `handle` |
| Loading bar (12-02) | A loading state between screens (the site shows a bar at the top from the tap until the new page, `NavigationProgress`) |
| Reader badges (11-13) | `RoleBadge` next to the reader's name (account screen, comments) |
| Games page (11-16), games library (11-17) | A games screen (`fetchAllGames`: releases, companies) with the same filters as `/games` (console, year, month, studio / publisher, genre, out / upcoming; `lib/game-library.ts` is pure and can be shared), reachable from the tabs |
| Company pages (11-17) | A studio / publisher screen: its games, then the articles about them |
| Console pages (11-18) | A console screen: its release, games coming and latest releases, its articles; reached from the game screen's consoles, the games list's consoles row, the search (consoles and studios first) and article tags that stand for a console or a studio (`/api/platforms`, `fetchAllPlatforms` / `fetchTagPages` shapes) |
| Search with suggestions and filters (11-13, games first and initials since 11-16) | A search screen on `/api/search` (`games=1`, `facets=1`, `category`, `game`, highlighting from `lib/search-query.ts`) |
| Game pages, *Also covers* (11-12) | A game screen (cover, releases per console with their precision, developers / publishers linking their screen, its articles incl. `relatedGames`), linked from the article byline |
| Tag and author pages | Tag and author screens, from the article's #tags and byline |
| Review score /10 (11-12), coloured (11-18) | Score pill on the article screen and the cards, same colours as the site (`scoreColors` in `apps/web/src/lib/score.ts`: gold 10, green 7-9, yellow 5-6, red 0-4) |
| Cover credit (11-16), caption apart (12-01) | Under the article screen's cover: "<caption> · Photo: <credit>" from the media's `credit` (`apps/web/src/lib/photo-credit.ts`, "Photo :" in French) |
| Lists grouped by day (11-12), latest first (11-17) | Section lists open on the 4 newest in one row, then the whole list with Today / Yesterday / date headers, month headers for a quiet section (`groupByDate`, `autoUnit`; esport always by day), conferences by year |
| Read next, previous / next (11-07) | Under the article |
| Newsletter sign-up (11-09) | A form (same CMS endpoint, consent box) |
| Light theme (11-07) | Follow the phone's light / dark setting |
| French version (11-16) | Language from the phone, a setting EN / FR; articles from `fr` (same `localizeArticle` logic), interface strings from `apps/web/src/lib/i18n/messages` |
| Photo credit (11-16) | "Photo: …" under the article's cover (`coverImageCredit`) |
| Comments (11-13) | Read, post, reply ("Replying to @name"), like / dislike, delete your own, report; moderators hide / restore / delete; same `/api/comments*` rules, with a Clerk session token |
| Esport Results, Calendar, Transfers (11-24) | Esport tabs (News, Results, Transfers, Calendar); Results and Calendar screens on `esport-matches` (CMS REST, public) with the game / level / tournament / day filters of `lib/esport.ts` (pure, shareable), times in the phone's zone; Transfers = esport articles tagged `transfers`, laid out like a section (the 4 newest, then by day; web since 11-24) |
| Esport by game (11-25) | Game chips on the esport News and Mercato screens (All games, CS2, Valorant, LoL, R6 Siege, Rocket League), the game kept when switching tabs |
| Esport anti-spoil (11-25) | A visible "Hide scores" switch on the esport screens (scores replaced by "Show", result articles blurred, reveal one by one), a default in the account settings (Clerk `unsafeMetadata.hideScores`, shared with the site), `spoiler` on articles; since 11-27 what it hides is chosen (final / live scores, winners, brackets, result articles blur / hide / show, games, followed teams only: `parsePrefs`, `isFree` in `apps/web/src/lib/spoilers.ts`, pure, and the account's `unsafeMetadata.spoilerPrefs`; a copy in the CMS `notify.spoilerPrefs` makes pushes follow it, so the app only has to send it to `notify-settings`) |
| Esport tournaments (11-25) | Since 11-27 inside the Competitions tab (no Tournaments tab: an edition's stages open their screen, the smaller tournaments of the week folded at the bottom), a stage screen with a link up to its competition with its bracket (columns per round) or standings and rounds, blurred while scores are hidden (`esport-tournaments`, public, `structure`) |
| Esport players (11-27) | A player screen: nickname, real name, country, role, team now and its matches, career, titles, competitions played, news; player links from team screens and teammates; player chips and links in the article text (`esport-players`, public; an article's `esportPlayers`) |
| Esport teams (11-27) | A team screen: roster, next matches, last results, titles, roster changes, competitions played, news, follow; team names link there from results, calendar, palmarès; team chips and links in the article text (`esport-teams`, `esport-lineups`, public; an article's `esportTeams`) |
| Esport competitions (11-27) | A Competitions tab: on now, coming, just finished with the winner, every competition with its last winner; a competition screen (this edition, palmarès, news); winners masked while anti-spoil hides them; competition chips on the article screen (`esport-leagues`, `esport-series`, public; an article's `esportLeagues`) |
| Esport names everywhere, edition pages (11-30) | Search suggests teams, players, competitions; every mention in an article links (not just the first), editions too ("IEM Cologne 2026" → its edition, "IEM" → the competition: `article.editions`, `linkify` with `yearless`); an edition screen (`/esport/competitions/<competition>/<edition>`: stages, teams and lineups, winner, news) that titles, palmarès and stage screens lead to; on team, player, competition and edition screens a breadcrumb and the screen's own sections instead of the game-wide tabs |
| Esport Teams and Players tabs (11-30) | Two tabs after Competitions: every team (by level, roster, search by name, acronym or player) and every player (by their team's level, team, country, search by nickname, real name or team) of the last 13 months' big competitions, game chips (`/esport/teams`, `/esport/players` on the web; `lib/esport-team-directory.ts`, `lib/esport-player-directory.ts`, pure) |
| Esport tier C (11-30) | Competitions, teams and players of tier C too, folded at the bottom of the Competitions, Teams and Players screens and loaded when opened or searched (`/api/esport-directory`, as the site does since the Vercel cost cut); lists of 60 per level with "Show more" |
| Dota 2 (11-30) | A sixth game everywhere the esport screens list games (`ESPORT_GAMES` from `apps/web/src/lib/esport.ts`: chips, filters, badge colour, anti-spoil games), nothing else to build |
| Esport game badges (11-25) | On esport article cards, over the cover: the game (CS2, LoL…) in its colour (same colours on results and tournaments) and a quieter "Mercato" for roster news; since 11-27 also next to "Esport" in the home page's Top stories, blurred title or not; tabs News, Transfers, Results, Calendar, Competitions, Teams, Players (since 11-30; Tournaments merged into Competitions on 11-27) |
| Covers of any shape (11-27) | Cards and the article screen: a cover with `coverImageFit: 'contain'` shown whole over a blurred copy, the others cropped around `coverImageFocus` (both from `mapArticle`, shared) |
| Events calendar (11-27), months strip (12-02) | A calendar screen from the Conferences tab (*Schedule*), the next 12 months on top with their counts: on now, upcoming by month, past with the recap; start in the phone's zone, countdown, stream and official links (CMS `events`, public; logic in `apps/web/src/lib/events.ts`, pure) |
| Release calendar (11-27) | A releases screen from the games screen: upcoming by month / quarter / year / TBA, last six months, console filter (`apps/web/src/lib/release-calendar.ts`, pure) |
| Esport follows and bell (11-25) | Follow a team, a tournament or a match (`/api/esport-follows` behind Clerk, CMS `esport-follows`), notifications list and unread count (`/api/notifications`), delete one (×) or all (« Clear all »), notify settings (`/api/notify-settings`); and push: a "Notifications on this device" switch registering the phone's push token with the CMS (Expo push instead of web push) |
| Comment notifications (12-08) | The bell's two new kinds (`comment_reply`, `comment_like`: names, count, snippet, the comment's anchor) and the two Preferences switches (`commentReplies`, `commentLikes` in `/api/notify-settings`) |
| My comments (12-08) | A "My comments" screen from the account (newest first, 20 at a time, see in the discussion, delete), on `/api/comments/mine` |
| Followed games in the bell (12-08) | The bell's `game_article` kind (game, count, latest article, spoiler) and the *Followed games* switch (`games` in `/api/notify-settings`) |
| Esport Schedule day strip (12-02) | The week's days above the matches with their counts, today marked, a tap filters the day (`dayCounts`); the tab is called Programme / Schedule |
| Competitions open when few (12-02) | A game with 80 competitions or fewer shows them all, tier C included (`opensAll`); a stage without a bracket is plain text |
| Esport descriptions (12-02) | The short EN/FR description under a player's, team's, competition's or edition's title (`description` / `descriptionFr` from the CMS, `lib/esport-description.ts`) |

## 8. Infrastructure, CI/CD & deployment

Monthly costs (paid, free with limits, coming): [`COSTS.md`](./COSTS.md). Neon moved to the Launch plan on 2026-11-19 after the Free plan's 5 GB transfer cap.

### Docker

| Pri | Item                         | Notes                                                                              |
| --- | ---------------------------- | ---------------------------------------------------------------------------------- |
| ✅  | Dockerfile for web           | Done (2026-11-06) — `apps/web/Dockerfile`: turbo prune → build with `NEXT_OUTPUT=standalone` → ~400 MB non-root image. Exit door only, production stays on Vercel. `DEPLOYMENT.md` §10 |
| ✅  | Dockerfile for CMS           | Done (2026-11-06) — Payload's starter replaced: same pattern, plus a `migrate` target for pre-deploy migrations. Tested with a real upload (sharp on Alpine). `DEPLOYMENT.md` §10 |
| ✅  | Extend root `docker-compose` | Postgres + Meilisearch for local dev. Web and CMS still run via `pnpm dev` (faster reloads than containers) |

### CI (GitHub Actions or similar)

Lint + type-check + build on PR are done (see [Done → CI/CD](#cicd)). Remaining:

| Pri | Item                     | Notes                                                                                            |
| --- | ------------------------ | ------------------------------------------------------------------------------------------------ |
| ✅  | Lint + type-check mobile | Done with the Expo 58 upgrade (roadmap #12): ESLint 9 flat config, mobile back in CI lint + type-check |
| ✅  | CMS tests in CI          | Done (2026-11-06) — the Payload template's placeholder tests replaced: `test:int` covers slug generation + clash suffix, `publishedAt` stamping, `previousSlugs` on rename, public read access; `test:e2e` logs into the admin and opens the dashboard, users and articles. Both run in the CI build job after migrations + seed |
| ✅  | Preview deploys          | Already on (Vercel's default): every branch/PR gets a preview linked on the PR, reading the prod CMS. Confirmed 2026-11-06 — `DEPLOYMENT.md` §3 |
| ✅  | Private repo, CI minutes | 2026-12-01: the repo was public (SendPanda's and CS2Odds' prospecting emails found it); Alex makes it private (Settings → Change visibility). Its Actions minutes then count (2,000 free a month, ~1,800 used in November): CI skips pushes and PRs that only change Markdown (`paths-ignore`), the README's CI badge is gone (a private repo's badge doesn't show) |
| ✅  | Dependabot alerts it couldn't fix | 2026-12-01: its security updates for `cross-spawn` (7.0.6, command injection on Windows, critical; our servers are Linux) and `glob` (13.0.6, two medium issues) failed on every push ("security_update_not_possible": transitive). Fixed with `pnpm-workspace.yaml` overrides (`cross-spawn` ^7.1.2, `glob` ^14.0.6: one advisory is only fixed in 14), lockfile only. glob 13 → 14 touches only Expo's CLI and fingerprint: checked with the app's next bundle (§7, Babel 8 row) |
| ✅  | Monthly audit 2026-12    | 2026-12-02 (`pnpm audit`, lockfile only): new overrides `ws` ^7.5.14 (React Native's, high) and `terser` ^5.51.3 (Vite's), `node-forge` raised to ^1.4.4 (Expo CLI); `postcss-selector-parser` pin dropped (nothing uses it since Tailwind 4). Still tolerated: `esbuild` 0.18 (drizzle-kit's `@esbuild-kit`, pinned ~0.18.20) and `minimatch` 10 (Expo fingerprint, typescript-eslint): fixed only in a new major |
| ✅  | Dependabot               | Done (2026-11-06) — `.github/dependabot.yml`: weekly grouped npm PRs (minor/patch, Payload, Sentry; majors one by one), monthly Actions. React/RN/Expo ignored (move with Expo SDK upgrades). Browser-data packages (`caniuse-lite`, `baseline-browser-mapping`) exempt from its 3-day release-age window since 2026-11-09, they blocked a whole run. How to handle the PRs: README → Dependency updates |
| ✅  | Dependabot round 2026-12-07 | Every npm PR was red. Cause: a CMS int test (esport ticks) whose run id is the time in base 36: from 2026-12-07 it could be all letters, so the player "Ace<id>" read as a plain word, which needs a team to count; the test failed one run in four. Its id now always ends with a digit. Then, in one commit instead of the PRs: Sentry 11.23 (#18), the minor/patch group (#19: Next 16.5.0 on web and CMS, eslint-config-next, sharp 0.35.6, Clerk localizations 4.29.2, Playwright 1.65.2, prettier, postcss, tailwind-merge, Babel 8.1.5 on mobile), `@types/node` 22.20.7 everywhere (web was on 20; Node 22 is what runs), and an override `minimatch` ^11.0.10 (alert #303, low). Closed and ignored as majors: TypeScript 7 (#22, typescript-eslint can't lint it), graphql 17 (#20, Payload wants ^16), `@types/node` 26 (#21). Checked locally with the CI sequence: lint, type-check, unit tests, build, migrations, seed, CMS int tests twice |
| ✅  | Expo patch updates, app checked | 2026-12-07 (P1): Alex opened the app in Expo Go (iOS bundle fine). Then `npx expo install` for the SDK's patches: expo 58.1.1, @expo/metro-runtime 58.0.18, expo-constants 58.0.16, expo-linking 58.0.17, expo-router 58.0.34, expo-splash-screen 58.0.15, expo-status-bar 58.0.5 (now listed as a config plugin in `app.json`). TypeScript back to 6.0.3 in the app: Dependabot #23 had set it to 5.9.3 with the rest; TypeScript is now ignored by Dependabot (README → Dependency updates). Checked: lint, type-check, tests, `npx expo export` for iOS and Android. `@babel/core` 8 stays (`expo install --check` asks for 7: tolerated since the Babel 8 check of 12-02). Same day Alex ran `pnpm self-update`, which moved the project to pnpm 12 (`packageManager`, an `allowBuilds` block, a pnpm 12 lockfile header) and broke the install; reverted, the project stays on pnpm 10.34.5 |
| ✅  | Dependabot majors, 2026-12-07 | The config change of the morning made Dependabot open the week's majors at once, each red or failing on Vercel. dotenv 18 (#25, green) and web-push 4 (#27: an ES module without a default export, `import * as webpush` now; checked by encrypting a test push) taken in one commit; Clerk 7 (#24: `UserButton` props changed) and ESLint 10 (#26: eslint-config-expo's React plugin breaks) closed and ignored as majors. Vercel no longer builds a preview of any branch but `main` (`vercel-ignore.sh`): Dependabot's branches were billed builds that mailed failures |
| ✅  | Dependabot round 2026-12-21 | Sentry 11.28 (#33) merged. Payload 3.97.0 (#32, security fixes, no schema change: `migrate:create` found nothing) and the minor/patch group (#34: Next 16.5.3, Playwright 1.66.1, Babel 8.1.8, Clerk localizations 4.30, turbo, prettier, tsx, meilisearch, postcss) were green but went into conflict after #33; Dependabot's rebase of the Payload group failed again on npm "socket hang up" (second week in a row, it then closes the PR), so both went into one commit, resolved with `--config.minimum-release-age=4320` like Dependabot. Checked with the CI sequence: lint, type-check, unit tests, build, migrations, seed, CMS int tests |

### Deployment (production)

📄 Full runbook: **[`DEPLOYMENT.md`](./DEPLOYMENT.md)**. The steps below are the
checklist it walks through.

| Pri | Item                  | Notes                                                                                                                                              |
| --- | --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| ✅  | Custom domains + DNS      | Done — `akavish.gg` (web) + `cms.akavish.gg` (CMS) on Cloudflare DNS, prod URLs wired, `www` 308s to the apex, Email Routing forwarding          |
| ✅  | CDN / caching             | Done (2026-11-07) — public API responses cached by Vercel's CDN (`s-maxage=60`, stale-while-revalidate). Media served from `media.akavish.gg`, cached by Cloudflare (2026-11-09, `DEPLOYMENT.md` §4e) |
| P2  | Mobile release            | Expo EAS build + store submission                                                                                                                  |
| P3  | Staging environment       | Mirror of prod for QA                                                                                                                              |

## 9. Observability, security & legal

| Pri | Item               | Notes                                                                  |
| --- | ------------------ | ---------------------------------------------------------------------- |
| ✅  | Error monitoring   | Sentry on web (client + server + edge, tunnelled through `/monitoring`) and CMS (server only). Errors + performance tracing, sampled to fit the free tier. Session Replay off on privacy grounds. Source maps upload confirmed 2026-11-06 (readable stack traces). 2026-12-10 (AKAVISH-WEB-6 on a tag page): a promise rejected with a bare browser `Event` (a script or chunk that failed to load on the reader's side) is ignored like the other network noise (`IGNORED_ERRORS` in `lib/sentry-shared.ts`). 2026-12-15: so is Clerk failing in a reader's browser (script blocked, AKAVISH-WEB-7; browser too old, AKAVISH-WEB-5). 2026-12-21: and a Server Action of an older build called from a tab left open across a deploy (Clerk's sign-out, `UnrecognizedActionError`, AKAVISH-WEB-8; a reload fixes it). CMS (same day): an article too big for /admin to save (the TGA live page, ~450 KB of JSON, over Next's 1 MB Server Action body, AKAVISH-CMS-2) now goes up to 10 MB (`experimental.serverActions.bodySizeLimit` in `apps/cms/next.config.ts`), and a dropped idle database connection (AKAVISH-CMS-3, an uncaught 'error' on the pg pool that could take the CMS down) is logged instead (`src/lib/db-pool.ts`, onInit) |
| ✅  | Secrets management | Prod secrets live only in Railway / Vercel / GitHub secrets, never in committed files; rotation runbook in `DEPLOYMENT.md` §8 |
| ✅  | Rate limiting      | Done (2026-11-07) — per-IP limits on `/api/search` (30/min, 60 since 2026-11-13) and `/api/articles*` (120/min), 429 + Retry-After; in-memory, so approximate on Vercel; a Vercel Firewall rule (30/min on `/api/search`, 429) counts across instances since 2026-11-09 (`DEPLOYMENT.md` §4e) |
| ✅  | Uptime monitoring  | UptimeRobot probes on web + CMS/DB, email alerts (`DEPLOYMENT.md` §4d) |
| ✅  | Legal pages        | Done — `/privacy`, `/terms`, `/legal` in EN + FR (roadmap #8)          |
| ✅  | Cookie consent     | Not needed: cookieless analytics, only strictly necessary Clerk cookies — explained in `/privacy` |
| ✅  | Logging            | Done (2026-11-07) — JSON logs on web (`lib/log.ts`) and CMS (Payload logger in production), searchable in Vercel and Railway; no IPs or search terms (`DEPLOYMENT.md` §4e) |

## 10. Testing & docs

| Pri | Item                 | Notes                                                                  |
| --- | -------------------- | ---------------------------------------------------------------------- |
| ✅  | Unit tests           | vitest in `apps/web`, `apps/mobile`, `apps/cms` (`src/**/*.test.ts`) and `packages/api-client` (`pnpm test`), CMS integration (articles, newsletter, scout) + admin e2e tests, and Playwright on the public site (`apps/web/tests/e2e/`, desktop + mobile), all in CI |
| ✅  | API contract checks  | The shared mapper is unit-tested, and a test fails if the web and CMS category lists drift |
| ✅  | Contributor docs     | Done (2026-11-06) — `CONTRIBUTING.md`: the loop, adding a field/collection (migration steps), adding a page (data, SEO, a11y rules), where the tests live, commits |
| ✅  | Architecture diagram | Done (2026-11-06) — Mermaid diagram in the README ("How the pieces talk"): apps, hosts, every service, monitoring and backups |

---

## 11. Learning projects (AI, data, ops)

Ideas from friends of Alex (2026-12-07): use Akavish to learn skills that are
rare in startups, on a project he cares about, and show them in interviews
(a personal project in production stands out). Already there to build on: the
news scraper (the scout, with its triage and drafts), Sentry, UptimeRobot,
logs, Vercel Analytics. Search, keywords vs AI: §4.

| Pri | Item | Notes |
| --- | ---- | ----- |
| ✅  | Akavish MCP server | 2026-12-21, 🟢 no migration, built on the branch `feat/mcp-server` (started with Google Antigravity, to learn it), reviewed and merged into main the same day (release dates credited "Akavish (official announcements) + IGDB.com", since they also come from the scout; no em dash in the tools' text; lockfile cut down to the new packages). `POST /api/mcp` on the web (Vercel), public, read-only, stateless Streamable HTTP with JSON answers: no sessions, no SSE, no Redis, `@modelcontextprotocol/sdk` + `zod`. 7 tools in `apps/web/src/lib/mcp/`: `search_articles`, `get_article` (Lexical → Markdown, ~8,000 characters, spoiler flag), `list_latest_articles`, `search_games`, `get_game` (time to beat with the page's rules, IGDB.com credited), `list_upcoming_releases` (a year at most, DLC and TBA left out), `list_events`. `list_esport_matches` (match name, competition, time, link) was dropped the same evening, Alex's call: it passed PandaScore's data on (see Known notes). Each returns `structuredContent` with its `outputSchema` and a text summary; a miss or a bad input is a readable `isError` result. Reads the CMS through `lib/payload.ts` like the public pages (published only, no secret); article search shared with `/api/search` (`lib/article-search.ts`, same behaviour, tested). 60 requests a minute per IP (`lib/rate-limit.ts`), no IP logged, no new data collected: nothing to add to `lib/legal.ts` or `/privacy`. README → MCP server. **2026-12-22:** a public page, `akavish.gg/mcp` and `/fr/mcp` (address, how to connect Claude, Claude Code, ChatGPT, Cursor, VS Code, the tools, example questions; footer link *For AI assistants (MCP)*, sitemap), and the listing in the official MCP Registry as `gg.akavish/akavish` (`apps/web/server.json`, domain proved by `/.well-known/mcp-registry-auth`, key on Alex's Mac: README → MCP server → Registry). **Same day, SDK v2:** Sentry AKAVISH-WEB-9, a client speaking the 2026-07-28 spec (stateless, no `initialize`) was refused by SDK 1.x ("Unsupported protocol version"); moved to `@modelcontextprotocol/server` 2.6.0, which serves both eras (README → MCP server) |
| ✅  | MCP server, phase 2: the owner's private tools | 2026-12-23, 🟢 no migration. Alex: "le truc le plus sécurisé possible", tools: scout stories, drafts (from a story or from text), read the drafts, translate again. On the CMS, not the web: `https://cms.akavish.gg/mcp` (`apps/cms/src/mcp/`), Payload at hand, no new secret between Vercel and Railway, nothing mixed with the public server or PandaScore, and no Clerk 7 needed on the web. OAuth 2.1 with Clerk as the authorization server (`@clerk/mcp-tools` 1.2 `fetch` adapter + `@clerk/backend` 3): PKCE, consent, tokens bound to the URL by their audience, a day long, revocable; Client ID Metadata Documents, dynamic registration left off. Then only `MCP_OWNER_CLERK_ID` (any reader can sign in to Clerk: another account's valid token gets a 403 and a 🚨 on Discord). Not discoverable without a token, 60 calls a minute, no reporting to Clerk. 7 tools: `list_stories`, `get_story`, `draft_from_story` (the Discord buttons' job), `create_draft`, `list_drafts`, `get_article`, `retranslate_article` (the `translateArticle` job takes `force` now). Nothing publishes or deletes; every write is told on Discord (`🤖 MCP : …`); outside text under `untrusted`. Live the same day: Alex registered it in Clerk (Agents → MCP servers, check green), made a secret key of its own for the CMS (`cms-mcp`, Vercel's was no longer readable, and this way it's revoked alone), set the 3 Railway vars and connected Claude: works (DEPLOYMENT → 6.5e). Tests: `src/mcp/endpoint.test.ts` (off, 401 with the metadata, the metadata itself), `tests/int/mcp-studio.int.spec.ts`, the story tools in `scout.int.spec.ts`. README → Private MCP server |
| ✅  | MCP server, phase 3: semantic search | 2026-12-22, `semantic_search` (step 5 of "Semantic search", §4) |
| P3  | Analytics of our own | Beyond Vercel Analytics' page views: what readers actually do (articles read to the end, from which section or search, returning readers, follows, comments, newsletter sign-ups), and how the scout does (stories found, drafted, published, rejected, time to publish, cost per published article). An event table and a private dashboard; cookieless, in line with `/privacy` |
| ✅  | Monitoring alerts (`#monitoring`) | 2026-12-23, 🟠 migration `20261223_153121_monitoring` (additive: the `monitoring` task in the jobs enums). Alex: "tout d'un coup", in a channel of its own. The CMS task `monitoring` (every 5 min, `apps/cms/src/monitoring/`) looks for what stops without an error: the scout silent for 2 h in the day, a source failing, the semantic index or the French late, a queued job past its time (scheduled publications included), a social post stuck, a scheduled task without a good run (each task's `onSuccess` writes its last good run in Payload's key-value store), the AI spend doubling, and a deploy that didn't happen (15 min after a green CI, the CMS's `RAILWAY_GIT_COMMIT_SHA` and the site's new `/api/version` against main, through GitHub's API with a read-only token, docs and the other app's files left out; checked from the CMS rather than a GitHub Actions workflow, which would have spent Actions minutes waiting on every push). Said once (🔴), again every 6 h, and when fixed (✅); Monday 9:00 the week's health. The 🔧 Jobs watchdog and the MCP's audit moved to `#monitoring` too; the budget alerts keep their channel. Each run pings healthchecks.io: the CMS or its jobs stopping is told from outside. `GET /api/monitoring` (editors). Setup: DEPLOYMENT → 4d → Monitoring alerts. Left for later: Search Console errors, Vercel usage (their APIs) |
| ✅  | French translation: a wrong segment count no longer fails the article | 2026-12-23, 🟢 CMS only. The monitoring's first alert: article 846 (Yokoyama) failed twice with "wrong number of segments", forced again from the private MCP, failed again. The whole-article answer's title, excerpt… are kept and the segments asked again three at a time (`translateSegmentsInChunks`); the error now gives the counts. apps/cms/README → French edition Then the new error said "got none then none": no usable list at all; a list sent as JSON text is now read as a list (`coerceSegments`), and a missing one also goes three at a time |

## Known notes / gotchas

- **The MCP server never passes on PandaScore's data** (2026-12-21): on the free plan (*Fixture*), PandaScore's terms (articles 6.3 and 6.4) allow showing its data on our own website, for information, and forbid transferring it to third parties, free or paid; a public API is one, and a match's name, competition and time are its data too. So there is no esport match tool (`list_esport_matches` was built, then removed the same day, Alex's call: the whole esport section depends on that free plan); esport articles stay reachable through the article tools. Bring it back only with PandaScore's written OK or a plan that allows it (the code is in git history, commit cd6db0a). The same article 6.4 asks for "Source: PandaScore" on any medium showing its data: since 2026-12-21 every page's footer says "Esport data source: PandaScore" / "Source des données esport : PandaScore" (`footer.esportSource`; site-wide, since team and player names also show in article chips, the bell and search), and the morning recap lists "Esport results (PandaScore)" under Sources.
- **Never run prettier on existing `apps/web` files** (2026-12-16): the web isn't formatted with the root `.prettierrc` (lines up to ~120, no trailing commas in calls), so prettier rewrites hundreds of unrelated lines. Format by hand, or new files only with `--print-width 120 --trailing-comma es5`. The CMS mostly follows the root config, but not every file (`lib/comments.ts`, `collections/Readers.ts`): check with `prettier --check` on the file before writing it.
- Run the CMS and web as **two separate processes** (ports 3001 and 3000).
- **Inside a transaction (`req`), never let a Payload operation fail, even in a
  try/catch** (2026-12-15): a `findByID` that misses or an `update` of a
  document gone throws, and Payload rolls the whole transaction back before
  the catch runs; everything after runs outside it. That is how a reader's
  account deletion restored their own votes and then failed on them (the
  last reply under a "Comment deleted" was theirs: the placeholder went in the
  transaction, was still seen from outside it, and its recount hit a 404
  inside). Read with `find` + `req` (`findComment(payload, id, req)` in
  `src/lib/comments.ts`), which returns nothing instead of throwing. Seen in
  CI as a flaky comments teardown (it depended on the order the readers were
  deleted in); regression test "the last replier of a Comment deleted…".
- **JSON-LD: one script per object** (`components/JsonLd.tsx`, 2026-11-27).
  A top-level array is valid for Google, but scripts that read
  `data["@context"]` (a browser extension, Safari) threw on it and Sentry
  logged it as ours (AKAVISH-WEB-4: `undefined is not an object (evaluating
  'r["@context"].toLowerCase')`, article pages). Every object carries its own
  `@context`; the e2e test checks it.
- **Games: one date per console, and the first one is computed.** Edit a
  game's dates in its *Releases* rows, never `releaseDate` (read-only, the
  hook recomputes it, with `platforms`). A date known only to the month,
  quarter or year is stored as its first day with the precision; the admin's
  date picker saves local midnight, the hook takes the nearest UTC day. Early
  access vs 1.0: the backfill used the full release (1.0) when announced.
  A cancelled game has no release row (it then shows in no period).
- **A deploy can stop the scout mid-run** (2026-11-18: nothing from 17:45
  to the evening, no 8 pm digest). Payload leaves the run "processing",
  schedules nothing while it exists and never retries it. Fixed: the
  schedule's `beforeSchedule` deletes a scout run older than 20 minutes
  (`releaseStaleScoutRuns`). Since 2026-12-01 (a CMS deploy stopped the
  scout from 17:12 to 17:35), also a run older than the server itself once
  it has been up 2 minutes (`scout/stale.ts`): after a deploy the scout
  resumes at the next 5-minute tick. The esport descriptions job gets the same release since
  2026-12-02 (a deploy blocked it from 11:54 that day). If Discord goes quiet, check `scout-sources`
  *lastFetchedAt* in /admin: it moves every 5 minutes when the scout runs.
- **Consoles are documents, matched by name** (2026-11-18). A release links
  to *Platforms*; the scout matches a console on its slug, name or alias and
  creates the ones it doesn't find. A console it created under a different
  spelling (« PS6 » next to « PlayStation 6 »): add the spelling to the
  other's *aliases*, move its games, delete it. A brand tag isn't a console:
  the migration gave the « Xbox » tag to Xbox Series and kept « PlayStation »
  off the 1994 console.
- **Esport photos: the organisers' galleries, credited in detail** (Alex's
  call, 2026-12-01, no permission emails: what the galleries ask for is
  mostly a detailed credit). Galleries: Esports World Cup
  (esportsworldcup.com/en/media-gallery), ESL (photos.eslgaming.com/Press),
  PGL (photos.pglesports.com), BLAST (flickr.com/photos/blastesports),
  StarLadder (flickr.com/photos/starladder), Riot (flickr.com/photos/lolesports
  and /valorantesports). Players' photos are fine. **Credit** on the media:
  "Subject, Event · Photographer / Organiser", e.g. "Memento, LEC 2026 ·
  Wojciech Wandzel / Riot Games", shown "Memento, LEC 2026 · Photo: Wojciech
  Wandzel / Riot Games" (`apps/web/src/lib/photo-credit.ts`); photographer
  left out when unknown ("100 Thieves, PGL Major Singapore 2026, Stage 3
  Qualified · PGL"). Every photo credit rewritten so on 2026-12-01 (one
  name per organiser: BLAST, ESL, PGL, Esports World Cup). BLAST: keep its watermark in frame. Picked by hand: Flickr's
  API needs a paid Pro account and SmugMug (ESL, PGL) blocks robots, so the
  scout doesn't fetch from them (EWC alone wasn't worth it). Never
  Liquipedia's photos (permission given to them, not us).
- **Keep the pages cacheable (ISR).** Until 2026-11-16 every page was
  rendered per request (`private, no-store`): Clerk's server `<SignedIn>` /
  `<SignedOut>` in the header read the session, and the list pages read
  `searchParams` for `?page=`. Now the header's auth is a client component
  (`components/HeaderAuth.tsx`), list pages read the page from the path (the
  proxy rewrites `?page=N` to `/page/N` internally: `[category]/page/[n]`,
  `tag|author|game/[slug]/page/[n]`, shared code in each `list.tsx`), and
  pages with a dynamic slug export `generateStaticParams() { return [] }`
  (rendered on first visit, then cached). In a page: no `cookies()`,
  `headers()`, `searchParams`, server Clerk helpers, or the page goes back to
  per-request (only `/account` and the newsletter pages are, on purpose).
  e2e checks the `Cache-Control` of a few pages.
- **Languages: never import `next/link` in the web.** Use
  `@/components/LocaleLink`, which keeps `/fr` on French pages; a plain
  `next/link` sends French readers to the English page. Server pages call
  `setRequestLocale((await params).locale)` first (and in `generateMetadata`),
  or `getMessages()` falls back to English.
- **No Vercel image optimization** (2026-11-18): its free plan counts every
  transformation (5,000 a month, 75 % used in the first week, past 100 % images
  break). `images.unoptimized: true`; every `<Image>` gets a size Payload
  already made, from `mediaUrl(…, 'card' | 'hero' | 'square')`: cards, search
  and saved articles use `coverImageCard`, the article top and the home lead
  `coverImage` (hero). A new `<Image>` must pick the smallest size that fits.
  Every size is WebP since 2026-11-23 (`formatOptions` in `Media.ts`, 30-40 %
  lighter than JPEG, ~70 % on PNG screenshots), and exists for every image
  (`withoutEnlargement: true`: before, 306 of 417 images had no `hero` and the
  article top served the original). Old images: `scripts/media-webp.mjs`.
  `DEPLOYMENT.md` §4b.
- **List pagination uses plain `<a>` links, not `LocaleLink`** (fixed
  2026-11-18). List pages read their page from the path the proxy rewrites
  `?page=N` to (`/news/page/2`), so on French pages the client router took
  `/fr/news` and `/fr/news?page=2` for the same cached page: the address
  changed, the list didn't (English worked because its proxy rewrite told the
  router more). `components/Pagination.tsx` builds the href with `localHref`
  and does a full load. Same for any future link that only changes `?page=`.
- **A reader's `emailVerified` in the CMS can be stale.** It's refreshed from
  Clerk on each write (and on `/account`), not when the reader verifies. So the
  comments form trusts Clerk's own client-side status, never the CMS copy
  (2026-11-13: accounts synced before comments existed saw "Verify your email"
  while verified). The server checks Clerk again on every write.
- **ISR serves stale once.** With `revalidate = 30`, the first visit after 30 s
  gets the old page while Next rebuilds it in the background, and the CMS
  fetch cache has its own 30 s on top: that's why a category page needed 2-3
  reloads to show a new article (Nov 2026). Fixed with on-demand revalidation
  (`/api/revalidate`, `cms` cache tag); every web read of the CMS must go
  through `cmsFetch` to get the tag.
- **Flushing the whole cache on every save is expensive.** Until 2026-11-19
  each CMS save (the scout saves games, tags, translations…) dropped every
  cached page: ~15K Vercel ISR writes a day (137K of the 200K free a month)
  and most of the CPU. Now the ping names cache tags (`TAGS` in
  `apps/web/src/lib/revalidate.ts`, built the same way in
  `apps/cms/src/lib/revalidate-web.ts`). A new CMS read picks its tag: a list
  of articles → `TAGS.articles` (5 min), one document → its own tag (1 h), an
  entity page's articles → the entity's tag (`fetchArticles({ cacheTags })`).
  Untagged reads only follow their timer. 2026-11-23: the WebP conversion deleted the old
  JPEG sizes, and the "Read next" cards (untagged then), console and studio
  pages showed broken images; now an image with new files drops everything,
  "Read next" has its own tag (`article-extras`), and `POST /api/revalidate-web`
  (editors) flushes by hand. CI sets `REVALIDATE_SECRET` so the
  e2e tests that edit content (French version, cover credit) use the ping. Renames shown on other pages
  (a studio's name on a game page) catch up within the hour.
- **Editors don't see the readers.** Readers, Subscribers, saved articles and
  followed games are admins-only (personal data), so Payload hides the whole
  Readers group from an editor account, such as the scout's
  (`scout@akavish.gg`). Logged in with it by mistake (2026-11-23), the admin
  looked like it had lost them. The header now shows the logged-in email and
  role, with a visible Log out (`src/components/admin/AccountBar.tsx`).
- **Tailwind 4** (2026-11-23, Dependabot #11 couldn't pass alone): migrated
  with `@tailwindcss/upgrade`, the theme moved to `@theme inline` in
  `globals.css`, `@tailwindcss/postcss` replaces `autoprefixer`. Kept v3's
  look on purpose: pointer cursor on buttons, grey placeholders, gray-200
  default border (compat block in `globals.css`), and `ContentPage` headings
  lost their `mt-8 mb-2` (v3's `space-y-4` overrode them; v4 wouldn't).
  Checked: 52 screenshots (13 pages × dark/light × desktop/phone) identical
  to v3. Needs Safari 16.4+, Chrome 111+, Firefox 128+.
- Articles must be **Published** to appear publicly; drafts are editor-only.
- **CI and Ubuntu's apt mirrors.** GitHub runners sometimes can't resolve the
  Ubuntu mirrors; `playwright install --with-deps` then hung 25 min and failed
  (2026-11-11). CI now installs Chromium from Playwright's CDN and the system
  libraries best-effort, capped at 4 min (`ci.yml`). If e2e then fails on a
  missing library, just re-run the job later.
- Use **Node 22 LTS (≥ 22.13)** — required by Expo 58 for the mobile app; web and
  CMS also run on Node 20. Avoid Node 25: it ran the CMS out of heap memory.
- **Don't import from `apps/cms/src/payload-types.ts`.** It's generated by
  `pnpm generate:types` and gitignored, so it exists on your machine but not in
  CI: the import type-checks locally and fails `pnpm type-check` in CI (it broke
  the first push of `pnpm seed`). Spell out the few types needed instead.
- New CMS collections default to **private** reads — add `access.read` if the
  frontend needs them.
- The CMS schema is managed by **versioned migrations** (`push: false`). Change a
  collection → `pnpm migrate:create <name>` + `pnpm migrate`, commit; Railway's
  pre-deploy applies them to prod. See `DEPLOYMENT.md` §5.
- **A plugin's schema must not depend on an env var.** The R2 storage plugin
  only added `prefix` / `_objectKey` to `media` when `R2_BUCKET` was set, so the
  Payload 3.93 migration, generated locally without R2, missed them and prod's
  `/api/media` answered 500 until 2026-11-09 (fix: `alwaysInsertFields: true` +
  migration `storage_object_key`). Check any new plugin for the same trap.
- **Categories have one source: `packages/api-client/src/categories.ts`**
  (web and mobile; the web's `lib/categories.ts` just re-exports it). Slug
  (`leaks`), CMS value (`leak`) and labels live there; it must match the
  `category` select options in `apps/cms/src/collections/Articles.ts` (a test
  checks). A few components still keep
  their own singular-label map (`ArticleCard`, the article page, `SearchResults`,
  the OG image) — migrate them when next touched.
- **The scout fetches as an identified bot, and takes no for an answer.** Its
  User-Agent is `AkavishScout/1.0 (+https://akavish.gg)`. A site that answers
  403 to it doesn't want automated readers: drop the feed, never switch to a
  browser User-Agent to get through. Same spirit as Reddit (left out because
  commercial use needs their agreement) and X (official API only).
- **`pnpm test` in `apps/cms` is the unit tests now** (`src/**/*.test.ts`, no
  database); the integration and admin tests stay `test:int` and `test:e2e`.
- **Hydration can fail, rarely, for reasons outside our code.** Removing a
  `<script>` from `<head>` while React is still hydrating makes it throw the
  server HTML away (React #418) and re-render the whole document, which also
  resets `<html>`'s attributes. Three sources were found (Nov 2026, through the
  then-flaky theme e2e test): Next's chunk loader (~1 load in 30 locally, can't
  be fixed on our side), Vercel Analytics' script failing to load (an ad
  blocker does that: now mounted after `load`, `components/DeferredAnalytics.tsx`)
  and Clerk's script failing to load (the e2e fixture now serves it empty
  instead of aborting it). The page still works; what got lost was the reader's
  light theme, and `ThemeToggle` now restores it after such a re-render. Rule:
  anything set on `<html>` or `<body>` outside React must be re-applied on
  mount, never set once by a script only.
- **Contrast on the dark theme:** small text on `zinc-950`/`zinc-900` must be
  `text-zinc-400` or lighter. `zinc-500` (4.1:1) only passes for large bold text
  (the Wordmark's "ish"); `zinc-600` (2.6:1) never does. White text on green
  buttons needs `bg-emerald-700` (`600` is 3.8:1). Found by the #20 audit.
- **Light/dark theme: write the dark classes, never raw hex.** `bg-zinc-950`,
  `text-white`, `text-zinc-400`, `text-emerald-400`… are CSS variables that
  flip for the light theme (`globals.css`). A hard-coded colour (`#09090b`,
  `style={{ color }}`) stays dark in light mode. Text on the green buttons is
  `text-on-accent` (always white), not `text-white` (which turns black).
  Exceptions on purpose: `global-error.tsx` (renders outside the layout, dark
  only) and the OG images (`lib/og.tsx`).
- **Card images take `alt=""`** — the title is right next to them in the same
  link. The article hero uses the editor's alt (`article.coverImageAlt`).
- **No `loading.tsx` on routes that can 404 or redirect.** A `loading.tsx`
  makes Next stream the page, and once streaming has started `notFound()` and
  `permanentRedirect()` can't change the status: a missing article answered
  **200** and a renamed one did a client-side hop instead of a **308**. Only the
  home page keeps one, inside the `(home)` route group so it covers nothing
  else. The public e2e tests check the real 404 and 308.
- **Never show operational details to readers.** Fallbacks go through
  `components/StatusMessage.tsx`; diagnostics belong in Sentry and the logs.
- **`app/(home)/loading.tsx` mirrors the home layout** — change one, change the other,
  or the page jumps when content arrives.
- **`overrides` in `pnpm-workspace.yaml` are security pins only** (transitive
  packages with a known vulnerability, each kept to its parent's major — see
  README → Dependency updates). Don't add React there, as below.
- **Don't re-add React `overrides` to `pnpm-workspace.yaml`.** They were there
  for months but never applied (pnpm only reads them from that file since 10.5,
  and `packageManager` was pinned to pnpm 9 — the lockfile had no `overrides:`
  block, which proved it). Each app resolves its own React types from its own
  `node_modules` (pnpm's default isolated layout). A repo-wide `react`
  override would force one exact React version on every app, but each app pins
  its own: Expo pins React to the SDK (19.3.0 on SDK 58, must match React
  Native exactly), Next and Payload pin theirs (19.2.x).
- **`.npmrc` is local-only.** It's gitignored, so CI, Vercel and Railway have
  always installed **without** it (pnpm's default isolated layout) — and build,
  run and pass the CMS tests that way. A local `.npmrc` with
  `shamefully-hoist=true` / `public-hoist-pattern[]` only makes your machine
  differ from production; it isn't needed. From pnpm 11, `.npmrc` may only hold
  auth/registry settings, which is one more reason not to rely on it.
- **Clerk proxy matcher (`apps/web/src/proxy.ts`, `middleware.ts` before Next 16) — don't re-add the file-extension exclusion.**
  Clerk's boilerplate matcher skips paths ending in `.ico`, `.png`, `.css`… on
  the assumption they're static files. This app has **no `public/` directory**,
  so such a path is never a real file: it falls through to the top-level
  `[category]` route, whose layout calls `auth()`, which throws when the
  proxy didn't run. That produced a **500 on every browser's automatic
  `/favicon.ico` request** — one Sentry event per visitor, and the free tier is
  5 000/month. Found by Sentry within hours of switching it on. The matcher now
  excludes only `_next`, `_vercel` and `monitoring`.
- **App icons live in `apps/web/src/app/`** (`favicon.ico`, `icon.png`,
  `apple-icon.png`), generated by `apps/web/scripts/generate-icons.py`
  (`python3 apps/web/scripts/generate-icons.py`, needs Pillow). Regenerate rather
  than hand-editing, so every size stays consistent.
- **React types `paths` workaround — removed (2026-11-06).** The web and CMS
  tsconfigs used to pin `react` / `react-dom` types to each app's own copy,
  because a hoisted `@types/react@18` from the old Expo app broke their
  type-check. Every app is on React 19 now: `pnpm type-check` passes without
  those entries, both with pnpm's default layout (CI) and with a hoisting
  `.npmrc`. If bogus "cannot be used as a JSX component" errors ever come back,
  look for two React majors in the tree first.
