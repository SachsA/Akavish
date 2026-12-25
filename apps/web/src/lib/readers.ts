// ─── Reader accounts and saved articles (server only) ────────────────────────
// The CMS keeps one `readers` row per Clerk account and their saved articles
// (apps/cms/src/lib/readers.ts). The web talks to it server to server with a
// shared secret, READER_API_SECRET (same value on Vercel and Railway), after
// checking the Clerk session itself: the browser never sees the secret and can
// only act as the signed-in reader.
//
// Never import this from a client component.

import type { Article } from '@akavish/types'
import { mapArticle, mediaUrl, type PayloadArticle, type PayloadMedia } from '@akavish/api-client/payload'
import type { ReaderRole } from './roles'
import { log } from './log'
import { plausibleTtb, TTB_MIN_COUNT } from './payload'
import { blendTtb } from './my-games'
import type {
  FollowPerson,
  Format,
  GameReviews,
  ListStatus,
  ListVisibility,
  MyEntry,
  MyGame,
  MyGames,
  MyRun,
  PlayerStats,
  ReaderCard,
  ReaderProfilePage,
  RunInput,
  SearchHit,
  SimilarReader,
  Ttb,
  YearPage,
} from './my-games'

const CMS_URL = process.env.CMS_URL ?? 'http://localhost:3001'
const TIMEOUT_MS = 8000

export interface Reader {
  id: number | string
  clerkId: string
  displayName: string | null
  email: string | null
  imageUrl: string | null
  role: ReaderRole
  authorSlug: string | null
  username: string
  /** Their public profile: /u/<handle> (none without a public name). */
  handle: string | null
  emailVerified: boolean
  banned: boolean
}

export interface ReaderProfile {
  clerkId: string
  email: string | null
  emailVerified: boolean
  displayName: string | null
  /** The public name (comments); the first name stands in when it's missing. */
  username: string | null
  firstName: string | null
  imageUrl: string | null
  /** When the Clerk account was created (ISO). */
  createdAt: string | null
}

/** What Clerk's `currentUser()` gives, reduced to what the CMS keeps. */
export function profileFromUser(user: {
  id: string
  fullName?: string | null
  username?: string | null
  firstName?: string | null
  imageUrl?: string | null
  createdAt?: number | null
  primaryEmailAddress?: { emailAddress: string; verification?: { status?: string | null } | null } | null
}): ReaderProfile {
  const primary = user.primaryEmailAddress
  return {
    clerkId: user.id,
    email: primary?.emailAddress ?? null,
    emailVerified: primary?.verification?.status === 'verified',
    displayName: user.fullName || user.username || null,
    username: user.username ?? null,
    firstName: user.firstName ?? null,
    imageUrl: user.imageUrl || null,
    createdAt: typeof user.createdAt === 'number' ? new Date(user.createdAt).toISOString() : null,
  }
}

/** No secret configured, or the CMS didn't answer properly. */
export class ReadersUnavailable extends Error {}

/**
 * The CMS refused the request for a reason the reader should hear about
 * (`code`: unverified, banned, slow-down, duplicate, closed…).
 */
export class ReaderApiError extends Error {
  constructor(
    public code: string,
    public status: number
  ) {
    super(code)
  }
}

/** The article or comment doesn't exist (or isn't published). */
export class NotFound extends ReaderApiError {
  constructor() {
    super('not-found', 404)
  }
}

export function readersConfigured(): boolean {
  return Boolean(process.env.READER_API_SECRET)
}

