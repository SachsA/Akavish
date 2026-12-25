// ─── Analytics: what the site sends (2026-12-25) ─────────────────────────────
// Our own audience measurement, in our Postgres (`analytics_events`, outside
// Payload's schema; migration 20261225_*_analytics). The web's tracker
// (apps/web/src/lib/analytics-client.ts) batches a page's events and sends
// them to its /api/e, which forwards them here with READER_API_SECRET.
//
// Within the CNIL's exemption for audience measurement: a random visitor id
// kept in the browser (renewed every 13 months), never linked to a Clerk
// account, no IP, no third party; raw events kept 90 days, then daily totals
// (rollup.ts). The signed-in reader's Clerk id comes along only to leave out
// staff (owner, admin, author): it's never stored.

import { sql } from '@payloadcms/db-postgres'
import type { Payload, PayloadHandler } from 'payload'
import { checkSecret } from '../lib/readers'

export const EVENT_TYPES = ['view', 'read', 'search', 'share', 'mcp'] as const
export type EventType = (typeof EVENT_TYPES)[number]
export const STAFF_ROLES = ['owner', 'admin', 'author']
const MAX_EVENTS = 50

/** A row of `analytics_events`, as cleaned from what a browser sent. */
export interface EventRow {
  type: EventType
  visitor: string | null
  session: string | null
  path: string | null
  kind: string | null
  articleId: number | null
  lang: string | null
  ref: string | null
  via: string | null
  device: string | null
  newVisitor: boolean | null
  entry: boolean | null
  depth: number | null
  activeMs: number | null
  done: boolean | null
  query: string | null
  results: number | null
  network: string | null
  tool: string | null
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const WORD = /^[a-z0-9][a-z0-9._-]{0,39}$/

const str = (v: unknown, max: number): string | null =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null
const word = (v: unknown): string | null => {
  const s = typeof v === 'string' ? v.trim().toLowerCase() : ''
  return WORD.test(s) ? s : null
}
const int = (v: unknown, min: number, max: number): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(Math.max(Math.round(v), min), max) : null
const bool = (v: unknown): boolean | null => (typeof v === 'boolean' ? v : null)

/** One event from the browser, cleaned, or null to drop it. Pure, tested. */
export function cleanEvent(raw: unknown): EventRow | null {
  if (!raw || typeof raw !== 'object') return null
  const e = raw as Record<string, unknown>
  const type = EVENT_TYPES.find((t) => t === e.t)
  if (!type) return null
  const visitor = typeof e.vid === 'string' && UUID.test(e.vid) ? e.vid.toLowerCase() : null
  // Every browser event has its visitor; only the server's (MCP) has none.
  if (!visitor && type !== 'mcp') return null
  const path = str(e.path, 300)
  const row: EventRow = {
    type,
    visitor,
    session: typeof e.sid === 'string' && /^[a-z0-9]{8,32}$/i.test(e.sid) ? e.sid : null,
    path: path && path.startsWith('/') ? path.split(/[?#]/)[0] : null,
    kind: word(e.kind),
    articleId: int(e.article, 1, 2_147_483_647),
    lang: e.lang === 'fr' || e.lang === 'en' ? e.lang : null,
    ref: word(e.ref),
    via: word(e.via),
    device: e.device === 'mobile' || e.device === 'desktop' ? e.device : null,
    newVisitor: bool(e.newVisitor),
    entry: bool(e.entry),
    depth: int(e.depth, 0, 100),
    activeMs: int(e.activeMs, 0, 4 * 3600_000),
    done: bool(e.done),
    query: type === 'search' ? (str(e.q, 100)?.toLowerCase() ?? null) : null,
    results: int(e.n, 0, 100_000),
    network: word(e.net),
    tool: word(e.tool),
  }
  if (type === 'view' && !row.path) return null
  if ((type === 'read' || type === 'share') && !row.articleId) return null
  if (type === 'search' && !row.query) return null
  if (type === 'mcp' && !row.tool) return null
  return row
}

type Db = { drizzle: { execute: (q: unknown) => Promise<unknown> } }
const rowsOf = <T>(res: unknown): T[] =>
  ((res as { rows?: T[] }).rows ?? (Array.isArray(res) ? (res as T[]) : [])) as T[]

export async function insertEvents(
  payload: Payload,
  rows: EventRow[],
  at = new Date(),
): Promise<number> {
  if (!rows.length) return 0
  const db = payload.db as unknown as Db
  const values = rows.map(
    (r) => sql`(${at.toISOString()}, ${r.type}, ${r.visitor}, ${r.session}, ${r.path}, ${r.kind},
      ${r.articleId}, ${r.lang}, ${r.ref}, ${r.via}, ${r.device}, ${r.newVisitor}, ${r.entry},
      ${r.depth}, ${r.activeMs}, ${r.done}, ${r.query}, ${r.results}, ${r.network}, ${r.tool})`,
  )
  await db.drizzle.execute(sql`
    INSERT INTO "analytics_events" ("at", "type", "visitor", "session", "path", "kind",
      "article_id", "lang", "ref", "via", "device", "new_visitor", "entry",
      "depth", "active_ms", "done", "query", "results", "network", "tool")
    VALUES ${sql.join(values, sql`, `)}`)
  return rows.length
}

// Staff, by Clerk id, for 10 minutes: one lookup per editor, not per page.
const staffCache = new Map<string, { staff: boolean; until: number }>()

export async function isStaff(
  payload: Payload,
  clerkId: string,
  now = Date.now(),
): Promise<boolean> {
  const hit = staffCache.get(clerkId)
  if (hit && hit.until > now) return hit.staff
  const { docs } = await payload.find({
    collection: 'readers',
    where: { clerkId: { equals: clerkId } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
    select: { role: true } as never,
  })
  const role = (docs[0] as unknown as { role?: string } | undefined)?.role
  const staff = !!role && STAFF_ROLES.includes(role)
  staffCache.set(clerkId, { staff, until: now + 10 * 60_000 })
  return staff
}

/**
 * POST /api/reader-api/analytics { events, clerkId? } (READER_API_SECRET):
 * a page's events. A staff account's are dropped and the answer says
 * `staff: true`, so the browser stops sending.
 */
export const analyticsIngestHandler: PayloadHandler = async (req) => {
  const denied = checkSecret(req.headers)
  if (denied) return denied
  const body = (await req.json?.().catch(() => null)) as {
    events?: unknown
    clerkId?: unknown
  } | null
  const events = Array.isArray(body?.events) ? body.events.slice(0, MAX_EVENTS) : []
  const clerkId = typeof body?.clerkId === 'string' ? body.clerkId.slice(0, 64) : null
  if (clerkId && (await isStaff(req.payload, clerkId)))
    return Response.json({ staff: true, stored: 0 })
  const rows = events.map(cleanEvent).filter((r): r is EventRow => r !== null)
  const stored = await insertEvents(req.payload, rows)
  return Response.json({ stored })
}

/** Events since `from`, newest first (tests, the stats). */
export async function eventsSince(
  payload: Payload,
  from: Date,
): Promise<Array<Record<string, unknown>>> {
  return rowsOf(
    await (payload.db as unknown as Db).drizzle.execute(
      sql`SELECT * FROM "analytics_events" WHERE "at" >= ${from.toISOString()} ORDER BY "at" DESC`,
    ),
  )
}
