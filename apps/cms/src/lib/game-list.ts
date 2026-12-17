// ─── A reader's own games: "Ma liste de jeux" (2026-12-15, V1) ──────────────────────
// Alex and his friends keep their games in three places: a big pile of
// "someday" (a Steam wishlist, a note with hundreds of games), a short list of
// the next 4 to 6, and a log of what they played (a Notion "Le Jeu Vidéal
// 2026": status, hours, finished or abandoned, year by year). One page on the
// site for all three: the present (En cours, Prochains), the future (Backlog,
// Envies) and the past (Historique, year by year).
//
// Two collections (collections/GameLists.ts): `game-entries`, one per reader
// and game, its list; `game-runs`, each playthrough finished or abandoned,
// with its platform, format, year (the day if they want), hours, rating out of
// 10, the kind of run (main story, + extras, 100 %: only finished runs will
// count in a game's time to beat) and an optional review. A game in the
// history is finished or abandoned through a run, never set by hand; a game
// played again gets another run. Nothing is public yet (V3: profiles); the
// reader's visibility choices are kept for then (Readers → listVisibility).
// Deleted with the reader's account, and with the game.

import type { Payload, Where } from 'payload'

export const ENTRY_STATUSES = [
  'playing',
  'next',
  'backlog',
  'wishlist',
  'finished',
  'abandoned',
] as const
export type EntryStatus = (typeof ENTRY_STATUSES)[number]
/** The lists a reader puts a game in themselves (finished and abandoned come from a run). */
export const LIST_STATUSES = ['playing', 'next', 'backlog', 'wishlist'] as const
export type ListStatus = (typeof LIST_STATUSES)[number]
export const FORMATS = ['physical', 'digital', 'subscription'] as const
export type Format = (typeof FORMATS)[number]
export const RUN_OUTCOMES = ['finished', 'abandoned'] as const
export type RunOutcome = (typeof RUN_OUTCOMES)[number]
/** Main story, main + extras, 100 %: as IGDB splits a game's time to beat. */
export const RUN_KINDS = ['main', 'extras', 'complete'] as const
export type RunKind = (typeof RUN_KINDS)[number]
// Everyone, friends (readers who follow each other, since 2026-12-17: was "followers"), only them.
export const VISIBILITIES = ['public', 'friends', 'private'] as const
export type Visibility = (typeof VISIBILITIES)[number]
/** What each visibility setting covers on the reader's page. */
export const VISIBILITY_BLOCKS = ['current', 'upcoming', 'history', 'reviews'] as const
export type VisibilityBlock = (typeof VISIBILITY_BLOCKS)[number]

/** A list, not a mirror of every library: room for a big wishlist all the same. */
export const MAX_ENTRIES = 3000
export const MAX_RUNS_PER_GAME = 20
/** Prochains is the short list (4 to 6 for Alex and his friends). */
export const MAX_NEXT = 10
export const MAX_HOURS = 10_000
export const MAX_REVIEW = 5000
export const FIRST_YEAR = 1970

const isOneOf = <T extends readonly string[]>(list: T, v: unknown): v is T[number] =>
  typeof v === 'string' && (list as readonly string[]).includes(v)

export const isListStatus = (v: unknown): v is ListStatus => isOneOf(LIST_STATUSES, v)
export const isFormat = (v: unknown): v is Format => isOneOf(FORMATS, v)

/** A platform's slug as the site gives it ("ps5", "pc", "switch-2"). */
export const platformSlugOf = (v: unknown): string | null =>
  typeof v === 'string' && /^[a-z0-9-]{1,40}$/.test(v) ? v : null

export interface RunInput {
  outcome: RunOutcome
  kind: RunKind | null
  platform: string
  format: Format
  /** The date's year (the history groups by it). */
  year: number
  date: string
  hours: number
  /** The run covered the game's DLC too (2026-12-16, Alex): its hours with them. */
  withDlc: boolean
  dlcHours: number | null
  rating: number
  review: string | null
  spoilers: boolean
}

export type RunCheck = { ok: true; run: RunInput } | { ok: false; error: string }

