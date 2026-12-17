// ─── What players say about a game (game lists V2, 2026-12-16) ───────────────
// Readers' playthroughs (lib/game-list.ts) feed the game pages:
//
// - the players' rating: each reader's latest rating of the game, once, all of
//   them counted whatever their visibility (no name in an average);
// - the players' hours by kind of run (main, + extras, 100 %), finished runs
//   only, believable ones only (`RUN_HOUR_CAPS`), blended on the page with
//   IGDB's time to beat;
// - the written reviews, newest first, of readers whose "Ratings and reviews"
//   is Everyone (Readers → listVisibility.reviews), or Friends for a viewer
//   they're friends with (V3, 2026-12-17), never a banned reader's.
//
// Both numbers live in `game-stats` (collections/GameLists.ts), rewritten by
// the `game-runs` hooks. Reviews are moderated like comments (Alex): Report
// (spam, harassment, illegal, other + note) once per reader, to the private
// Discord channel and /admin → Community → Review reports; hidden after
// `autoHideReports` reports (Community settings) until a moderator restores
// it; Owner, Admin and Moderator readers hide and restore from the page.

import type { Payload, PayloadHandler, PayloadRequest, Where } from 'payload'
import { REPORT_REASONS, type ReportReason } from '../collections/Comments'
import { friendsAmong } from './reader-social'
import { canModerate, cleanBody, CommentError, communitySettings, sendModeration } from './comments'
import {
  checkSecret,
  findReader,
  isClerkId,
  json,
  readBody,
  writerFrom,
  type ReaderDoc,
} from './readers'
import { platformSlugs } from './game-list'
import type { ReaderRole } from '../collections/Readers'

type Id = number | string

/** Hours of one finished run that count in a game's time to beat, at most (a forgotten idle timer, a typo). */
export const RUN_HOUR_CAPS = { main: 200, extras: 300, complete: 600, withDlc: 800 } as const
export const REVIEWS_PER_PAGE = 10

const idOf = (v: unknown): number | null => {
  const raw = v && typeof v === 'object' ? (v as { id?: unknown }).id : v
  const n = Number(raw)
  return Number.isFinite(n) && n > 0 ? n : null
}
const round1 = (n: number) => Math.round(n * 10) / 10

export interface RunForStats {
  reader: unknown
  outcome: 'finished' | 'abandoned'
  kind?: 'main' | 'extras' | 'complete' | null
  hours: number
  withDlc?: boolean | null
  dlcHours?: number | null
  rating: number
  year: number
  date?: string | null
  createdAt?: string
}

export interface GameStatsData {
  ratingAvg: number | null
  ratingCount: number
  main: number | null
  mainRuns: number
  extras: number | null
  extrasRuns: number
  complete: number | null
  completeRuns: number
  /** Finished runs with the DLC: their hours with them. */
  withDlc: number | null
  withDlcRuns: number
}

/** The players' rating and hours from a game's runs. Pure, tested. */
export function statsOf(runs: RunForStats[]): GameStatsData {
  const key = (r: RunForStats) =>
    `${String(r.year).padStart(4, '0')}|${r.date ?? ''}|${r.createdAt ?? ''}`
  const latest = new Map<string, RunForStats>()
  for (const r of runs) {
    const who = String(idOf(r.reader))
    const had = latest.get(who)
    if (!had || key(r) > key(had)) latest.set(who, r)
  }
  const ratings = [...latest.values()].map((r) => Number(r.rating)).filter((n) => n >= 1 && n <= 10)
  const out: GameStatsData = {
    ratingAvg: ratings.length ? round1(ratings.reduce((a, b) => a + b, 0) / ratings.length) : null,
    ratingCount: ratings.length,
    main: null,
    mainRuns: 0,
    extras: null,
    extrasRuns: 0,
    complete: null,
    completeRuns: 0,
    withDlc: null,
    withDlcRuns: 0,
  }
  for (const kind of ['main', 'extras', 'complete'] as const) {
    const hours = runs
      .filter((r) => r.outcome === 'finished' && r.kind === kind)
      .map((r) => Number(r.hours))
      .filter((h) => h > 0 && h <= RUN_HOUR_CAPS[kind])
    out[kind] = hours.length ? round1(hours.reduce((a, b) => a + b, 0) / hours.length) : null
    out[`${kind}Runs`] = hours.length
  }
  const dlc = runs
    .filter((r) => r.outcome === 'finished' && r.withDlc === true)
    .map((r) => Number(r.dlcHours))
    .filter((h) => h > 0 && h <= RUN_HOUR_CAPS.withDlc)
  out.withDlc = dlc.length ? round1(dlc.reduce((a, b) => a + b, 0) / dlc.length) : null
  out.withDlcRuns = dlc.length
  return out
}

