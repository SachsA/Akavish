// ─── Monitoring: the health of the week (2026-12-23) ─────────────────────────
// Monday from 9:00 in Paris, once a week, in the monitoring channel: what went
// out, whether the French and the index followed, the social posts, the
// month's AI spend against its budgets, and the alerts of the week.

import { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'
import { siteStats } from '../analytics/stats'
import { scoutConfig } from '../scout/config'
import { parisHour } from './checks'
import { growth, MEMORY_KEY, type MemorySample } from './memory'
import type { MonitorState } from './run'

const DAY = 86_400_000

/** "2026-W52", the ISO week. Pure, tested. */
export function isoWeek(now: Date): string {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()))
  const day = d.getUTCDay() || 7
  d.setUTCDate(d.getUTCDate() + 4 - day)
  const year = d.getUTCFullYear()
  const week = Math.ceil(((d.getTime() - Date.UTC(year, 0, 1)) / DAY + 1) / 7)
  return `${year}-W${String(week).padStart(2, '0')}`
}

/** Monday from 9:00 in Paris, once per week. Pure, tested. */
export function summaryDue(state: Pick<MonitorState, 'lastSummary'>, now: Date): boolean {
  const weekday = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Paris',
    weekday: 'short',
  }).format(now)
  return weekday === 'Mon' && parisHour(now) >= 9 && state.lastSummary !== isoWeek(now)
}

const SCOPES: Record<string, string> = {
  scout: 'scout muet',
  source: 'sources',
  index: 'index',
  translate: 'traductions',
  queue: 'files',
  social: 'réseaux',
  task: 'tâches',
  spend: 'dépenses',
  deploy: 'déploiements',
  github: 'jeton GitHub',
}

type Db = { drizzle: { execute: (q: unknown) => Promise<unknown> } }
const rowsOf = <T>(res: unknown): T[] =>
  ((res as { rows?: T[] }).rows ?? (Array.isArray(res) ? (res as T[]) : [])) as T[]

const pct = (n: number, of: number) => (of ? `${Math.round((100 * n) / of)} %` : '-')

