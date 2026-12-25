import { postgresAdapter } from '@payloadcms/db-postgres'
import { resendAdapter } from '@payloadcms/email-resend'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { s3Storage } from '@payloadcms/storage-s3'
import path from 'path'
import { buildConfig } from 'payload'
import { fileURLToPath } from 'url'
import sharp from 'sharp'

import { Users } from './collections/Users'
import { Media } from './collections/Media'
import { Tags } from './collections/Tags'
import { Authors } from './collections/Authors'
import { Games } from './collections/Games'
import { GameAchievements } from './collections/GameAchievements'
import { gameDetailsCheckHandler, runGameDetails } from './lib/game-details'
import { runReleaseAlerts } from './lib/game-alerts'
import { Companies } from './collections/Companies'
import { Platforms } from './collections/Platforms'
import { Events } from './collections/Events'
import { Articles } from './collections/Articles'
import { Subscribers } from './collections/Subscribers'
import {
  esportFollowsHandler,
  notificationsHandler,
  notifySettingsHandler,
  pushHandler,
} from './lib/esport-follows'
import {
  Bookmarks,
  EsportFollows,
  GameFollows,
  PushSubscriptions,
  ReaderNotifications,
  Readers,
  ReaderFollows,
} from './collections/Readers'
import { CommentReports, Comments, CommentVotes, CommunitySettings } from './collections/Comments'
import { GameEntries, GameRuns, GameStats, ReviewReports } from './collections/GameLists'
import { gameReviewsHandler, reviewModerateHandler, reviewReportHandler } from './lib/game-reviews'
import {
  profileHandler,
  profileYearHandler,
  readerSearchHandler,
  similarReadersHandler,
  socialFollowsHandler,
} from './lib/reader-social'
import { yearCardHandler } from './social/year-card'
import {
  readerGameCreateHandler,
  readerGameOneHandler,
  readerGameRunsHandler,
  readerGameSearchHandler,
  readerGamesHandler,
  readerGamesOrderHandler,
  readerListVisibilityHandler,
} from './lib/game-list-http'
import { ScoutItems } from './collections/scout/ScoutItems'
import { ScoutSettings } from './collections/scout/ScoutSettings'
import { ScoutSources } from './collections/scout/ScoutSources'
import { ScoutStories } from './collections/scout/ScoutStories'
import { ScoutEvents } from './collections/scout/ScoutEvents'
import { ScoutUsage } from './collections/scout/ScoutUsage'
import { gameImagesHandler } from './scout/game-images-tool'
import { articleTrailersHandler } from './scout/trailers'
import { watchPool } from './lib/db-pool'
import { liveRecapHandler } from './scout/live-recap-tool'
import { EsportMatches } from './collections/esport/EsportMatches'
import { EsportTournaments } from './collections/esport/EsportTournaments'
import { EsportLeagues } from './collections/esport/EsportLeagues'
import { EsportSeries } from './collections/esport/EsportSeries'
import { EsportTeams } from './collections/esport/EsportTeams'
import { EsportLineups } from './collections/esport/EsportLineups'
import { EsportPlayers } from './collections/esport/EsportPlayers'
import { esportRetagHandler, runCompetitionSync } from './esport/competitions-sync'
import { esportRawHandler, runEsportSync } from './esport/sync'
import { runEsportDescriptions } from './esport/descriptions'
import { runSemanticIndex } from './search/semantic-index'
import {
  passagesHandler,
  relatedHandler,
  searchArticlesHandler,
  searchEvalHandler,
  siteSearchHandler,
} from './search/semantic-search'
import { discordInteractionsHandler, runDraftJob, scoutReportHandler } from './scout/interactions'
import { scoutConfig } from './scout/config'
import { registerCommands } from './scout/discord-commands'
import { runScout } from './scout/run'
import { jobsHealthHandler, releaseCutJobs } from './lib/job-watchdog'
import type { TaskConfig } from 'payload'
import { confirmHandler, subscribeHandler, unsubscribeHandler } from './lib/newsletter'
import { schedulePublishHandler } from './lib/schedule-publish'
import {
  liveArticlesHandler,
  translateArticle,
  translateBackfillHandler,
  translateTaxonomy,
} from './lib/translate'
import { hooksBackfillHandler, writeHook } from './lib/hook'
import {
  clerkWebhookHandler,
  readerBookmarksHandler,
  readerFollowingHandler,
  readerFollowsHandler,
  readerSavedHandler,
  readerSyncHandler,
} from './lib/readers'
import {
  commentModerateHandler,
  myCommentsHandler,
  commentReportHandler,
  commentsHandler,
  commentVoteHandler,
} from './lib/comments'
import { mediaWebpHandler } from './lib/media-webp'
import { SocialPosts } from './collections/social/SocialPosts'
import { SocialSettings } from './collections/social/SocialSettings'
import { socialCardHandler, socialOgHandler } from './social/card-route'
import { runSocialPost, socialPostHandler } from './social/post'
import { tiktokCallbackHandler, tiktokConnectHandler } from './social/tiktok'
import type { Network } from './social/config'
import { revalidateAllHandler } from './lib/revalidate-web'
import { notifyOps } from './monitoring/notify'
import { analyticsIngestHandler } from './analytics/ingest'
import { runAnalyticsRollup } from './analytics/rollup'
import { markOk, monitoringHandler, runMonitoring } from './monitoring/run'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