/** Rewrite the game's players stats from its runs (a row only while it has runs). */
export async function recomputeGameStats(
  payload: Payload,
  gameId: Id,
  req?: PayloadRequest,
): Promise<void> {
  const { docs } = await payload.find({
    collection: 'game-runs',
    where: { game: { equals: gameId } },
    pagination: false,
    depth: 0,
    overrideAccess: true,
    req,
  })
  const existing = (
    await payload.find({
      collection: 'game-stats',
      where: { game: { equals: gameId } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
      req,
    })
  ).docs[0] as { id: Id } | undefined
  if (!docs.length) {
    if (existing)
      await payload.delete({ collection: 'game-stats', id: existing.id, overrideAccess: true, req })
    return
  }
  const data = statsOf(docs as unknown as RunForStats[])
  if (existing) {
    await payload.update({
      collection: 'game-stats',
      id: existing.id,
      data: data as never,
      overrideAccess: true,
      req,
    })
    return
  }
  await payload.create({
    collection: 'game-stats',
    data: { game: gameId, ...data } as never,
    overrideAccess: true,
    req,
  })
}

export async function gameStats(payload: Payload, gameId: Id): Promise<GameStatsData | null> {
  const doc = (
    await payload.find({
      collection: 'game-stats',
      where: { game: { equals: gameId } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
  ).docs[0] as unknown as GameStatsData | undefined
  if (!doc) return null
  const { ratingAvg, ratingCount, main, mainRuns, extras, extrasRuns, complete, completeRuns } = doc
  return {
    ratingAvg,
    ratingCount,
    main,
    mainRuns,
    extras,
    extrasRuns,
    complete,
    completeRuns,
    withDlc: doc.withDlc ?? null,
    withDlcRuns: doc.withDlcRuns ?? 0,
  }
}

// ─── Reviews ─────────────────────────────────────────────────────────────────

export interface ReviewView {
  id: number
  author: { name: string; role: ReaderRole; handle: string | null }
  rating: number
  outcome: 'finished' | 'abandoned'
  kind: 'main' | 'extras' | 'complete' | null
  platform: string
  hours: number
  withDlc: boolean
  dlcHours: number | null
  year: number
  review: string
  spoilers: boolean
  createdAt: string
  /** Moderators only: hidden ones show to them, marked. */
  hidden: boolean
  mine: boolean
  /** The viewer reported it already. */
  reported: boolean
  /** Their own, while their reviews aren't public: only they see it here. */
  onlyMe: boolean
}

type RunDoc = {
  id: number
  reader: unknown
  outcome: 'finished' | 'abandoned'
  kind?: 'main' | 'extras' | 'complete' | null
  platform: unknown
  hours: number
  withDlc?: boolean | null
  dlcHours?: number | null
  rating: number
  year: number
  review?: string | null
  spoilers?: boolean | null
  hidden?: boolean | null
  createdAt: string
}

type ReaderRow = ReaderDoc & {
  handle?: string | null
  listVisibility?: { reviews?: string | null } | null
}

/** The game's written reviews a viewer may see, newest first, and the players' stats. */
export async function listReviews(
  payload: Payload,
  gameId: Id,
  page: number,
  viewer: ReaderDoc | null,
) {
  const mod = canModerate(viewer?.role)
  const { docs } = await payload.find({
    collection: 'game-runs',
    where: {
      and: [
        { game: { equals: gameId } },
        { review: { exists: true } },
        { review: { not_equals: '' } },
      ],
    },
    sort: '-createdAt',
    pagination: false,
    limit: 2000,
    depth: 0,
    overrideAccess: true,
  })
  const runs = (docs as unknown as RunDoc[]).filter(
    (r) => (r.review ?? '').trim() && (!r.hidden || mod),
  )
  const readerIds = [
    ...new Set(runs.map((r) => idOf(r.reader)).filter((x): x is number => x !== null)),
  ]
  const readers = new Map<number, ReaderRow>()
  if (readerIds.length) {
    const { docs: rs } = await payload.find({
      collection: 'readers',
      where: { id: { in: readerIds } },
      pagination: false,
      depth: 0,
      overrideAccess: true,
    })
    for (const r of rs as unknown as ReaderRow[]) readers.set(Number(r.id), r)
  }
  const isMine = (r: RunDoc) => !!viewer && String(idOf(r.reader)) === String(viewer.id)
  const forFriends = [...readers.values()]
    .filter((w) => w.listVisibility?.reviews === 'friends')
    .map((w) => Number(w.id))
  const friends = viewer ? await friendsAmong(payload, viewer.id, forFriends) : new Set<number>()
  const visible = runs.filter((r) => {
    const who = readers.get(idOf(r.reader) ?? 0)
    if (!who || who.banned) return false
    const v = who.listVisibility?.reviews ?? 'public'
    return v === 'public' || isMine(r) || (v === 'friends' && friends.has(Number(who.id)))
  })
  const total = visible.length
  const pages = Math.max(1, Math.ceil(total / REVIEWS_PER_PAGE))
  const slice = visible.slice((page - 1) * REVIEWS_PER_PAGE, page * REVIEWS_PER_PAGE)

  const reported = new Set<string>()
  if (viewer && slice.length) {
    const { docs: mine } = await payload.find({
      collection: 'review-reports',
      where: { and: [{ reader: { equals: viewer.id } }, { run: { in: slice.map((r) => r.id) } }] },
      pagination: false,
      depth: 0,
      overrideAccess: true,
    })
    for (const m of mine as unknown as Array<{ run: unknown }>) reported.add(String(idOf(m.run)))
  }
  const { byId } = await platformSlugs(payload)
  const reviews: ReviewView[] = slice.map((r) => {
    const who = readers.get(idOf(r.reader) ?? 0)!
    return {
      id: Number(r.id),
      author: {
        name: who.username ?? 'reader',
        role: (who.role ?? 'reader') as ReaderRole,
        handle: who.handle ?? null,
      },
      rating: Number(r.rating),
      outcome: r.outcome,
      kind: r.kind ?? null,
      platform: byId.get(idOf(r.platform) ?? -1) ?? '',
      hours: Number(r.hours),
      withDlc: r.withDlc === true,
      dlcHours: r.dlcHours == null ? null : Number(r.dlcHours),
      year: Number(r.year),
      review: r.review ?? '',
      spoilers: r.spoilers === true,
      createdAt: r.createdAt,
      hidden: r.hidden === true,
      mine: isMine(r),
      reported: reported.has(String(r.id)),
      onlyMe: isMine(r) && (who.listVisibility?.reviews ?? 'public') !== 'public',
    }
  })
  return {
    stats: await gameStats(payload, gameId),
    total,
    page,
    pages,
    reviews,
    viewer: viewer ? { canModerate: mod } : null,
  }
}

async function findRun(payload: Payload, runId: Id): Promise<RunDoc | null> {
  const { docs } = await payload.find({
    collection: 'game-runs',
    where: { id: { equals: runId } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  return (docs[0] as unknown as RunDoc) ?? null
}

const REASON_LABELS: Record<ReportReason, string> = {
  spam: 'Spam',
  harassment: 'Harassment or hate',
  illegal: 'Illegal content',
  other: 'Other',
}

/** The Discord message for a review report: what, how many, where to act. No reader names. Pure, tested. */
export function reviewModerationMessage(r: {
  runId: Id
  reason: ReportReason
  note: string | null
  review: string
  reports: number
  threshold: number
  autoHidden: boolean
  gameSlug: string | null
  webUrl: string
  cmsUrl: string
}): string {
  const quote = r.review.length > 300 ? `${r.review.slice(0, 300)}…` : r.review
  const lines = [
    `🚩 **Review report: ${REASON_LABELS[r.reason]}** (${r.reports}/${r.threshold})${r.autoHidden ? ' · **hidden automatically**' : ''}`,
    quote
      ? quote
          .split('\n')
          .map((l) => `> ${l}`)
          .join('\n')
      : '> (empty)',
  ]
  if (r.note) lines.push(`Note: ${r.note}`)
  if (r.gameSlug) lines.push(`On the site: ${r.webUrl}/game/${r.gameSlug}#review-${r.runId}`)
  lines.push(`In the admin: ${r.cmsUrl}/admin/collections/game-runs/${r.runId}`)
  return lines.join('\n').slice(0, 1900)
}

export async function reportReview(
  payload: Payload,
  reader: ReaderDoc,
  runId: Id,
  reasonRaw: unknown,
  noteRaw: unknown,
) {
  const reason = String(reasonRaw) as ReportReason
  if (!REPORT_REASONS.includes(reason)) throw new CommentError('bad-reason', 400)
  const note = cleanBody(noteRaw).slice(0, 500) || null
  const run = await findRun(payload, runId)
  if (!run || !(run.review ?? '').trim()) throw new CommentError('not-found', 404)
  if (String(idOf(run.reader)) === String(reader.id)) throw new CommentError('own', 403)

  const mine: Where = { and: [{ reader: { equals: reader.id } }, { run: { equals: runId } }] }
  const { totalDocs: already } = await payload.count({
    collection: 'review-reports',
    where: mine,
    overrideAccess: true,
  })
  if (already > 0) return { reported: true, hidden: run.hidden === true }
  try {
    await payload.create({
      collection: 'review-reports',
      data: { reader: reader.id, run: runId, reason, note, status: 'open' } as never,
      overrideAccess: true,
    })
  } catch {
    return { reported: true, hidden: run.hidden === true }
  }
  const { totalDocs: reports } = await payload.count({
    collection: 'review-reports',
    where: { run: { equals: runId } },
    overrideAccess: true,
  })
  const { autoHideReports } = await communitySettings(payload)
  const autoHide = run.hidden !== true && reports >= autoHideReports
  await payload.update({
    collection: 'game-runs',
    id: runId,
    data: {
      reportCount: reports,
      ...(autoHide ? { hidden: true, autoHidden: true } : {}),
    } as never,
    overrideAccess: true,
  })
  const game = (
    await payload.find({
      collection: 'games',
      where: { id: { equals: idOf((run as { game?: unknown }).game) ?? 0 } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
  ).docs[0] as { slug?: string } | undefined
  void sendModeration(
    payload,
    reviewModerationMessage({
      runId,
      reason,
      note,
      review: run.review ?? '',
      reports,
      threshold: autoHideReports,
      autoHidden: autoHide,
      gameSlug: game?.slug ?? null,
      webUrl: process.env.WEB_URL || 'https://akavish.gg',
      cmsUrl: process.env.SERVER_URL || 'https://cms.akavish.gg',
    }),
  )
  return { reported: true, hidden: autoHide || run.hidden === true }
}

export async function moderateReview(
  payload: Payload,
  reader: ReaderDoc,
  runId: Id,
  action: 'hide' | 'restore',
) {
  if (!canModerate(reader.role)) throw new CommentError('forbidden', 403)
  const run = await findRun(payload, runId)
  if (!run) throw new CommentError('not-found', 404)
  await payload.update({
    collection: 'game-runs',
    id: runId,
    data: (action === 'hide' ? { hidden: true } : { hidden: false, autoHidden: false }) as never,
    overrideAccess: true,
  })
  if (action === 'restore')
    await payload.update({
      collection: 'review-reports',
      where: { and: [{ run: { equals: runId } }, { status: { equals: 'open' } }] },
      data: { status: 'resolved' } as never,
      overrideAccess: true,
    })
}

// ─── HTTP ────────────────────────────────────────────────────────────────────
//
//   GET  /api/reader-api/games/reviews?game&page&clerkId?   → { stats, total, page, pages, reviews, viewer }
//   POST /api/reader-api/games/reviews/report   { profile, runId, reason, note }
//   POST /api/reader-api/games/reviews/moderate { profile, runId, action: 'hide' | 'restore' }

const idFrom = (value: unknown): number | null => {
  const n = Number(value)
  return Number.isInteger(n) && n > 0 ? n : null
}

async function guarded(fn: () => Promise<Response>): Promise<Response> {
  try {
    return await fn()
  } catch (error) {
    if (error instanceof CommentError) return json({ error: error.code }, error.status)
    throw error
  }
}

export const gameReviewsHandler: PayloadHandler = async (req) => {
  const denied = checkSecret(req.headers)
  if (denied) return denied
  const gameId = idFrom(req.searchParams.get('game'))
  if (gameId === null) return json({ error: 'invalid game' }, 400)
  const page = Math.min(500, idFrom(req.searchParams.get('page')) ?? 1)
  const clerkId = req.searchParams.get('clerkId')
  const viewer = isClerkId(clerkId) ? await findReader(req.payload, clerkId) : null
  return json(await listReviews(req.payload, gameId, page, viewer))
}

export const reviewReportHandler: PayloadHandler = async (req) => {
  const denied = checkSecret(req.headers)
  if (denied) return denied
  const body = await readBody(req)
  const writer = await writerFrom(req.payload, body.profile)
  if ('error' in writer) return writer.error
  const runId = idFrom(body.runId)
  if (runId === null) return json({ error: 'not-found' }, 404)
  return guarded(async () =>
    json(await reportReview(req.payload, writer.reader, runId, body.reason, body.note)),
  )
}

export const reviewModerateHandler: PayloadHandler = async (req) => {
  const denied = checkSecret(req.headers)
  if (denied) return denied
  const body = await readBody(req)
  const writer = await writerFrom(req.payload, body.profile)
  if ('error' in writer) return writer.error
  const runId = idFrom(body.runId)
  if (runId === null) return json({ error: 'not-found' }, 404)
  const action = body.action === 'restore' ? 'restore' : body.action === 'hide' ? 'hide' : null
  if (!action) return json({ error: 'bad-action' }, 400)
  return guarded(async () => {
    await moderateReview(req.payload, writer.reader, runId, action)
    return json({ ok: true })
  })
}