/**
 * A playthrough as the reader sent it, checked field by field. Required:
 * outcome, platform, format, the date (since 2026-12-16 one date, never in
 * the future: someone who doesn't know picks January 1st; the year comes from
 * it), hours, rating (1 to 10, half points too), the kind of run for a
 * finished one, and the hours with the DLC when the run covered them (at
 * least the base hours). Optional: a review (5,000 characters at most) and
 * its spoiler flag. Pure.
 */
export function cleanRun(raw: unknown, now: Date): RunCheck {
  const r = (raw ?? {}) as Record<string, unknown>
  if (!isOneOf(RUN_OUTCOMES, r.outcome)) return { ok: false, error: 'bad-outcome' }
  const kind = r.outcome === 'finished' ? r.kind : null
  if (r.outcome === 'finished' && !isOneOf(RUN_KINDS, kind)) return { ok: false, error: 'bad-kind' }
  const platform = platformSlugOf(r.platform)
  if (!platform) return { ok: false, error: 'bad-platform' }
  if (!isFormat(r.format)) return { ok: false, error: 'bad-format' }
  const d =
    typeof r.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.date)
      ? new Date(`${r.date}T00:00:00.000Z`)
      : null
  if (!d || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== r.date)
    return { ok: false, error: 'bad-date' }
  if (d.getUTCFullYear() < FIRST_YEAR || d.getTime() > now.getTime())
    return { ok: false, error: 'bad-date' }
  const hours = Math.round(Number(r.hours) * 10) / 10
  if (!Number.isFinite(hours) || hours <= 0 || hours > MAX_HOURS)
    return { ok: false, error: 'bad-hours' }
  const withDlc = r.withDlc === true
  let dlcHours: number | null = null
  if (withDlc) {
    dlcHours = Math.round(Number(r.dlcHours) * 10) / 10
    if (!Number.isFinite(dlcHours) || dlcHours < hours || dlcHours > MAX_HOURS)
      return { ok: false, error: 'bad-dlc-hours' }
  }
  // Half points too (8.5): 1 to 10 by steps of 0.5.
  const rating = Number(r.rating)
  if (!Number.isInteger(rating * 2) || rating < 1 || rating > 10)
    return { ok: false, error: 'bad-rating' }
  const text = typeof r.review === 'string' ? r.review.replace(/\r\n?/g, '\n').trim() : ''
  if (text.length > MAX_REVIEW) return { ok: false, error: 'review-too-long' }
  return {
    ok: true,
    run: {
      outcome: r.outcome,
      kind: kind as RunKind | null,
      platform,
      format: r.format,
      year: d.getUTCFullYear(),
      date: d.toISOString(),
      hours,
      withDlc,
      dlcHours,
      rating,
      review: text || null,
      spoilers: text ? r.spoilers === true : false,
    },
  }
}

/** The visibility settings as the reader sent them: only known blocks and values. Pure. */
export function cleanVisibility(raw: unknown): Partial<Record<VisibilityBlock, Visibility>> {
  const r = (raw ?? {}) as Record<string, unknown>
  const out: Partial<Record<VisibilityBlock, Visibility>> = {}
  for (const b of VISIBILITY_BLOCKS) if (isOneOf(VISIBILITIES, r[b])) out[b] = r[b] as Visibility
  return out
}

/** A game's list once its runs change: the latest run's outcome (the day, else the year, else when it was logged). Pure. */
export function latestOutcome(
  runs: Array<{ outcome: RunOutcome; year: number; date?: string | null; createdAt?: string }>,
): RunOutcome | null {
  if (!runs.length) return null
  const key = (r: (typeof runs)[number]) =>
    `${String(r.year).padStart(4, '0')}|${r.date ?? ''}|${r.createdAt ?? ''}`
  return [...runs].sort((a, b) => key(b).localeCompare(key(a)))[0].outcome
}

// ─── Reads ───────────────────────────────────────────────────────────────────

type Id = number | string
const idOf = (v: unknown): number | null =>
  v == null ? null : typeof v === 'object' ? Number((v as { id: unknown }).id) : Number(v)

