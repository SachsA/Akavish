// ─── Readers and readers: profiles, follows, friends (game lists V3, 2026-12-17)
// Alex's design: anyone can follow anyone (no approval); following each other
// makes friends. Each reader has a public profile (akavish.gg/u/<handle>,
// open to everyone, kept out of search engines) showing their backlog block by
// block as they chose (Readers → listVisibility: everyone, friends, only
// me): what they play and play next (`current`), what they'll play and want
// (`upcoming`), what they finished or dropped (`history`), their ratings and
// reviews (`reviews`). "Mon année": a year of their history in numbers and
// covers, a page and a share image (web). A reader is found by their public
// name, and the backlog suggests readers with the same games (only through
// what those readers show to everyone).
//
// A follow tells the followed reader ("X follows you"), a follow back tells
// the first one they're friends now; in the bell and by push, with its switch
// (notify.followers). Everything goes with either account.

import type { Payload, PayloadHandler, PayloadRequest, Where } from 'payload'
import { slugify } from '../fields/slug'
import {
  checkSecret,
  ensureReader,
  findReader,
  isClerkId,
  json,
  readBody,
  writerFrom,
  type ReaderDoc,
} from './readers'
import {
  DEFAULT_VISIBILITY,
  listGames,
  visibilityOf,
  type EntryView,
  type GameSummary,
  type RunView,
  type Visibility,
  type VisibilityBlock,
} from './game-list'
import { sendPush } from './web-push'
import type { ReaderRole } from '../collections/Readers'

type Id = number | string

export const MAX_FOLLOWING = 2000
export const SEARCH_LIMIT = 20
export const SIMILAR_LIMIT = 6

const idOf = (v: unknown): number | null => {
  const raw = v && typeof v === 'object' ? (v as { id?: unknown }).id : v
  const n = Number(raw)
  return Number.isFinite(n) && n > 0 ? n : null
}

// ─── Handles ─────────────────────────────────────────────────────────────────

/** The address part of a public name: "Alex_99" → "alex-99". Pure, tested. */
export function handleOf(name: string): string {
  return slugify(name).slice(0, 30).replace(/-+$/, '') || 'reader'
}

/** A free handle from the public name (`-2`, `-3`… on a clash). */
export async function uniqueHandle(
  payload: Payload,
  name: string,
  selfId: Id | undefined,
  req?: PayloadRequest,
) {
  const base = handleOf(name)
  for (let i = 1; i < 1000; i++) {
    const candidate = i === 1 ? base : `${base}-${i}`
    const { totalDocs } = await payload.count({
      collection: 'readers',
      where: {
        and: [
          { handle: { equals: candidate } },
          ...(selfId ? [{ id: { not_equals: selfId } }] : []),
        ],
      },
      overrideAccess: true,
      req,
    })
    if (!totalDocs) return candidate
  }
  return `${base}-${Date.now().toString(36)}`
}

// ─── Who sees what ───────────────────────────────────────────────────────────

export type Level = 'owner' | 'friend' | 'anyone'

/** Whether a block set to `v` shows to a viewer of this level. Pure, tested. */
export function canSee(v: Visibility, level: Level): boolean {
  if (level === 'owner') return true
  if (v === 'public') return true
  return v === 'friends' && level === 'friend'
}

type ReaderRow = ReaderDoc & {
  handle?: string | null
  listVisibility?: Partial<Record<VisibilityBlock, unknown>> | null
  notify?: { followers?: boolean | null } | null
}

