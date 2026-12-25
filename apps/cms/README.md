# Akavish CMS

Standalone [Payload 3](https://payloadcms.com) app that powers Akavish's
content: articles, authors, games, tags and media. It serves the admin UI and a
REST/GraphQL API that the web (`apps/web`) and mobile (`apps/mobile`) apps
consume.

- **Admin UI:** http://localhost:3001/admin
- **REST API:** http://localhost:3001/api
- **Database:** PostgreSQL (via `@payloadcms/db-postgres`)

## Setup

```bash
cp .env.example .env   # then fill in DATABASE_URL + PAYLOAD_SECRET
pnpm install           # (or run pnpm install at the repo root)
pnpm devsafe           # clears .next and starts dev on port 3001
```

> Use Node 20 or 22 LTS. Node 25+ can exhaust the heap on startup.

## Collections

| Collection | Notes                                                                                                                                              |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `articles` | Title, slug, excerpt, rich-text content, cover image, category, status (draft/published/archived), featured, author, game, *Also covers* (`relatedGames`: the other games a recap covers, listed on their pages too), tags, SEO, and for reviews a `score` out of 10 (shown on the article and the cards, and sent as a schema.org Review). Versioned with drafts. `publishedAt` is auto-stamped — see below. |
| `authors`  | Public profile shown on article cards/pages.                                                                                                       |
| `games`    | The games library (`/games`): cover, *Other images* (`gallery`, official visuals the AI scout picks covers from, grown weekly from IGDB / Steam while the game is in the news, `imagesCheckedAt` / `imageSources`), **releases** (one row per group of consoles released together: consoles from Platforms, date, precision day / month / quarter / year / TBA; a port is its own row), developers and publishers (Companies), genres. A `beforeChange` hook derives the read-only `platforms`, `releaseDate` (the first) and `releaseDatePrecision` from the releases (`src/lib/game-releases.ts`, unit-tested). The old `platform` (families) / `developer` / `publisher` (text) fields are gone (migration `drop_old_game_fields`, 2026-11-17). |
| `events`   | The events calendar (`/conferences/calendar`), since 2026-11-27 (🟠 migration `20261127_092722_events`): name, kind (showcase, awards, expo, conference, other), start (date and time; untick *Heure connue* for a date alone), last day of a multi-day event, place, stream and official links, the Akavish recap (an article), one line in English and French. Public read; a change pings the site's `events` tag. |
| `platforms` | Consoles (and PC, mobile, VR), since 2026-11-18 (🟠 migration `20261118_154700_platforms_collection` turned the old select values into links): name, slug (`ps5`), short label (`PS5`), family (the library's groups), position (order in the family, newest first), aliases (the scout matches them), release date + precision, logo, tag (its articles show on its page `/platform/<slug>`). A game release links to them; the scout creates one the news names for the first time (`src/lib/platforms.ts` has the 24 it started with and `familyOf`). |
| `companies` | Studios and publishers, each with its page `/company/<slug>` (its games and the news about them): name, *aliases* (former names, other spellings: the scout matches them), logo, and the company's tag if it has one (its articles show on the page too). |
| `tags`     | Cross-cutting topics, 2 to 5 per article: publisher or studio (Rockstar Games, Riot Games), platform (PS5, Switch 2), event (Worlds 2026, CS2 Major) or theme (Release dates, Trailers, Earnings). Not the game (that's `game`) nor the type (that's `category`). Each tag has its public page `/tag/<slug>`, linked from the article (#chips) and listed in the sitemap once it has a published article. |
| `media`    | Uploaded images (cover images, avatars). Stored in Cloudflare R2 — see below.                                                                       |
| `users`    | CMS editors — Payload auth (separate from reader auth, which is Clerk), each with a `role` (admin / editor / writer) and an *Author profile*. See "Roles" below. Password resets go out via Resend — see below. |
| `subscribers` | Newsletter sign-ups (double opt-in). Admins can read them; nobody can add one by hand. See "Newsletter" below. |
| `readers`, `bookmarks`, `game-follows` | Reader accounts (one per Clerk account) with their role badge, their saved articles and followed games. Admins only; written by the site and Clerk's webhook. See "Reader accounts" below. |
| `reader-follows` | Readers following readers (both ways: friends), V3. Admin group **Readers**, read-only; written by the site only. See "Game lists V3" below. |
| `game-entries`, `game-runs`, `game-stats`, `review-reports` | Readers' game lists (the site's *Mon backlog*): one entry per reader and game (its list, platform, format, Prochains order) and their playthroughs (finished or dropped, platform, format, year, day, hours, rating, kind of run, review, spoilers). Admin group **Readers**, read-only; written by the site only. See "Game lists" below. |
| `comments`, `comment-votes`, `comment-reports` + global `community-settings` | Comments under articles, likes / dislikes, reports, and the switches (comments on, reports before auto-hide). Admin group **Community**. See "Comments" below. |
| `scout-sources`, `scout-items`, `scout-stories`, `scout-usage` + global `scout-settings` | The AI scout (admin group **Scout**). See "AI scout" below. |

### Slugs

`articles`, `authors`, `games` and `tags` share a reusable `slugField`
(`src/fields/slug.ts`). The slug is **auto-generated** from the source field
(title for articles, name for the rest) when left empty, stays **manually
editable**, and **auto-deduplicates** with a numeric suffix (`-2`, `-3`, …) on
collision. Existing docs keep their slug until re-saved.

### `publishedAt` is stamped automatically

A `beforeChange` hook on `articles` sets `publishedAt` the first time an article
reaches `status: published`, if the field is empty. It's still editable — set it
by hand to override, e.g. to backdate an import.

This exists because the field used to be filled manually and, predictably, wasn't:
every early article shipped with a null date. That silently cost the byline date,
`datePublished` in the article JSON-LD (what Google leans on hardest for news),
the prev/next navigation on the article page, and any meaningful `-publishedAt`
ordering — the sort the whole site uses.

Re-saving an already-published article that has no date backfills it from
`createdAt` rather than today, so fixing old content doesn't rewrite its history.

### Renaming a published article keeps old links working

When the slug of a **published** article changes, a `beforeChange` hook appends
the old slug to `previousSlugs`. The web app's article page falls back to that
list on a miss and answers with a **308** to the current URL, so shared links,
bookmarks and search rankings follow the rename. Renaming back to an old slug
removes it from the list. Drafts that were never public aren't tracked.

### Scheduling a publication

Save the article first (Save Draft), with **Status** on Draft or Published.
Then open the arrow next to **Publish changes** → **Schedule Publish**, pick
the date and time. Payload queues a job; the CMS checks the queue every minute
(`jobs.autoRun` in `payload.config.ts`) and publishes it then. Publishing also
switches **Status** from Draft to Published, so the article appears on the
site; Archived is never touched. Upcoming schedules show in the same drawer,
where they can be cancelled.

Scripts can do the same: `POST /api/articles-schedule` with
`{ "id": 12, "publishAt": "<ISO date>" }`, logged in as an editor
(`src/lib/schedule-publish.ts`), queues the exact job the button queues. A
new date replaces the article's pending one; `"publishAt": null` cancels it.

### Publishing articles from Markdown

`scripts/publish-articles.mjs` posts articles written in Markdown to a running
CMS over REST, with their cover images and games, and publishes them now,
schedules them, or leaves them as drafts. No dependencies, plain Node:

```bash
node apps/cms/scripts/publish-articles.mjs import-images/articles.md --images import-images [--dry]
```

It logs in with `CMS_EMAIL` / `CMS_PASSWORD` from the environment or from
`.cms-import` at the repo root (gitignored), against `CMS_URL`
(default `https://cms.akavish.gg`): use a dedicated editor account. The file
format (front matter per game or article, `tags:` as a comma list matched by
name and created if new, Markdown body with `##` headings,
`- ` lists, `**bold**` and links) is documented at the top of the script.
Re-running is safe: games and media are reused, articles updated in place;
to fix one article, re-run with `--only <slug>`. A game block takes
`developers:` / `publishers:` (companies, created if new) and
`releases: ps5, xbox-series @ 2026-11-19; pc @ TBA` (console slugs from
the CMS's Platforms; dates `2026-11-19`, `2026-11`, `2026-Q4`, `2026` or
`TBA`; a typo stops the run). `score:` sets a review's
score out of 10. `relatedGames:` (game slugs)
fills *Also covers*, and `[**Name**](/game/<slug>)` in the body is a site link
(same tab). An optional `publishedAt:`
backdates an archive piece (the old conference recaps, say) so it sits at its
real date and doesn't take the top of the homepage.
`import-images/` (the images and the Markdown) and `import-docs/` (Alex's own
source documents) are gitignored.

### Results that spoil (`spoiler`)

*Gives a result away* (sidebar, 2026-11-25): readers who hide esport scores
see the article blurred in lists until they open it (the site's anti-spoil,
`apps/web/src/lib/spoilers.ts`). The scout ticks it on a draft whose story's
esport kind is `result` or `final`, which includes the morning recap (its
story is a `result`); it never unticks it. Tick it by hand on any other
article that gives a score or a winner in its title or excerpt.

### Picking the homepage lead story (`featured`)

Tick **featured** in an article's sidebar to make it the big lead story on the
homepage. If several are ticked, the most recently published one wins; with
none, the lead is simply the newest article. It isn't repeated in *Top
stories*, but it does show again in its own category section lower down (as
do the top stories, since 2026-11-11), so each section is the true latest of
that category. Untick it once the story is no longer the headline: nothing
expires it automatically.

## Access control

Public (unauthenticated) read access is intentionally scoped:

- **articles** — public reads are filtered to `status: published`. Logged-in
  editors see drafts and archived items too.
- **authors / games / tags / media** — publicly readable (non-sensitive content
  populated into article cards and pages).

- **subscribers** — no public access at all, admins only, and `create` is
  closed even to them: rows only come from the newsletter endpoints (below).
- **readers / bookmarks / game-follows** — no public access, admins only, `create` closed:
  rows come from `src/lib/readers.ts` (below).

### Roles (`src/access/roles.ts`)

| Role | Can |
| --- | --- |
| **admin** | Everything: users and their roles, subscribers, readers, the scout. |
| **editor** | Write, edit, publish and delete any article; games, tags, authors, media; the scout. |
| **writer** | Write articles under their own author profile and save drafts. Can't publish (the hook refuses), can't edit a published article or someone else's, can't delete. |

The first account ever created is an admin; later ones start as writers. Only
an admin changes a role or an author profile. Accounts that existed before
roles (migration `roles_readers`) became admins. `POST /api/articles-schedule`
is for editors and admins.

This is why the public site can render articles without a CMS login. If you add a
new collection that the frontend needs to read, remember to set its
`access.read` accordingly — Payload denies public reads by default.

## Media storage (Cloudflare R2)

Uploads are stored in an R2 bucket through its S3-compatible API, wired with
`@payloadcms/storage-s3` in `src/payload.config.ts`. This is **required in
production**: hosts like Railway have an ephemeral filesystem, so locally-stored
files disappear on every redeploy.

- Enabled only when `R2_BUCKET` is set — otherwise Payload falls back to local
  disk, so a fresh clone works with no cloud setup.
- On upload, Sharp generates resized variants (`thumbnail` 480w, `card` 960w,
  `hero` 1920w, `square` 256×256) alongside the original, **in WebP** (quality
  80) since 2026-11-23; the original stays as uploaded and the site never shows
  it. The web app requests the right variant per context, so a 4 MB original
  is never used as the source for a 400px card.
- Sharp never upscales: a picture narrower than a variant gets it at its own
  width (`withoutEnlargement: true`), so every image has all four. **Upload
  covers around 1920–2560px wide** for a sharp article top.
- **Images uploaded before WebP**: `node apps/cms/scripts/media-webp.mjs`
  (`--dry` to list, `--max N` to try a few) calls `POST /api/media-webp`
  (`src/lib/media-webp.ts`, editors only), which re-saves each original so its
  sizes are made again in WebP, same original filename, old sizes deleted from
  R2, alt/credit/focal point kept. Skips what's already done, so it can be
  stopped and run again.
- Files are served straight from `R2_PUBLIC_URL` (Payload's file proxy is
  bypassed via `disablePayloadAccessControl`, fine since media is public).
- `R2_ENDPOINT` is the S3 API endpoint — used for **uploads only**, never to
  serve files.

The media schema is the same with or without R2 (`alwaysInsertFields: true` in
`payload.config.ts`), so a migration generated on a laptop without R2 matches
prod. Before that flag, one didn't, and prod's media API broke (`DEPLOYMENT.md` §5). Full setup (bucket, public URL, API token) in
[`DEPLOYMENT.md`](../../DEPLOYMENT.md) §4b.

## Transactional email (Resend)

Password resets and account verification are sent through Resend's REST API via
`@payloadcms/email-resend`, configured in `src/payload.config.ts`.

- Enabled only when `RESEND_API_KEY` is set. Unset, Payload falls back to its
  **console adapter**: emails are printed to the terminal, not sent. That's fine
  locally, but in production it means the "forgot password" flow looks like it
  works while the reset link never arrives — and a lost admin password locks you
  out for good.
- `EMAIL_FROM_ADDRESS` must belong to a domain verified in Resend
  (`mail.akavish.gg`), otherwise Resend rejects the send and Payload logs an
  `APIError`. `EMAIL_FROM_NAME` is the display name.
- This handles **sending** only. Incoming mail to `hello@` / `tips@` / `privacy@`
  is Cloudflare Email Routing, which is a separate, receive-only thing.

Domain verification and the DNS records are in
[`DEPLOYMENT.md`](../../DEPLOYMENT.md) §4c.

### The "forgot password" email

`src/lib/emails/forgot-password.ts` holds a branded HTML template (table layout +
inline styles, for email-client compatibility) that replaces Payload's bare
default. It's wired through `auth.forgotPassword` in `collections/Users.ts`.

The link points at `${serverURL}/admin/reset/<token>` — the same target as the
default — so `SERVER_URL` must be right in production or the button leads
nowhere. Validity is `FORGOT_PASSWORD_EXPIRATION_MS` (1 hour), exported from the
template module so the config and the "expires in one hour" copy can't drift.

> `auth.forgotPassword` is **runtime config, not fields** — it adds no columns,
> so editing it needs no migration. What *would*: `verify`, `loginWithUsername`,
> `useAPIKey`, `useSessions`. See [`CLAUDE.md`](../../CLAUDE.md) §2.

Only CMS editors ever receive this; reader accounts are handled by Clerk on the
web app and never touch Payload auth.

## Reader accounts and saved articles

Readers sign up on the site with Clerk. `src/lib/readers.ts` keeps a `readers`
row per Clerk account (name, email, avatar as Clerk has them, plus a **role**:
Owner, Admin, Moderator, Author, Reader, which is the badge next to their name)
their saved articles (`bookmarks`, unique per reader and article) and followed
games (`game-follows`, unique per reader and game, 200 at most; a deleted game
or reader takes its follows with it).

| Endpoint | Does |
| --- | --- |
| `POST /api/reader-api/sync` `{ profile }` | Creates or refreshes the reader, returns it with its role |
| `GET /api/reader-api/bookmarks?clerkId&page&limit` | Saved articles still published, newest first (depth 2, like the site's lists) |
| `GET /api/reader-api/saved?clerkId&articles=1,2` | Which of these articles are saved |
| `POST` / `DELETE /api/reader-api/bookmarks` `{ clerkId, articleId }` | Save (published articles only) / unsave |
| `GET /api/reader-api/follows?clerkId` | Followed games (id, name, slug, cover), newest follow first |
| `GET /api/reader-api/following?clerkId&games=1,2` | Which of these games are followed |
| `POST` / `DELETE /api/reader-api/follows` `{ profile \| clerkId, gameId }` | Follow (verified accounts) / unfollow |
| `POST /api/clerk/webhook` | Clerk's webhook, Svix-signed (`CLERK_WEBHOOK_SECRET`): `user.created` / `user.updated` refresh the profile, `user.deleted` deletes the reader, their saved articles and followed games |

The `reader-api` endpoints answer only to `Authorization: Bearer
READER_API_SECRET` (the website, after checking the Clerk session); a reader
who doesn't exist yet is created on the spot, so the site works before the
webhook is set up. Rules, tested in `tests/int/readers.int.spec.ts`:

- only one **Owner**, ever (the save is refused with an error on the role);
- a reader whose **verified** email matches a CMS user is linked to that user
  and its author profile, and becomes **Author** if they were a plain reader;
- deleting a reader deletes their saved articles; deleting an article deletes
  the copies readers saved; an unpublished article just drops off the lists.

Setup in production: `DEPLOYMENT.md` §6.5b.

## Game lists (`src/lib/game-list.ts`, 2026-12-16)

A reader's own games, on the site's *Mon backlog* (`/account/game-list`)
and the **Add to my list** button of every game page. Two collections
(`collections/GameLists.ts`, 🟠 migration `20261215_155657_game_lists`):

- `game-entries`: one per reader and game (unique), its list (`playing`,
  `next`, `backlog`, `wishlist`, or `finished` / `abandoned` for the history),
  platform, format (physical, digital, subscription), `position` in Prochains
  (10 games at most there), 3,000 games at most per reader;
- `game-runs`: each playthrough, finished or abandoned. Required: platform,
  format, the date (since 1970, not ahead; `year` is taken from it), hours
  (over 0, 10,000 at most), rating 1 to 10 by half points, the kind of run for
  a finished one (`main`, `extras`, `complete`), and with `withDlc` the
  `dlcHours` (total with the DLC, at least `hours`); optional: a review (5,000
  characters) with its `spoilers` box. 20 per game. Never for a game not out
  yet (`isOut`: its first release has started; TBA isn't): `not-released`.

A list and the playthroughs are independent (Alex, 2026-12-16): a game can
be in Playing with a finished run (played again). A new run takes the game
out of its list into the history (`finished` / `abandoned`, the latest run:
year, then day, then when it was logged). Editing or deleting a run leaves a
game that's in a list where it is; a game in the history follows its latest
run and leaves the backlog with its last one. Removing a game from its list
only (`listOnly`, the × on a row) keeps its runs (back to the history), the
full removal deletes them. `cleanRun`, `latestOutcome` and the
visibility helpers are pure (`game-list.test.ts`); the flows, cascades and
endpoints are in `tests/int/game-list.int.spec.ts`.

**Any game** (`src/lib/game-create.ts`): the search looks in our games by
name, then on IGDB (`IGDB_CLIENT_ID` / `IGDB_CLIENT_SECRET`, the scout's:
the games themselves, not their editions, `version_parent = null`; never a
game with IGDB's erotic theme, 42, `isAdult`, nor made into a page), and marks the IGDB games we already have (by `igdbId`). Picking one we don't
have creates its page from IGDB only: name, first release with the consoles
we know (`matchPlatforms`, tested against the real 24), `addedBy` (the reader,
admins only), then in the background an official image (artwork, screenshot
or cover) and `refreshGameDetails` (description, time to beat, achievements).
One page per IGDB id, `MAX_CREATED_PER_DAY` = 20 per reader. The site keeps
such a page out of search engines and the sitemap until it has a description
or an article.

**Visibility** (`Readers.listVisibility`): for each block (current, upcoming,
history, reviews) public, friends or private, public by default. Applied by
the public profiles and the game pages' reviews (V3, below; `friends` was
`followers` until 2026-12-17).

| Endpoint | Does |
| --- | --- |
| `GET /api/reader-api/games?clerkId` | Entries, runs, their games (name, slug, cover urls, release, consoles, time to beat) and the visibility |
| `POST /api/reader-api/games` `{ profile, gameId, status, platform?, format? }` | Into a list or moved (verified accounts); platform by slug |
| `DELETE /api/reader-api/games` `{ clerkId, gameId }` | Out of the lists, its runs too |
| `GET /api/reader-api/games/one?clerkId&game` | One game's entry and runs (the button on its page) |
| `POST /api/reader-api/games/order` `{ clerkId, games }` | The order of Prochains |
| `POST` / `PATCH` / `DELETE /api/reader-api/games/runs` | Add `{ profile, gameId, run }`, edit `{ profile, runId, run }`, delete `{ clerkId, runId }` |
| `GET /api/reader-api/games/search?q` | `{ ours, igdb }` |
| `POST /api/reader-api/games/create` `{ profile, igdbId }` | The game's page, made if needed (verified accounts) |
| `POST /api/reader-api/games/visibility` `{ clerkId, visibility }` | Who sees each block |

Refusal codes (shown in the reader's language by the site): `bad-status`,
`bad-platform`, `bad-format`, `bad-outcome`, `bad-kind`, `bad-year`,
`bad-date`, `bad-hours`, `bad-rating`, `review-too-long`, `too-many-next`,
`too-many-games`, `too-many-runs`, `too-many-created`, `not-found`,
`unavailable` (IGDB down). Deleting a reader deletes their entries and runs;
deleting a game takes them too.

## Game lists V3: profiles, follows, friends, Mon année (2026-12-17)

`src/lib/reader-social.ts`, `src/social/year-card.tsx`, 🟠 migration
`20261217_113652_reader_profiles` (renames the visibility value `followers` to
`friends` in place, adds `reader-follows`, `Readers.handle` and
`notify.followers`, fills in every reader's handle).

- **Handle** (`Readers.handle`, unique, read-only): the profile's address on
  the site, `/u/<handle>`, from the public name (`handleOf`: slug, 30
  characters), `-2`, `-3` on a clash; redone by a `beforeChange` hook when the
  name changes. None without a public name.
- **Follows** (`reader-follows`, unique follower + followed): anyone follows
  anyone, no approval (2,000 at most), following each other makes friends. A
  follow puts "X vous suit" in the followed reader's bell (and push), a follow
  back "X vous suit aussi" in the other's (`reader_follow` / `reader_friend`,
  dedupe `follow:<id>` / `friend:<id>`, switch `notify.followers`). Deleting a
  reader deletes their follows both ways and those bells.
- **Profile** (`profileView`): each block shown by `canSee` (owner all, friend
  public + friends, anyone public); a block kept from the viewer comes as
  `null` with its setting in `locked`. Ratings and review texts only with
  `reviews` visible. Banned readers have none.
- **Game pages**: a review set to Friends shows to the author's friends too
  (`friendsAmong` in `listReviews`); each review carries the author's handle.
- **Mon année** (`yearStats`, pure): a year of the history visible to the
  viewer: finished, dropped, hours (with the DLC hours when given), average
  rating, top 3 (finished, best rated), reviews written, favourite platform
  (by hours), longest playthrough, finished per month and the busiest, the
  finished games first to last. `GET /api/social/year/:handle/:file`
  (`2026.jpg` 1200×630, `2026-post.jpg` 1080×1350, `-fr` before `.jpg`) draws
  it as a JPEG from what anyone sees (404 when the history isn't public), up
  to 10 or 9 covers then "+N", cached in memory by its numbers, an hour in
  browsers.
- **Finding readers** (the site's search box, `/api/search`): by public name (`searchReaders`, 2 letters at least,
  20, never the email nor the real name), and readers with the most games in
  common (`sharedGames`, pure: only through blocks they show to everyone, 6).

| Endpoint | Does |
| --- | --- |
| `GET /api/reader-api/profile?handle&clerkId?` | The profile as this viewer sees it |
| `GET /api/reader-api/profile/year?handle&year&clerkId?` | Mon année (404: nothing that year, or hidden) |
| `GET /api/reader-api/reader-follows?clerkId` | The reader's own followers and follows, friends first |
| `POST /api/reader-api/reader-follows` `{ profile, handle }` | Follow (verified accounts); `{ following, friends }` |
| `DELETE /api/reader-api/reader-follows` `{ clerkId, handle }` | Unfollow |
| `GET /api/reader-api/readers/search?q` | Readers by public name |
| `GET /api/reader-api/readers/similar?clerkId` | Readers with games in common |

Refusal codes: `not-found`, `own` (yourself), `too-many-follows`. Tests:
`reader-social.test.ts` (pure parts, push texts, the picture's numbers) and
`tests/int/reader-social.int.spec.ts` (handles, follows and bells, profiles by
viewer, friends' reviews, Mon année, search, similar readers, account deleted).

## Game lists V2: players' reviews, stats, alerts, DLC (2026-12-16)

`src/lib/game-reviews.ts`, `src/lib/game-alerts.ts`, 🟠 migration
`20261216_101022_game_lists_v2`.

- **`game-stats`** (public read, one row per game with playthroughs): the
  average of each reader's latest rating (`ratingAvg`, `ratingCount`, all
  readers, no names) and the finished runs' hours by kind (`main`, `extras`,
  `complete` and their run counts; believable hours only, `RUN_HOUR_CAPS`), and
  the finished runs with the DLC (`withDlc`, `withDlcRuns`: their hours with them).
  Rewritten by the `game-runs` hooks (afterChange, afterDelete), deleted with
  the last run or the game. Separate from `games` on purpose: a playthrough
  never pings the site; the game page reads it on its hourly timer and blends
  the hours with IGDB's.
- **Reviews on the game page**: `GET /api/reader-api/games/reviews?game&page&clerkId?`
  gives the stats and the written reviews of readers whose
  `listVisibility.reviews` is `public` (their own to the viewer whatever it
  is, `onlyMe`), never a banned reader's, newest first, 10 a page; hidden ones
  to moderators only.
- **Moderation like comments**: `POST /api/reader-api/games/reviews/report`
  `{ profile, runId, reason, note }` (once per reader, not your own) to
  `review-reports` (admin group **Community**) and the Discord moderation
  channel (`sendModeration` in `lib/comments.ts`); `hidden` + `autoHidden`
  once `autoHideReports` (Community settings) is reached.
  `POST /api/reader-api/games/reviews/moderate` `{ profile, runId, action }`
  for Owner / Admin / Mod readers; editors can tick *Hidden* on a playthrough
  in /admin (every other field read-only).
- **Alerts** (reader notifications `game_release`, `game_date`, switches
  `notify.wishlistRelease`, `notify.releaseDates`, push texts in
  `lib/web-push.ts`): the `gameReleaseAlerts` task (07:20 UTC daily) tells the
  readers with the game in `wishlist` that it's out today (day precision, in
  Paris); the Games afterChange hook tells those with it in `wishlist` or
  `backlog` that its first release moved (`releaseMoved`: not for a game
  already out, nor a date already past). One line per game.
- **DLC**: `games.parentGame` (*DLC / expansion of*). The IGDB search asks
  `parent_game` and shows it (`parentName`); `createFromIgdb` makes the
  parent's page first (two levels at most) and links them. The site leaves
  DLC out of the library lists (`where[parentGame][exists]=false`).

## Comments

`src/lib/comments.ts`, behind the same `READER_API_SECRET` (the site checks
the Clerk session, then sends the reader's Clerk profile):

| Endpoint | Does |
| --- | --- |
| `GET /api/reader-api/comments?article&page&clerkId` | Top-level comments (20 a page, by likes then oldest) with their replies (oldest first), the visible total, and the viewer's votes, reports and rights |
| `POST /api/reader-api/comments` `{ profile, articleId, body, replyTo? }` | Post or reply |
| `DELETE /api/reader-api/comments` `{ profile, commentId }` | Your own, or anyone's as Owner / Admin / Mod |
| `GET /api/reader-api/comments/mine?clerkId&page&limit` | The reader's own comments on published articles, newest first (20 a page, 50 at most), hidden ones flagged, deleted ones left out, with their likes and visible replies (`/account/comments` on the site) |
| `POST /api/reader-api/comments/vote` `{ profile, commentId, value }` | 1 like, -1 dislike, 0 take back (not on your own) |
| `POST /api/reader-api/comments/report` `{ profile, commentId, reason, note? }` | Once per reader; posted to `MODERATION_DISCORD_WEBHOOK_URL` |
| `POST /api/reader-api/comments/moderate` `{ profile, commentId, action }` | `hide` / `restore`, Owner / Admin / Mod |

Rules (tested in `tests/int/comments.int.spec.ts`): verified email, not
banned, Clerk account at least 10 minutes old; plain text up to 2,000
characters; one comment every 30 s and 30 a day, no duplicate within a day;
threads one level deep (`parent`), a reply remembers whom it answers
(`replyTo`, `replyToName`); no editing; a top-level comment deleted while it
has replies stays as "Comment deleted" (no text, no author), and goes when its
last reply does; reports from N different readers (Community settings, 3)
hide a comment until a moderator restores it (which resolves its reports).
Deleting an account removes its comments (same placeholder rule), votes and
reports; deleting an article removes its comments. In `/admin`, editors and
admins can change a comment's status or delete it (with its replies), and mark
reports Resolved. Setup in production: `DEPLOYMENT.md` §6.5c.

**Notifications** (`src/lib/comment-notify.ts`, 2026-12-08): a reply or a like
tells the comment's author in the bell (`reader-notifications`, kinds
`comment_reply` / `comment_like`) and by push, grouped per comment: likes are
one line redone from the votes at each new like ("Lucas and 12 others"),
replies one line while unread, the next reply after it was read starting a new
one. Made without waiting (never slows a comment or a vote); not for one's own
comment nor a dislike; off with the reader's `notify.commentReplies` /
`notify.commentLikes` (Preferences). The names are the public ones;
`data.actorIds` lets an account deletion remove the lines that name it.

## Newsletter (double opt-in)

Readers sign up on the web (footer and end of articles). The rules live in
`src/lib/newsletter.ts`, behind three public endpoints declared in
`payload.config.ts`:

| Endpoint | Does |
| --- | --- |
| `POST /api/newsletter/subscribe` `{ email, consent: true, source }` | Creates (or refreshes) a `pending` subscriber and emails a confirmation link (`src/lib/emails/newsletter-confirm.ts`) to `${WEB_URL}/newsletter/confirm?token=…` |
| `POST /api/newsletter/confirm` `{ token }` | `pending` → `confirmed`; returns the subscriber's unsubscribe token |
| `POST /api/newsletter/unsubscribe` `{ token }` | Deletes the subscriber |

What the privacy policy promises, and where it's enforced (all in
`lib/newsletter.ts`, tested in `tests/int/newsletter.int.spec.ts`):

- nobody is subscribed without clicking the emailed link; consent must be
  `true` (the unticked box on the form);
- "subscribe" answers the same for new, pending and confirmed addresses, so it
  can't tell anyone who's on the list; a confirmed address gets no email;
- at most one confirmation email per address per 10 minutes (the web adds a
  per-IP limit, but these endpoints can be called directly);
- unsubscribing deletes the row; unconfirmed rows are deleted after 30 days
  (swept on each new sign-up);
- the confirmation token is stored as a SHA-256 hash (`tokenHash`, hidden from
  the API and the admin); unsubscribe links are `<id>.<HMAC>` signed with
  `PAYLOAD_SECRET`, so every future issue can carry one without storing
  anything. Rotating `PAYLOAD_SECRET` breaks unsubscribe links already sent.

`WEB_URL` must be the public site (`https://akavish.gg` in prod) or the
confirmation link points at the wrong host. Locally, without
`RESEND_API_KEY`, the email is only logged (subject and address, not the
link). Sending issues isn't built yet: when it is, send to
`status: confirmed` only and put `unsubscribeUrl(id)` in each one.

## AI scout

`src/scout/` watches games news, groups it into stories and scores them
(design doc and steps: `PROGRESS.md` → AI news scout; setup and variables:
`DEPLOYMENT.md` §11). Step 2 turns the best stories into **draft** articles
and asks for validation on Discord; nothing is published without a click.

How a run goes (`src/scout/run.ts`, the `scoutTick` job every 5 minutes in its
own `scout` queue, a no-op unless `SCOUT_ENABLED=true`). Payload schedules no
new run while one is unfinished, and never retries a run a stopped server left
"processing": the schedule's `beforeSchedule` first deletes such a run once
it's 20 minutes old, or as soon as it's older than the server itself and the
server has been up 2 minutes (a redeploy cut it; `scout/stale.ts`, since
2026-12-01) (`releaseStaleScoutRuns`, log `[scout] stale run released`).

1. **Sources** (`default-sources.ts`): loaded into `scout-sources` the first
   time, then edited in the admin. Official feeds every 5 min, the rest every 15.
   A feed added to the file later is not loaded by itself: create it in the
   admin (or `POST /api/scout-sources`). Esport feeds since 2026-11-24:
   HLTV, VLR.gg, Dexerto LoL / Rainbow Six / Rocket League (grouped with
   Dexerto in `OUTLET_GROUPS`), esports.gg. Refused (403) and not used:
   Sheep Esports, Dot Esports, esports.gg's per-game feeds. Since 2026-11-30:
   Strafe (every scene, LoL rosters included: the Dexerto per-game feeds had
   moved to `/feed/category/<game>/` and post every few weeks, so no LoL, R6
   or RL story reached the 48-hour window), Hotspawn (CS2, Dota 2), and for
   Dota 2 its Steam news (official) and Dotabuff's blog.
2. **Collect** (`collect.ts`, `feeds.ts`): conditional GET, RSS/Atom parsed,
   URLs normalised, items older than 48 h or already seen skipped, general
   outlets filtered to games stories. Stored as `scout-items` (kept 30 days).
3. **Triage** (`triage.ts`, `triage-prompt.ts`): up to 40 new items per run go
   to Claude Haiku with (a) Akavish's articles of the last 3 weeks (`A<id>`),
   (b) the open stories of the last 3 days with their game: every story that
   matters (score 35+, or drafted, published or rejected; up to 250) plus the
   80 latest. The answer is a forced tool call (JSON). Each item joins a
   story, starts one, repeats an article (`A<id>`: set aside as `ignored`,
   counted as `covered`), or is skipped. Anything odd in the answer becomes a
   skip, never a crash. Until 2026-11-12 only the 80 latest stories were
   shown, a few hours' worth, so the same news reported the next day became
   a second story. **Second look** (2026-12-10): Haiku files ~3 % of the items
   under the wrong open story (NAVI's Major quarter-final win under "Minecraft
   Switch 2 edition gets updated control scheme" and under G2's published
   semi-final story: no Discord card for it; 9 of the last 250 merges were
   wrong). An item that shares no key word with the story it joins, or an
   esport item naming two teams the story doesn't (and the reverse), is asked
   again in a second call with what looked wrong (`oddMerge`,
   `secondLookPrompt`); its second answer stands.
4. **Score** (`score.ts`): significance × 0.6 (0-60) + 8 per extra outlet
   (0-24; outlets, not feeds: IGN France counts with IGN; only when the
   significance is 40+) + best reliability (official 25, established outlet
   15, leaker 0; HLTV, VLR.gg and Strafe are official for an esport story) − age, out
   of 100. A new story only HLTV, VLR.gg or Strafe carry is esport even when the
   model says "news" (`decide`, since 2026-11-23: it filed CS2 roster moves
   and Major invites from HLTV as news). An esport story also gets an
   *Esport kind* (since 2026-11-24): `transfer` (signing, departure, bench,
   roster), `final` (title, grand final of a notable event), `qualification`
   (since 2026-11-25: a team qualified or eliminated in one of the big events
   the prompt lists, e.g. a CS2 Major stage), `result` (any other match or
   stage result; since 2026-12-02 the prompt insists: a plain win at a Major,
   an opener, a move to another Swiss pool, is `result` too, and `result`
   when in doubt; every knockout match of a big event, quarterfinal,
   semifinal, lower bracket, is `qualification`), `tournament` (format, dates, invites), `other`; null on any
   other category, `other` when the model gives none. A `result` is never
   auto-drafted (the morning recap below covers it); `final`, `result` and
   `qualification` drafts are ticked *Gives a result away*; a
   `transfer` draft gets the tag `transfers` (FR "Mercato", created on first
   use), which fills `/esport/transfers`. It is the only roster tag: the
   older "Roster Moves" was merged into it on 2026-11-24 and the draft model
   can't create another (`ROSTER_TAG_WORDS`, `draft-prompt.ts`). Esport stories draft from the threshold − 10, never under 50 (`thresholdFor`), in
   the digest colours and the weekly report too. Each run scores the stories of the last 24 hours again
   from what's stored (`rescoreRecent`: weights and freshness apply at once;
   a listed story crossing the threshold goes back to "new"). Threshold 60 by default (*Scout settings*), set to 50 in production since 2026-11-23. Retuned on
   2026-11-12 so good single-source news (an official post about a focus
   game, a big story from one outlet) can reach 60 on its own, while a lone
   leaker can't; the significance guide in `triage-prompt.ts` ranks the
   focus games' official updates, hugely anticipated games, a game's fate,
   market data (Sensor Tower, Circana), star transfers, and (since
   2026-11-13) big esport playoffs and finals with a top team, star
   statements and top-team roster changes, and high-profile stories about
   the big companies of games and hardware (a CEO investigated, lawsuits,
   regulators, console and GPU prices) higher; routine matches stay low.
5. **Drafts** (`draft.ts`, `draft-prompt.ts`, `extract.ts`), only when
   *Scout settings → draftsEnabled* is ticked (off by default): up to 3 stories
   per run (and `maxDraftsPerDay`) at or above the threshold, under 24 h old.
   Up to 6 sources, official first, page text read for the first 4; Claude
   Sonnet answers with a `write_article` tool call, turned into Lexical
   with a *Watch* list (videos) and a *Sources* list. A list item starting
   with `**Name**` gets that name in bold (`listItemChildren`): release lists
   read "**Metro 2039** · Feb 4 (…)", game first, short date after. **Media** (`media.ts`):
   the cover is the `og:image` of an official source, else a still of an
   official video the draft links (not one a recent article about the game
   wears), else a fresh image of the game (`game-images.ts`: never a cover of
   its last 10 articles, the one whose description fits the story, Haiku's
   `pick_image`; the game's official images found online, IGDB then Steam,
   join its *Other images* once a week, 12 at a time, described by Haiku from
   the picture, `describe_images`; tested with the network faked), else a
   press source's `og:image` with the outlet as **Credit**, else the game's
   image used least lately (`leastUsed`). Only pictures ≥ 1200 px wide and
   landscape are stocked (`coverShaped`); a game without a cover takes the
   first. Editors can run it for one game now: `POST /api/scout/game-images`
   `{ game, max }` (`game-images-tool.ts`; `game: "all"` = the whole library
   in the background, games looked at in the last day skipped). *Autre image* on the card
   (`scout:image`, `nextImage` on the `scoutDraft` job) asks for the next one; YouTube videos found in the
   sources go to the prompt with their oEmbed title and channel, Sonnet picks
   the official ones about the story (`videos` in the tool). **Tags:** the
   existing tag names go to the prompt; Sonnet answers `tags` (existing,
   kept by `matchTags`, case-insensitive) and `new_tags` (created, at most 2,
   filtered by `cleanNewTags`: not existing, not the game, the category or a
   vague word), 5 in all. **Game:** the *Games* names go to the prompt too;
   `matchGame` matches the model's `game` on letters and digits; an empty
   answer means no game (the triage's game is only a dry-run fallback). A
   game not listed comes back with `game_is_new` and is created with its
   `game_facts` entry (below), with the official cover as its own.
   **Announced events** (2026-12-01, `event`, `cleanEvent`,
   `scout/event-facts.ts`): a story announcing an upcoming showcase, direct,
   awards show or expo with an official date is **news** (not *conference*,
   which is the event as it airs or its recap) and carries its event (name,
   kind, start in UTC or the date alone, last day, place, stream and site
   links, a sentence EN + FR), stored on the story (`eventFacts`, migration
   `20261201_132719_scout_event_facts`), shown on the card ("Calendrier : …,
   23:00 (Paris)") and added to the events calendar on *Publier*
   (`applyEventFacts`): the same event a few days around is completed (a time
   announced later, empty links), never duplicated, an editor's text kept.
   **Game facts** (`game_facts`, `cleanGameFactsList`, `scout/game-facts.ts`):
   for every game the sources date or place officially (the story's and any
   other: a lineup, a showcase), its releases (consoles + "YYYY-MM-DD",
   "YYYY-MM", "YYYY-Qn", "YYYY" or "TBA"; consoles as a slug or, for one the
   site doesn't have, its official name), developers, publishers, genres.
   **Consoles** (`resolveConsoles`): matched on slug, name or alias; a new
   one is created (family from `familyOf`, first in its family) when facts
   are applied; a family alone ("Xbox", "next-gen consoles") is never
   created and the release keeps its date only, so "PC, PS6 and Xbox" never
   reads "PC". `consoles` (draft and live tools, `cleanConsoleFacts`): a
   console announced or dated, stored on the story (`consoleFacts`), shown
   on the card (🕹️), created or dated on *Publier* (`applyConsoleFacts`,
   before the games); in live mode at once (not in a rehearsal). A rejected
   draft takes the consoles created with its game (`dropOrphanPlatforms`).
   Stored on the story (`gameFacts`), previewed on the card (🎮 Fiches jeux)
   and applied on *Publier* only: `mergeReleases` (per console the news
   wins; a vaguer date that agrees changes nothing; without consoles it moves
   what isn't out yet), empty studio / publisher / genre filled, companies
   matched on name or alias or created, games marked new created, and the
   dated games added to *Also covers*. A recap (live mode) keeps its facts on
   the event (`recapGameFacts`) for *Publier le résumé*; the live's own new
   games take their `new_game` facts at once. Both
   are set on every draft and revision (a *Modifier* replaces tags set by
   hand). `rejectStory` deletes the tags and game created since the story's
   first draft that no article uses any more (and the companies created with
   that game). **Duplicates** (`dedupe.ts`):
   before each automatic draft, Haiku compares the story with the articles of
   the last 21 days and the stories rejected in the last 10; a repeat becomes
   `rejected` with "auto : doublon de l'article …" and no Discord card. The
   answer is reason first, then `is_duplicate`: only `true` counts, an id
   next to `false` is ignored (`readDuplicate`). Usage
   purpose `dedupe`. Menu picks skip it.
   **Alt text** of an official cover: the publisher's `og:image:alt`, else
   "Official image from <source>: <title>". Every field a draft fills (and
   when one can stay empty) is listed in `DEPLOYMENT.md` §11. Claude Sonnet 5.5 refuses a *forced* tool call
   (400), so `anthropic.ts` falls back to `tool_choice: auto` with an explicit
   instruction and up-front thinking off (`between_tools`) for any model that
   refuses, and remembers it. Saved as a **draft** article, `aiAssisted` ticked,
   author from *Scout settings → defaultAuthor*.
6. **Digest** (`digest.ts`, `discord.ts`): at 8 am and 8 pm Paris time, the
   new stories by score, green above the threshold. Through the bot when it's
   set up (with a "Rédiger…" menu to draft one by hand), else the webhook.
7. **Budget** (`budget.ts`, `pricing.ts`): every call logged in `scout-usage`
   with its cost; 80 % warning, auto-pause at the monthly cap, daily cap.
   **Prompt caching** (2026-12-07, `callTool`'s `cache`): drafts, duplicate
   checks, translations, esport descriptions (5 min), the triage and the live
   mode (1 h: a triage run every 15 to 20 min, a live update every 5 min;
   each read keeps the cache alive) mark the instructions
   and the tool cacheable; the next call of the run reads them at 10 % of the
   input price (5 % on Sonnet 5.5), the first one writes them at 125 % (200 %
   for an hour). Only that prefix: the end of each prompt changes, and caching
   it would cost the write for nothing (so not the API's automatic mode).
   `costUsd` prices cache reads and writes apart; `inputTokens` still counts
   them all. An API that refuses the cache fields (400 on `cache_control` /
   `ttl`) gets the call again without them, and the process stops asking.
8. **Retention** (`retention.ts`): hourly clean-up of old items and stories.
9. **Weekly report** (`report.ts`): with the first digest on Saturday, the
   numbers behind the threshold review: stories per day, score spread, how
   many would pass at 45 to 75, best stories and those just below, drafts
   published / rejected, cost and 30-day pace, feeds that brought nothing or
   fail. Any time in the browser, logged into `/admin`:
   `GET /api/scout/report?days=7` (plain text, `&format=json` for JSON; 401
   without an editor session).

**Event mode** (`live.ts`, `live-prompt.ts`, `discord-commands.ts`, collection
`scout-events`). `/live start|add|image|stop|status` slash commands (`start`
takes `nom`, `image`, `test`), registered
at start-up (`onInit` in `payload.config.ts`, global commands, PUT overwrite)
and answered on the same interactions endpoint (type 2). The event keeps its
entries, the editor's notes (`n<k>`, done or pending), the previous version
(undo), a revision number and a cursor on scout items. The `live` step of each
run sends the pending notes and the new items (official and established
sources) to Sonnet with the entries so far (`update_live` tool: `new_entries`,
`update_entries` to complete or correct one, `game` / `game_is_new`);
`cleanLive` keeps only links that were given and existing entries,
`applyLive` merges, games are matched or created like drafts. Unpublished: a
draft article and one Discord card edited in place; after **Publier le live**
every change is published with an **Annuler cette MAJ** button
(`scout:evundo:<event>:<rev>`). `/live stop` → status `ending` → next run:
final update, "the show is over", recap drafted (`RECAP_SYSTEM`, the draft
tool, the biggest announcements on top as cards, each announcement's trailer
at the end of its own line, no *Watch* list, see **Trailers** below) with **Publier le résumé** / **Rejeter**, and the
card's 🎮 Fiches jeux (`previewGameFacts`). Auto-stop after 8 h. Usage
purposes `live` and `recap`; both call `checkBudget(…, { monthOnly: true })`
(the daily cap doesn't stop a show). A failed update throws (logged, retried
next run) after `alertFailure` posts it on Discord, once per event and error
per 30 min (in memory). **Rehearsal**: `/live start … test:True` sets
`rehearsal` on the event; `isPublic(ev)` (published and not a rehearsal)
decides every `_status` / `draft:` write, so its articles stay drafts;
`resolveGames(…, create = false)` links existing games only; `publishRecap`
returns the `previewGameFacts` lines instead of publishing; no translation
queued; `scout:evpurge:<event>` (`purgeRehearsal`, refused on a real event)
deletes the articles, the cover when no article uses it, the tag when no
article uses it, and the event. Int test: *event mode rehearsal*. Every
event-mode post goes through `liveBot(ctx)` = `botIn(bot, 'live')`
(`config.ts`): the bot with `SCOUT_DISCORD_LIVE_CHANNEL_ID` as its channel when
set, else the scout channel. Same for the budget alerts (`botIn(bot,
'budget')`, `SCOUT_DISCORD_BUDGET_CHANNEL_ID`) and the weekly report
(`'report'`, `SCOUT_DISCORD_REPORT_CHANNEL_ID`); digests and drafts stay in
`SCOUT_DISCORD_CHANNEL_ID`. Unit test `config.test.ts`.

**Discord validation** (`discord-bot.ts`, `interactions.ts`). Each draft is a
bot message with **Publier** / **Modifier** / **Rejeter** and a link to
`/admin`. Discord posts the clicks to `POST /api/scout/discord` (declared in
`payload.config.ts`): Ed25519 signature checked against `DISCORD_PUBLIC_KEY`
(401 otherwise), PING answered, only `SCOUT_DISCORD_OWNER_ID` accepted.
Publish sets the article live, and refuses (privately) while it has no cover;
Edit opens a form (feedback and/or an image URL, both optional, one needed, plus
the image's credit) and queues a `scoutDraft` job (`storyId`, `feedback`,
`imageUrl`, `imageCredit` → the media's `credit`): feedback → V2
rewritten as a reply; image only → `setStoryImage`, the cover changes without
an AI call. Reject deletes the draft article. The card shows the cover (embed
image), its origin or an orange "no image" warning, and the videos; an esport
draft also gets "📸 Photo à ajouter" (`photo_hint` from the draft tool: the
player for a transfer, the team lifting the trophy for a win), since its cover
is only the game's image until the editor adds a photo they're allowed to use. Anything
that calls the model runs as a `scoutDraft` job (Discord wants an answer within
3 s). The story keeps `version`, `feedback`, `lastDraftText` and the article.

```bash
pnpm scout:run            # LOCAL DB only: one run on the real feeds, dry (no AI, no Discord)
pnpm scout:run --live     # uses ANTHROPIC_API_KEY / SCOUT_DISCORD_WEBHOOK_URL from .env
pnpm scout:run --digest   # also print (or send, with --live) the digest now
pnpm scout:run --report   # only print the weekly report (--days=N), no run
```

Tests: `pnpm test` (pure logic: feeds, score, Paris clock, triage answers,
digest messages, pricing, draft cleaning, Lexical, page text, share image and
YouTube ids, Discord signatures and buttons, weekly report) and
`tests/int/scout.int.spec.ts` (the whole run, then drafts with their cover and
Watch list, revisions, the no-cover Publish refusal, an image-only change and
signed clicks, the report endpoint and the Saturday report, with the network
faked). ⚠ The integration test empties the scout tables of the
local database it runs on.

## French edition (`src/lib/translate.ts`)

Articles are written in English; the site also exists in French (`/fr`). Each
article has a **Français** group (`fr`: title, excerpt, content, SEO title and
description, status, date), Media has `altFr`, Tags `nameFr`, Authors `bioFr`
(migration `20261116_130858_french_version`, additive). Media also has a
`credit` (`20261116_165443_media_credit`), shown under the cover as
"Photo: …" / "Photo : …", the same in both languages. Since 2026-12-01 it
reads "<what it shows> · <photographer / organiser>" ("Memento, LEC 2026 ·
Wojciech Wandzel / Riot Games"): the site puts "Photo:" before the part
after the last " · " (`apps/web/src/lib/photo-credit.ts`); no " · ", the
whole text is the credit.

- **When:** publishing an article, or changing the English of a published one
  (hash of title, excerpt, content and SEO in `fr.sourceHash`, keys sorted so
  `jsonb` key order doesn't count), sets `fr.status` to "pending" and queues
  `translateArticle` on the `translate` queue, a minute later (one job per
  burst of edits). Draft saves don't count.
- **How:** Claude (`SCOUT_DRAFT_MODEL`) gets the English fields and the body as
  one segment per paragraph / heading / list item, in small markup (`<b>`,
  `<i>`, `<a n="0">`, `<br/>`) so bold, italics and links survive; the answer is
  rebuilt into Lexical nodes (`applyTranslation`), a segment that doesn't parse
  keeps its text without formatting. Wrong segment count: one retry; then
  (2026-12-23, article 846 failed twice that way) the title, excerpt… of
  that answer are kept and the segments are asked again three at a time
  (`translateSegmentsInChunks`, tool `french_segments`, each chunk tried
  twice); only if a chunk still miscounts, "failed", the error giving the
  counts and what came instead of a list. A list the model sends as JSON
  text is read as a list (`coerceSegments`); a missing one also goes three
  at a time. The cover's French alt comes in the same call.
- **By hand:** editing the French in /admin marks it "edited" and records the
  English it matches: it stays until the English changes (English wins).
- **Live pages:** the article of a scout event that is "live" or "ending"
  is never queued (`isLiveArticle`): it changes every 5 minutes. `runLive`
  queues one translation when the live ends. `GET /api/live-articles` (public,
  ids only) lets the web say so on the French page.
- **Tags and bios:** a new tag queues `translateTaxonomy` (names stay names,
  "Release dates" becomes "Dates de sortie"); bios are done by the backfill.
- **Backfill:** `POST /api/translate/backfill` (editors) — `DEPLOYMENT.md` §12.
- **Cost:** `scout-usage`, purpose `translate`, own monthly cap
  `TRANSLATE_MONTHLY_BUDGET_USD` (30 $). No key → nothing is translated.
- Tests: `src/lib/translate.test.ts` (markup round trip), `tests/int/translate.int.spec.ts`.

## Game pages: description, time to beat, achievements (`src/lib/game-details.ts`, 2026-12-10)

Every game page gets, on its own and kept up to date (Alex: "past et futur
proof", the times updated with time):

- **A description of ours** (`description` / `descriptionFr`), 2 or 3
  sentences by Haiku from IGDB's summary and the Steam store's short
  description, never copied, no plot past the premise. Out or upcoming: our
  library's date, else IGDB's (v2: the old games without a date here were
  called "upcoming"). Rewritten only when those texts change or the prompt's
  version does (`descriptionKey`, `GAME_DESC_VERSION`); an editor's text stays with
  *Description locked*. Cost `scout-usage` purpose `game-desc`, under the
  translations' monthly cap.
- **Time to beat** (`timeToBeat`, hours): IGDB's players' times (main story,
  main + extras, 100 %, `count` players), shown from 1 player since
  2026-12-21, was 3 (`TTB_MIN_COUNT`, IGDB's and Akavish's runs together) and only when it holds up (`plausibleTtb`, the site checks
  the same): a single-player mode, a main story time, under 100 h / 200 h /
  400 h, in order and in proportion. Players' submissions wreck some averages
  (12-10: Meccha Chameleon "34004.5 h", Fortnite, LoL, Battlefield 6 "3 h /
  182 h / 65 h"): nothing shown rather than a wrong number, and a stored one
  that fails is taken away at the next look. HowLongToBeat is never read (no API, its terms rule it
  out).
- **Achievements**: Steam's (Steam Web API, `STEAM_WEB_API_KEY`), names and
  descriptions in English and French, icons, hidden ones, the share of Steam
  players for each, in the `game-achievements` collection (one row a game,
  apart from Games so the library lists don't carry them). The site ranks
  them in Akavish tiers by rarity (bronze over 50 %, silver 20-50, gold 5-20,
  diamond under 5, web `lib/achievements.ts`), never dressed as PlayStation or
  Xbox (no official API there: their lists aren't read). Hidden ones veiled.
  The page carries the summary; the whole list loads on demand
  (`/api/game-achievements`, a day at the CDN).
- **When**: the `gameDetails` task (every 10 minutes, queue `games`, 60 games a
  run, `detailsDue`): never looked at (a new page, the backfill), out since
  the last look, then weekly the first year after release, monthly after, every
  two weeks before release. IGDB and Steam ids are found by name and kept
  (`igdbId`, `steamAppId`, editable when it picked the wrong game). A look that
  changes nothing shown only moves `detailsCheckedAt` (no site refresh).
- **Release date of an old game**: out with no date in our library ("Date de
  sortie pas encore annoncée" on Portal 2), its undated rows get IGDB's first
  release day, or one row without consoles (`releasesFromIgdb`); never when
  we have a date, never a date to come. The games looked at before that
  (`DATE_FILL_FROM`) were looked at again once. A wrong IGDB match (a remake
  named like the original) gives a wrong date: fix `igdbId` and the releases.
- **Coverage check**: `POST /api/game-details/check { limit, offset }`
  (editors) says what IGDB and Steam have for the released games, saving
  nothing.
- Credit on the page: "Sources: IGDB.com, Steam" (IGDB asks for a visible
  credit; commercial use of its API needs a partnership: to settle with the
  legal review).
- Tests: `src/lib/game-details.test.ts`, `tests/int/game-details.int.spec.ts`,
  web `src/lib/achievements.test.ts`.

## Hook line on the cards (`src/lib/hook.ts`, 2026-12-10)

Under a card's title (home, sections, game, tag and company pages), a short
line that makes you want to open the article, in place of the excerpt cut
with "…". **Honest, never clickbait** (Alex: "pas de putaclic, mais inviter à
cliquer"): it points at what the article holds (the detail, the number, the
reason, the open question), adds to the headline, 35 to 60 characters asked,
64 at most kept (`HOOK_FIT`: two lines of a desktop card, 266 px, ~39
characters a line; the first ones, 100 to 115, then 72, were cut with "…"; a
longer answer is asked again once, shorter, and if both run long the shorter
one is kept up to 80, `HOOK_FIT_MAX`; the cards give a hook three lines for
the narrower ones, ~30 characters a line at 1024 px), no
exclamation mark, no hype words, no "you won't believe", no teaser that hides
the subject; a rumour stays hedged. Esport results get one too, the score
allowed (Alex, 12-10: "si le mec veut pas, il a qu'à mettre en no spoil": the
card blurs the hook with the title). Always a sentence: `cleanHook` adds the
full stop when there's none and closes a quotation left open. One rule text,
`HOOK_RULE`, for the scout and the job.

- Fields: `hook` and `fr.hook` on Articles (🟠 migration
  `20261210_101330_article_hooks`), editable in /admin. The excerpt stays for
  search engines, RSS, the social posts, search results and the article page.
- **Future**: the scout writes it with each draft (`draft-prompt.ts`, shown on
  the Discord card as "🪝 Accroche"); the translation makes the French one
  (`hook` in the translate tool). Any article published without one (by hand,
  a live page, a recap, an old one edited) gets both from Haiku: the
  `hookArticle` job (queue `hooks`, ten a minute), queued by Articles'
  afterChange; an English hook whose French version has none gets its French
  one alone (`hookNeed`). An editor's hook is never replaced.
- **Past**: `POST /api/hooks/backfill { limit? }` (editors) queues the job for
  every published article that needs one (`hookNeed`), newest first.
- The fingerprint of the English (`sourceHash`) counts the hook only when
  there is one, so the old articles aren't all translated again, and the job
  moves `fr.sourceHash` along when it writes the French hook itself.
- `cleanHook` refuses a line over 90 characters (`HOOK_MAX`, the admin field's
  limit too), with "!", an emoji or bait words: no hook then (the card shows
  the excerpt).
- `POST /api/hooks/backfill { redo: true }` writes again the hooks over
  `HOOK_FIT_MAX` (English or French, `needsRedo`); `{ tidy: true }` puts the
  hooks already written through `cleanHook` again (150 a call, until `left`
  is 0).
- Cost: `scout-usage` purpose `hook`, under the translations' monthly cap
  (`TRANSLATE_MONTHLY_BUDGET_USD`). ~0.002 $ an article with Haiku.
- Tests: `src/lib/hook.test.ts`, `tests/int/hook.int.spec.ts`.

## Admin header

`src/components/admin/AccountBar.tsx` (`admin.components.actions` in
`payload.config.ts`): the logged-in email and role next to the avatar, and a
visible **Log out** button (Payload's own sits at the bottom of the side menu).
Added 2026-11-23, after the scout's editor account stayed logged in and the
admins-only Readers group looked gone. A new admin component means
`pnpm generate:importmap` (below).

## Esport follows and notifications

`src/lib/esport-follows.ts` (2026-11-25). Readers follow teams (PandaScore
team id), events (PandaScore season id: every stage) and matches:
**Esport follows** (unique per reader, kind and id, 300 at most, a snapshot of
the name and logo). Two things make **Reader notifications**: the esport sync
(a followed match going `not_started` → `running`, or ending; `transitionOf`,
`notifyMatchEvents`) and the first publication of an esport article naming a
followed team in its title or excerpt (`mentionsTeam`, Articles `afterChange`).
One per reader and event (`dedupeKey`), filtered by the reader's **notify**
settings (match starts / results / news, all on), deleted after 30 days. A
followed match goes a day after it ended (`pruneMatchFollows`, every sync);
the list sent to the site adds a match's teams and tournament page from the
synced match (`withMatchDetails`). Match notifications link to
`/esport/tournaments/<slug>#match-<id>`. A
notification stores facts (`data`: teams, score, event, article), the site
words them. Website calls, with `READER_API_SECRET`:
`/api/reader-api/esport-follows` (GET / POST / DELETE),
`/api/reader-api/notifications` (GET, POST `read` or `remove`: deleted, the reader's own only),
`/api/reader-api/notify-settings` (GET / POST, only what is sent changes; `spoilerPrefs` is the site's *What to hide*, cleaned),
`/api/reader-api/push` (GET count / POST subscription / DELETE). **Web push**
(`src/lib/web-push.ts`, since 2026-11-25): each notification is also pushed
to the reader's **Push subscriptions** (one per browser), worded in the
browser's language, following the reader's anti-spoil (`notify.hideScores`
and `notify.spoilerPrefs`, `hidesResult`): a result without its score, a
result article as "Result hidden", for the games and teams picked;
404 / 410 from a push service deletes the subscription. Off without
`VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` (DEPLOYMENT.md §6.5d). Tests:
`src/lib/esport-follows.test.ts`, `tests/int/readers.int.spec.ts`.

**Followed games** (`src/lib/game-notify.ts`, 2026-12-08): the first
publication of an article (Articles `afterChange`, after the esport one) tells
the readers who follow its main game or one it covers (`game-follows`): kind
`game_article`, one line per game while unread ("3 new articles about Elden
Ring", leading to the game page once there are several), one notification per
reader and article (the first of their games, main game first), not twice for
a reader a followed team already told, never for esport results (a story of
kind `result`), off with `notify.games`. A result article's push says "Result
hidden" under the reader's anti-spoil. Tests: `src/lib/game-notify.test.ts`,
`tests/int/game-notify.int.spec.ts`.

## Esport data (PandaScore)

`src/esport/`: every 10 minutes the `esportSync` task (queue `esport`) reads
PandaScore's REST API for CS2 (`csgo`), Valorant, LoL, R6 (`r6siege`),
Rocket League (`rl`) and, since 2026-11-30, Dota 2 (`dota2`, migration
`20261130_140119_esport_dota2` adding it to the 7 `enum_esport_*_game` types; its competitions'
history read by the first hourly run after the deploy, ~13 pages): the running matches, the next 7 days and the last 3
days, and saves them in **Esport matches** / **Esport tournaments** (by
PandaScore id; a match is rewritten only when its `modified_at` changes).
Free plan (1,000 requests an hour, we use ~210 with Dota 2 and tier C): schedules, scores, winner,
tournaments with their tier (S > A > B > C > D), team names and logos, no
per-map stats. Off without `PANDASCORE_TOKEN`. To check the mapping on the
real API: `GET /api/esport/raw?game=cs2&list=past` logged in as an editor
(the raw first match and how it's read). Both collections are public (the
site reads them) and read-only in practice: the next sync overwrites edits.

**A run cut by a redeploy**: see *Jobs cut by a redeploy* under Site refresh
(`src/lib/job-watchdog.ts`): on 2026-12-07 at 17:20 a deploy cut the sync,
and results, calendar, match notifications and the morning recap stopped
until 12-09.

**Brackets** (2026-11-25): after the matches, the sync reads PandaScore's
`/tournaments/{id}/brackets` (each match with the matches it follows from)
and, for a stage without a bracket (Swiss, groups), `/standings`, for the
tournaments with a new or changed match first, then those never read, bigger
tiers first, 12 a run at most (`refreshStructures`, `structureQueue`; ~150
requests an hour more). Stored on the tournament: `structure` (JSON),
`structureAt`, plus `slug` (the site's `/esport/tournaments/<slug>`),
`serieId` (the event's stages share it) and `hasBracket`. Brackets are read
before the notifications of the same sync (a match notification opens a page
that has the match), and each refreshed stage's page is pinged at once
(cache tag `esport-stage:<slug>`, not its 5-minute timer). To look at the raw
answer: `GET /api/esport/raw?tournament=<PandaScore id>&kind=brackets`
(or `standings`, `tournament`), as an editor.

**Descriptions** (2026-12-02, `src/esport/descriptions.ts`, tested, 🟠
migration `20261202_103059_esport_descriptions`, additive): players, teams,
competitions and editions have `description` / `descriptionFr` (shown under
the page title and as its meta description), `descriptionKey` (fingerprint of
the facts it was written from) and `descriptionAt` (last looked at). The
`esportDescriptions` task (queue `descriptions`, every 5 minutes) takes up to
500: never looked at first (a new doc, or one whose facts changed: the
`descriptionOutdated` hook in `description-fields.ts` empties
`descriptionAt`), then a re-check of the oldest (editions daily, the rest
weekly). Facts only from our own data: nickname, real name, country, role,
team (players); roster, country, level, titles over for two weeks (teams);
editions tracked and first year (competitions); dates, status, country, prize,
stages (editions). Never a winner of a competition or an edition (the site
hides them behind the anti-spoil switch). Too few facts, no description and
no call; same facts, no call. The key starts with the prompt's version
(`PROMPT_VERSION`, v3 since 2026-12-02): a new version gets every written
description redone at its re-check (no query on the key: Payload's
`not_like` matched every doc, and a text range depends on the collation).
Wording (2026-12-02, after the first pass): an edition's facts say kind
`edition`, not PandaScore's `series` (the model wrote "a Dota 2 series"),
which changed every edition's key, so they are all redone at their daily
re-check; the prompt bans "rated" / "ranked" before a level, "series" /
"série" and "cagnotte" (FR "cashprize"). The ~1,000 teams and competitions
that said "rated tier B" were cleared by hand (descriptionKey and
descriptionAt emptied) to be redone at once (~0.2 $), without bumping
`PROMPT_VERSION` (that would redo all 30,000, ~6 $). A run cut by a redeploy is released like the scout's (`releaseStaleScoutRuns(…, 'esportDescriptions')`: it blocked the job from 11:54 to ~12:20 on 2026-12-02). Haiku (`SCOUT_TRIAGE_MODEL`), 5 at a time; Claude busy or rate-limited (429, 529, 5xx, timeout) leaves the doc for the next run, a 429 / 529 ends the run; the
writes skip the site's revalidation (pages pick it up on their timer). Costs
in `scout-usage` (purpose `esport-desc`), capped by
`ESPORT_DESC_MONTHLY_BUDGET_USD` (10 $) and left out of the scout's own
budget; `ESPORT_DESCRIPTIONS=off` stops it. Brackets: already kept since the
sync started (2026-11-24): `esport-tournaments.structure` is never deleted,
so editions from then on keep their stages' pages.

**Competitions** (2026-11-27, `src/esport/competitions.ts` pure and tested,
`competitions-sync.ts`): every hour the `esportCompetitions` task (queue
`esport`, minute 23) reads, per game, the tier S / A / B / C tournaments on
now, coming and the last 100 finished (`/<game>/tournaments/{running,upcoming,past}`
with `filter[tier]=s,a,b,c`, ~20 requests; tier C since 2026-11-30, `BIG_TIERS`:
CCT, ESEA Advanced, regional leagues, academies; a game without a tier C
edition reads its whole history once more, ~60 pages for the five (Dota 2 came later with its own history); tier D
stays out), groups them by edition (PandaScore's
*serie*) and competition (*league*), and saves **Esport competitions**
(`esport-leagues`: name, our `slug` for the page, logo, best tier, `latest`
edition and winner for the list), **Esport editions** (`esport-series`: dates,
tier, stages, prize pool, country, `winner`) and **Esport teams** (the winners,
from `/teams`). The winner is PandaScore's, else the winner of the stage that
ended last once every stage is over. A game with no edition yet reads every
page of its finished ones (the whole history, ~35 requests for the five,
once), then the published esport articles get their competitions. Only the
competitions' `aliases` are editors' (other names articles use); the rest is
rewritten. An esport article's **Esport competitions** (`esportLeagues`) are
ticked on create and first publish when empty: the competition's name,
aliases and its last two years' editions ("Singapore Major", "IEM Beijing",
"Valorant Champions", `editionNames`), in the title and tags (the excerpt only
when they name none), the article's game only, a shorter name inside a longer
one found dropped (`detectLeagues`). PandaScore lists an edition about a week
before it starts: nothing months ahead.

**Teams and lineups** (2026-11-27, `src/esport/teams.ts` pure and tested): the
same run reads each tournament's `expected_roster` (the players registered,
as they were then) and saves **Esport teams** (every team of an S to C
edition, C since 2026-11-30: our `slug`, `cs2-vitality`, the PandaScore one kept as `pandaSlug`;
best tier of the last two years and last edition from its lineups) and
**Esport lineups** (`esport-lineups`, one per team and edition, `key` =
`<serie id>:<team id>`, the players: nickname, real name, country, role,
PandaScore id). The current roster (`players`, `playersAt`) comes from
`GET /teams?filter[id]=…`, for the teams that played in the last year, read
again after 3 days, 300 a run at most (~3 requests). Editors own `aliases`.
A game without lineups yet reads its whole history again once (the lineups
came after the competitions). An esport article's **Esport teams**
(`esportTeams`) are ticked like its competitions: the teams of the last 18
months, the article's game only, by name as written (team names are often
plain words: "Spirit", "Liquid"), without "Team" / "Esports", in capitals
("HEROIC") and by acronym when it reads as a name ("T1", "G2"); `detectTeams`.

**Players** (2026-11-27, step 3): **Esport players** (`esport-players`): everyone
in a lineup (each lineup's `members`) or in a team's current roster (their
`currentTeam`, cleared when the next roster read no longer lists them), with
their team and date of their latest lineup (`lastTeam`, `lastAt`); nickname,
real name, country, role, our `slug` (the nickname, its PandaScore id
appended when taken). No photo. A game without players yet reads its history
once more (the members). An esport article's **Esport players**
(`esportPlayers`) are ticked from its title, tags and excerpt: nicknames as
written, a plain lower-case one ("frozen") only when one of the player's
teams is named too (`detectPlayers`). Since 2026-11-30 an article's whole
text counts (title, tags, excerpt and body, `lexicalLines`), what's found is
added on create, publish and every save that changes the text (never
removed), a nickname that reads as a plain word ("frozen", "Spring", "Zeus")
needs one of its teams named, two teams or players by the same name go to
the more recent, all-capital team names are also found as articles write them
("1WIN" → "1win"); `POST /api/esport/retag` (editors) redoes every published
esport article in the background, refreshing the site once at the end
(`context.skipRevalidate` on each update, since 2026-11-30: one refresh per
article dropped every cached page listing articles, a Vercel cost). The job skips itself while another run
of it is on: on 2026-11-27 two history runs at once gave the 345 teams
already stored a slug with their id appended; a history run puts the plain
one back (`repairTeamSlugs`).

**Tier C teams and players in articles** (2026-11-30): a tier C team isn't
found by a name that reads as a plain word ("Rebels"), and two teams by the
same name go to the higher tier first, then the more recent (`TeamNames.tier`);
a player of a tier C team loses a shared nickname to one of a bigger team
(`PlayerNames.minor`).

**Edition pages** (2026-11-30): each **Esport series** (an edition) gets
`editionSlug` (its name slugified, its PandaScore id appended when two of the
competition share it), `path` (`<competition slug>/<editionSlug>`, the web's
`/esport/competitions/<path>`) and `linkNames`, the names an article writes it
by (`editionLinks` in `src/esport/competitions.ts`, pure, tested): its dated
names ("IEM Cologne Major 2026", "IEM Cologne 2026" for "Cologne Major 2026",
"CS2 Worlds 2026"-style when the edition is just a year), and the yearless
ones ("IEM Cologne") only for the latest edition begun (one starting more than
a month ahead doesn't take them); a dated name two editions share (VCT Masters
London and Santiago, 2026) goes to neither. A region then a phase is not a
city (2026-12-03): "China Kickoff 2026" gives no "VCT China" nor "VCT
China 2026", which tied articles about VCT China teams to that edition (260
editions lost such a name, mostly "The International Europe 2017"-style). `refreshLeague` keeps them up to
date; a run that finds an edition without its slug refreshes every
competition. Articles get **Esport editions** (`esportSeries`), found in the
whole text with the rest (`detectLeagues(..., { yearless: true })`: a yearless
name doesn't count when a year follows it), on create, publish, text changes
and `POST /api/esport/retag`. Migration `20261130_111608_esport_editions`
(additive).

**Morning recap** (`src/esport/recap.ts`, called by the scout's run): from
8 am Paris, once a day (`lastEsportRecap`), yesterday's finished matches in
*Scout settings → Esport recap: tournament tiers* (S and A by default, S, A
and B in production since 2026-11-24)
become a story with one item (source "Esport results (PandaScore)", never
collected) whose text lists every match with its exact score and, for each
group or Swiss stage (not playoffs: `isBracketStage`), its standings: the
wins-losses of every team over all the stage's finished matches so far
("2-0: A, B / 1-1: … / 0-2: …"), with "qualified" / "eliminated" for the CS2
Major stages (Swiss, 3 wins / 3 losses: `swissRule`; no verdict elsewhere).
The article opens on where the stage stands and ends its results with a
"Standings after day N" list (since 2026-11-25, Alex: "qui est en 1:1"). Then a draft
through the normal pipeline (Discord card, Publish / Edit / Reject, French
after publish). A day without a match in those tiers: no recap. Off: untick
*Morning esport recap*.

## Trailers (YouTube, 2026-12-07)

A showcase recap (a draft of category `conference`, the live recap) and the
live page link each game's official trailer: " ▶ Trailer" at the end of its
list item ("**Metro 2039** · Feb 4. … ▶ Trailer"), *Watch* keeping only the
videos no item carries (`src/scout/trailers.ts`, `addTrailers`; since
2026-12-11, Alex: "faire correspondre chaque annonce avec son trailer, pas
faire des listes séparées"). The live recap's lines aren't in bold ("BioShock:
a remake …"): `linkItemTrailers` matches each one to the live entries' trailers
(`entryTrailers`: the entry's game and its headline's subject, announcements
before awards) by the name it starts with, the longest winning, else the one
after its first colon ("Best RPG: The Blood of Dawnwalker."), one trailer per
line; games none of the entries had a trailer for get a last YouTube look (10
searches at most), and nothing goes to a separate list. Every recap's lines
then get their game standing out (`highlightGames`, 2026-12-11, a QA friend of
Alex: "le seul truc qui ressort c'est Trailer"): the game in bold, linking its
page (`/game/<slug>`, kept in the reader's language) when it has one, whether
it opens the line or follows its first colon ("Best RPG: **The Blood of
Dawnwalker**."), a line about no known game with its subject in bold; the
trailer is a discreet " ▶ Trailer" (`TRAILER_LABEL`). Live recap: the games of
its entries (`entryGames`); draft recaps: the games listed in bold, with their
pages from Games (`recapGames`). The same endpoint redoes it on an article
already written: `{ "article": …, "search": false }` skips YouTube and only
formats (the past recaps were redone this way on 2026-12-11).

A live recap opens with **The biggest announcements** (2026-12-11, the same
QA friend: "en un coup d'oeil tu as direct les giga annonces", the whole list
kept below): `RECAP_SYSTEM` asks for that heading and the 4 to 6 announcements
players care most about, then every other one under its heading, the biggest
first in each list, nothing left out. `src/scout/recap-highlights.ts` marks
that list `highlights: true` and gives each item `media`, its game's image
(its cover, else one of its other images; a game with none gets its official
images looked up first, `stockGameImages`, except in a rehearsal). Node
properties: the translation keeps them, an editor saving the article in
/admin drops them and the cards become a plain list again. The site shows
that list as cards (web `lib/recap.ts`, `LexicalContent`), and every
Conference article's lists get more air between lines. A live's recap can be
written again from its entries, title, excerpt, hook and cover kept:
`POST /api/scout/live-recap { "event": id }` (editors; `live-recap-tool.ts`,
answers 202 at once and writes in the background, a few minutes for a big
show; done for the TGA 2026 recap the same day). The recap may take up to
16,000 tokens and 5 minutes: the TGA's ~115 announcements ran out of 6,000. The live page's
excerpt and hook are fixed (`liveExcerpt`, `LIVE_HOOK`): its excerpt used to
be the intro cut at 300 characters, mid-sentence, rewritten every 5 minutes,
and its hook, written once, described the first announcement only. `src/scout/youtube.ts`
looks on the channels that can publish it, never anywhere else: the show's
(an **Events** entry's *YouTube channel*, the Events held around those
dates; empty, it's found by a channel search on the show's name without its
year or subtitle and kept, `showName`; a recap whose show isn't in Events
also gets the channel its headline names, shortened a word at a time,
`channelFromHeadline`: the Day of the Devs recap had no trailer, 2026-12-10), the platform holders' (`PLATFORM_CHANNELS`: PlayStation, Xbox,
Nintendo of America) and the game's studios' and publishers' (the draft's
game facts, the library's game): a **Company**'s *YouTube channel* is found
once by a channel search on its name (`channelMatches`: the name, or the
name plus "Games", "Entertainment", "North America"…), kept on it, and can
be fixed by hand; not found, it isn't searched again for 30 days. Their
uploads since the show began (3 days before a recap) are read, and
`pickTrailer` takes the video naming the game (a trailer first, then a
reveal or gameplay, never a full show, stream or reaction). Nothing there:
one search on "<game> trailer" (15 at most per recap, 5 per live update and
each game once per live), kept only from those channels or a channel named
after one of the game's companies. The live mode adds the trailer to an
entry about a game as soon as it's online (`addLiveTrailers`, each update).
An article already written: `POST /api/scout/trailers { article: id | slug }`
(editors) adds them (the French version follows, through its translation).
`YOUTUBE_API_KEY` on Railway; without it nothing changes. Quota: 10,000 units
a day free, the scout stops at 8,000 (`DAILY_CAP`), counted per YouTube day
(midnight Pacific, when the real quota resets; it was the UTC day, which
starts in the middle of The Game Awards).

## Social networks (`src/social/`, 2026-12-08)

Every article is posted once on Akavish's accounts, 2 to 3 minutes after its
**first** publication: the Articles `afterChange` hook queues `socialPost` on
the `social` queue, so the page and its share image are live when the
networks read them. Never posted: corrections, live page updates (they aren't
publications) and esport results (a story of kind `result`, so the morning
round-up). In English. Setup and variables: DEPLOYMENT.md §13.

- **Discord** (public channel, webhook): headline, excerpt, cover, link.
  The cover URL is encoded first (`encodedUrl`): a file uploaded with spaces in
  its name made Discord refuse the embed (`400 {"embeds":["0"]}`, 2026-12-17).
- **Facebook Page**: a link post, the excerpt above the link.
- **Instagram**: the **card image** and a caption ending in "link in bio".
  **5 minutes at least between two posts** (`INSTAGRAM_GAP_MS`, 2026-12-09:
  the account was blocked until a check after ~20 posts in a few hours, 8 in
  one minute). One too soon is put off to its slot: its row `queued`, an
  Instagram-only `socialPost` job at that time (a waiting job: a redeploy
  doesn't cut it; one cut while running is queued again by the job watchdog),
  "Instagram ⏳ (dans N min, pour espacer)" in the report. One at a time in
  the server, so each sees the one before.
- **TikTok**: the card image, as a draft in the Akavish account's TikTok app (default, since 2026-12-21 automatic like the others; below).
  **5 minutes at least between two drafts** too (`TIKTOK_GAP_MS`, 2026-12-23:
  drafts sent back to back failed on TikTok's side), put off the same way as
  Instagram's (row `queued`, a TikTok-only job, "TikTok ⏳ (dans N min, pour
  espacer)" in the report).
- **X**: headline and link; off by default (*Social settings*), scout stories
  at or above `xMinScore` (80), under `xMonthlyCapUsd` (20 $, counted in
  `scout-usage` as `social-x`, outside the scout's own budget).

**Card image** (`card.tsx`): the cover on top, the category and the headline
below on the site's dark background, Inter Black (`fonts/`, OFL). The cover is
cut to its box around what matters, or shown whole over a blurred copy of
itself when the site does the same (`wholeCover`: a logo PNG, a small, square,
tall or wider than 2:1 picture; 2026-12-10), and across the box's width over a
blurred copy when its shape is far from the box's (`coverFit`: a 16:9 photo in
Instagram's 1080×860 or TikTok's 1080×1150 box lost a third of its width,
on-image text included; Alex, 12-10). The share image (1200×630) still cuts a
16:9 photo, barely. 1080×1350 for
Instagram with the wordmark and "Link in bio"; 1080×1920 for TikTok **without**
them (TikTok forbids adding brand names, logos or links to what is posted
through its API). Served as a JPEG by `GET /api/social/card/:id/:variant/:sig.jpg`
(signed with `PAYLOAD_SECRET`, a draft included, never a redirect). A third,
1200×630 landscape (the cover full width, the headline over it, the wordmark),
is **the site's share image of an article**: `GET /api/social/og/:id.jpg`
(`:id-fr.jpg` for the French page, French title and category), published
articles only, unsigned, the web article page's `og:image` and
`twitter:image` (2026-12-08: until then a black card with the title only, so
Facebook's link posts had no picture). If drawing fails, both routes send the cover
alone at the card's size (never a post without a picture), log the error and
put it in an `x-card-fallback` header; the Discord report then says "cover
seule" with the reason. Facebook is asked to read the link again before each
post (`scrape=true`), so a page it once read without a picture doesn't stay
that way. Incident of 2026-12-08: from 17:42 the drawing failed on one
deploy (Instagram refused 14 posts, Facebook and shared links had no
picture), fine again after the next deploy; cause not found yet, the
fallback says it next time.

**Records**: `social-posts`, one row per article and network (unique), with
the post's URL, or the error. A failure is reported and kept, never retried on
its own: `POST /api/social/post {"article": <id or slug>, "networks"?: [...]}`
(editors) tries again. The job reports one line per article in the scout's
Discord channel ("📣 Réseaux · …"). Since 2026-12-22 a failed network gets a
"🔁 Relancer <network>" button under that line, one per failed network
(`soc:retry:<article>:<network>`, `retryButtons` / `handleRetryInteraction`,
bot only): a click queues that network alone now and greys the button out
("⏳ TikTok relancé"); the run reports in a new line, with a button again if it
fails again. Already posted: it says so and does nothing.

**Never twice** (2026-12-15, the Luminosity article went out twice on Discord,
Facebook and Instagram: two jobs for the same article ran in the same second
and both read "not posted yet"; PROGRESS → "Jobs sometimes run twice"). Before sending anything, a run takes the article
for that network in one statement (`claimRow`): it creates the row as
"processing" (the unique index lets only one run do it) or switches an
existing one to "processing" only if it still has a status it may post from.
The other run skips that network. A row left "processing" (a redeploy
mid-post) is never posted again on its own; after 15 minutes the retry
endpoint above takes it back (check the network first, it may have gone out).
TikTok keeps its own steps.

**TikTok, draft mode (default since 2026-12-18).** TikTok refused the app for
production ("applications intended strictly for personal, testing, or
internal company use are not eligible"): an app posting to its owner's
account only is "internal use". So the card goes as a **draft** to the
Akavish account's TikTok inbox (`TIKTOK_MODE` unset or `draft`; Content
Posting API `MEDIA_UPLOAD`, scope `video.upload`, the **Sandbox** keys).
Since 2026-12-21 (Alex: "quand je clique sur publier, je veux pas avoir a
faire un truc en plus pour tiktok") it goes like the other networks: no
TikTok block nor preview on the Discord cards, every article posted on the
others is sent as a draft too, with its TikTok title and text (`tiktokText`),
by the same `socialPost` job; it is followed until TikTok says
`SEND_TO_USER_INBOX` (the row is `posted`, "brouillon dans ton TikTok"). The
editor gets a TikTok notification and posts the draft from the app when it
opens: it can take a long while after the notification (tapped too early:
"Something went wrong"). Visibility, comments, music and disclosure can't be
set for a draft: TikTok honours them for Direct Post only, the app asks
them. `TIKTOK_MODE=direct` brings back Direct Post as below, for an app
TikTok would approve and audit.

**TikTok, direct mode** follows its content sharing guidelines for Direct Post. Discord is
the "post to TikTok" page:

- a **TikTok block** on each scout draft card (`tiktok-block.ts`): the account
  (creator info, asked fresh), the title and text (*Edit TikTok text*), a
  preview of the image, a **visibility** menu from the account's own options
  with **no default**, a menu for comments, music and the commercial content
  disclosure (all off; comments not offered when the account turned them off;
  the label TikTok will add; branded content never "Only me"), the consent
  sentence with its links, and a note that a post takes a few minutes. In
  English, like the audit's demo. **Publier** posts the site and, when a
  visibility is picked, TikTok; left empty, no TikTok;
- an article published another way (`/admin`, a live page, a recap) gets a
  TikTok card of its own after the other networks, with **Post to TikTok**;
- the choices live in the TikTok row (`offered`), kept from one draft version
  to the next; creator info is asked again right before posting, then the
  post is followed for two minutes (`processing` → `posted`).

Connection: `/api/social/tiktok/connect` (editors, logged in), TikTok's
redirect `/api/social/tiktok/callback`; the tokens are in *Social settings*,
hidden even from admins; the access token (a day) is refreshed on its own,
the refresh token about 6 months (open the link again then). Until TikTok's
audit passes, posts are private (DEPLOYMENT.md §13: the two reviews and where
they stand).

## Jobs cut by a redeploy (`src/lib/job-watchdog.ts`, 2026-12-09)

A redeploy kills the job that is running, and Payload keeps it "processing"
for ever: a **scheduled** task (`scoutTick`, `esportSync`,
`esportDescriptions`, `esportCompetitions`) is then never scheduled again, a
**queued** one (a translation, a draft, a social post, a scheduled
publication) never runs again. It happened three times (the scout on 12-01,
the descriptions on 12-02, the esport sync from 12-07 to 12-09). Every
scheduled task now goes through `releaseFirst` (payload.config.ts): before
scheduling, `releaseCutJobs` (at most once a minute) deletes a scheduled
task's dead run (the scheduler makes a new one) and puts a queued job cut
while running back in the queue. Dead = not touched since before this server
started (once it has been up 2 minutes) or for 20 minutes (2 hours for the
competitions). A run still **waiting** for its time (never started, no
error) is never touched, even one made before the boot: the runner takes it
(on 12-09 the hourly competitions run, made before the redeploy, was dropped
at its time, a false alarm); only a scheduled run still waiting 20 minutes
(2 hours) after its time, or after it was made if later, is dropped as left
over (2026-12-21: after a run longer than its period, Payload makes the next
one for the slot after the last, already past, and it runs at the next
minute; counted from its time only, it was dropped as "en retard" several
times a day). Each release is logged and said in `#monitoring` (the scout
channel without it, 2026-12-23; "🔧 Jobs") with why (`reasonOf`, 2026-12-18: every release used to say "coupés
par un redéploiement", dozens a day without a redeploy): *coupé par un
redéploiement* (the server restarted since: always said), *a échoué* with
the job's error (`errorText`), *trop long (bloqué ?)* or *en retard*, these
three at most once every 6 hours per task and reason. **A new scheduled task must use `hooks: releaseFirst` and be added to
`SCHEDULED_TASKS`.** `GET /api/jobs/health` (editors): unfinished jobs by
task, what is running, failed or would be released, each task's last error,
and the last day's failed runs with their error (`errors`).

## Site refresh (on-demand revalidation)

The site caches its CMS reads (5 min for lists, 1 h for the rest).
`src/lib/revalidate-web.ts` hooks `afterChange` / `afterDelete` on articles,
games, tags, authors, companies and platforms: when the change is public
(drafts of never-published articles are skipped) it posts to
`WEB_URL/api/revalidate` with `x-revalidate-secret: REVALIDATE_SECRET` and the
cache tags of what changed, fire-and-forget. `tagsFor` builds them: an article
drops the lists, its own page, its games, tags, author and the studio and
console pages of its games or tags; a game drops its page and the games list;
a studio or console its page and the taxonomy lists; an edited image (credit,
alt) the articles and games using it as cover, and the "Read next" cards; an
image with new files (replaced, re-made in WebP) everything, since its old
URLs are deleted. `POST /api/revalidate-web` (editors) drops everything by
hand. The web route drops only
those tags (no tags → everything); more than 100 are sent as several pings
(since 2026-12-07; before, over 100 dropped everything).

**Esport pages** (2026-12-07, `src/esport/revalidate.ts`): the site keeps
each competition and edition page a day, each team page two days
(`CACHE.roster`, 2026-12-10: robots crawl ~30,000 of them a day, ~90 % of the
ISR writes); player pages aren't cached at all since 2026-12-15 (built on
each visit: robots read each one about once, storing them was 56 % of the ISR
writes), so the pings to their tags only matter to the team pages. `esportRevalidate`
(afterChange on esport players, teams, leagues, series, lineups, matches and
tournaments) pings only the pages a visible change touches (`visibleChange`
skips `updatedAt`, `lastAt`, `descriptionAt` / `Key`, `linkNames`,
brackets): its own page; an edition also its competition and, on a new
winner, both teams; a lineup its team, players and edition; a match
`esport-team-matches:<PandaScore id>` of its two teams (their pages and
their players'), but not while it's live (`liveTick`: running to running, the
score moving, 2026-12-10; it pings when it starts, ends, is fixed, moved or
cancelled, and PandaScore's `modifiedAt` alone pings nothing); a new stage its edition and competition. Tags gather for
10 s and go 100 a ping. An article adds the esport pages it names
(`esportPageTags`). Writes with `context.skipRevalidate` (descriptions
job, esport retag) don't ping: the page catches up within the day. Before,
these pages read the `articles` tag and rebuilt every 5 to 15 min: robots
crawling them made ~95 % of the Vercel ISR writes (~73K player and 21K team
writes a day, 2026-12-07). Since 2026-11-19; before, every
save flushed the whole site (~15K Vercel ISR writes a day).
Same secret on both apps; unset → no ping, nothing breaks. `DEPLOYMENT.md` §4e.

## ⚠️ After adding or removing a Payload plugin

Run **`pnpm generate:importmap`** and commit the regenerated
`src/app/(payload)/admin/importMap.js`. Payload resolves admin UI components
through that file; if it's stale the admin panel fails to boot and renders a
**blank page** (the server still returns HTML, so it looks like the site is up).
Same goes for `pnpm generate:types` if you changed collections.

## Semantic search (`src/search/`, 2026-12-22)

Being built in steps (PROGRESS → Semantic search): the same search three
ways, keywords, meaning and both, compared on real queries, the winner kept.

**Step 1, the index.** Every published article, in English and in French
once translated (`fr.status` auto or edited), is cut into passages: a header
(title, excerpt, game, tags) and ~300-word chunks of its text, 50 words
shared between neighbours. Each passage gets a vector from Voyage AI
(`voyage-4`, 1024 dimensions, multilingual, `input_type: document`) and a
full-text vector (`english` or `french`, the header's words weighted A), both
in `article_chunks` (migration `20261222_104805_semantic_search`: the
`vector` and `pg_trgm` extensions, an HNSW index on the vectors, GIN on the
full text and on the headers' trigrams for typos). The table is ours, not a
Payload collection: read and written in SQL; deleting an article deletes its
passages.

The `semanticIndex` task runs every minute (queue `search`): it deletes the
passages of articles no longer published, then takes the published ones
whose passages are missing, older than the article (`checked_at` <
`updated_at`) or from another model. A language whose text didn't change
(same `source_hash`) is only stamped as checked, no call; a changed one is
cut and embedded again. One Voyage request a run, at most
`SEMANTIC_INDEX_TOKENS_PER_RUN` estimated tokens (9,000 by default: Voyage
allows 3 requests and 10,000 tokens a minute without a payment method; with
one, raise it to index everything at once). A 429 or an error stops the run;
the next one takes over. Nothing without `VOYAGE_API_KEY`. Each request is
logged in Scout usage (purpose `embeddings`, 0.06 $ per million tokens after
Voyage's free 200 million), outside the scout's budget. Bumping
`CHUNKER_VERSION` or `EMBED_MODEL` re-embeds everything.

Check it in SQL: `SELECT locale, count(*), count(DISTINCT article_id) FROM
article_chunks GROUP BY 1;`

Voyage refusals (a 429 past its rate limits) are logged as
`[search] embedding failed` since 2026-12-22: the free tier's limits had
stopped the indexing silently for 40 minutes that morning (a payment method
lifts them; the 200 million free tokens stay free).

**Step 2, the three searches** (`src/search/semantic-search.ts`), over the
published articles' passages:

- *keywords*: Postgres full text with any of the query's words (small words
  of both languages left out: "de" would match English text and "the" French)
  (`to_tsquery`, `english` on English passages, `french` on French ones,
  `ts_rank_cd`, the header weighing most) plus `word_similarity` of the
  query to the headers above 0.3 (half its weight), for typos;
- *semantic*: the query's Voyage vector (`input_type: query`) against every
  passage, an article scoring its best one (an exact scan, a few
  milliseconds for ~10,000 passages);
- *hybrid*: both rankings fused by reciprocal rank (k = 60).

`GET /api/search/articles?q=…&mode=keywords|semantic|hybrid&limit=10`
(editors) answers one query with the slugs, titles, scores and time.
`GET /api/search/eval` (editors) runs the 32 evaluation queries in the three
modes: per mode, the share found first, in the top 3, in the top 10, the mean
reciprocal rank, the median time, the top 3 by kind of query. A query's vector
costs a few tokens: not logged.

**Step 3, the comparison (2026-12-22)**, `GET /api/search/eval`, 32 queries,
the right article in the top 3: the old site search (ILIKE) 25 %, keywords
72 %, semantic 94 % (first 72 %, MRR 0.83), hybrid (both fused) 91 %. The
semantic misses had found other right answers. Hybrid was removed.

**Step 4, on the site.** `siteSearch` behind
`GET /api/reader-api/search/articles?q&kind=full|suggest&category&game&page&limit&facets=1`
(READER_API_SECRET): `full` (the `/search` page, the MCP's `search_articles`)
ranks by meaning and keeps the hits scoring at least `MIN_SCORE` (0.42) and
within `SCORE_BAND` (0.15) of the best, calibrated on the evaluation's queries
(their best hits 0.42 to 0.71) and off-topic ones ("recette de crêpes",
"prix iphone 17", "transfert ZywOo": 0.22 to 0.40); none left, or Voyage down:
keywords, matched on the headers only (title, excerpt, game, tags, or a
header close to the query for typos, `KEYWORD_MIN_SCORE`: a header word, or a
trigram similarity of 0.5): a word met in passing in a body, or a header
vaguely like the query, made off-topic queries list dozens of articles. `suggest` (the header, as you type) is the same header-only keywords: instant, no
Voyage call a keystroke. Then the game filter (main game or *also covers*),
the counts per category, the category filter and one page of ids, at most 60
results. The website fetches the articles by id (`fetchArticlesByIds`) and
keeps the older search as its fallback, also used while nothing is indexed
(the endpoint answers 503: a fresh clone, the CI, no `VOYAGE_API_KEY`). `GET /api/search/eval` scores
`keywords`, `semantic` and `site` (the threshold included).

**Step 5, more uses (2026-12-22).** `searchPassages` behind
`/api/reader-api/search/passages?q&limit` (READER_API_SECRET): the articles
closest in meaning, each with its best passage (any language), same floor as
the site: the MCP's `semantic_search` tool. `relatedArticles` behind
`/api/reader-api/search/related?article&limit`: the published articles whose
English header is closest to this one's, at least `RELATED_MIN_SCORE` (0.5),
no Voyage call: the website's "Read next" shows them first, then the same
game, then the same category as before. `closestPublished`: a scout draft's
title and excerpt (one Voyage call) against every published header; at
`SIMILAR_MIN_SCORE` (0.75) or closer the Discord card gets a "🔁 Déjà
traité ?" field naming that article with its similarity. A hint only: the
draft is made and published as before; nothing on any doubt (no key, Voyage
down). The threshold is a first guess, to adjust from what the cards show.

**The queries it will be judged on:** `src/search/eval-queries.ts`, 32
queries written with Alex (exact, vague, typos, reworded, esport) and the
production slugs a good search puts in its top 3.

## Analytics (`src/analytics/`, 2026-12-25)

The site's own audience measurement (root README → Analytics for the web
side). `ingest.ts`: `POST /api/reader-api/analytics` (`READER_API_SECRET`,
from the web's `/api/e`), at most 50 events a call, each cleaned field by
field (`cleanEvent`: known types, a UUID visitor, a path not a URL, short
lowercase words, numbers clamped); a `clerkId` only to drop staff (`isStaff`,
roles owner/admin/author, cached 10 min), never stored. `analytics_events`
and `analytics_daily` are our own tables (migration `20261225_101355_analytics`,
written in SQL like `article_chunks`). `rollup.ts`: the `analyticsRollup` task
(03:40 UTC) turns finished days into `analytics_daily` (metric, dim, value)
and drops raw events past 90 days and totals past 25 months; its last day in
`payload.kv` (`analytics:rolledUntil`). A page sends its reading again each
time it's hidden: a read counts once per session, its time is the session's
longest. `stats.ts`: `siteStats(payload, days)` (1 to 90 days, raw events,
today included) for `components/admin/AnalyticsView.tsx` (`/admin/analytics`,
a Payload custom view with `DefaultTemplate`, linked by
`AnalyticsNavLink.tsx`; server-rendered SVG bars, no chart library), the
private MCP's `site_stats` and the Monday summary (`monitoring/summary.ts`);
`monthlyViews` from the totals. Engagement (follows, comments, newsletter,
game lists, bookmarks) and the scout (stories found, drafted, its articles'
views by story score) come from their own tables.

## Monitoring (`src/monitoring/`, 2026-12-23)

The `monitoring` task, every 5 minutes (queue `default`), `run.ts`: each
check (`checks.ts`, `deploy.ts`) returns its findings, or null when it can't
judge this time (quiet hours, not its turn, GitHub down): then its open
alerts stay. `diffAlerts` (pure) turns findings into lines: new 🔴, still
open after 6 h "🔴 Toujours", gone "✅ Rétabli"; the open alerts and the
week's counts live in Payload's key-value store (`payload.kv`,
`monitoring:state`, no table of ours). One message (split under 2,000
characters) in `#monitoring` through `notifyOps` (`notify.ts`: the bot in
`SCOUT_DISCORD_MONITORING_CHANNEL_ID`, else the scout's `notify`). Then a ping
to `HEALTHCHECK_JOBS_URL` (healthchecks.io), and on Monday from 9:00 in Paris
the week's health (`summary.ts`).

The checks: `scoutQuiet` (no `scout-items` for 2 h, 7:00 to 23:00 Paris),
`sourcesDown` (5 failures in a row, or not read for 24/48 h), `indexLate`
(the semantic index's own "due" query, 15 min), `translationsLate` (last
week's articles, 30 min, live pages left out), `queuesLate` (non-scheduled
jobs 15 min past their time, per task), `socialStuck`, `tasksSilent` (each
scheduled task's last good run, `monitoring:ok:<task>`, written by its
`onSuccess`: `withLastRun` in `payload.config.ts` adds it to every scheduled
task; limits in `TASK_SILENT_MS`, counted from the boot when never seen),
`spend` (`scout_usage` per UTC day, `spendSpike`), `deployDrift` (every 10
min: the last CI run on main green for 15 min, then GitHub's compare from
what each app runs to that commit, files filtered by `deploys()`, the same
paths as `apps/web/scripts/vercel-ignore.sh` for the site; the site's commit
from its `/api/version`). A new check: a function returning a `CheckResult`
with stable keys, listed in `runMonitoring`, a line in DEPLOYMENT → 4d.
`GET /api/monitoring` (editors): open alerts, last runs, the commit, and the memory (`memory.ts`: one `process.memoryUsage()` sample an hour, two weeks kept, and the growth since the server started, total and JS heap apart: a growing heap is a leak in our code, a growing total with a flat heap is the allocator keeping native memory, sharp's). Tests:
`src/monitoring/monitoring.test.ts`, `tests/int/monitoring.int.spec.ts`.

## Private MCP server (`src/mcp/`, 2026-12-23)

`/mcp` (and its OAuth metadata at
`/.well-known/oauth-protected-resource/mcp`), Next routes in `src/app/`, not
Payload endpoints. `endpoint.ts`: Clerk OAuth through
`@clerk/mcp-tools/fetch` (`clerkInstrumentHandler`, `discoverable: false`,
`reporting: false`), then the owner check (`MCP_OWNER_CLERK_ID`) and a
per-account rate limit, then `createMcpHandler` (SDK v2, JSON answers, both
protocol eras). `studio.ts`: the tools as plain functions (tested in
`tests/int/`) and `createStudioServer`. Writes go through the existing paths:
`queueDraft` (the Discord buttons' scout job), `toLexical` + `authorId` for a
draft from text, the `translateArticle` job (`force` input). Each write calls
`audit` (a `🤖 MCP` line in `#monitoring`, `notifyOps`). Rules: no tool publishes,
deletes or edits a published article; outside text goes under `untrusted`.
Setup and env: DEPLOYMENT → 6.5e; tool list: root README → Private MCP
server.

## Search indexing (Meilisearch)

The CMS keeps a Meilisearch `articles` index in sync with published content:

- `src/lib/meilisearch.ts` — client + index settings.
- `src/lib/article-search-sync.ts` — maps an article → search doc, upsert/remove.
- `Articles` collection `afterChange` / `afterDelete` hooks call the sync helpers.
  Published articles are upserted; drafts/archived are removed from the index.
- Indexing is **best-effort** — if `MEILISEARCH_HOST` is unset or Meilisearch is
  down, edits still succeed (errors are logged, not thrown). The web app's
  `/api/search` then falls back to querying this CMS directly (Postgres
  `ILIKE`), so site search keeps working without Meilisearch at all.

Set `MEILISEARCH_HOST` + `MEILISEARCH_API_KEY` (master key) in `.env`. Run
`docker compose up -d` from the repo root to start Meilisearch locally, then
backfill once with `pnpm reindex:search`.

### Do I need to re-run `reindex:search`?

**No, not for normal use.** The `afterChange` / `afterDelete` hooks keep the
index up to date automatically — publish, edit or delete an article and the
search index follows in real time. No manual step.

`pnpm reindex:search` is a one-off catch-up, only needed when:

- **First setup** — to index articles that already existed before the hooks were
  added (or on a fresh clone).
- **After a DB/index wipe** — e.g. after `pnpm reset:db` or deleting the index.
- **After a desync** — if Meilisearch was down during a publish, that article is
  missing until you re-save it or run a reindex (hooks are best-effort and never
  block editing, so a failed sync is logged but not retried).

In short: treat `reindex:search` as a repair/bootstrap tool, not a routine step.

## Database schema: migrations

The schema is managed by **versioned migrations** (`src/migrations/`, committed to
git), not push mode — `push: false` in `payload.config.ts`, in every environment.

Whenever you change a collection (add a field, an index, a collection…):

```bash
pnpm migrate:create <name>   # generate a migration for the change (src/migrations/…)
pnpm migrate                 # apply pending migrations to the dev DB
# commit the generated files → Railway's pre-deploy runs `pnpm migrate` on prod
```

Other commands: `pnpm migrate:status` (what's applied), `pnpm migrate:fresh`
(drop everything + re-run all migrations — destructive). Full flow + one-time
setup in [`DEPLOYMENT.md`](../../DEPLOYMENT.md) §5.

## Useful scripts

```bash
pnpm devsafe            # clean .next + dev on :3001
pnpm dev                # dev on :3001
pnpm reindex:search     # (re)index all published articles into Meilisearch
pnpm seed               # LOCAL DB only: admin (if none) + sample articles (--with-images to force covers with R2 on)
pnpm migrate:create     # create a DB migration from the current schema
pnpm migrate            # apply pending DB migrations
pnpm migrate:status     # show migration state
pnpm migrate:fresh      # drop everything + re-run all migrations (destructive)
pnpm generate:types     # regenerate src/payload-types.ts from collections
pnpm generate:importmap # regenerate the admin import map
pnpm build              # production build
pnpm scout:run          # LOCAL DB only: one AI-scout run, dry by default (see "AI scout")
pnpm test               # unit tests (src/**/*.test.ts, scripts/**/*.test.mjs), no database
pnpm test:int           # LOCAL DB only: integration tests (slugs, publishedAt, featured default, previousSlugs, public access, newsletter, scout)
pnpm test:e2e           # Playwright through the admin panel on :3001 (starts `pnpm dev` if nothing is running)
```

Both test suites need the local Postgres migrated (`docker compose up -d` +
`pnpm migrate`). `test:int` writes and deletes its own documents and refuses
any non-localhost `DATABASE_URL`. The first `test:e2e` run needs a browser:
`pnpm exec playwright install chromium`. CI runs both on every push.