export interface GameSummary {
  id: number
  name: string
  slug: string
  cover: {
    url: string | null
    filesize: number | null
    sizes: Record<string, { url?: string | null } | undefined>
  } | null
  releaseDate: string | null
  releasePrecision: string | null
  platforms: string[]
  timeToBeat: {
    main?: number | null
    extras?: number | null
    complete?: number | null
    count?: number | null
  } | null
  /** What the players say (game-stats): rating, hours. */
  players: Record<string, number | null> | null
  /** A DLC or an expansion: its game. */
  parent: { name: string; slug: string } | null
}

export interface EntryView {
  game: number
  status: EntryStatus
  platform: string | null
  format: Format | null
  position: number | null
  addedAt: string
  updatedAt: string
}

export interface RunView {
  id: number
  game: number
  outcome: RunOutcome
  kind: RunKind | null
  platform: string
  format: Format
  year: number
  date: string | null
  hours: number
  withDlc: boolean
  dlcHours: number | null
  rating: number
  review: string | null
  spoilers: boolean
  createdAt: string
}

/** Platform id ↔ slug, once per call. */
export async function platformSlugs(
  payload: Payload,
): Promise<{ byId: Map<number, string>; bySlug: Map<string, number> }> {
  const { docs } = await payload.find({
    collection: 'platforms',
    pagination: false,
    depth: 0,
    overrideAccess: true,
    select: { slug: true } as never,
  })
  const byId = new Map<number, string>()
  const bySlug = new Map<string, number>()
  for (const p of docs as unknown as Array<{ id: number; slug?: string }>) {
    if (!p.slug) continue
    byId.set(Number(p.id), p.slug)
    bySlug.set(p.slug, Number(p.id))
  }
  return { byId, bySlug }
}

function entryView(d: Record<string, unknown>, slugs: Map<number, string>): EntryView {
  const platform = idOf(d.platform)
  return {
    game: idOf(d.game)!,
    status: d.status as EntryStatus,
    platform: platform !== null ? (slugs.get(platform) ?? null) : null,
    format: (d.format as Format) ?? null,
    position: typeof d.position === 'number' ? d.position : null,
    addedAt: String(d.createdAt),
    updatedAt: String(d.updatedAt),
  }
}

function runView(d: Record<string, unknown>, slugs: Map<number, string>): RunView {
  return {
    id: Number(d.id),
    game: idOf(d.game)!,
    outcome: d.outcome as RunOutcome,
    kind: (d.kind as RunKind) ?? null,
    platform: slugs.get(idOf(d.platform) ?? -1) ?? '',
    format: d.format as Format,
    year: Number(d.year),
    date: (d.date as string) ?? null,
    hours: Number(d.hours),
    withDlc: d.withDlc === true,
    dlcHours: d.dlcHours == null ? null : Number(d.dlcHours),
    rating: Number(d.rating),
    review: (d.review as string) ?? null,
    spoilers: d.spoilers === true,
    createdAt: String(d.createdAt),
  }
}

/** The cover's urls only (the page shows the card size): a backlog can hold hundreds of games. */
function slimCover(c: unknown): GameSummary['cover'] {
  if (!c || typeof c !== 'object') return null
  const m = c as {
    url?: string | null
    filesize?: number | null
    sizes?: Record<string, { url?: string | null } | undefined>
  }
  const size = (k: string) => (m.sizes?.[k]?.url ? { url: m.sizes[k]!.url } : undefined)
  return {
    url: m.url ?? null,
    filesize: m.filesize ?? null,
    sizes: { card: size('card'), thumbnail: size('thumbnail') },
  }
}

const STAT_KEYS = [
  'ratingAvg',
  'ratingCount',
  'main',
  'mainRuns',
  'extras',
  'extrasRuns',
  'complete',
  'completeRuns',
  'withDlc',
  'withDlcRuns',
] as const
const pickStats = (x: Record<string, unknown> | undefined) =>
  x ? Object.fromEntries(STAT_KEYS.map((k) => [k, x[k] == null ? null : Number(x[k])])) : null

