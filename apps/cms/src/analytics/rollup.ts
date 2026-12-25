// ─── Analytics: the nightly rollup (2026-12-25) ──────────────────────────────
// The `analyticsRollup` task (03:40 UTC): each finished day's events become
// daily totals in `analytics_daily` (metric, dimension, value), then raw events
// older than 90 days and totals older than 25 months (the CNIL's ceiling) go.
// The stats read the raw events for the last 90 days and the totals beyond.
// A page sends its reading again each time it's hidden (the last send may be
// the only one on a phone): a read counts once per session, its time is the
// session's longest.

import { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'

export const RAW_DAYS = 90
export const DAILY_MONTHS = 25
export const ROLLED_KEY = 'analytics:rolledUntil'

type Db = { drizzle: { execute: (q: unknown) => Promise<unknown> } }
const rowsOf = <T>(res: unknown): T[] =>
  ((res as { rows?: T[] }).rows ?? (Array.isArray(res) ? (res as T[]) : [])) as T[]

const DAY = 86_400_000
const dayOf = (d: Date) => d.toISOString().slice(0, 10)

/** The days to roll up: after the last one done, up to yesterday (UTC). Pure, tested. */
export function daysToRoll(
  lastDone: string | null,
  oldestEvent: string | null,
  now: Date,
): string[] {
  const yesterday = dayOf(new Date(now.getTime() - DAY))
  const start = lastDone
    ? dayOf(new Date(Date.parse(`${lastDone}T00:00:00Z`) + DAY))
    : oldestEvent
      ? oldestEvent.slice(0, 10)
      : null
  if (!start || start > yesterday) return []
  const out: string[] = []
  for (let d = Date.parse(`${start}T00:00:00Z`); dayOf(new Date(d)) <= yesterday; d += DAY)
    out.push(dayOf(new Date(d)))
  return out
}

/** One day's totals, in SQL. */
async function rollDay(db: Db, day: string) {
  const from = `${day}T00:00:00Z`
  const to = new Date(Date.parse(from) + DAY).toISOString()
  const inDay = sql`"at" >= ${from} AND "at" < ${to}`
  await db.drizzle.execute(sql`DELETE FROM "analytics_daily" WHERE "day" = ${day}`)
  await db.drizzle.execute(sql`
    INSERT INTO "analytics_daily" ("day", "metric", "dim", "value")
    SELECT ${day}::date, m, d, v FROM (
      SELECT 'views' AS m, '*' AS d, COUNT(*) AS v FROM "analytics_events" WHERE ${inDay} AND "type" = 'view'
      UNION ALL SELECT 'visitors', '*', COUNT(DISTINCT "visitor") FROM "analytics_events" WHERE ${inDay} AND "type" = 'view'
      UNION ALL SELECT 'sessions', '*', COUNT(DISTINCT "session") FROM "analytics_events" WHERE ${inDay} AND "type" = 'view'
      UNION ALL SELECT 'new_visitors', '*', COUNT(DISTINCT "visitor") FROM "analytics_events" WHERE ${inDay} AND "type" = 'view' AND "new_visitor"
      UNION ALL SELECT 'kind', COALESCE("kind", 'other'), COUNT(*) FROM "analytics_events" WHERE ${inDay} AND "type" = 'view' GROUP BY 2
      UNION ALL SELECT 'ref', COALESCE("ref", 'direct'), COUNT(*) FROM "analytics_events" WHERE ${inDay} AND "type" = 'view' AND "entry" GROUP BY 2
      UNION ALL SELECT 'device', COALESCE("device", '?'), COUNT(*) FROM "analytics_events" WHERE ${inDay} AND "type" = 'view' GROUP BY 2
      UNION ALL SELECT 'lang', COALESCE("lang", '?'), COUNT(*) FROM "analytics_events" WHERE ${inDay} AND "type" = 'view' GROUP BY 2
      UNION ALL SELECT 'article_views', "article_id"::text, COUNT(*) FROM "analytics_events" WHERE ${inDay} AND "type" = 'view' AND "article_id" IS NOT NULL GROUP BY 2
      UNION ALL SELECT 'article_reads', "article_id"::text, COUNT(DISTINCT "session") FROM "analytics_events" WHERE ${inDay} AND "type" = 'read' AND "done" GROUP BY 2
      UNION ALL SELECT 'article_active_ms', a::text, SUM(m) FROM (
        SELECT "article_id" AS a, "session", MAX("active_ms") AS m FROM "analytics_events"
        WHERE ${inDay} AND "type" = 'read' GROUP BY 1, 2) r GROUP BY 2
      UNION ALL SELECT 'searches', '*', COUNT(*) FROM "analytics_events" WHERE ${inDay} AND "type" = 'search'
      UNION ALL SELECT 'search_empty', "query", COUNT(*) FROM "analytics_events" WHERE ${inDay} AND "type" = 'search' AND "results" = 0 GROUP BY 2
      UNION ALL SELECT 'shares', COALESCE("network", '?'), COUNT(*) FROM "analytics_events" WHERE ${inDay} AND "type" = 'share' GROUP BY 2
      UNION ALL SELECT 'mcp', "tool", COUNT(*) FROM "analytics_events" WHERE ${inDay} AND "type" = 'mcp' GROUP BY 2
    ) t WHERE v > 0`)
}

export async function runAnalyticsRollup(payload: Payload, now = new Date()) {
  const db = payload.db as unknown as Db
  const lastDone = await payload.kv.get<string>(ROLLED_KEY)
  const [oldest] = rowsOf<{ at: string | Date | null }>(
    await db.drizzle.execute(sql`SELECT MIN("at") AS "at" FROM "analytics_events"`),
  )
  const oldestAt = oldest?.at ? new Date(oldest.at).toISOString() : null
  const days = daysToRoll(lastDone, oldestAt, now)
  for (const day of days) {
    await rollDay(db, day)
    await payload.kv.set(ROLLED_KEY, day)
  }
  const rawBefore = new Date(now.getTime() - RAW_DAYS * DAY).toISOString()
  const purged = rowsOf<{ id: string }>(
    await db.drizzle.execute(
      sql`DELETE FROM "analytics_events" WHERE "at" < ${rawBefore} RETURNING "id"`,
    ),
  ).length
  const dailyBefore = new Date(now)
  dailyBefore.setUTCMonth(dailyBefore.getUTCMonth() - DAILY_MONTHS)
  await db.drizzle.execute(
    sql`DELETE FROM "analytics_daily" WHERE "day" < ${dayOf(dailyBefore)}::date`,
  )
  return { rolled: days, purged }
}
