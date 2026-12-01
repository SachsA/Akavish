# Contributing to Akavish

How to make the usual changes without breaking production. Setup and day-to-day
commands are in the [README](./README.md); what's done and what's next is in
[PROGRESS.md](./PROGRESS.md); the standing rules for AI assistants (which apply
to humans too) are in [CLAUDE.md](./CLAUDE.md).

## The loop

```bash
docker compose up -d                 # local Postgres (+ Meilisearch)
cd apps/cms && pnpm migrate && cd ../..
pnpm seed                            # admin + sample articles, local DB only
```

Then two terminals (separate processes; root `pnpm dev` would also start Expo):

```bash
cd apps/cms && pnpm devsafe          # CMS + admin on :3001
cd apps/web && pnpm dev              # site on :3000
```

Before pushing, run what CI runs:

```bash
pnpm lint && pnpm type-check && pnpm test && pnpm build
cd apps/cms && pnpm test:int         # needs the local DB migrated
```

Then commit to `main` and push. CI (`.github/workflows/ci.yml`) re-runs all of
it plus the CMS e2e tests; Vercel and Railway deploy on their own once it's in.
A push that only changes Markdown files doesn't run CI (the repo is private
since 2026-12-01 and its Actions minutes count: `COSTS.md`), and doesn't build
the website on Vercel either (`apps/web/scripts/vercel-ignore.sh`).

## Adding or changing a CMS field / collection

Anything that changes the **database shape** (a field, its type, a new
collection, a relationship, an index) needs a migration. Production never
"pushes" the schema: Railway runs `pnpm migrate` before each deploy.

1. Edit the collection in `apps/cms/src/collections/` (new collection → also
   register it in `payload.config.ts`). A new **text readers see** on an
   article belongs in the French version too: add it to the `fr` group, to
   `sourceHash` and the prompt in `src/lib/translate.ts`, and to the web's
   `localizeArticle` (`apps/web/src/lib/i18n/content.ts`).
2. New collection the website must read? Add `access.read`: collections are
   private by default.
3. Generate and apply the migration, then commit it with the code:
   ```bash
   cd apps/cms
   pnpm migrate:create <short_name>   # writes src/migrations/<date>_<name>.ts + .json
   pnpm migrate                       # apply locally
   ```
   Unsure whether a change touches the DB? `pnpm migrate:create check`: an
   empty up/down means no; delete it.
4. If the web or mobile app needs the field, add it to the shared mapper
   `packages/api-client/src/payload.ts` (and `packages/types`) with a test in
   `payload.test.ts`. Never import `apps/cms/src/payload-types.ts` from code
   that CI type-checks: it's generated and gitignored.
5. Changed the article categories? They must match
   `packages/api-client/src/categories.ts` (used by web and mobile); a unit
   test fails if they drift.
6. Added or removed a Payload **plugin**? Run `pnpm generate:importmap` and
   commit the result, or the admin panel renders blank.

## Adding a page to the website

Pages live in `apps/web/src/app/[locale]/` (Next.js App Router): every page
exists in English (bare path) and French (`/fr/…`).

- **Languages:** start the page (and `generateMetadata`) with
  `setRequestLocale((await params).locale)`, then take every word from
  `getMessages()` (client components: `useI18n()`). New strings go in both
  `lib/i18n/messages/en.ts` and `fr.ts`; the unit test fails if French misses a
  key. Links: `import Link from '@/components/LocaleLink'`, never `next/link`
  (list pagination is the exception: plain `<a>` with `localHref`).
  Dates: `<DateText iso=… />`, never `toLocaleDateString` by hand.

- **Data:** fetch through `src/lib/payload.ts` (it already filters to
  published articles and maps them). Secondary data must fail soft: catch and
  drop it rather than 500.
- **Empty / error states:** use `components/StatusMessage.tsx`. Never show
  readers operational details (hostnames, "is the CMS running?").
- **SEO:** `generateMetadata` with `alternates: alternates(locale, path)`
  (canonical + hreflang, `lib/i18n/metadata.ts`); add the URL pattern to
  `app/sitemap.ts` through `bothLanguages()`; structured data through `components/JsonLd.tsx`
  (`breadcrumbList()` for detail pages).
- **No `loading.tsx`** on pages that can 404 or redirect (articles, lists):
  it makes Next stream the page, and `notFound()` / redirects then answer 200.
  Only the home has one (`app/[locale]/(home)/loading.tsx`, mirrors the home layout).
- **Lists** paginate with `lib/pagination.ts` + `components/Pagination.tsx`
  (`?page=N`, 404 past the last page). The page number reaches the page as a
  path param: the proxy rewrites `?page=N` to `/page/N` (see `[category]/list.tsx`
  and `[category]/page/[n]`), so a new list follows the same pattern and adds
  its path to `LIST_PATH` in `src/proxy.ts`.
- **Caching:** pages are ISR (`revalidate = 300` lists, `3600` the rest; the
  CMS ping drops the right cache tags, `lib/revalidate.ts`). Don't read `cookies()`,
  `headers()`, `searchParams` or server Clerk helpers in a page: it turns it
  into a per-request page for everyone. Per-reader things (signed in, saved,
  comments) live in client components. A page with a dynamic slug exports
  `generateStaticParams() { return [] }`.