async function gameSummaries(
  payload: Payload,
  ids: number[],
  slugs: Map<number, string>,
): Promise<Record<number, GameSummary>> {
  const out: Record<number, GameSummary> = {}
  for (let i = 0; i < ids.length; i += 500) {
    const { docs } = await payload.find({
      collection: 'games',
      where: { id: { in: ids.slice(i, i + 500) } },
      pagination: false,
      depth: 1,
      overrideAccess: true,
      select: {
        name: true,
        slug: true,
        cover: true,
        releaseDate: true,
        releaseDatePrecision: true,
        platforms: true,
        timeToBeat: true,
        parentGame: true,
      } as never,
    })
    const { docs: stats } = await payload.find({
      collection: 'game-stats',
      where: { game: { in: ids.slice(i, i + 500) } },
      pagination: false,
      depth: 0,
      overrideAccess: true,
    })
    const statsOf = new Map(
      (stats as unknown as Array<Record<string, unknown>>).map((x) => [idOf(x.game), x]),
    )
    for (const g of docs as unknown as Array<Record<string, unknown>>) {
      const platforms = Array.isArray(g.platforms)
        ? (g.platforms as unknown[])
            .map((p) => slugs.get(idOf(p) ?? -1))
            .filter((s): s is string => !!s)
        : []
      out[Number(g.id)] = {
        id: Number(g.id),
        name: String(g.name),
        slug: String(g.slug),
        cover: slimCover(g.cover),
        releaseDate: (g.releaseDate as string) ?? null,
        releasePrecision: (g.releaseDatePrecision as string) ?? null,
        platforms,
        timeToBeat: (g.timeToBeat as GameSummary['timeToBeat']) ?? null,
        players: pickStats(statsOf.get(Number(g.id))),
        parent:
          g.parentGame && typeof g.parentGame === 'object'
            ? {
                name: String((g.parentGame as { name?: unknown }).name ?? ''),
                slug: String((g.parentGame as { slug?: unknown }).slug ?? ''),
              }
            : null,
      }
    }
  }
  return out
}

/** Everything on the reader's page: their entries, their runs, the games behind them. */
export async function listGames(payload: Payload, readerId: Id) {
  const { byId } = await platformSlugs(payload)
  const [entries, runs] = await Promise.all([
    payload.find({
      collection: 'game-entries',
      where: { reader: { equals: readerId } },
      pagination: false,
      depth: 0,
      overrideAccess: true,
      sort: '-updatedAt',
    }),
    payload.find({
      collection: 'game-runs',
      where: { reader: { equals: readerId } },
      pagination: false,
      depth: 0,
      overrideAccess: true,
      sort: '-year',
    }),
  ])
  const e = (entries.docs as unknown as Array<Record<string, unknown>>).map((d) =>
    entryView(d, byId),
  )
  const r = (runs.docs as unknown as Array<Record<string, unknown>>).map((d) => runView(d, byId))
  const ids = [...new Set([...e.map((x) => x.game), ...r.map((x) => x.game)])]
  return { entries: e, runs: r, games: await gameSummaries(payload, ids, byId) }
}

/** One game's place in the reader's lists, and their runs of it (the button on a game page). */
export async function gameInList(payload: Payload, readerId: Id, gameId: Id) {
  const { byId } = await platformSlugs(payload)
  const [entries, runs] = await Promise.all([
    payload.find({
      collection: 'game-entries',
      where: { and: [{ reader: { equals: readerId } }, { game: { equals: gameId } }] },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    }),
    payload.find({
      collection: 'game-runs',
      where: { and: [{ reader: { equals: readerId } }, { game: { equals: gameId } }] },
      pagination: false,
      depth: 0,
      overrideAccess: true,
      sort: '-year',
    }),
  ])
  const entry = entries.docs[0] as unknown as Record<string, unknown> | undefined
  return {
    entry: entry ? entryView(entry, byId) : null,
    runs: (runs.docs as unknown as Array<Record<string, unknown>>).map((d) => runView(d, byId)),
  }
}

// ─── Writes ──────────────────────────────────────────────────────────────────

export type ListOutcome =
  | { ok: true }
  | {
      ok: false
      error: 'not-found' | 'too-many-games' | 'too-many-next' | 'bad-platform' | 'bad-status'
    }