export async function weeklySummary(
  payload: Payload,
  state: MonitorState,
  now: Date,
): Promise<string> {
  const since = new Date(now.getTime() - 7 * DAY).toISOString()
  const db = payload.db as unknown as Db

  const [art] = rowsOf<{ total: string; fr: string; indexed: string }>(
    await db.drizzle.execute(sql`
      SELECT COUNT(*) AS "total",
        COUNT(*) FILTER (WHERE a."fr_status" IN ('auto', 'edited')) AS "fr",
        COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM "article_chunks" c WHERE c."article_id" = a."id")) AS "indexed"
      FROM "articles" a
      WHERE a."status" = 'published' AND a."published_at" >= ${since}`),
  )
  const total = Number(art?.total ?? 0)

  const count = (collection: string, where: Record<string, unknown>) =>
    payload
      .count({ collection: collection as never, where: where as never, overrideAccess: true })
      .then((r) => r.totalDocs)
  const [found, drafted, published, rejected, posted, failedPosts] = await Promise.all([
    count('scout-stories', { firstSeenAt: { greater_than_equal: since } }),
    count('scout-stories', { draftedAt: { greater_than_equal: since } }),
    count('scout-stories', {
      and: [{ status: { equals: 'published' } }, { updatedAt: { greater_than_equal: since } }],
    }),
    count('scout-stories', {
      and: [{ status: { equals: 'rejected' } }, { updatedAt: { greater_than_equal: since } }],
    }),
    count('social-posts', { postedAt: { greater_than_equal: since } }),
    count('social-posts', {
      and: [{ status: { equals: 'failed' } }, { updatedAt: { greater_than_equal: since } }],
    }),
  ])

  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString()
  const spend = rowsOf<{ purpose: string | null; usd: string }>(
    await db.drizzle.execute(sql`
      SELECT "purpose", COALESCE(SUM("cost_usd"), 0) AS "usd" FROM "scout_usage"
      WHERE "created_at" >= ${monthStart} GROUP BY 1`),
  )
  const by = (p: string) =>
    spend.filter((s) => s.purpose === p).reduce((a, s) => a + Number(s.usd), 0)
  const all = spend.reduce((a, s) => a + Number(s.usd), 0)
  const apart = by('esport-desc') + by('social-x') + by('embeddings')
  const cfg = scoutConfig()

  // The audience of the 7 days (src/analytics/), when there is any yet.
  const audience = await siteStats(payload, 7, now).catch(() => null)
  const delta = (a: number, b: number) =>
    b ? ` (${a >= b ? '+' : ''}${Math.round(((a - b) / b) * 100)} %)` : ''
  const refs = audience?.refs ?? []
  const refTotal = refs.reduce((a, r) => a + r.views, 0)
  const top = audience?.topArticles[0]

  // The CMS's memory since its last start (memory.ts).
  const mem = growth((await payload.kv.get<MemorySample[]>(MEMORY_KEY).catch(() => null)) ?? [])

  // Monday: the week that just ended.
  const opened = Object.entries(state.prevWeek?.opened ?? {})
  const open = Object.values(state.open)

  return [
    `**Monitoring, la semaine** (7 derniers jours)`,
    ...(audience && audience.totals.views
      ? [
          `📈 Audience : ${audience.totals.visitors} visiteurs${delta(audience.totals.visitors, audience.previous.visitors)}, ${audience.totals.views} pages vues, ${audience.totals.returningVisitors} fidèles, articles lus jusqu'au bout ${Math.round(audience.totals.readRate * 100)} %`,
          ...(top
            ? [
                `🏆 Le plus lu : « ${top.title.slice(0, 80)} » (${top.views} vues, lu à ${Math.round(top.readRate * 100)} %)`,
              ]
            : []),
          ...(refTotal
            ? [
                `🧭 Arrivées : ${refs
                  .slice(0, 4)
                  .map((r) => `${r.ref} ${Math.round((100 * r.views) / refTotal)} %`)
                  .join(', ')}`,
              ]
            : []),
        ]
      : []),
    `📰 Articles publiés : ${total} · FR ${pct(Number(art?.fr ?? 0), total)} · indexés ${pct(Number(art?.indexed ?? 0), total)}`,
    `🛰️ Scout : ${found} sujets trouvés, ${drafted} rédigés, ${published} publiés, ${rejected} rejetés`,
    `📣 Réseaux : ${posted} posts envoyés, ${failedPosts} en échec`,
    `💸 IA ce mois : ${all.toFixed(2)} $ (scout ${(all - apart).toFixed(2)} $ sur ${cfg.monthlyBudgetUsd} $, descriptions esport ${by('esport-desc').toFixed(2)} $, embeddings ${by('embeddings').toFixed(2)} $, X ${by('social-x').toFixed(2)} $)`,
    ...(mem
      ? [
          `🧠 Mémoire du CMS, en ${mem.hours} h depuis son démarrage : ${mem.rss >= 0 ? '+' : ''}${mem.rss} Mo au total, dont ${mem.heap >= 0 ? '+' : ''}${mem.heap} Mo d'objets JavaScript`,
        ]
      : []),
    `🚨 Alertes de la semaine : ${opened.length ? opened.map(([s, n]) => `${SCOPES[s] ?? s} ${n}`).join(', ') : 'aucune'}`,
    open.length
      ? `🔴 Encore ouvertes : ${open.map((o) => o.text.slice(0, 80)).join(' · ')}`
      : '✅ Rien d’ouvert en ce moment',
  ].join('\n')
}

export async function sendWeeklySummary(
  payload: Payload,
  state: MonitorState,
  now: Date,
  send: (text: string) => Promise<void>,
) {
  await send(await weeklySummary(payload, state, now))
}
