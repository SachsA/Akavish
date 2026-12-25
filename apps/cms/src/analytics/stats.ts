// ─── Analytics: the numbers (2026-12-25) ─────────────────────────────────────
// One function for every place that shows them: the admin dashboard
// (components/admin/AnalyticsView.tsx), the private MCP's `site_stats`, and
// the Monday summary (monitoring/summary.ts). The last 1 to 90 days, from the
// raw events; the months before, from the daily totals (rollup.ts). What the
// site already keeps (follows, comments, newsletter, game lists, the scout's
// stories) is counted from its own tables, not tracked.

import { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'

const DAY = 86_400_000

type Db = { drizzle: { execute: (q: unknown) => Promise<unknown> } }
const rowsOf = <T>(res: unknown): T[] =>
  ((res as { rows?: T[] }).rows ?? (Array.isArray(res) ? (res as T[]) : [])) as T[]
const num = (v: unknown) => Number(v ?? 0) || 0

export interface ArticleStat {
  id: number
  title: string
  slug: string | null
  category: string | null
  views: number
  /** Sessions that opened it. */
  viewers: number
  /** Sessions that read it to the end. */
  reads: number
  readRate: number
  avgActiveSec: number
  scoutScore: number | null
}

export interface SiteStats {
  days: number
  from: string
  to: string
  totals: {
    views: number
    visitors: number
    sessions: number
    newVisitors: number
    /** Seen on at least two days of the period. */
    returningVisitors: number
    articleViews: number
    reads: number
    readRate: number
    avgActiveSec: number
    searches: number
    emptySearches: number
    shares: number
    mcpCalls: number
  }
  previous: { views: number; visitors: number }
  series: Array<{ day: string; views: number; visitors: number }>
  refs: Array<{ ref: string; views: number }>
  via: Array<{ via: string; views: number }>
  kinds: Array<{ kind: string; views: number }>
  devices: Array<{ device: string; views: number }>
  langs: Array<{ lang: string; views: number }>
  topArticles: ArticleStat[]
  searches: { top: Array<{ q: string; n: number }>; empty: Array<{ q: string; n: number }> }
  shares: Array<{ network: string; n: number }>
  mcp: Array<{ tool: string; n: number }>
  scout: {
    found: number
    drafted: number
    published: number
    /** Articles published in the period with a scout story, against the others. */
    scoutArticles: { articles: number; avgViews: number; readRate: number }
    otherArticles: { articles: number; avgViews: number; readRate: number }
    byScore: Array<{ band: string; articles: number; avgViews: number }>
  }
  engagement: {
    gameFollows: number
    esportFollows: number
    readerFollows: number
    comments: number
    newsletter: number
    gameListAdds: number
    bookmarks: number
  }
}

/** The period's bounds: the last `days` full days and today. Pure, tested. */
export function periodOf(days: number, now: Date): { from: Date; prevFrom: Date; days: number } {
  const d = Math.min(Math.max(Math.round(days) || 30, 1), 90)
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  const from = new Date(today - (d - 1) * DAY)
  return { from, prevFrom: new Date(from.getTime() - d * DAY), days: d }
}

const ratio = (a: number, b: number) => (b ? Math.round((1000 * a) / b) / 1000 : 0)

export async function siteStats(payload: Payload, days = 30, now = new Date()): Promise<SiteStats> {
  const db = payload.db as unknown as Db
  const q = <T>(query: unknown) => db.drizzle.execute(query).then((r) => rowsOf<T>(r))
  const { from, prevFrom, days: d } = periodOf(days, now)
  const f = from.toISOString()
  const inPeriod = sql`"at" >= ${f}`
  const views = sql`${inPeriod} AND "type" = 'view'`

  const [tot] = await q<Record<string, unknown>>(sql`
    SELECT
      COUNT(*) FILTER (WHERE "type" = 'view') AS "views",
      COUNT(DISTINCT "visitor") FILTER (WHERE "type" = 'view') AS "visitors",
      COUNT(DISTINCT "session") FILTER (WHERE "type" = 'view') AS "sessions",
      COUNT(DISTINCT "visitor") FILTER (WHERE "type" = 'view' AND "new_visitor") AS "new_visitors",
      COUNT(*) FILTER (WHERE "type" = 'view' AND "article_id" IS NOT NULL) AS "article_views",
      COUNT(DISTINCT ("session", "article_id")) FILTER (WHERE "type" = 'view' AND "article_id" IS NOT NULL) AS "article_viewers",
      COUNT(DISTINCT ("session", "article_id")) FILTER (WHERE "type" = 'read' AND "done") AS "reads",
      COUNT(*) FILTER (WHERE "type" = 'search') AS "searches",
      COUNT(*) FILTER (WHERE "type" = 'search' AND "results" = 0) AS "empty_searches",
      COUNT(*) FILTER (WHERE "type" = 'share') AS "shares",
      COUNT(*) FILTER (WHERE "type" = 'mcp') AS "mcp"
    FROM "analytics_events" WHERE ${inPeriod}`)
  const [ret] = await q<{ n: unknown }>(sql`
    SELECT COUNT(*) AS "n" FROM (
      SELECT "visitor" FROM "analytics_events" WHERE ${views}
      GROUP BY 1 HAVING COUNT(DISTINCT date_trunc('day', "at")) >= 2) v`)
  const [active] = await q<{ avg: unknown }>(sql`
    SELECT AVG(m) AS "avg" FROM (
      SELECT MAX("active_ms") AS m FROM "analytics_events"
      WHERE ${inPeriod} AND "type" = 'read' GROUP BY "session", "article_id") r`)
  const [prev] = await q<{ views: unknown; visitors: unknown }>(sql`
    SELECT COUNT(*) AS "views", COUNT(DISTINCT "visitor") AS "visitors" FROM "analytics_events"
    WHERE "type" = 'view' AND "at" >= ${prevFrom.toISOString()} AND "at" < ${f}`)

  const seriesRows = await q<{ day: string; views: unknown; visitors: unknown }>(sql`
    SELECT to_char(date_trunc('day', "at" AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS "day",
      COUNT(*) AS "views", COUNT(DISTINCT "visitor") AS "visitors"
    FROM "analytics_events" WHERE ${views} GROUP BY 1`)
  const byDay = new Map(seriesRows.map((r) => [r.day, r]))
  const series = Array.from({ length: d }, (_, i) => {
    const day = new Date(from.getTime() + i * DAY).toISOString().slice(0, 10)
    const r = byDay.get(day)
    return { day, views: num(r?.views), visitors: num(r?.visitors) }
  })

  const group = async (col: string, where = sql`TRUE`, limit = 12) =>
    q<{ k: string | null; n: unknown }>(sql`
      SELECT ${sql.raw(`"${col}"`)} AS "k", COUNT(*) AS "n" FROM "analytics_events"
      WHERE ${views} AND ${where} GROUP BY 1 ORDER BY 2 DESC LIMIT ${limit}`)
  const [refs, via, kinds, devices, langs] = await Promise.all([
    group('ref', sql`"entry"`),
    group('via', sql`"article_id" IS NOT NULL AND NOT "entry" AND "via" IS NOT NULL`),
    group('kind'),
    group('device'),
    group('lang'),
  ])

  const articles = await q<Record<string, unknown>>(sql`
    WITH v AS (
      SELECT "article_id" AS id, COUNT(*) AS views, COUNT(DISTINCT "session") AS viewers
      FROM "analytics_events" WHERE ${views} AND "article_id" IS NOT NULL GROUP BY 1),
    r AS (
      SELECT "article_id" AS id, COUNT(DISTINCT "session") FILTER (WHERE "done") AS reads,
        AVG(m) AS active FROM (
          SELECT "article_id", "session", BOOL_OR("done") AS "done", MAX("active_ms") AS m
          FROM "analytics_events" WHERE ${inPeriod} AND "type" = 'read' GROUP BY 1, 2) x
      GROUP BY 1)
    SELECT v.id, v.views, v.viewers, COALESCE(r.reads, 0) AS reads, COALESCE(r.active, 0) AS active,
      a."title", a."slug", a."category", s."score"
    FROM v LEFT JOIN r ON r.id = v.id
    LEFT JOIN "articles" a ON a."id" = v.id
    LEFT JOIN "scout_stories" s ON s."article_id" = v.id
    ORDER BY v.views DESC LIMIT 15`)
  const topArticles: ArticleStat[] = articles
    .filter((a) => a.title)
    .map((a) => ({
      id: num(a.id),
      title: String(a.title),
      slug: (a.slug as string | null) ?? null,
      category: (a.category as string | null) ?? null,
      views: num(a.views),
      viewers: num(a.viewers),
      reads: num(a.reads),
      readRate: ratio(num(a.reads), num(a.viewers)),
      avgActiveSec: Math.round(num(a.active) / 1000),
      scoutScore: a.score == null ? null : num(a.score),
    }))

  const pair = (col: string, type: string, extra = sql`TRUE`, limit = 10) =>
    q<{ k: string; n: unknown }>(sql`
      SELECT ${sql.raw(`"${col}"`)} AS "k", COUNT(*) AS "n" FROM "analytics_events"
      WHERE ${inPeriod} AND "type" = ${type} AND ${extra} AND ${sql.raw(`"${col}"`)} IS NOT NULL
      GROUP BY 1 ORDER BY 2 DESC LIMIT ${limit}`)
  const [topQ, emptyQ, shares, mcp] = await Promise.all([
    pair('query', 'search'),
    pair('query', 'search', sql`"results" = 0`),
    pair('network', 'share'),
    pair('tool', 'mcp'),
  ])

  // The scout, end to end: stories found and drafted in the period; the
  // articles published in it, read like the others or not.
  const count = (collection: string, where: Record<string, unknown>) =>
    payload
      .count({ collection: collection as never, where: where as never, overrideAccess: true })
      .then((r) => r.totalDocs)
  const since = { greater_than_equal: f }
  const pub = await q<{ score: unknown; views: unknown; viewers: unknown; reads: unknown }>(sql`
    WITH v AS (
      SELECT "article_id" AS id, COUNT(*) AS views, COUNT(DISTINCT "session") AS viewers
      FROM "analytics_events" WHERE "type" = 'view' AND "article_id" IS NOT NULL AND "at" >= ${f} GROUP BY 1),
    r AS (
      SELECT "article_id" AS id, COUNT(DISTINCT "session") AS reads
      FROM "analytics_events" WHERE "type" = 'read' AND "done" AND "at" >= ${f} GROUP BY 1)
    SELECT s."score", COALESCE(v.views, 0) AS views, COALESCE(v.viewers, 0) AS viewers, COALESCE(r.reads, 0) AS reads
    FROM "articles" a
    LEFT JOIN "scout_stories" s ON s."article_id" = a."id"
    LEFT JOIN v ON v.id = a."id" LEFT JOIN r ON r.id = a."id"
    WHERE a."status" = 'published' AND a."published_at" >= ${f}`)
  const summarize = (rows: typeof pub) => {
    const views = rows.reduce((a, r) => a + num(r.views), 0)
    return {
      articles: rows.length,
      avgViews: rows.length ? Math.round(views / rows.length) : 0,
      readRate: ratio(
        rows.reduce((a, r) => a + num(r.reads), 0),
        rows.reduce((a, r) => a + num(r.viewers), 0),
      ),
    }
  }
  const scoutRows = pub.filter((r) => r.score != null)
  const bands: Array<[string, number, number]> = [
    ['60-69', 0, 70],
    ['70-79', 70, 80],
    ['80-89', 80, 90],
    ['90+', 90, 1000],
  ]

  const [
    found,
    drafted,
    published,
    gameFollows,
    esportFollows,
    readerFollows,
    comments,
    newsletter,
    gameListAdds,
    bookmarks,
  ] = await Promise.all([
    count('scout-stories', { firstSeenAt: since }),
    count('scout-stories', { draftedAt: since }),
    Promise.resolve(scoutRows.length),
    count('game-follows', { createdAt: since }),
    count('esport-follows', { createdAt: since }),
    count('reader-follows', { createdAt: since }),
    count('comments', { createdAt: since }),
    count('subscribers', { confirmedAt: since }),
    count('game-entries', { createdAt: since }),
    count('bookmarks', { createdAt: since }),
  ])

  const viewsTotal = num(tot?.views)
  return {
    days: d,
    from: f,
    to: now.toISOString(),
    totals: {
      views: viewsTotal,
      visitors: num(tot?.visitors),
      sessions: num(tot?.sessions),
      newVisitors: num(tot?.new_visitors),
      returningVisitors: num(ret?.n),
      articleViews: num(tot?.article_views),
      reads: num(tot?.reads),
      readRate: ratio(num(tot?.reads), num(tot?.article_viewers)),
      avgActiveSec: Math.round(num(active?.avg) / 1000),
      searches: num(tot?.searches),
      emptySearches: num(tot?.empty_searches),
      shares: num(tot?.shares),
      mcpCalls: num(tot?.mcp),
    },
    previous: { views: num(prev?.views), visitors: num(prev?.visitors) },
    series,
    refs: refs.map((r) => ({ ref: r.k ?? 'direct', views: num(r.n) })),
    via: via.map((r) => ({ via: r.k ?? '?', views: num(r.n) })),
    kinds: kinds.map((r) => ({ kind: r.k ?? 'other', views: num(r.n) })),
    devices: devices.map((r) => ({ device: r.k ?? '?', views: num(r.n) })),
    langs: langs.map((r) => ({ lang: r.k ?? '?', views: num(r.n) })),
    topArticles,
    searches: {
      top: topQ.map((r) => ({ q: r.k, n: num(r.n) })),
      empty: emptyQ.map((r) => ({ q: r.k, n: num(r.n) })),
    },
    shares: shares.map((r) => ({ network: r.k, n: num(r.n) })),
    mcp: mcp.map((r) => ({ tool: r.k, n: num(r.n) })),
    scout: {
      found,
      drafted,
      published,
      scoutArticles: summarize(scoutRows),
      otherArticles: summarize(pub.filter((r) => r.score == null)),
      byScore: bands.map(([band, lo, hi]) => {
        const rows = scoutRows.filter((r) => num(r.score) >= lo && num(r.score) < hi)
        return { band, articles: rows.length, avgViews: summarize(rows).avgViews }
      }),
    },
    engagement: {
      gameFollows,
      esportFollows,
      readerFollows,
      comments,
      newsletter,
      gameListAdds,
      bookmarks,
    },
  }
}

/** Views per month from the daily totals (the dashboard's year). */
export async function monthlyViews(payload: Payload, months = 12, now = new Date()) {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (months - 1), 1))
  const rows = rowsOf<{ m: string; v: unknown }>(
    await (payload.db as unknown as Db).drizzle.execute(sql`
      SELECT to_char("day", 'YYYY-MM') AS "m", SUM("value") AS "v" FROM "analytics_daily"
      WHERE "metric" = 'views' AND "dim" = '*' AND "day" >= ${start.toISOString().slice(0, 10)}::date
      GROUP BY 1`),
  )
  const by = new Map(rows.map((r) => [r.m, num(r.v)]))
  return Array.from({ length: months }, (_, i) => {
    const m = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + i, 1))
      .toISOString()
      .slice(0, 7)
    return { month: m, views: by.get(m) ?? 0 }
  })
}