async function findEntry(payload: Payload, readerId: Id, gameId: Id) {
  const { docs } = await payload.find({
    collection: 'game-entries',
    where: { and: [{ reader: { equals: readerId } }, { game: { equals: gameId } }] },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  return (
    (docs[0] as unknown as {
      id: number
      status: EntryStatus
      platform?: unknown
      format?: Format | null
    }) ?? null
  )
}

/**
 * Out already: a known first release that has started (its day, or the start
 * of its month, quarter or year). A TBA game isn't (2026-12-16, Alex: no
 * playthrough of an unreleased game). Pure, tested.
 */
export function isOut(
  game: { releaseDate?: string | null; releaseDatePrecision?: string | null },
  now: Date,
): boolean {
  if (!game.releaseDate || game.releaseDatePrecision === 'tba') return false
  return game.releaseDate.slice(0, 10) <= now.toISOString().slice(0, 10)
}

async function gameRelease(
  payload: Payload,
  gameId: Id,
): Promise<{ releaseDate?: string | null; releaseDatePrecision?: string | null } | null> {
  const { docs } = await payload.find({
    collection: 'games',
    where: { id: { equals: gameId } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
    select: { releaseDate: true, releaseDatePrecision: true } as never,
  })
  return (docs[0] as never) ?? null
}

async function gameExists(payload: Payload, gameId: Id): Promise<boolean> {
  const { totalDocs } = await payload.count({
    collection: 'games',
    where: { id: { equals: gameId } },
    overrideAccess: true,
  })
  return totalDocs > 0
}

async function nextPosition(
  payload: Payload,
  readerId: Id,
): Promise<{ count: number; position: number }> {
  const { docs, totalDocs } = await payload.find({
    collection: 'game-entries',
    where: { and: [{ reader: { equals: readerId } }, { status: { equals: 'next' } }] },
    sort: '-position',
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const top = (docs[0] as unknown as { position?: number | null } | undefined)?.position
  return { count: totalDocs, position: (typeof top === 'number' ? top : 0) + 1 }
}

/**
 * Put a game in one of the reader's lists (or move it there), with its
 * platform and format when given. A finished or abandoned game moved back to
 * a list keeps its runs (its history).
 */
export async function setEntry(
  payload: Payload,
  readerId: Id,
  gameId: Id,
  input: { status: unknown; platform?: unknown; format?: unknown },
): Promise<ListOutcome> {
  if (!isListStatus(input.status)) return { ok: false, error: 'bad-status' }
  if (!(await gameExists(payload, gameId))) return { ok: false, error: 'not-found' }
  let platform: number | null | undefined
  if (input.platform !== undefined) {
    if (input.platform === null || input.platform === '') platform = null
    else {
      const slug = platformSlugOf(input.platform)
      platform = slug ? ((await platformSlugs(payload)).bySlug.get(slug) ?? undefined) : undefined
      if (platform === undefined) return { ok: false, error: 'bad-platform' }
    }
  }
  const format =
    input.format === undefined ? undefined : isFormat(input.format) ? input.format : null
  const existing = await findEntry(payload, readerId, gameId)
  const data: Record<string, unknown> = { status: input.status }
  if (platform !== undefined) data.platform = platform
  if (format !== undefined) data.format = format
  if (input.status === 'next' && existing?.status !== 'next') {
    const { count, position } = await nextPosition(payload, readerId)
    if (count >= MAX_NEXT) return { ok: false, error: 'too-many-next' }
    data.position = position
  }
  if (existing) {
    await payload.update({
      collection: 'game-entries',
      id: existing.id,
      data: data as never,
      overrideAccess: true,
    })
    return { ok: true }
  }
  const { totalDocs } = await payload.count({
    collection: 'game-entries',
    where: { reader: { equals: readerId } },
    overrideAccess: true,
  })
  if (totalDocs >= MAX_ENTRIES) return { ok: false, error: 'too-many-games' }
  try {
    await payload.create({
      collection: 'game-entries',
      data: { reader: readerId, game: gameId, ...data } as never,
      overrideAccess: true,
    })
  } catch (error) {
    // Double click: the unique (reader, game) index kept the first one.
    if (!(await findEntry(payload, readerId, gameId))) throw error
  }
  return { ok: true }
}

/** Out of the reader's backlog, playthroughs included (the page asks first); `listOnly`: out of its list, the playthroughs kept. */
export async function removeEntry(
  payload: Payload,
  readerId: Id,
  gameId: Id,
  listOnly = false,
): Promise<void> {
  const mine: Where = { and: [{ reader: { equals: readerId } }, { game: { equals: gameId } }] }
  if (listOnly) {
    // Out of its list only (the × on a row): its playthroughs stay, and so
    // does the game, in the history, while it has some.
    const entry = await findEntry(payload, readerId, gameId)
    if (!entry || !isListStatus(entry.status)) return
    const { docs } = await payload.find({
      collection: 'game-runs',
      where: mine,
      pagination: false,
      depth: 0,
      overrideAccess: true,
    })
    const outcome = latestOutcome(docs as unknown as Parameters<typeof latestOutcome>[0])
    if (outcome)
      await payload.update({
        collection: 'game-entries',
        id: entry.id,
        data: { status: outcome } as never,
        overrideAccess: true,
      })
    else await payload.delete({ collection: 'game-entries', id: entry.id, overrideAccess: true })
    return
  }
  await payload.delete({ collection: 'game-runs', where: mine, overrideAccess: true })
  await payload.delete({ collection: 'game-entries', where: mine, overrideAccess: true })
}

/** The order of Prochains: these games first, in this order. */
export async function orderNext(payload: Payload, readerId: Id, gameIds: Id[]): Promise<void> {
  const { docs } = await payload.find({
    collection: 'game-entries',
    where: { and: [{ reader: { equals: readerId } }, { status: { equals: 'next' } }] },
    pagination: false,
    depth: 0,
    overrideAccess: true,
  })
  const rows = docs as unknown as Array<{ id: number; game: unknown; position?: number | null }>
  const rank = new Map(gameIds.map((g, i) => [String(g), i + 1]))
  let last = gameIds.length
  for (const row of [...rows].sort((a, b) => (a.position ?? 0) - (b.position ?? 0))) {
    const position = rank.get(String(idOf(row.game))) ?? ++last
    if (row.position !== position)
      await payload.update({
        collection: 'game-entries',
        id: row.id,
        data: { position } as never,
        overrideAccess: true,
      })
  }
}

/**
 * The game's place after its runs changed (2026-12-16, Alex). A list
 * (playing, next, backlog, wishlist) and the playthroughs are independent: a
 * game can be in Playing and have a finished run (played again).
 *
 * - `add`: a new finished or dropped run takes the game out of its list into
 *   the history (made if the game wasn't in the backlog);
 * - `edit`, `delete`: a game in a list stays there; a game in the history
 *   follows its latest run, and leaves the backlog with its last one.
 */
async function syncEntryWithRuns(
  payload: Payload,
  readerId: Id,
  gameId: Id,
  mode: 'add' | 'edit' | 'delete',
  fallback: { platform: number; format: Format } | null,
): Promise<void> {
  const { docs } = await payload.find({
    collection: 'game-runs',
    where: { and: [{ reader: { equals: readerId } }, { game: { equals: gameId } }] },
    pagination: false,
    depth: 0,
    overrideAccess: true,
  })
  const outcome = latestOutcome(docs as unknown as Parameters<typeof latestOutcome>[0])
  const entry = await findEntry(payload, readerId, gameId)
  if (mode !== 'add' && (!entry || isListStatus(entry.status))) return
  if (!outcome) {
    if (entry)
      await payload.delete({ collection: 'game-entries', id: entry.id, overrideAccess: true })
    return
  }
  if (entry) {
    const data: Record<string, unknown> = { status: outcome }
    if (!entry.platform && fallback) data.platform = fallback.platform
    if (!entry.format && fallback) data.format = fallback.format
    await payload.update({
      collection: 'game-entries',
      id: entry.id,
      data: data as never,
      overrideAccess: true,
    })
    return
  }
  await payload.create({
    collection: 'game-entries',
    data: { reader: readerId, game: gameId, status: outcome, ...(fallback ?? {}) } as never,
    overrideAccess: true,
  })
}

export type RunOutcomeResult = { ok: true; id: number } | { ok: false; error: string }

/** A finished or abandoned playthrough: the game moves to the history. */
export async function addRun(
  payload: Payload,
  readerId: Id,
  gameId: Id,
  raw: unknown,
  now = new Date(),
): Promise<RunOutcomeResult> {
  const checked = cleanRun(raw, now)
  if (!checked.ok) return checked
  const release = await gameRelease(payload, gameId)
  if (!release) return { ok: false, error: 'not-found' }
  if (!isOut(release, now)) return { ok: false, error: 'not-released' }
  const platform = (await platformSlugs(payload)).bySlug.get(checked.run.platform)
  if (!platform) return { ok: false, error: 'bad-platform' }
  const { totalDocs } = await payload.count({
    collection: 'game-runs',
    where: { and: [{ reader: { equals: readerId } }, { game: { equals: gameId } }] },
    overrideAccess: true,
  })
  if (totalDocs >= MAX_RUNS_PER_GAME) return { ok: false, error: 'too-many-runs' }
  if (!(await findEntry(payload, readerId, gameId))) {
    const { totalDocs: entries } = await payload.count({
      collection: 'game-entries',
      where: { reader: { equals: readerId } },
      overrideAccess: true,
    })
    if (entries >= MAX_ENTRIES) return { ok: false, error: 'too-many-games' }
  }
  const doc = await payload.create({
    collection: 'game-runs',
    data: { reader: readerId, game: gameId, ...checked.run, platform } as never,
    overrideAccess: true,
  })
  await syncEntryWithRuns(payload, readerId, gameId, 'add', {
    platform,
    format: checked.run.format,
  })
  return { ok: true, id: Number(doc.id) }
}

async function myRun(payload: Payload, readerId: Id, runId: Id) {
  const { docs } = await payload.find({
    collection: 'game-runs',
    where: { and: [{ id: { equals: runId } }, { reader: { equals: readerId } }] },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  return (docs[0] as unknown as { id: number; game: unknown }) ?? null
}

export async function updateRun(
  payload: Payload,
  readerId: Id,
  runId: Id,
  raw: unknown,
  now = new Date(),
): Promise<RunOutcomeResult> {
  const run = await myRun(payload, readerId, runId)
  if (!run) return { ok: false, error: 'not-found' }
  const checked = cleanRun(raw, now)
  if (!checked.ok) return checked
  const platform = (await platformSlugs(payload)).bySlug.get(checked.run.platform)
  if (!platform) return { ok: false, error: 'bad-platform' }
  await payload.update({
    collection: 'game-runs',
    id: run.id,
    data: { ...checked.run, platform } as never,
    overrideAccess: true,
  })
  await syncEntryWithRuns(payload, readerId, idOf(run.game)!, 'edit', {
    platform,
    format: checked.run.format,
  })
  return { ok: true, id: run.id }
}

export async function deleteRun(payload: Payload, readerId: Id, runId: Id): Promise<boolean> {
  const run = await myRun(payload, readerId, runId)
  if (!run) return false
  await payload.delete({ collection: 'game-runs', id: run.id, overrideAccess: true })
  await syncEntryWithRuns(payload, readerId, idOf(run.game)!, 'delete', null)
  return true
}

// ─── Visibility (kept for the public pages to come) ─────────────────────────

export const DEFAULT_VISIBILITY: Record<VisibilityBlock, Visibility> = {
  current: 'public',
  upcoming: 'public',
  history: 'public',
  reviews: 'public',
}

export function visibilityOf(reader: {
  listVisibility?: Partial<Record<VisibilityBlock, unknown>> | null
}) {
  const v = reader.listVisibility ?? {}
  const out = { ...DEFAULT_VISIBILITY }
  for (const b of VISIBILITY_BLOCKS) if (isOneOf(VISIBILITIES, v[b])) out[b] = v[b] as Visibility
  return out
}
