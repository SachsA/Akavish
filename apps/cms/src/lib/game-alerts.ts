// ─── Backlog alerts (game lists V2, 2026-12-16) ──────────────────────────────
// Two notifications for the games in a reader's lists (lib/game-list.ts),
// in the bell and by push, each with its switch in Preferences (Alex's pick):
//
// - `game_release`: a game in Envies (wishlist) comes out today (its first
//   release, to the day), sent each morning by the `gameReleaseAlerts` task;
// - `game_date`: a game in Envies or À faire gets a date, or its date moves
//   (a delay, a precision: "2027" → "March 12, 2027"), sent when the game is
//   saved (the Games hook). Not for a game already out, nor a date in the past.
//
// One line per game: a newer date replaces the previous line.

import type { Payload, Where } from 'payload'
import { sendPush } from './web-push'

type Id = number | string
export type Precision = 'day' | 'month' | 'quarter' | 'year' | 'tba'

export interface ReleaseState {
  releaseDate?: string | null
  releaseDatePrecision?: Precision | string | null
}

const dayOf = (iso?: string | null) => (iso ? iso.slice(0, 10) : '')

/** A game's first release as readers know it: "2027-03-12|day", "|tba". Pure. */
const shown = (s: ReleaseState) =>
  s.releaseDatePrecision === 'tba' || !s.releaseDate
    ? '|tba'
    : `${dayOf(s.releaseDate)}|${s.releaseDatePrecision ?? 'day'}`

/**
 * Whether a save changes the release readers wait for: the date or its
 * precision moved, the game wasn't out yet, and the new date isn't past.
 * Pure, tested.
 */
export function releaseMoved(before: ReleaseState, after: ReleaseState, now: Date): boolean {
  if (shown(before) === shown(after)) return false
  const today = now.toISOString().slice(0, 10)
  // Already out: a corrected date on an old game is no news.
  if (
    before.releaseDatePrecision === 'day' &&
    before.releaseDate &&
    dayOf(before.releaseDate) <= today
  )
    return false
  // The new date is over already (its whole month, quarter or year).
  const end = periodEnd(after)
  return !end || end >= today
}

/** The last day of a release's period (YYYY-MM-DD), null for TBA. Pure. */
export function periodEnd(s: ReleaseState): string | null {
  if (s.releaseDatePrecision === 'tba' || !s.releaseDate) return null
  const d = new Date(`${dayOf(s.releaseDate)}T00:00:00.000Z`)
  const months = { month: 1, quarter: 3, year: 12 }[
    s.releaseDatePrecision as 'month' | 'quarter' | 'year'
  ]
  if (!months) return dayOf(s.releaseDate)
  const startMonth = s.releaseDatePrecision === 'year' ? 0 : d.getUTCMonth()
  return new Date(Date.UTC(d.getUTCFullYear(), startMonth + months, 0)).toISOString().slice(0, 10)
}

/** Today in Paris (the site's day), as YYYY-MM-DD. Pure. */
export function parisDay(now: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Paris',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

type ReaderRow = { id: number; banned?: boolean | null; notify?: Record<string, unknown> | null }

/** Readers with this game in these lists, who want this kind of alert. */
async function readersFor(
  payload: Payload,
  gameId: Id,
  statuses: string[],
  setting: string,
): Promise<number[]> {
  const { docs } = await payload.find({
    collection: 'game-entries',
    where: { and: [{ game: { equals: gameId } }, { status: { in: statuses } }] },
    pagination: false,
    depth: 0,
    overrideAccess: true,
  })
  const ids = [
    ...new Set(
      (docs as unknown as Array<{ reader: unknown }>).map((d) =>
        Number((d.reader as { id?: unknown })?.id ?? d.reader),
      ),
    ),
  ]
  if (!ids.length) return []
  const { docs: readers } = await payload.find({
    collection: 'readers',
    where: { id: { in: ids } },
    pagination: false,
    depth: 0,
    overrideAccess: true,
  })
  return (readers as unknown as ReaderRow[])
    .filter((r) => !r.banned && r.notify?.[setting] !== false)
    .map((r) => Number(r.id))
}

async function notify(
  payload: Payload,
  reader: number,
  kind: 'game_release' | 'game_date',
  data: Record<string, unknown>,
  url: string,
  key: string,
  replace: boolean,
): Promise<boolean> {
  const where: Where = { and: [{ reader: { equals: reader } }, { dedupeKey: { equals: key } }] }
  const { totalDocs } = await payload.count({
    collection: 'reader-notifications',
    where,
    overrideAccess: true,
  })
  if (totalDocs && !replace) return false
  if (totalDocs)
    await payload.delete({ collection: 'reader-notifications', where, overrideAccess: true })
  await payload.create({
    collection: 'reader-notifications',
    data: { reader, kind, data, url, dedupeKey: key } as never,
    overrideAccess: true,
    depth: 0,
  })
  await sendPush(payload, reader, { kind, data, url, tag: key }, false).catch((err) =>
    payload.logger.warn({ msg: '[push] backlog alert failed', error: String(err) }),
  )
  return true
}

/** A game's release moved: tell the readers waiting for it (Envies, À faire). */
export async function notifyReleaseDate(
  payload: Payload,
  game: { id: Id; name: string; slug: string } & ReleaseState,
  before: ReleaseState,
): Promise<number> {
  const readers = await readersFor(payload, game.id, ['wishlist', 'backlog'], 'releaseDates')
  const data = {
    gameId: Number(game.id),
    game: game.name,
    gameSlug: game.slug,
    date: game.releaseDatePrecision === 'tba' ? null : (game.releaseDate ?? null),
    precision: game.releaseDatePrecision ?? 'tba',
    before: {
      date: before.releaseDatePrecision === 'tba' ? null : (before.releaseDate ?? null),
      precision: before.releaseDatePrecision ?? 'tba',
    },
  }
  let made = 0
  for (const r of readers)
    if (await notify(payload, r, 'game_date', data, `/game/${game.slug}`, `date:${game.id}`, true))
      made++
  return made
}

/** Each morning: the wishlisted games out today. */
export async function runReleaseAlerts(
  payload: Payload,
  now = new Date(),
): Promise<{ games: number; sent: number }> {
  const day = parisDay(now)
  const { docs } = await payload.find({
    collection: 'games',
    where: {
      and: [
        { releaseDatePrecision: { equals: 'day' } },
        { releaseDate: { greater_than_equal: `${day}T00:00:00.000Z` } },
        {
          releaseDate: {
            less_than: new Date(Date.parse(`${day}T00:00:00.000Z`) + 86_400_000).toISOString(),
          },
        },
      ],
    },
    pagination: false,
    depth: 0,
    overrideAccess: true,
    select: { name: true, slug: true } as never,
  })
  let sent = 0
  for (const g of docs as unknown as Array<{ id: number; name: string; slug: string }>) {
    const readers = await readersFor(payload, g.id, ['wishlist'], 'wishlistRelease')
    for (const r of readers)
      if (
        await notify(
          payload,
          r,
          'game_release',
          { gameId: Number(g.id), game: g.name, gameSlug: g.slug },
          `/game/${g.slug}`,
          `release:${g.id}`,
          false,
        )
      )
        sent++
  }
  return { games: docs.length, sent }
}
