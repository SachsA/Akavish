// ─── Monitoring: the checks (2026-12-23) ─────────────────────────────────────
// Each check looks at one thing that can stop without an error and returns
// what's wrong now (`findings`), or null when it can't say this time (quiet
// hours, not its turn, an API down): then its open alerts stay as they are.
// src/monitoring/run.ts turns the findings into Discord lines.

import { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'
import { BOOT_AT, SCHEDULED_TASKS } from '../lib/job-watchdog'
import { isLiveArticle } from '../lib/translate'
import { scoutConfig } from '../scout/config'
import { EMBED_MODEL } from '../search/semantic-index'

export interface Finding {
  /** Stable within its scope: the same problem keeps the same key. */
  key: string
  text: string
}
export interface CheckResult {
  scope: string
  findings: Finding[]
}

const MIN = 60_000
const HOUR = 60 * MIN
const DAY = 24 * HOUR

type Db = { drizzle: { execute: (q: unknown) => Promise<unknown> } }
const rowsOf = <T>(res: unknown): T[] =>
  ((res as { rows?: T[] }).rows ?? (Array.isArray(res) ? (res as T[]) : [])) as T[]
const db = (payload: Payload) => payload.db as unknown as Db

/** "3 h 20", "12 min", "2 j". Pure, tested. */
export function duration(ms: number): string {
  const m = Math.max(1, Math.round(ms / MIN))
  if (m < 60) return `${m} min`
  const h = Math.floor(m / 60)
  if (h < 48) return m % 60 ? `${h} h ${String(m % 60).padStart(2, '0')}` : `${h} h`
  return `${Math.round(h / 24)} j`
}

/** The hour in Paris (0-23). Pure, tested. */
export function parisHour(now: Date): number {
  return Number(
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', hour: '2-digit', hour12: false })
      .format(now)
      .slice(0, 2),
  )
}

const quote = (s: string, n = 60) => {
  const one = s.replace(/\s+/g, ' ').trim()
  return `« ${one.length > n ? `${one.slice(0, n - 1)}…` : one} »`
}

// ─── A. The pipelines ────────────────────────────────────────────────────────

/** The scout collects nothing for 2 hours, between 7:00 and 23:00 in Paris. */
export const SCOUT_QUIET_MS = 2 * HOUR

export async function scoutQuiet(payload: Payload, now: Date): Promise<CheckResult | null> {
  const scope = 'scout'
  if (!scoutConfig().enabled) return { scope, findings: [] }
  const settings = (await payload.findGlobal({
    slug: 'scout-settings',
    overrideAccess: true,
  })) as unknown as { paused?: boolean | null }
  // Paused (by hand or by the budget, which says so itself).
  if (settings.paused) return { scope, findings: [] }
  const h = parisHour(now)
  if (h < 7 || h >= 23) return null
  const { docs } = await payload.find({
    collection: 'scout-items',
    sort: '-createdAt',
    limit: 1,
    depth: 0,
    overrideAccess: true,
    select: { createdAt: true } as never,
  })
  const last = (docs[0] as unknown as { createdAt?: string } | undefined)?.createdAt
  const since = last ? now.getTime() - Date.parse(last) : Infinity
  if (since < SCOUT_QUIET_MS) return { scope, findings: [] }
  return {
    scope,
    findings: [
      {
        key: 'quiet',
        text: `Scout muet : aucun nouvel article collecté ${last ? `depuis ${duration(since)}` : 'du tout'} (sources mortes, flux cassés ?)`,
      },
    ],
  }
}

/** A source failing 5 reads in a row, or not read for a day (2 for the slow ones). */
export const SOURCE_FAILURES = 5

export async function sourcesDown(payload: Payload, now: Date): Promise<CheckResult | null> {
  const scope = 'source'
  if (!scoutConfig().enabled) return { scope, findings: [] }
  const { docs } = await payload.find({
    collection: 'scout-sources',
    where: { active: { equals: true } },
    pagination: false,
    limit: 0,
    depth: 0,
    overrideAccess: true,
  })
  const findings: Finding[] = []
  for (const s of docs as unknown as Array<{
    id: number
    name: string
    cadence?: string | null
    lastFetchedAt?: string | null
    lastStatus?: string | null
    consecutiveFailures?: number | null
  }>) {
    const fails = s.consecutiveFailures ?? 0
    if (fails >= SOURCE_FAILURES) {
      findings.push({
        key: String(s.id),
        text: `Source ${quote(s.name, 40)} en échec ${fails} fois de suite${s.lastStatus ? ` : ${s.lastStatus.slice(0, 120)}` : ''}`,
      })
      continue
    }
    const max = s.cadence === 'fast' || s.cadence === 'normal' ? DAY : 2 * DAY
    const read = s.lastFetchedAt ? Date.parse(s.lastFetchedAt) : NaN
    if (Number.isFinite(read) && now.getTime() - read > max) {
      findings.push({
        key: String(s.id),
        text: `Source ${quote(s.name, 40)} pas lue depuis ${duration(now.getTime() - read)}`,
      })
    }
  }
  return { scope, findings }
}

/** Published articles waiting for the semantic index for more than 15 minutes. */
export const INDEX_LATE_MS = 15 * MIN

export async function indexLate(payload: Payload, now: Date): Promise<CheckResult | null> {
  const scope = 'index'
  if (!process.env.VOYAGE_API_KEY) return { scope, findings: [] }
  const before = new Date(now.getTime() - INDEX_LATE_MS).toISOString()
  const rows = rowsOf<{ id: number; title: string }>(
    await db(payload).drizzle.execute(sql`
      SELECT a."id", a."title" FROM "articles" a
      WHERE a."status" = 'published' AND a."updated_at" < ${before}
        AND NOT EXISTS (
          SELECT 1 FROM "article_chunks" c
          WHERE c."article_id" = a."id" AND c."model" = ${EMBED_MODEL}
            AND c."checked_at" >= a."updated_at")
      ORDER BY a."updated_at" DESC
      LIMIT 50`),
  )
  if (!rows.length) return { scope, findings: [] }
  return {
    scope,
    findings: [
      {
        key: 'late',
        text: `Recherche sémantique en retard : ${rows.length >= 50 ? '50+' : rows.length} article(s) pas indexé(s) depuis plus de 15 min, dont ${quote(rows[0].title)} (Voyage : clé, quota, carte ?)`,
      },
    ],
  }
}

/** Articles published in the last week without their French after 30 minutes. */
export const TRANSLATION_LATE_MS = 30 * MIN

export async function translationsLate(payload: Payload, now: Date): Promise<CheckResult | null> {
  const scope = 'translate'
  const { docs } = await payload.find({
    collection: 'articles',
    where: {
      and: [
        { status: { equals: 'published' } },
        {
          publishedAt: {
            greater_than: new Date(now.getTime() - 7 * DAY).toISOString(),
            less_than: new Date(now.getTime() - TRANSLATION_LATE_MS).toISOString(),
          },
        },
        {
          or: [{ 'fr.status': { exists: false } }, { 'fr.status': { in: ['pending', 'failed'] } }],
        },
      ],
    } as never,
    limit: 50,
    depth: 0,
    overrideAccess: true,
    select: { title: true, fr: true } as never,
  })
  const late: Array<{ title: string; failed: boolean }> = []
  for (const a of docs as unknown as Array<{
    id: number
    title: string
    fr?: { status?: string | null } | null
  }>) {
    // A live page is never translated while it's live.
    if (await isLiveArticle(payload, a.id)) continue
    late.push({ title: a.title, failed: a.fr?.status === 'failed' })
  }
  if (!late.length) return { scope, findings: [] }
  const failed = late.filter((l) => l.failed).length
  return {
    scope,
    findings: [
      {
        key: 'late',
        text: `Traduction FR en retard : ${late.length} article(s)${failed ? `, dont ${failed} en échec` : ''} (ex. ${quote(late[0].title)})`,
      },
    ],
  }
}

/** A queued job (a scheduled publication, a translation, a post…) 15 minutes past its time. */
export const QUEUE_LATE_MS = 15 * MIN

export async function queuesLate(payload: Payload, now: Date): Promise<CheckResult | null> {
  const scope = 'queue'
  const { docs } = await payload.find({
    collection: 'payload-jobs',
    where: {
      and: [
        { completedAt: { exists: false } },
        { processing: { equals: false } },
        { hasError: { not_equals: true } },
        { taskSlug: { not_in: [...SCHEDULED_TASKS] } },
      ],
    } as never,
    limit: 500,
    depth: 0,
    overrideAccess: true,
    select: { taskSlug: true, waitUntil: true, createdAt: true, queue: true } as never,
  })
  const byTask = new Map<string, { count: number; oldest: number }>()
  for (const j of docs as unknown as Array<{
    taskSlug?: string | null
    waitUntil?: string | null
    createdAt: string
  }>) {
    const due = Date.parse(j.waitUntil ?? j.createdAt)
    if (!Number.isFinite(due) || due > now.getTime() - QUEUE_LATE_MS) continue
    const task = j.taskSlug ?? '?'
    const t = byTask.get(task) ?? { count: 0, oldest: due }
    t.count++
    t.oldest = Math.min(t.oldest, due)
    byTask.set(task, t)
  }
  return {
    scope,
    findings: [...byTask].map(([task, t]) => ({
      key: task,
      text: `File bloquée : ${t.count} job(s) ${task} en attente depuis ${duration(now.getTime() - t.oldest)}`,
    })),
  }
}

/** A social post stuck "processing" for 20 minutes, or "queued" for 30. */
export async function socialStuck(payload: Payload, now: Date): Promise<CheckResult | null> {
  const scope = 'social'
  const ago = (ms: number) => new Date(now.getTime() - ms).toISOString()
  const { docs } = await payload.find({
    collection: 'social-posts' as never,
    where: {
      or: [
        {
          and: [{ status: { equals: 'processing' } }, { updatedAt: { less_than: ago(20 * MIN) } }],
        },
        { and: [{ status: { equals: 'queued' } }, { updatedAt: { less_than: ago(30 * MIN) } }] },
      ],
    } as never,
    limit: 50,
    depth: 1,
    overrideAccess: true,
  })
  return {
    scope,
    findings: (
      docs as unknown as Array<{
        network: string
        status: string
        updatedAt: string
        article?: { id: number; title?: string } | number | null
      }>
    ).map((r) => {
      const art = typeof r.article === 'object' && r.article ? r.article : null
      const id = art?.id ?? r.article
      return {
        key: `${id}:${r.network}`,
        text: `Réseaux : ${r.network} bloqué en « ${r.status} » depuis ${duration(now.getTime() - Date.parse(r.updatedAt))}${art?.title ? ` pour ${quote(art.title)}` : ''}`,
      }
    }),
  }
}

/**
 * The scheduled tasks' last success (kv `monitoring:ok:<task>`, written by
 * their `onSuccess`): one silent for longer than this is stuck or failing.
 */
export const TASK_SILENT_MS: Record<string, number> = {
  scoutTick: 30 * MIN,
  esportSync: 40 * MIN,
  semanticIndex: 15 * MIN,
  esportDescriptions: 40 * MIN,
  gameDetails: 75 * MIN,
  esportCompetitions: 4 * HOUR,
  gameReleaseAlerts: 26 * HOUR,
  analyticsRollup: 26 * HOUR,
  monitoring: 20 * MIN,
}
export const okKey = (task: string) => `monitoring:ok:${task}`

export async function tasksSilent(payload: Payload, now: Date): Promise<CheckResult | null> {
  const scope = 'task'
  const findings: Finding[] = []
  for (const [task, max] of Object.entries(TASK_SILENT_MS)) {
    if (task === 'monitoring') continue // it's this run
    const last = await payload.kv.get<string>(okKey(task))
    // Never seen: counted from this server's start.
    const at = last ? Date.parse(last) : BOOT_AT.getTime()
    if (now.getTime() - at > max)
      findings.push({
        key: task,
        text: `Tâche ${task} muette : pas de passage réussi depuis ${duration(now.getTime() - at)}${last ? '' : ' (depuis le démarrage)'}`,
      })
  }
  return { scope, findings }
}

// ─── C. The costs ────────────────────────────────────────────────────────────

/** Today's spend (UTC) against the 7 days before. Pure, tested. */
export function spendSpike(today: number, previous: number[]): boolean {
  const avg = previous.length ? previous.reduce((a, b) => a + b, 0) / previous.length : 0
  return today >= 2 && today > Math.max(2 * avg, avg + 2)
}

export async function spendDays(payload: Payload, now: Date, days = 8): Promise<number[]> {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  const from = new Date(start.getTime() - (days - 1) * DAY)
  const rows = rowsOf<{ day: string; usd: string | number }>(
    await db(payload).drizzle.execute(sql`
      SELECT to_char(date_trunc('day', "created_at" AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS "day",
             COALESCE(SUM("cost_usd"), 0) AS "usd"
      FROM "scout_usage" WHERE "created_at" >= ${from.toISOString()}
      GROUP BY 1`),
  )
  const by = new Map(rows.map((r) => [r.day, Number(r.usd) || 0]))
  // Oldest first, today last.
  return Array.from({ length: days }, (_, i) => {
    const d = new Date(from.getTime() + i * DAY).toISOString().slice(0, 10)
    return by.get(d) ?? 0
  })
}

export async function spend(payload: Payload, now: Date): Promise<CheckResult | null> {
  const scope = 'spend'
  const days = await spendDays(payload, now)
  const today = days[days.length - 1]
  const previous = days.slice(0, -1)
  if (!spendSpike(today, previous)) return { scope, findings: [] }
  const avg = previous.reduce((a, b) => a + b, 0) / previous.length
  return {
    scope,
    findings: [
      {
        key: now.toISOString().slice(0, 10),
        text: `Dépense IA qui s'emballe : ${today.toFixed(2)} $ aujourd'hui (UTC), contre ${avg.toFixed(2)} $ par jour en moyenne sur 7 jours`,
      },
    ],
  }
}