async function readerByHandle(payload: Payload, handle: unknown): Promise<ReaderRow | null> {
  if (typeof handle !== 'string' || !/^[a-z0-9-]{1,40}$/.test(handle)) return null
  const { docs } = await payload.find({
    collection: 'readers',
    where: { handle: { equals: handle } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const r = docs[0] as unknown as ReaderRow | undefined
  return r && !r.banned ? r : null
}

async function follows(payload: Payload, follower: Id, followed: Id): Promise<boolean> {
  const { totalDocs } = await payload.count({
    collection: 'reader-follows',
    where: { and: [{ follower: { equals: follower } }, { followed: { equals: followed } }] },
    overrideAccess: true,
  })
  return totalDocs > 0
}

export async function relationOf(payload: Payload, viewerId: Id | null, readerId: Id) {
  if (!viewerId || String(viewerId) === String(readerId))
    return { following: false, followedBy: false }
  const [following, followedBy] = await Promise.all([
    follows(payload, viewerId, readerId),
    follows(payload, readerId, viewerId),
  ])
  return { following, followedBy }
}

/** Which of these readers are friends with the viewer (they follow each other). */
export async function friendsAmong(
  payload: Payload,
  viewerId: Id,
  ids: number[],
): Promise<Set<number>> {
  if (!ids.length) return new Set()
  const { docs } = await payload.find({
    collection: 'reader-follows',
    where: {
      or: [
        { and: [{ follower: { equals: viewerId } }, { followed: { in: ids } }] },
        { and: [{ followed: { equals: viewerId } }, { follower: { in: ids } }] },
      ],
    },
    pagination: false,
    depth: 0,
    overrideAccess: true,
  })
  const out = new Set<number>()
  const seen = new Set<string>()
  for (const d of docs as unknown as Array<{ follower: unknown; followed: unknown }>) {
    const other =
      String(idOf(d.follower)) === String(viewerId) ? idOf(d.followed) : idOf(d.follower)
    if (other === null) continue
    if (seen.has(String(other))) out.add(other)
    seen.add(String(other))
  }
  return out
}

const levelOf = (
  viewerId: Id | null,
  readerId: Id,
  rel: { following: boolean; followedBy: boolean },
): Level =>
  viewerId && String(viewerId) === String(readerId)
    ? 'owner'
    : rel.following && rel.followedBy
      ? 'friend'
      : 'anyone'

async function counts(payload: Payload, readerId: Id) {
  const [followers, following] = await Promise.all([
    payload.count({
      collection: 'reader-follows',
      where: { followed: { equals: readerId } },
      overrideAccess: true,
    }),
    payload.count({
      collection: 'reader-follows',
      where: { follower: { equals: readerId } },
      overrideAccess: true,
    }),
  ])
  return { followers: followers.totalDocs, following: following.totalDocs }
}

// ─── Profile ─────────────────────────────────────────────────────────────────

export interface ProfileRun extends Omit<RunView, 'rating' | 'review' | 'spoilers'> {
  /** Only with the reviews block visible. */
  rating: number | null
  review: string | null
  spoilers: boolean
}

/** What a viewer sees of a reader's backlog, block by block. Pure, tested. */
export function visibleBacklog(
  data: { entries: EntryView[]; runs: RunView[]; games: Record<number, GameSummary> },
  visibility: Record<VisibilityBlock, Visibility>,
  level: Level,
) {
  const sees = (b: VisibilityBlock) => canSee(visibility[b], level)
  const current = sees('current')
    ? data.entries.filter((e) => e.status === 'playing' || e.status === 'next')
    : null
  const upcoming = sees('upcoming')
    ? data.entries.filter((e) => e.status === 'backlog' || e.status === 'wishlist')
    : null
  const reviews = sees('reviews')
  const history: ProfileRun[] | null = sees('history')
    ? data.runs.map((r) => ({
        ...r,
        rating: reviews ? r.rating : null,
        review: reviews ? r.review : null,
        spoilers: reviews ? r.spoilers : false,
      }))
    : null
  const ids = new Set<number>([
    ...(current ?? []).map((e) => e.game),
    ...(upcoming ?? []).map((e) => e.game),
    ...(history ?? []).map((r) => r.game),
  ])
  const games: Record<number, GameSummary> = {}
  for (const id of ids) if (data.games[id]) games[id] = data.games[id]
  // What's kept from this viewer, and from whom (the page says "Only for friends").
  const locked: Partial<Record<VisibilityBlock, Visibility>> = {}
  for (const b of ['current', 'upcoming', 'history', 'reviews'] as const)
    if (!sees(b)) locked[b] = visibility[b]
  return {
    current,
    upcoming,
    history,
    reviews,
    locked,
    games,
    years: history ? [...new Set(history.map((r) => r.year))].sort((a, b) => b - a) : [],
  }
}

/** A reader's public profile as this viewer may see it; null when there's none. */
export async function profileView(payload: Payload, handle: unknown, viewer: ReaderDoc | null) {
  const reader = await readerByHandle(payload, handle)
  if (!reader) return null
  const rel = await relationOf(payload, viewer?.id ?? null, reader.id)
  const level = levelOf(viewer?.id ?? null, reader.id, rel)
  const visibility = visibilityOf(reader)
  const [data, n] = await Promise.all([listGames(payload, reader.id), counts(payload, reader.id)])
  return {
    reader: {
      handle: reader.handle!,
      name: reader.username ?? 'reader',
      role: (reader.role ?? 'reader') as ReaderRole,
      since: (reader as { createdAt?: string }).createdAt ?? null,
    },
    me: level === 'owner',
    following: rel.following,
    followedBy: rel.followedBy,
    friends: level === 'friend',
    counts: n,
    visibility: level === 'owner' ? visibility : null,
    ...visibleBacklog(data, visibility, level),
  }
}

// ─── Mon année ───────────────────────────────────────────────────────────────

export interface YearStats {
  year: number
  finished: number
  dropped: number
  hours: number
  /** With ratings visible only. */
  avgRating: number | null
  top: Array<{ game: number; rating: number }>
  reviews: number | null
  platform: { slug: string; hours: number } | null
  longest: { game: number; hours: number } | null
  /** Finished that year, first to last (their covers): game and rating if visible. */
  finishedGames: Array<{ game: number; rating: number | null; withDlc: boolean }>
  /** Finished per month (runs with their day only), January first. */
  months: number[]
  bestMonth: number | null
}

/** A year of a reader's history in numbers. Pure, tested. */
export function yearStats(runs: ProfileRun[], year: number): YearStats {
  const inYear = runs.filter((r) => r.year === year)
  const finished = inYear.filter((r) => r.outcome === 'finished')
  const rated = inYear.filter((r) => r.rating != null)
  const round1 = (n: number) => Math.round(n * 10) / 10
  const hours = round1(
    inYear.reduce((s, r) => s + (r.withDlc && r.dlcHours ? r.dlcHours : r.hours), 0),
  )
  const byPlatform = new Map<string, number>()
  for (const r of inYear)
    if (r.platform) byPlatform.set(r.platform, (byPlatform.get(r.platform) ?? 0) + r.hours)
  const platform = [...byPlatform.entries()].sort((a, b) => b[1] - a[1])[0]
  const longest = [...inYear].sort((a, b) => b.hours - a.hours)[0]
  const months = Array.from({ length: 12 }, () => 0)
  for (const r of finished) if (r.date) months[new Date(r.date).getUTCMonth()]++
  const best = Math.max(...months)
  const sortKey = (r: ProfileRun) => `${r.date ?? `${r.year}-12-31`}|${r.createdAt}`
  return {
    year,
    finished: finished.length,
    dropped: inYear.length - finished.length,
    hours,
    avgRating: rated.length
      ? round1(rated.reduce((s, r) => s + (r.rating ?? 0), 0) / rated.length)
      : null,
    top: finished
      .filter((r) => r.rating != null)
      .sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || sortKey(a).localeCompare(sortKey(b)))
      .slice(0, 3)
      .map((r) => ({ game: r.game, rating: r.rating! })),
    reviews:
      rated.length || inYear.some((r) => r.rating != null)
        ? inYear.filter((r) => r.review).length
        : null,
    platform: platform ? { slug: platform[0], hours: round1(platform[1]) } : null,
    longest: longest ? { game: longest.game, hours: longest.hours } : null,
    finishedGames: [...finished]
      .sort((a, b) => sortKey(a).localeCompare(sortKey(b)))
      .map((r) => ({ game: r.game, rating: r.rating, withDlc: r.withDlc })),
    months,
    bestMonth: best > 0 ? months.indexOf(best) : null,
  }
}

/** "Mon année": null when the reader's history isn't visible to this viewer, or the year is empty. */
export async function yearView(
  payload: Payload,
  handle: unknown,
  year: number,
  viewer: ReaderDoc | null,
) {
  const profile = await profileView(payload, handle, viewer)
  if (!profile || !profile.history || !profile.years.includes(year)) return null
  const stats = yearStats(profile.history, year)
  const ids = new Set<number>([
    ...stats.finishedGames.map((g) => g.game),
    ...stats.top.map((g) => g.game),
    ...(stats.longest ? [stats.longest.game] : []),
  ])
  const games: Record<number, GameSummary> = {}
  for (const id of ids) if (profile.games[id]) games[id] = profile.games[id]
  return {
    reader: profile.reader,
    me: profile.me,
    years: profile.years,
    ratings: profile.reviews,
    stats,
    games,
  }
}

// ─── Follows ─────────────────────────────────────────────────────────────────

export type FollowOutcome =
  { ok: true; following: true; friends: boolean } | { ok: false; error: string }

async function notifyFollow(payload: Payload, to: ReaderRow, from: ReaderRow, friends: boolean) {
  if (to.banned || to.notify?.followers === false) return
  const kind = friends ? 'reader_friend' : 'reader_follow'
  const key = `${friends ? 'friend' : 'follow'}:${from.id}`
  const data = {
    readerId: Number(from.id),
    name: from.username ?? 'reader',
    handle: from.handle ?? '',
  }
  const where: Where = { and: [{ reader: { equals: to.id } }, { dedupeKey: { equals: key } }] }
  await payload.delete({ collection: 'reader-notifications', where, overrideAccess: true })
  await payload.create({
    collection: 'reader-notifications',
    data: { reader: to.id, kind, data, url: `/u/${from.handle}`, dedupeKey: key } as never,
    overrideAccess: true,
    depth: 0,
  })
  await sendPush(payload, to.id, { kind, data, url: `/u/${from.handle}`, tag: key }, false).catch(
    (err) => payload.logger.warn({ msg: '[push] follow failed', error: String(err) }),
  )
}

export async function followReader(
  payload: Payload,
  follower: ReaderDoc,
  handle: unknown,
): Promise<FollowOutcome> {
  const target = await readerByHandle(payload, handle)
  if (!target) return { ok: false, error: 'not-found' }
  if (String(target.id) === String(follower.id)) return { ok: false, error: 'own' }
  if (await follows(payload, follower.id, target.id)) {
    return { ok: true, following: true, friends: await follows(payload, target.id, follower.id) }
  }
  const { totalDocs } = await payload.count({
    collection: 'reader-follows',
    where: { follower: { equals: follower.id } },
    overrideAccess: true,
  })
  if (totalDocs >= MAX_FOLLOWING) return { ok: false, error: 'too-many-follows' }
  try {
    await payload.create({
      collection: 'reader-follows',
      data: { follower: follower.id, followed: target.id } as never,
      overrideAccess: true,
    })
  } catch {
    // Double click: the unique index kept the first one.
    return { ok: true, following: true, friends: await follows(payload, target.id, follower.id) }
  }
  const friends = await follows(payload, target.id, follower.id)
  const me = (await payload
    .findByID({ collection: 'readers', id: follower.id, depth: 0, overrideAccess: true })
    .catch(() => null)) as ReaderRow | null
  // "X follows you", or, following back, "X follows you too: you're friends".
  if (me) await notifyFollow(payload, target, me, friends).catch(() => {})
  return { ok: true, following: true, friends }
}

export async function unfollowReader(
  payload: Payload,
  followerId: Id,
  handle: unknown,
): Promise<boolean> {
  const target = await readerByHandle(payload, handle)
  if (!target) return false
  await payload.delete({
    collection: 'reader-follows',
    where: { and: [{ follower: { equals: followerId } }, { followed: { equals: target.id } }] },
    overrideAccess: true,
  })
  return true
}

type Person = { handle: string; name: string; role: ReaderRole }

const personOf = (r: ReaderRow): Person => ({
  handle: r.handle ?? '',
  name: r.username ?? 'reader',
  role: (r.role ?? 'reader') as ReaderRole,
})

async function people(payload: Payload, ids: number[]): Promise<Map<number, ReaderRow>> {
  if (!ids.length) return new Map()
  const { docs } = await payload.find({
    collection: 'readers',
    where: { id: { in: ids } },
    pagination: false,
    depth: 0,
    overrideAccess: true,
  })
  return new Map(
    (docs as unknown as ReaderRow[])
      .filter((r) => !r.banned && r.handle)
      .map((r) => [Number(r.id), r]),
  )
}

/** The reader's own followers and follows (only they see the lists), friends first. */
export async function followLists(payload: Payload, readerId: Id) {
  const [a, b] = await Promise.all([
    payload.find({
      collection: 'reader-follows',
      where: { followed: { equals: readerId } },
      pagination: false,
      depth: 0,
      overrideAccess: true,
    }),
    payload.find({
      collection: 'reader-follows',
      where: { follower: { equals: readerId } },
      pagination: false,
      depth: 0,
      overrideAccess: true,
    }),
  ])
  const followerIds = (a.docs as unknown as Array<{ follower: unknown }>)
    .map((d) => idOf(d.follower)!)
    .filter(Boolean)
  const followingIds = (b.docs as unknown as Array<{ followed: unknown }>)
    .map((d) => idOf(d.followed)!)
    .filter(Boolean)
  const mutual = new Set(followerIds.filter((id) => followingIds.includes(id)))
  const map = await people(payload, [...new Set([...followerIds, ...followingIds])])
  const list = (ids: number[]) =>
    ids
      .filter((id) => map.has(id))
      .map((id) => ({ ...personOf(map.get(id)!), friend: mutual.has(id) }))
      .sort((x, y) => Number(y.friend) - Number(x.friend) || x.name.localeCompare(y.name))
  return { followers: list(followerIds), following: list(followingIds) }
}

// ─── Finding readers ─────────────────────────────────────────────────────────

/** Readers by their public name (never the email or the real name). */
export async function searchReaders(payload: Payload, q: unknown): Promise<Person[]> {
  const text =
    typeof q === 'string'
      ? q
          .replace(/[%_\\]/g, ' ')
          .trim()
          .slice(0, 40)
      : ''
  if (text.length < 2) return []
  const { docs } = await payload.find({
    collection: 'readers',
    where: {
      and: [
        { username: { like: text } },
        { handle: { exists: true } },
        { banned: { not_equals: true } },
      ],
    },
    limit: SEARCH_LIMIT,
    sort: 'username',
    depth: 0,
    overrideAccess: true,
  })
  return (docs as unknown as ReaderRow[]).map(personOf)
}

const BLOCK_OF: Record<string, VisibilityBlock> = {
  playing: 'current',
  next: 'current',
  backlog: 'upcoming',
  wishlist: 'upcoming',
  finished: 'history',
  abandoned: 'history',
}

/**
 * Readers with the most games in common, counted only through what they show
 * to everyone (a private wishlist never makes a match). Pure, tested.
 */
export function sharedGames(
  mine: number[],
  theirs: Array<{ reader: number; game: number; status: string }>,
  visibility: Map<number, Record<VisibilityBlock, Visibility>>,
): Array<{ reader: number; games: number[] }> {
  const set = new Set(mine)
  const by = new Map<number, Set<number>>()
  for (const e of theirs) {
    if (!set.has(e.game)) continue
    const v = visibility.get(e.reader) ?? DEFAULT_VISIBILITY
    if (v[BLOCK_OF[e.status]] !== 'public') continue
    by.set(e.reader, (by.get(e.reader) ?? new Set()).add(e.game))
  }
  return [...by.entries()]
    .map(([reader, games]) => ({ reader, games: [...games] }))
    .sort((a, b) => b.games.length - a.games.length || a.reader - b.reader)
}

export async function similarReaders(payload: Payload, readerId: Id) {
  const { docs: mine } = await payload.find({
    collection: 'game-entries',
    where: { reader: { equals: readerId } },
    pagination: false,
    depth: 0,
    overrideAccess: true,
  })
  const myGames = (mine as unknown as Array<{ game: unknown }>)
    .map((d) => idOf(d.game)!)
    .filter(Boolean)
  if (!myGames.length) return []
  const { docs } = await payload.find({
    collection: 'game-entries',
    where: { and: [{ game: { in: myGames } }, { reader: { not_equals: readerId } }] },
    pagination: false,
    limit: 20000,
    depth: 0,
    overrideAccess: true,
  })
  const rows = (docs as unknown as Array<{ reader: unknown; game: unknown; status: string }>).map(
    (d) => ({
      reader: idOf(d.reader)!,
      game: idOf(d.game)!,
      status: d.status,
    }),
  )
  const map = await people(payload, [...new Set(rows.map((r) => r.reader))])
  const visibility = new Map([...map.entries()].map(([id, r]) => [id, visibilityOf(r)]))
  const ranked = sharedGames(
    myGames,
    rows.filter((r) => map.has(r.reader)),
    visibility,
  ).slice(0, SIMILAR_LIMIT)
  const gameNames = new Map<number, string>()
  const sample = [...new Set(ranked.flatMap((r) => r.games.slice(0, 3)))]
  if (sample.length) {
    const { docs: g } = await payload.find({
      collection: 'games',
      where: { id: { in: sample } },
      pagination: false,
      depth: 0,
      overrideAccess: true,
      select: { name: true } as never,
    })
    for (const x of g as unknown as Array<{ id: number; name: string }>)
      gameNames.set(Number(x.id), x.name)
  }
  const following = new Set(
    (
      await payload.find({
        collection: 'reader-follows',
        where: { follower: { equals: readerId } },
        pagination: false,
        depth: 0,
        overrideAccess: true,
      })
    ).docs.map((d) => idOf((d as unknown as { followed: unknown }).followed)),
  )
  return ranked.map((r) => ({
    ...personOf(map.get(r.reader)!),
    shared: r.games.length,
    sample: r.games
      .slice(0, 3)
      .map((g) => gameNames.get(g))
      .filter((x): x is string => !!x),
    following: following.has(r.reader),
  }))
}

// ─── Account deleted ─────────────────────────────────────────────────────────

/** Their follows both ways, and the bells that name them. */
export async function removeReaderSocialData(payload: Payload, readerId: Id, req?: PayloadRequest) {
  await payload.delete({
    collection: 'reader-follows',
    where: { or: [{ follower: { equals: readerId } }, { followed: { equals: readerId } }] },
    overrideAccess: true,
    req,
  })
  await payload.delete({
    collection: 'reader-notifications',
    where: { dedupeKey: { in: [`follow:${readerId}`, `friend:${readerId}`] } },
    overrideAccess: true,
    req,
  })
}

// ─── HTTP ────────────────────────────────────────────────────────────────────
//
//   GET    /api/reader-api/profile?handle&clerkId?            → the profile as this viewer sees it
//   GET    /api/reader-api/profile/year?handle&year&clerkId?  → "Mon année"
//   GET    /api/reader-api/reader-follows?clerkId             → { followers, following } (their own)
//   POST   /api/reader-api/reader-follows { profile, handle } → { following, friends }
//   DELETE /api/reader-api/reader-follows { clerkId, handle } → { following: false }
//   GET    /api/reader-api/readers/search?q                   → people
//   GET    /api/reader-api/readers/similar?clerkId            → people with games in common

const viewerOf = (clerkId: string | null): string | null => (isClerkId(clerkId) ? clerkId : null)

export const profileHandler: PayloadHandler = async (req) => {
  const denied = checkSecret(req.headers)
  if (denied) return denied
  const clerkId = viewerOf(req.searchParams.get('clerkId'))
  const viewer = clerkId ? await findReader(req.payload, clerkId) : null
  const view = await profileView(req.payload, req.searchParams.get('handle'), viewer)
  return view ? json(view) : json({ error: 'not-found' }, 404)
}

export const profileYearHandler: PayloadHandler = async (req) => {
  const denied = checkSecret(req.headers)
  if (denied) return denied
  const year = Number(req.searchParams.get('year'))
  if (!Number.isInteger(year) || year < 1970 || year > 3000)
    return json({ error: 'not-found' }, 404)
  const clerkId = viewerOf(req.searchParams.get('clerkId'))
  const viewer = clerkId ? await findReader(req.payload, clerkId) : null
  const view = await yearView(req.payload, req.searchParams.get('handle'), year, viewer)
  return view ? json(view) : json({ error: 'not-found' }, 404)
}

export const socialFollowsHandler: PayloadHandler = async (req) => {
  const denied = checkSecret(req.headers)
  if (denied) return denied
  if (req.method === 'GET') {
    const clerkId = req.searchParams.get('clerkId')
    if (!isClerkId(clerkId)) return json({ error: 'invalid clerkId' }, 400)
    const reader = await findReader(req.payload, clerkId)
    return json(
      reader ? await followLists(req.payload, reader.id) : { followers: [], following: [] },
    )
  }
  const body = await readBody(req)
  if (req.method === 'DELETE') {
    if (!isClerkId(body.clerkId)) return json({ error: 'invalid clerkId' }, 400)
    const reader = await ensureReader(req.payload, body.clerkId)
    return (await unfollowReader(req.payload, reader.id, body.handle))
      ? json({ following: false })
      : json({ error: 'not-found' }, 404)
  }
  const writer = await writerFrom(req.payload, body.profile)
  if ('error' in writer) return writer.error
  const outcome = await followReader(req.payload, writer.reader, body.handle)
  if (!outcome.ok)
    return json(
      { error: outcome.error },
      outcome.error === 'not-found' ? 404 : outcome.error === 'own' ? 403 : 409,
    )
  return json({ following: true, friends: outcome.friends })
}

export const readerSearchHandler: PayloadHandler = async (req) => {
  const denied = checkSecret(req.headers)
  if (denied) return denied
  return json({ readers: await searchReaders(req.payload, req.searchParams.get('q')) })
}

export const similarReadersHandler: PayloadHandler = async (req) => {
  const denied = checkSecret(req.headers)
  if (denied) return denied
  const clerkId = req.searchParams.get('clerkId')
  if (!isClerkId(clerkId)) return json({ error: 'invalid clerkId' }, 400)
  const reader = await findReader(req.payload, clerkId)
  return json({ readers: reader ? await similarReaders(req.payload, reader.id) : [] })
}