/**
 * Before any scheduled task is scheduled: release the jobs a redeploy cut,
 * every task's (lib/job-watchdog.ts). A cut run otherwise stopped a task for
 * good: the scout (12-01), the descriptions (12-02), the esport sync (12-07).
 */
type BeforeSchedule = NonNullable<
  NonNullable<NonNullable<TaskConfig['schedule']>[number]['hooks']>['beforeSchedule']
>
/** A scheduled task's `onSuccess` records its last good run (src/monitoring/). */
function withLastRun(tasks: TaskConfig[]): TaskConfig[] {
  return tasks.map((t) =>
    t.schedule?.length && !t.onSuccess ? { ...t, onSuccess: markOk(t.slug) as never } : t,
  )
}

const releaseFirst: { beforeSchedule: BeforeSchedule } = {
  beforeSchedule: async (args) => {
    await releaseCutJobs(args.req.payload, {
      notify: (content) => notifyOps(args.req.payload, content),
    }).catch((err) =>
      args.req.payload.logger.error({ msg: '[jobs] release check failed', error: String(err) }),
    )
    return args.defaultBeforeSchedule(args)
  },
}

export default buildConfig({
  // The scout's Discord slash commands (/live, event mode) are (re)registered
  // at start-up when the scout and its bot are configured. Never blocks boot.
  onInit: async (payload) => {
    // An idle database connection dropped by the server or the network
    // (AKAVISH-CMS-3, 2026-12-15) is an 'error' on the pool: with no listener
    // Node throws it as an uncaught exception, which can take the CMS down. The
    // pool replaces the connection by itself; it only needs saying.
    watchPool(payload)
    const config = scoutConfig()
    if (!config.enabled || !config.bot || config.dryRun) return
    registerCommands(config.bot).then(
      () => payload.logger.info('[scout] Discord /live command registered'),
      (err) =>
        payload.logger.warn({
          msg: '[scout] Discord commands not registered',
          error: err instanceof Error ? err.message : String(err),
        }),
    )
  },
  serverURL: process.env.SERVER_URL || 'http://localhost:3001',
  admin: {
    user: Users.slug,
    importMap: {
      baseDir: path.resolve(dirname),
    },
    meta: {
      titleSuffix: '— Akavish CMS',
    },
    components: {
      // Header: the logged-in account and a visible "Log out" button.
      actions: ['/components/admin/AccountBar#AccountBar'],
      // The site's audience (src/analytics/): a page of its own, linked in the nav.
      afterNavLinks: ['/components/admin/AnalyticsNavLink#AnalyticsNavLink'],
      views: {
        analytics: {
          Component: '/components/admin/AnalyticsView#AnalyticsView',
          path: '/analytics',
          meta: { title: 'Audience' },
        },
      },
    },
  },
  collections: [
    Users,
    Media,
    Tags,
    Authors,
    Games,
    GameAchievements,
    Companies,
    Platforms,
    Articles,
    // The events calendar (/conferences/calendar).
    Events,
    Subscribers,
    // Reader accounts (Clerk) and their saved articles (src/lib/readers.ts).
    Readers,
    ReaderFollows,
    Bookmarks,
    GameFollows,
    EsportFollows,
    ReaderNotifications,
    PushSubscriptions,
    // Game lists: a reader's games and playthroughs (src/lib/game-list.ts).
    GameEntries,
    GameRuns,
    GameStats,
    ReviewReports,
    // Comments under articles (src/lib/comments.ts).
    Comments,
    CommentVotes,
    CommentReports,
    // The AI scout (src/scout/, design doc linked in PROGRESS.md).
    ScoutSources,
    ScoutItems,
    ScoutStories,
    ScoutUsage,
    ScoutEvents,
    // New articles on Discord, Facebook, Instagram, TikTok, X (src/social/).
    SocialPosts,
    // Esport schedules and results from PandaScore (src/esport/).
    EsportTournaments,
    EsportMatches,
    // The competitions, their editions and winners (src/esport/competitions-sync.ts).
    EsportLeagues,
    EsportSeries,
    EsportTeams,
    // Who played each edition, with which players (the team pages).
    EsportLineups,
    // Everyone in a lineup or a current roster (the player pages).
    EsportPlayers,
  ],
  globals: [ScoutSettings, CommunitySettings, SocialSettings],
  // Newsletter double opt-in, called by the web (src/lib/newsletter.ts).
  // Public on purpose: no login, no access to the collection itself.
  endpoints: [
    { path: '/newsletter/subscribe', method: 'post', handler: subscribeHandler },
    { path: '/newsletter/confirm', method: 'post', handler: confirmHandler },
    { path: '/newsletter/unsubscribe', method: 'post', handler: unsubscribeHandler },
    // Schedule an article's publication from a script (src/lib/schedule-publish.ts).
    { path: '/articles-schedule', method: 'post', handler: schedulePublishHandler },
    // French version: translate every article not translated yet (lib/translate.ts).
    { path: '/translate/backfill', method: 'post', handler: translateBackfillHandler },
    { path: '/hooks/backfill', method: 'post', handler: hooksBackfillHandler },
    // Game pages: what IGDB and Steam have, nothing saved (lib/game-details.ts).
    { path: '/game-details/check', method: 'post', handler: gameDetailsCheckHandler },
    // Re-make the sizes of images uploaded before WebP (lib/media-webp.ts).
    { path: '/media-webp', method: 'post', handler: mediaWebpHandler },
    // One raw PandaScore match, to check the mapping (src/esport/sync.ts).
    { path: '/esport/raw', method: 'get', handler: esportRawHandler },
    // Tick again the competitions, teams and players of the esport articles (editors).
    { path: '/esport/retag', method: 'post', handler: esportRetagHandler },
    // Drop the site's whole cache by hand (lib/revalidate-web.ts).
    { path: '/revalidate-web', method: 'post', handler: revalidateAllHandler },
    // Which articles are live showcase pages right now (public: ids only).
    { path: '/live-articles', method: 'get', handler: liveArticlesHandler },
    // AI scout, step 2: Discord's "Interactions Endpoint URL" (button clicks).
    // Signature-checked; only the owner's clicks are accepted.
    { path: '/scout/discord', method: 'post', handler: discordInteractionsHandler },
    { path: '/scout/report', method: 'get', handler: scoutReportHandler },
    // Editors: look for a game's official images online now (src/scout/game-images-tool.ts).
    { path: '/scout/game-images', method: 'post', handler: gameImagesHandler },
    // Editors: add the trailers to a showcase recap already written (src/scout/trailers.ts).
    { path: '/scout/trailers', method: 'post', handler: articleTrailersHandler },
    { path: '/scout/live-recap', method: 'post', handler: liveRecapHandler },
    // Social networks (src/social/): the card image Instagram and TikTok
    // download (public, signed), TikTok's connection, and "post again" (editors).
    { path: '/social/card/:id/:variant/:sig', method: 'get', handler: socialCardHandler },
    // The site's share image of a published article (og:image, apps/web).
    { path: '/social/og/:file', method: 'get', handler: socialOgHandler },
    // A reader's "Mon année" as a picture (src/social/year-card.tsx, public: what anyone sees).
    { path: '/social/year/:handle/:file', method: 'get', handler: yearCardHandler },
    { path: '/social/tiktok/connect', method: 'get', handler: tiktokConnectHandler },
    { path: '/social/tiktok/callback', method: 'get', handler: tiktokCallbackHandler },
    { path: '/social/post', method: 'post', handler: socialPostHandler },
    // Editors: what the jobs queue holds, and what's stuck (lib/job-watchdog.ts).
    { path: '/jobs/health', method: 'get', handler: jobsHealthHandler },
    // The monitoring's open alerts and the tasks' last good runs (editors).
    { path: '/monitoring', method: 'get', handler: monitoringHandler },
    // Semantic search, step 2 (editors): one query, or the evaluation (src/search/semantic-search.ts).
    { path: '/search/articles', method: 'get', handler: searchArticlesHandler },
    { path: '/search/eval', method: 'get', handler: searchEvalHandler },
    // The website's article search (READER_API_SECRET, step 4).
    { path: '/reader-api/search/articles', method: 'get', handler: siteSearchHandler },
    // Step 5: passages for the MCP's semantic_search, "Read next" by meaning.
    { path: '/reader-api/search/passages', method: 'get', handler: passagesHandler },
    { path: '/reader-api/search/related', method: 'get', handler: relatedHandler },
    // Reader accounts and saved articles, for the website (READER_API_SECRET)
    // and Clerk's webhook (signed). Details in src/lib/readers.ts.
    // The site's audience measurement (src/analytics/ingest.ts), from the web's /api/e.
    { path: '/reader-api/analytics', method: 'post', handler: analyticsIngestHandler },
    { path: '/reader-api/sync', method: 'post', handler: readerSyncHandler },
    { path: '/reader-api/bookmarks', method: 'get', handler: readerBookmarksHandler },
    { path: '/reader-api/bookmarks', method: 'post', handler: readerBookmarksHandler },
    { path: '/reader-api/bookmarks', method: 'delete', handler: readerBookmarksHandler },
    { path: '/reader-api/saved', method: 'get', handler: readerSavedHandler },
    { path: '/reader-api/follows', method: 'get', handler: readerFollowsHandler },
    { path: '/reader-api/follows', method: 'post', handler: readerFollowsHandler },
    { path: '/reader-api/follows', method: 'delete', handler: readerFollowsHandler },
    { path: '/reader-api/following', method: 'get', handler: readerFollowingHandler },
    // Esport follows, the bell's notifications and their settings (src/lib/esport-follows.ts).
    { path: '/reader-api/esport-follows', method: 'get', handler: esportFollowsHandler },
    { path: '/reader-api/esport-follows', method: 'post', handler: esportFollowsHandler },
    { path: '/reader-api/esport-follows', method: 'delete', handler: esportFollowsHandler },
    { path: '/reader-api/notifications', method: 'get', handler: notificationsHandler },
    { path: '/reader-api/notifications', method: 'post', handler: notificationsHandler },
    { path: '/reader-api/notify-settings', method: 'get', handler: notifySettingsHandler },
    { path: '/reader-api/notify-settings', method: 'post', handler: notifySettingsHandler },
    // Web push: the browsers a reader turned notifications on in (src/lib/web-push.ts).
    { path: '/reader-api/push', method: 'get', handler: pushHandler },
    { path: '/reader-api/push', method: 'post', handler: pushHandler },
    { path: '/reader-api/push', method: 'delete', handler: pushHandler },
    { path: '/reader-api/comments', method: 'get', handler: commentsHandler },
    { path: '/reader-api/comments', method: 'post', handler: commentsHandler },
    { path: '/reader-api/comments', method: 'delete', handler: commentsHandler },
    { path: '/reader-api/comments/mine', method: 'get', handler: myCommentsHandler },
    { path: '/reader-api/comments/vote', method: 'post', handler: commentVoteHandler },
    { path: '/reader-api/comments/report', method: 'post', handler: commentReportHandler },
    { path: '/reader-api/comments/moderate', method: 'post', handler: commentModerateHandler },
    // Game lists: lists, playthroughs, search and new game pages (src/lib/game-list-http.ts).
    { path: '/reader-api/games', method: 'get', handler: readerGamesHandler },
    { path: '/reader-api/games', method: 'post', handler: readerGamesHandler },
    { path: '/reader-api/games', method: 'delete', handler: readerGamesHandler },
    { path: '/reader-api/games/one', method: 'get', handler: readerGameOneHandler },
    { path: '/reader-api/games/order', method: 'post', handler: readerGamesOrderHandler },
    { path: '/reader-api/games/runs', method: 'post', handler: readerGameRunsHandler },
    { path: '/reader-api/games/runs', method: 'patch', handler: readerGameRunsHandler },
    { path: '/reader-api/games/runs', method: 'delete', handler: readerGameRunsHandler },
    { path: '/reader-api/games/search', method: 'get', handler: readerGameSearchHandler },
    { path: '/reader-api/games/create', method: 'post', handler: readerGameCreateHandler },
    { path: '/reader-api/games/visibility', method: 'post', handler: readerListVisibilityHandler },
    // Game lists V2: players' reviews on the game pages, reports, moderation (src/lib/game-reviews.ts).
    { path: '/reader-api/games/reviews', method: 'get', handler: gameReviewsHandler },
    { path: '/reader-api/games/reviews/report', method: 'post', handler: reviewReportHandler },
    { path: '/reader-api/games/reviews/moderate', method: 'post', handler: reviewModerateHandler },
    // Readers' public profiles, follows and friends, "Mon année" (lib/reader-social.ts).
    { path: '/reader-api/profile', method: 'get', handler: profileHandler },
    { path: '/reader-api/profile/year', method: 'get', handler: profileYearHandler },
    { path: '/reader-api/reader-follows', method: 'get', handler: socialFollowsHandler },
    { path: '/reader-api/reader-follows', method: 'post', handler: socialFollowsHandler },
    { path: '/reader-api/reader-follows', method: 'delete', handler: socialFollowsHandler },
    { path: '/reader-api/readers/search', method: 'get', handler: readerSearchHandler },
    { path: '/reader-api/readers/similar', method: 'get', handler: similarReadersHandler },
    { path: '/clerk/webhook', method: 'post', handler: clerkWebhookHandler },
  ],
  // Jobs queue, used by scheduled publishing (Articles → "Schedule publish").
  // autoRun checks the queue every minute inside the CMS server process, which
  // is long-running on Railway. Payload only starts it in the web server
  // (`getPayload({ cron: true })`), so scripts (seed, migrations, tests) and
  // `next build` never run jobs.
  // Production logs as one JSON object per line (Railway parses them, so
  // `level` and the other fields become filterable). Dev keeps Payload's
  // coloured output.
  logger:
    process.env.NODE_ENV === 'production'
      ? { options: { level: 'info', formatters: { level: (label: string) => ({ level: label }) } } }
      : undefined,
  jobs: {
    autoRun: [
      { cron: '* * * * *', queue: 'default' },
      // The AI scout's own queue, so a slow run never delays a scheduled publish.
      { cron: '* * * * *', queue: 'scout' },
      // French translations (lib/translate.ts): long Claude calls, on their
      // own queue so they never hold up a scheduled publish.
      { cron: '* * * * *', queue: 'translate', limit: 5 },
      // Esport results and schedules (src/esport/sync.ts).
      { cron: '* * * * *', queue: 'esport' },
      // Esport descriptions (src/esport/descriptions.ts): Claude calls, on
      // their own queue so they never hold up the sync.
      { cron: '* * * * *', queue: 'descriptions' },
      // New articles on the social networks (src/social/post.ts).
      { cron: '* * * * *', queue: 'social' },
      // The cards' hook lines (lib/hook.ts): Haiku, ten a minute.
      { cron: '* * * * *', queue: 'hooks', limit: 10 },
      // Game pages (lib/game-details.ts).
      { cron: '* * * * *', queue: 'games' },
      // Articles as passages and vectors for the search (src/search/semantic-index.ts).
      { cron: '* * * * *', queue: 'search' },
    ],
    // Each scheduled task notes its last good run (src/monitoring/: a task
    // silent for too long is an alert).
    tasks: withLastRun([
      {
        // The hook line of one article, English and French (lib/hook.ts),
        // queued when it's published without one and by the backfill.
        slug: 'hookArticle',
        retries: 1,
        inputSchema: [
          { name: 'articleId', type: 'number', required: true },
          { name: 'redo', type: 'checkbox' },
        ],
        handler: async ({ input, req }) => {
          const { articleId: id, redo } = input as { articleId: number; redo?: boolean }
          const result = await writeHook(req.payload, id, { redo: redo === true })
          return { output: { result } }
        },
      },
      {
        // The French version of one article (lib/translate.ts), queued when
        // it's published or its English changes. One retry; then "failed".
        slug: 'translateArticle',
        retries: 1,
        // `force`: translate even when the French looks up to date (the
        // private MCP's retranslate_article).
        inputSchema: [
          { name: 'articleId', type: 'number', required: true },
          { name: 'force', type: 'checkbox' },
        ],
        handler: async ({ input, req }) => {
          const { articleId: id, force } = input as { articleId: number; force?: boolean | null }
          try {
            const result = await translateArticle(req.payload, id, { force: Boolean(force) })
            if (result !== 'translated') {
              // Nothing to do: don't leave the article marked "pending".
              const doc = await req.payload.findByID({
                collection: 'articles',
                id,
                depth: 0,
                overrideAccess: true,
              })
              const fr = (doc as unknown as { fr?: { status?: string } }).fr
              if (fr?.status === 'pending') {
                await req.payload.update({
                  collection: 'articles',
                  id,
                  data: {
                    fr: { ...fr, status: result === 'up-to-date' ? 'auto' : 'failed' },
                  } as never,
                  overrideAccess: true,
                  context: { translating: true },
                })
              }
            }
            return { output: { result } }
          } catch (error) {
            req.payload.logger.error({
              msg: '[translate] failed',
              article: id,
              error: String(error),
            })
            await req.payload
              .update({
                collection: 'articles',
                id,
                data: { fr: { status: 'failed' } } as never,
                overrideAccess: true,
                context: { translating: true },
              })
              .catch(() => {})
            throw error
          }
        },
      },
      {
        // French names for new tags (queued by the Tags hook) and bios.
        slug: 'translateTaxonomy',
        retries: 1,
        handler: async ({ req }) => {
          const output = await translateTaxonomy(req.payload)
          return { output }
        },
      },
      {
        // Every 5 minutes: collect, triage, digest if due (src/scout/run.ts).
        // Does nothing unless SCOUT_ENABLED=true. The schedule is declared
        // either way so the database schema doesn't depend on an env var.
        slug: 'scoutTick',
        schedule: [
          {
            cron: '0 */5 * * * *',
            queue: 'scout',
            hooks: releaseFirst,
          },
        ],
        retries: 0,
        handler: async ({ req }) => {
          await runScout(req.payload)
          return { output: {} }
        },
      },
      {
        // Every 10 minutes: matches and tournaments from PandaScore. Does
        // nothing without PANDASCORE_TOKEN; declared either way so the schema
        // doesn't depend on an env var.
        slug: 'esportSync',
        schedule: [
          {
            cron: '0 */10 * * * *',
            queue: 'esport',
            hooks: releaseFirst,
          },
        ],
        retries: 0,
        handler: async ({ req }) => {
          const results = await runEsportSync(req.payload)
          return { output: { results } }
        },
      },
      {
        // Each morning (07:20 UTC, 8:20 or 9:20 in Paris): the wishlisted games
        // out today, to the readers who want them (lib/game-alerts.ts).
        slug: 'gameReleaseAlerts',
        schedule: [{ cron: '0 20 7 * * *', queue: 'games', hooks: releaseFirst }],
        retries: 0,
        handler: async ({ req }) => {
          const run = await runReleaseAlerts(req.payload)
          return { output: { run } }
        },
      },
      {
        // Every 10 minutes: the game pages due get their description, time to
        // beat and achievements (lib/game-details.ts). GAME_DETAILS=off stops it.
        slug: 'gameDetails',
        schedule: [{ cron: '0 7-59/10 * * * *', queue: 'games', hooks: releaseFirst }],
        retries: 0,
        handler: async ({ req }) => {
          const run = await runGameDetails(req.payload)
          return { output: { run } }
        },
      },
      {
        // Every minute: published articles cut into passages and embedded
        // (Voyage), passages of unpublished ones dropped
        // (src/search/semantic-index.ts). Nothing without VOYAGE_API_KEY.
        slug: 'semanticIndex',
        schedule: [{ cron: '20 * * * * *', queue: 'search', hooks: releaseFirst }],
        retries: 0,
        handler: async ({ req }) => {
          const run = await runSemanticIndex(req.payload)
          return { output: { run } }
        },
      },
      {
        // Every 5 minutes: up to 500 esport descriptions written or checked
        // (src/esport/descriptions.ts). Nothing without ANTHROPIC_API_KEY, or
        // with ESPORT_DESCRIPTIONS=off; own monthly cap.
        slug: 'esportDescriptions',
        schedule: [
          {
            cron: '30 */5 * * * *',
            queue: 'descriptions',
            hooks: releaseFirst,
          },
        ],
        retries: 0,
        handler: async ({ req }) => {
          const run = await runEsportDescriptions(req.payload)
          return { output: { run } }
        },
      },
      {
        // Every hour: the tier S / A / B competitions, their editions and
        // winners (src/esport/competitions-sync.ts); a game's whole history
        // at its first run. Nothing without PANDASCORE_TOKEN.
        slug: 'esportCompetitions',
        schedule: [
          {
            cron: '0 23 * * * *',
            queue: 'esport',
            hooks: releaseFirst,
          },
        ],
        retries: 0,
        handler: async ({ req, job }) => {
          // Never two at once (2026-11-27: two runs of the history at the same
          // time gave the same teams two slugs, the second one winning).
          const running = await req.payload.count({
            collection: 'payload-jobs',
            where: {
              and: [
                { taskSlug: { equals: 'esportCompetitions' } },
                { processing: { equals: true } },
                { id: { not_equals: job.id } },
                // A run cut by a deploy stays "processing" forever: not after 2 hours.
                { updatedAt: { greater_than: new Date(Date.now() - 2 * 3600_000).toISOString() } },
              ],
            },
            overrideAccess: true,
          })
          if (running.totalDocs) return { output: { skipped: 'another run is on' } }
          const results = await runCompetitionSync(req.payload)
          return { output: { results } }
        },
      },
      {
        // An article on the social networks, 2 to 3 minutes after its first
        // publication (src/social/post.ts). Each network once; failures are
        // kept in social-posts and reported on Discord, never retried alone.
        slug: 'socialPost',
        retries: 0,
        inputSchema: [
          { name: 'articleId', type: 'number', required: true },
          // Comma-separated; all of them when empty.
          { name: 'networks', type: 'text' },
          { name: 'retryFailed', type: 'checkbox' },
        ],
        handler: async ({ input, req }) => {
          const i = input as {
            articleId: number
            networks?: string | null
            retryFailed?: boolean | null
          }
          const results = await runSocialPost(req.payload, {
            articleId: Number(i.articleId),
            ...(i.networks ? { networks: i.networks.split(',') as Network[] } : {}),
            retryFailed: Boolean(i.retryFailed),
          })
          return { output: { results: results.map((r) => `${r.network}:${r.status}`).join(',') } }
        },
      },
      {
        // One draft or revision, queued from Discord (src/scout/interactions.ts).
        slug: 'scoutDraft',
        retries: 0,
        inputSchema: [
          { name: 'storyId', type: 'number', required: true },
          { name: 'feedback', type: 'textarea' },
          // An image URL pasted in Discord (Modifier): becomes the cover.
          { name: 'imageUrl', type: 'text' },
          // Its credit, from the same form ("BLAST / Luc Bouchon").
          { name: 'imageCredit', type: 'text' },
          // "Autre image": the next cover, the text untouched.
          { name: 'nextImage', type: 'checkbox' },
        ],
        handler: async ({ input, req }) => {
          await runDraftJob(
            req.payload,
            input as {
              storyId: number
              feedback?: string
              imageUrl?: string
              imageCredit?: string
              nextImage?: boolean
            },
          )
          return { output: {} }
        },
      },
      {
        // Each night (03:40 UTC): the analytics' finished days into daily
        // totals, raw events past 90 days and totals past 25 months dropped
        // (src/analytics/rollup.ts).
        slug: 'analyticsRollup',
        schedule: [{ cron: '0 40 3 * * *', queue: 'default', hooks: releaseFirst }],
        retries: 0,
        handler: async ({ req }) => {
          const run = await runAnalyticsRollup(req.payload)
          return { output: { run } }
        },
      },
      {
        // Every 5 minutes: the monitoring checks, alerts in the monitoring
        // channel, the Monday health summary, a ping to healthchecks.io
        // (src/monitoring/run.ts).
        slug: 'monitoring',
        schedule: [{ cron: '40 */5 * * * *', queue: 'default', hooks: releaseFirst }],
        retries: 0,
        handler: async ({ req }) => {
          const run = await runMonitoring(req.payload)
          return { output: { run } }
        },
      },
    ]),
  },
  editor: lexicalEditor(),
  secret: process.env.PAYLOAD_SECRET || '',
  typescript: {
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
  db: postgresAdapter({
    pool: {
      connectionString: process.env.DATABASE_URL || '',
    },
    // Schema is managed by versioned migrations (src/migrations), NOT push mode,
    // in every environment. Change a collection → `pnpm migrate:create <name>`,
    // commit the file, and `pnpm migrate` applies it (dev locally, prod via the
    // Railway pre-deploy step). See DEPLOYMENT.md §5.
    push: false,
  }),
  sharp,
  // Transactional email (password resets, account verification) through Resend's
  // REST API. Without an adapter Payload only *logs* emails to the console, which
  // means a forgotten admin password is unrecoverable — hence this.
  // Enabled only when RESEND_API_KEY is set: a fresh clone or local dev falls
  // back to Payload's console adapter, so no cloud account is needed to work on
  // the CMS. Mirrors how R2 storage degrades gracefully below.
  email: process.env.RESEND_API_KEY
    ? resendAdapter({
        apiKey: process.env.RESEND_API_KEY,
        // Must belong to a domain verified in Resend, otherwise sends are rejected.
        defaultFromAddress: process.env.EMAIL_FROM_ADDRESS || 'noreply@mail.akavish.gg',
        defaultFromName: process.env.EMAIL_FROM_NAME || 'Akavish',
      })
    : undefined,
  cors: [process.env.WEB_URL || 'http://localhost:3000'],
  csrf: [process.env.WEB_URL || 'http://localhost:3000'],
  plugins: [
    // Store uploads in Cloudflare R2 (S3-compatible API) instead of the local
    // disk — hosts like Railway have an ephemeral filesystem, so local files
    // vanish on every redeploy. Disabled automatically when R2 isn't configured,
    // so a fresh clone still works with local storage.
    s3Storage({
      enabled: Boolean(process.env.R2_BUCKET),
      // Keep the plugin's fields (e.g. `_objectKey`) in the schema even when
      // R2 is off locally. Without it, the schema depends on R2_BUCKET: a
      // migration generated on a laptop missed `_objectkey` and the media API
      // broke in production (Payload 3.93, Nov 2026). Default in Payload v4.
      alwaysInsertFields: true,
      collections: {
        media: {
          // Serve files straight from the public R2 domain rather than proxying
          // them through Payload (the media collection is public anyway).
          disablePayloadAccessControl: true,
          generateFileURL: ({ filename, prefix }) => {
            const key = prefix ? `${prefix}/${filename}` : filename
            return `${process.env.R2_PUBLIC_URL}/${key}`
          },
        },
      },
      bucket: process.env.R2_BUCKET || '',
      config: {
        credentials: {
          accessKeyId: process.env.R2_ACCESS_KEY_ID || '',
          secretAccessKey: process.env.R2_SECRET_ACCESS_KEY || '',
        },
        // R2 requires 'auto'; standard AWS regions are rejected.
        region: 'auto',
        // S3 API endpoint — used for uploads only, never to serve files.
        endpoint: process.env.R2_ENDPOINT,
        forcePathStyle: true,
      },
    }),
  ],
})