async function call<T>(path: string, init: { method?: string; body?: unknown; query?: URLSearchParams } = {}): Promise<T> {
  const secret = process.env.READER_API_SECRET
  if (!secret) throw new ReadersUnavailable('READER_API_SECRET is not set')
  const url = `${CMS_URL}/api/reader-api/${path}${init.query ? `?${init.query.toString()}` : ''}`
  let res: Response
  try {
    res = await fetch(url, {
      method: init.method ?? 'GET',
      headers: {
        authorization: `Bearer ${secret}`,
        ...(init.body ? { 'content-type': 'application/json' } : {}),
      },
      body: init.body ? JSON.stringify(init.body) : undefined,
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  } catch (error) {
    log.error('reader api unreachable', { path, error })
    throw new ReadersUnavailable('CMS unreachable')
  }
  if (res.status === 404) throw new NotFound()
  if ([400, 403, 409, 429].includes(res.status)) {
    const body = (await res.json().catch(() => ({}))) as { error?: string }
    throw new ReaderApiError(body.error ?? 'refused', res.status)
  }
  if (!res.ok) {
    log.warn('reader api answered an error', { path, status: res.status })
    throw new ReadersUnavailable(`CMS responded ${res.status}`)
  }
  return (await res.json()) as T
}

/**
 * The site's audience events (lib/analytics-client.ts) to the CMS
 * (apps/cms/src/analytics/ingest.ts). `clerkId` only lets the CMS leave out
 * staff accounts; it's never stored. `staff: true`: stop sending.
 */
export async function sendAnalytics(events: unknown[], clerkId: string | null): Promise<{ staff?: boolean }> {
  return call<{ staff?: boolean }>('analytics', { method: 'POST', body: { events, ...(clerkId ? { clerkId } : {}) } })
}

/** Create or refresh the reader from their Clerk profile, and get their role. */
export async function syncReader(profile: ReaderProfile): Promise<Reader> {
  const { reader } = await call<{ reader: Reader }>('sync', { method: 'POST', body: { profile } })
  return reader
}

export interface SavedArticle extends Article {
  savedAt: string
}

export async function fetchSavedArticles(
  clerkId: string,
  { page = 1, limit = 12 }: { page?: number; limit?: number } = {}
): Promise<{ articles: SavedArticle[]; total: number; page: number; totalPages: number }> {
  const query = new URLSearchParams({ clerkId, page: String(page), limit: String(limit) })
  const res = await call<{
    docs: { savedAt: string; article: PayloadArticle }[]
    total: number
    page: number
    totalPages: number
  }>('bookmarks', { query })
  return {
    articles: res.docs
      .filter((d) => d.article && typeof d.article === 'object')
      .map((d) => ({ ...mapArticle(d.article, CMS_URL), savedAt: d.savedAt })),
    total: res.total,
    page: res.page,
    totalPages: res.totalPages,
  }
}

/** Which of these article ids the reader has saved. */
export async function savedArticleIds(clerkId: string, articleIds: string[]): Promise<string[]> {
  const query = new URLSearchParams({ clerkId, articles: articleIds.join(',') })
  const { saved } = await call<{ saved: Array<number | string> }>('saved', { query })
  return saved.map(String)
}

/** Saving needs the full profile: the CMS checks the email is verified. */
export async function saveArticle(profile: ReaderProfile, articleId: string): Promise<void> {
  await call('bookmarks', { method: 'POST', body: { profile, articleId: Number(articleId) } })
}

export async function unsaveArticle(clerkId: string, articleId: string): Promise<void> {
  await call('bookmarks', { method: 'DELETE', body: { clerkId, articleId: Number(articleId) } })
}

// ─── Followed games ─────────────────────────────────────────────────────────

export interface FollowedGame {
  id: string
  slug: string
  name: string
  cover?: string
  followedAt: string
}

/** The reader's followed games, newest follow first. */
export async function fetchFollowedGames(clerkId: string): Promise<FollowedGame[]> {
  const res = await call<{
    docs: { followedAt: string; game: { id: number; slug: string; name: string; cover: PayloadMedia } }[]
  }>('follows', { query: new URLSearchParams({ clerkId }) })
  return res.docs.map((d) => ({
    id: String(d.game.id),
    slug: d.game.slug,
    name: d.game.name,
    cover: mediaUrl(d.game.cover, CMS_URL, 'card'),
    followedAt: d.followedAt,
  }))
}

/** Which of these game ids the reader follows. */
export async function followedGameIds(clerkId: string, gameIds: string[]): Promise<string[]> {
  const query = new URLSearchParams({ clerkId, games: gameIds.join(',') })
  const { following } = await call<{ following: Array<number | string> }>('following', { query })
  return following.map(String)
}

/** Following needs the full profile: the CMS checks the email is verified. */
export async function followGame(profile: ReaderProfile, gameId: string): Promise<void> {
  await call('follows', { method: 'POST', body: { profile, gameId: Number(gameId) } })
}

export async function unfollowGame(clerkId: string, gameId: string): Promise<void> {
  await call('follows', { method: 'DELETE', body: { clerkId, gameId: Number(gameId) } })
}

// ─── Esport follows and notifications (apps/cms/src/lib/esport-follows.ts) ───

export type EsportFollowKind = 'team' | 'event' | 'match'

/** A followed team (PandaScore team id), event (PandaScore season id) or match. */
export interface EsportFollow {
  kind: EsportFollowKind
  pandaId: number
  game: string | null
  label: string
  acronym: string | null
  logo: string | null
  /** Event: a stage page to open. */
  slug: string | null
  /** Match: when it starts. */
  at: string | null
  /** Match, when listed: both teams as synced now (names, logos). */
  teams?: Array<{ name: string | null; logo: string | null }>
}

export async function fetchEsportFollows(clerkId: string): Promise<EsportFollow[]> {
  const { docs } = await call<{ docs: EsportFollow[] }>('esport-follows', { query: new URLSearchParams({ clerkId }) })
  return docs.map((d) => ({ ...d, pandaId: Number(d.pandaId) }))
}

/** Following needs the full profile: the CMS checks the email is verified. */
export async function followEsport(profile: ReaderProfile, follow: EsportFollow): Promise<void> {
  await call('esport-follows', { method: 'POST', body: { profile, follow } })
}

export async function unfollowEsport(clerkId: string, kind: EsportFollowKind, pandaId: number): Promise<void> {
  await call('esport-follows', { method: 'DELETE', body: { clerkId, kind, pandaId } })
}

export interface ReaderNotification {
  id: number
  kind:
    | 'match_start'
    | 'match_end'
    | 'article'
    | 'comment_reply'
    | 'comment_like'
    | 'game_article'
    | 'game_release'
    | 'game_date'
    | 'reader_follow'
    | 'reader_friend'
  data: Record<string, unknown>
  url: string
  readAt: string | null
  createdAt: string
}

export async function fetchNotifications(
  clerkId: string,
  limit: number
): Promise<{ docs: ReaderNotification[]; unread: number }> {
  return call('notifications', { query: new URLSearchParams({ clerkId, limit: String(limit) }) })
}

export async function markNotificationsRead(clerkId: string, read: 'all' | number[]): Promise<{ unread: number }> {
  return call('notifications', { method: 'POST', body: { clerkId, read } })
}

/** The bell's × (some) and "Clear all" (all): deleted for good. */
export async function removeNotifications(clerkId: string, remove: 'all' | number[]): Promise<{ unread: number }> {
  return call('notifications', { method: 'POST', body: { clerkId, remove } })
}

export interface NotifySettings {
  matchStart: boolean
  results: boolean
  news: boolean
  /** Replies and likes on the reader's comments (CMS lib/comment-notify.ts). */
  commentReplies?: boolean
  commentLikes?: boolean
  /** New articles about the reader's followed games (CMS lib/game-notify.ts). */
  games?: boolean
  /** The reader's backlog (CMS lib/game-alerts.ts): a wishlisted game out, a release date announced or moved. */
  wishlistRelease?: boolean
  releaseDates?: boolean
  /** Someone follows the reader, or follows them back (CMS lib/reader-social.ts). */
  followers?: boolean
  /** A copy of the anti-spoil default: pushes follow it. */
  hideScores?: boolean
  /** A copy of "What to hide" (lib/spoilers.ts): the CMS keeps what pushes need. */
  spoilerPrefs?: unknown
}

export async function fetchNotifySettings(clerkId: string): Promise<NotifySettings> {
  return call('notify-settings', { query: new URLSearchParams({ clerkId }) })
}

// ─── Web push (apps/cms/src/lib/web-push.ts) ─────────────────────────────────

export async function pushCount(clerkId: string): Promise<{ count: number }> {
  return call('push', { query: new URLSearchParams({ clerkId }) })
}

export async function pushSubscribe(clerkId: string, subscription: unknown, locale: 'en' | 'fr', userAgent: string) {
  await call('push', { method: 'POST', body: { clerkId, subscription, locale, userAgent: userAgent.slice(0, 200) } })
}

export async function pushUnsubscribe(clerkId: string, endpoint: string) {
  await call('push', { method: 'DELETE', body: { clerkId, endpoint } })
}

/** Only the booleans given change (the CMS merges). */
export async function saveNotifySettings(clerkId: string, settings: Partial<NotifySettings>): Promise<NotifySettings> {
  return call('notify-settings', { method: 'POST', body: { clerkId, settings } })
}

// ─── Comments (apps/cms/src/lib/comments.ts) ────────────────────────────────

export type CommentStatus = 'visible' | 'hidden' | 'deleted'

export interface CommentView {
  id: number
  parentId: number | null
  replyToId: number | null
  replyToName: string | null
  status: CommentStatus
  body: string | null
  author: { name: string; role: ReaderRole } | null
  createdAt: string
  likes: number
  dislikes: number
  myVote: -1 | 0 | 1
  mine: boolean
  reported: boolean
  replies?: CommentView[]
}

export interface CommentList {
  enabled: boolean
  closed: boolean
  total: number
  page: number
  totalPages: number
  comments: CommentView[]
  viewer: { role: ReaderRole; canModerate: boolean; banned: boolean; verified: boolean } | null
}

export async function listComments(articleId: string, page: number, viewerClerkId: string | null) {
  const query = new URLSearchParams({ article: articleId, page: String(page) })
  if (viewerClerkId) query.set('clerkId', viewerClerkId)
  return call<CommentList>('comments', { query })
}

/** One of the reader's own comments (/account/comments; CMS listMyComments). */
export interface MyComment {
  id: number
  body: string
  hidden: boolean
  createdAt: string
  likes: number
  dislikes: number
  replies: number
  replyToName: string | null
  article: { id: number; slug: string; title: string; titleFr: string | null }
}

export interface MyComments {
  docs: MyComment[]
  total: number
  page: number
  hasMore: boolean
}

export async function fetchMyComments(clerkId: string, page = 1, limit = 20): Promise<MyComments> {
  return call<MyComments>('comments/mine', {
    query: new URLSearchParams({ clerkId, page: String(page), limit: String(limit) }),
  })
}

export async function postComment(
  profile: ReaderProfile,
  input: { articleId: string; body: string; replyTo: number | null }
) {
  const { comment } = await call<{ comment: CommentView }>('comments', {
    method: 'POST',
    body: { profile, articleId: Number(input.articleId), body: input.body, replyTo: input.replyTo },
  })
  return comment
}

export async function deleteComment(profile: ReaderProfile, commentId: number) {
  await call('comments', { method: 'DELETE', body: { profile, commentId } })
}

export async function voteComment(profile: ReaderProfile, commentId: number, value: -1 | 0 | 1) {
  return call<{ likes: number; dislikes: number; myVote: -1 | 0 | 1 }>('comments/vote', {
    method: 'POST',
    body: { profile, commentId, value },
  })
}

export async function reportComment(profile: ReaderProfile, commentId: number, reason: string, note: string) {
  return call<{ reported: boolean; hidden: boolean }>('comments/report', {
    method: 'POST',
    body: { profile, commentId, reason, note },
  })
}

export async function moderateComment(profile: ReaderProfile, commentId: number, action: 'hide' | 'restore') {
  await call('comments/moderate', { method: 'POST', body: { profile, commentId, action } })
}

// ─── Game lists (apps/cms/src/lib/game-list.ts, game-create.ts) ───────────────

type CmsCover = Parameters<typeof mediaUrl>[0]
type CmsGame = Omit<MyGame, 'id' | 'cover' | 'timeToBeat'> & {
  id: number
  cover: CmsCover
  timeToBeat: (NonNullable<MyGame['timeToBeat']> & { count?: number | null }) | null
  players?: PlayerStats | null
}

/** IGDB's time to beat when worth showing, blended with the players' (as on the game page). */
export function shownTtb(
  igdb: { main?: number | null; extras?: number | null; complete?: number | null; count?: number | null } | null | undefined,
  players: PlayerStats | null | undefined
): Ttb | null {
  const fromIgdb =
    igdb && (igdb.count ?? 0) >= TTB_MIN_COUNT && plausibleTtb(igdb)
      ? { main: igdb.main ?? null, extras: igdb.extras ?? null, complete: igdb.complete ?? null, count: igdb.count ?? 0 }
      : null
  const blended = blendTtb(fromIgdb, players ?? null)
  return blended && blended.count >= TTB_MIN_COUNT ? blended : null
}

function gamesFrom(raw: Record<string, CmsGame> | undefined, size: 'thumbnail' | 'card' = 'thumbnail') {
  const games: Record<string, MyGame> = {}
  for (const g of Object.values(raw ?? {}))
    games[String(g.id)] = {
      ...g,
      id: String(g.id),
      cover: mediaUrl(g.cover, CMS_URL, size),
      // As on the game's page: enough players, believable times.
      timeToBeat: shownTtb(g.timeToBeat, g.players),
      parent: g.parent?.slug ? g.parent : null,
    }
  return games
}

function myGamesFrom(raw: {
  entries: Array<Omit<MyEntry, 'game'> & { game: number }>
  runs: Array<Omit<MyRun, 'game'> & { game: number }>
  games?: Record<string, CmsGame>
  visibility?: ListVisibility
}): Omit<MyGames, 'visibility'> & { visibility?: ListVisibility } {
  const games = gamesFrom(raw.games)
  return {
    entries: raw.entries.map((e) => ({ ...e, game: String(e.game) })),
    runs: raw.runs.map((r) => ({ ...r, game: String(r.game) })),
    games,
    visibility: raw.visibility,
  }
}

/** The whole page: the reader's entries, playthroughs, their games and visibility. */
export async function fetchMyGames(clerkId: string): Promise<MyGames> {
  const raw = await call<Parameters<typeof myGamesFrom>[0]>('games', {
    query: new URLSearchParams({ clerkId }),
  })
  return myGamesFrom(raw) as MyGames
}

/** One game in the reader's lists (the button on its page). */
export async function fetchMyGame(
  clerkId: string,
  gameId: string,
): Promise<{ entry: MyEntry | null; runs: MyRun[] }> {
  const raw = await call<{
    entry: (Omit<MyEntry, 'game'> & { game: number }) | null
    runs: Parameters<typeof myGamesFrom>[0]['runs']
  }>('games/one', { query: new URLSearchParams({ clerkId, game: gameId }) })
  const { entries, runs } = myGamesFrom({ entries: raw.entry ? [raw.entry] : [], runs: raw.runs })
  return { entry: entries[0] ?? null, runs }
}

/** Into a list (or moved): needs the full profile (verified email). */
export async function setMyGame(
  profile: ReaderProfile,
  gameId: string,
  input: { status: ListStatus; platform?: string | null; format?: Format | null },
) {
  await call('games', { method: 'POST', body: { profile, gameId: Number(gameId), ...input } })
}

/** Out of every list, its playthroughs too. */
export async function removeMyGame(clerkId: string, gameId: string, listOnly = false) {
  await call('games', { method: 'DELETE', body: { clerkId, gameId: Number(gameId), listOnly } })
}

export async function orderMyNext(clerkId: string, gameIds: string[]) {
  await call('games/order', { method: 'POST', body: { clerkId, games: gameIds.map(Number) } })
}

export async function addMyRun(profile: ReaderProfile, gameId: string, run: RunInput) {
  return call<{ id: number }>('games/runs', {
    method: 'POST',
    body: { profile, gameId: Number(gameId), run },
  })
}

export async function updateMyRun(profile: ReaderProfile, runId: number, run: RunInput) {
  return call<{ id: number }>('games/runs', { method: 'PATCH', body: { profile, runId, run } })
}

export async function deleteMyRun(clerkId: string, runId: number) {
  await call('games/runs', { method: 'DELETE', body: { clerkId, runId } })
}

/** Our library first, then IGDB's games we don't have (no IGDB image: the reader's browser never calls IGDB). */
export async function searchAnyGame(q: string): Promise<{ ours: SearchHit[]; igdb: SearchHit[] }> {
  const res = await call<{ ours: SearchHit[]; igdb: SearchHit[] }>('games/search', {
    query: new URLSearchParams({ q }),
  })
  return {
    ours: res.ours.map((h) => ({
      ...h,
      image: h.image ? (mediaUrl(h.image, CMS_URL) ?? null) : null,
    })),
    igdb: res.igdb.map((h) => ({ ...h, image: null })),
  }
}

/** The game's page, made from IGDB if we don't have it yet. */
export async function createGamePage(profile: ReaderProfile, igdbId: number) {
  return call<{ ok: true; gameId: number; slug: string; created: boolean }>('games/create', {
    method: 'POST',
    body: { profile, igdbId },
  })
}

export async function saveListVisibility(clerkId: string, visibility: Partial<ListVisibility>) {
  return call<{ visibility: ListVisibility }>('games/visibility', {
    method: 'POST',
    body: { clerkId, visibility },
  })
}

// ─── Players' reviews on game pages (CMS lib/game-reviews.ts, V2) ───────────

export async function fetchGameReviews(gameId: string, page: number, viewerClerkId: string | null) {
  const query = new URLSearchParams({ game: gameId, page: String(page) })
  if (viewerClerkId) query.set('clerkId', viewerClerkId)
  return call<GameReviews>('games/reviews', { query })
}

export async function reportGameReview(profile: ReaderProfile, runId: number, reason: string, note: string) {
  return call<{ reported: boolean; hidden: boolean }>('games/reviews/report', {
    method: 'POST',
    body: { profile, runId, reason, note },
  })
}

export async function moderateGameReview(profile: ReaderProfile, runId: number, action: 'hide' | 'restore') {
  await call('games/reviews/moderate', { method: 'POST', body: { profile, runId, action } })
}

// ─── Readers' profiles and follows (CMS lib/reader-social.ts, V3) ───────────

type Raw<T> = T extends Array<infer U> ? Array<Raw<U>> : T extends object ? { [K in keyof T]: Raw<T[K]> } : T
const str = (v: unknown) => String(v)

/** A reader's profile as this viewer sees it (null: no such reader). */
export async function fetchReaderProfile(handle: string, viewerClerkId: string | null): Promise<ReaderProfilePage | null> {
  const query = new URLSearchParams({ handle })
  if (viewerClerkId) query.set('clerkId', viewerClerkId)
  try {
    const raw = await call<Raw<ReaderProfilePage> & { games: Record<string, CmsGame> }>('profile', { query })
    return {
      ...raw,
      current: raw.current?.map((e) => ({ ...e, game: str(e.game) })) ?? null,
      upcoming: raw.upcoming?.map((e) => ({ ...e, game: str(e.game) })) ?? null,
      history: raw.history?.map((r) => ({ ...r, game: str(r.game) })) ?? null,
      games: gamesFrom(raw.games),
    } as ReaderProfilePage
  } catch (error) {
    if (error instanceof NotFound) return null
    throw error
  }
}

/** "Mon année" (null: nothing that year, or not shown to this viewer). */
export async function fetchReaderYear(handle: string, year: number, viewerClerkId: string | null): Promise<YearPage | null> {
  const query = new URLSearchParams({ handle, year: String(year) })
  if (viewerClerkId) query.set('clerkId', viewerClerkId)
  try {
    const raw = await call<YearPage & { games: Record<string, CmsGame> }>('profile/year', { query })
    const s = raw.stats
    return {
      ...raw,
      stats: {
        ...s,
        top: s.top.map((x) => ({ ...x, game: str(x.game) })),
        longest: s.longest ? { ...s.longest, game: str(s.longest.game) } : null,
        finishedGames: s.finishedGames.map((x) => ({ ...x, game: str(x.game) })),
      },
      games: gamesFrom(raw.games, 'card'),
    }
  } catch (error) {
    if (error instanceof NotFound) return null
    throw error
  }
}

export async function followReader(profile: ReaderProfile, handle: string) {
  return call<{ following: true; friends: boolean }>('reader-follows', { method: 'POST', body: { profile, handle } })
}

export async function unfollowReader(clerkId: string, handle: string) {
  await call('reader-follows', { method: 'DELETE', body: { clerkId, handle } })
}

/** The reader's own followers and follows, friends first. */
export async function fetchMyFollows(clerkId: string) {
  return call<{ followers: FollowPerson[]; following: FollowPerson[] }>('reader-follows', {
    query: new URLSearchParams({ clerkId }),
  })
}

export async function searchReaders(q: string) {
  return (await call<{ readers: ReaderCard[] }>('readers/search', { query: new URLSearchParams({ q }) })).readers
}

export async function fetchSimilarReaders(clerkId: string) {
  return (await call<{ readers: SimilarReader[] }>('readers/similar', { query: new URLSearchParams({ clerkId }) }))
    .readers
}

/** "Mon année" as a picture, drawn by the CMS (src/social/year-card.tsx): 1200×630 to share, 1080×1350 to post. */
export function yearImageUrl(handle: string, year: number, locale: 'en' | 'fr', post = false, v = ''): string {
  const file = `${year}${post ? '-post' : ''}${locale === 'fr' ? '-fr' : ''}.jpg`
  return `${CMS_URL}/api/social/year/${encodeURIComponent(handle)}/${file}${v ? `?v=${encodeURIComponent(v)}` : ''}`
}