- **Accessibility** (the bar the #20 audit set): small text is `text-zinc-400`
  or lighter, never `zinc-500/600`; white on green buttons needs
  `bg-emerald-700`; one `h1`, then `h2` → `h3` in order; images that sit next to
  their own title get `alt=""`; `<html lang>` follows the page's language.
- **Light and dark themes:** use the same dark-theme classes as the rest of
  the site (`bg-zinc-950`, `text-white`, `text-zinc-400`, `text-emerald-400`…):
  they're CSS variables that flip in light mode. Never hard-code a colour, and
  put `text-on-accent` (not `text-white`) on green buttons. Check both themes:
  the sun/moon button in the header switches. One exception: the role badges
  (`src/lib/roles.ts`) are solid colours with fixed text, the same in both themes.
- **Server logs:** `log.info/warn/error` from `src/lib/log.ts` (JSON lines,
  searchable in Vercel), not `console.log`. Never log IPs or search terms.
- **A new public API route:** rate-limit it and set cache headers with
  `src/lib/rate-limit.ts`, like `/api/search`. A route for signed-in readers
  takes the reader from Clerk's `auth()`, never from the request, and answers
  `private, no-store`, like `/api/bookmarks`.
- **CMS access:** use the helpers in `apps/cms/src/access/roles.ts` (`admins`,
  `editors`, `staff`) rather than "any logged-in user".
- **A new third-party service that sees visitors?** Add it to
  `src/lib/legal.ts` (`PROCESSORS`) in the same commit: both privacy pages
  render that list.

## Tests

| Where | What | Command |
| --- | --- | --- |
| `apps/web/src/**/*.test.ts` | Pure logic: homepage lead and category sections, esport results filters and grouping, the anti-spoil mode, tournament brackets (layout on a real bracket, round names, Swiss verdicts), esport competitions (editions on now / coming / past, palmarès, prize pools, an edition's link), team pages (roster history), player pages (career, titles), the Teams and Players tabs (search, grouping), the links in article texts, JSON-LD, pagination, rate limiting, revalidation secret and cache tags, search queries and highlighting, the reader API client and role badges; the push key decoding, the `/api/bookmarks`, `/api/esport-follows` and `/api/notifications` routes (Clerk and the CMS mocked) | `pnpm test` |
| `packages/api-client/src/*.test.ts` | The Payload → `Article` mapper, categories (vs the CMS), reading time | `pnpm test` |
| `apps/mobile/src/lib/*.test.ts` | App helpers: dates, feed paging, Lexical parsing, links | `pnpm test` |
| `apps/cms/src/**/*.test.ts`, `apps/cms/scripts/**/*.test.mjs` | CMS pure logic: the AI scout's feeds parsing, score, clock, triage answers, digests, drafts (Watch videos, share image and its alt, YouTube ids, tag and game matching and creation, duplicate check, score weights, triage of already-covered items, esport kinds, esport competitions (editions, winners, prize pools, the competitions an article names, edition pages and the names that link to them), esport teams and players (lineups, standing, the teams and players an article names), live page: links, merges, completions, rendering, slash command parsing), Discord signatures and buttons, weekly report, which saves refresh the site and which cache tags they drop, which images still need WebP sizes, how PandaScore matches, tournaments, brackets and standings are read, which brackets a sync refreshes, the morning esport recap's text and stage standings, which matches and articles notify which followers, the push notifications' text; the Markdown → Lexical article importer | `pnpm test` |
| `apps/cms/tests/int/` | Payload against a real DB: slugs, publish date, redirects, access, newsletter opt-in, the AI scout run, drafts with their cover and videos, Discord clicks, the no-cover Publish refusal, a whole /live event (network faked; empties the local scout tables), reader accounts, saved articles, esport follows and notifications, push subscriptions, Clerk's webhook, the editorial roles, and comments (rules, threads, votes, reports, moderation, deletions) | `cd apps/cms && pnpm test:int` |
| `apps/cms/tests/e2e/` | Playwright through the admin panel (dashboard, lists, edit view, the header's account and Log out) | `cd apps/cms && pnpm test:e2e` |
| `apps/web/tests/e2e/` | Playwright on the public site, newsletter form, Save and comments (signed out) included (seeded CMS + web running, `READER_API_SECRET` on both) | `cd apps/web && pnpm test:e2e` |

A bug fix should come with the test that would have caught it.

## Commits

Conventional-ish prefixes: `feat`, `fix`, `docs`, `test`, `ci`, `build`,
`chore`, with a scope when useful (`feat(web): …`). Say in the body *why*, not
only what. Update the docs in the same commit (README, PROGRESS, DEPLOYMENT,
env templates): the checklist is in CLAUDE.md §1.

Dependencies: `pnpm add` in the right workspace, then commit the **root**
`pnpm-lock.yaml` (CI installs with `--frozen-lockfile`). Dependabot PRs: green CI
→ merge (README → Dependency updates).
