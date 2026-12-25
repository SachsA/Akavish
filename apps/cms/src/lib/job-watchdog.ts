// ─── Jobs cut by a redeploy, released everywhere (2026-12-09) ────────────────
// A redeploy kills whatever job is running. Payload then keeps that job
// "processing" for ever:
//   - a scheduled task (the scout every 5 min, the esport sync every 10, the
//     descriptions, the competitions) is never scheduled again while it's
//     there: the scout stopped on 12-01, the descriptions on 12-02, the
//     esport sync from 12-07 17:20 to 12-09;
//   - a queued job (a translation, a draft, a social post, a scheduled
//     publication) is simply never run again.
// Every scheduled task's `beforeSchedule` calls `releaseCutJobs` (at most once
// a minute), and the server does it two minutes after it starts: a scheduled
// task's dead run is deleted (the scheduler makes a new one), a queued job's
// is put back in the queue to run again. "Dead": not touched since before
// this server started (once it has been up 2 minutes, the old one is gone),
// or for too long (20 minutes, 2 hours for the competitions' history). A
// scheduled task whose last run failed is dropped too (it blocks as much).
// A run still waiting for its time is never touched (12-09 fix), unless it is
// long past its time.
// Each release is logged and said in the scout's Discord channel, with why
// (2026-12-18, Alex: dozens of "coupés par un redéploiement" in a day without
// a redeploy, they were failed or slow runs): "coupé par un redéploiement"
// only when the server restarted since; "a échoué" with its error, "trop
// long" or "en retard" otherwise, at most once every 6 hours per task and
// reason (the log keeps them all).
// GET /api/jobs/health (editors): what's waiting, running or stuck, and the
// last errors.

import type { Payload, PayloadHandler } from 'payload'
import { isEditorUser } from '../access/roles'
import { STALE_MS, staleBefore } from '../scout/stale'

/** When this server started (a job older than that was cut by the redeploy). */
export const BOOT_AT = new Date()

/** The tasks Payload schedules itself (payload.config.ts `schedule`). */
export const SCHEDULED_TASKS = [
  'scoutTick',
  'esportSync',
  'esportDescriptions',
  'esportCompetitions',
  'gameDetails',
  'semanticIndex',
  'monitoring',
  'analyticsRollup',
] as const

/** How long a run may last while this server still holds it. */
export const MAX_AGE_MS: Record<string, number> = {
  esportCompetitions: 2 * 3600_000,
  // 60 games, ~3 s each.
  gameDetails: 30 * 60_000,
}

interface JobRow {
  id: number | string
  taskSlug?: string | null
  processing?: boolean | null
  hasError?: boolean | null
  completedAt?: string | null
  waitUntil?: string | null
  updatedAt: string
  createdAt?: string
  error?: unknown
  log?: Array<{ state?: string; error?: unknown }> | null
}

export type ReleaseReason = 'cut' | 'hung' | 'failed' | 'late'

/** Why a job `verdict` releases was left over. Pure, tested. */
export function reasonOf(job: JobRow, bootAt: Date): ReleaseReason {
  if (job.hasError && !job.processing) return 'failed'
  if (!job.processing) return 'late'
  return Date.parse(job.updatedAt) < bootAt.getTime() ? 'cut' : 'hung'
}

/** A job's error in a line (Payload keeps it in `error`, else in its log). Pure, tested. */
export function errorText(job: Pick<JobRow, 'error' | 'log'>): string | null {
  const pick = (e: unknown): string | null => {
    if (!e) return null
    if (typeof e === 'string') return e
    if (typeof e === 'object') {
      const o = e as { message?: unknown; name?: unknown; cancelled?: unknown }
      if (typeof o.message === 'string') return o.message
      if (o.cancelled) return 'cancelled'
      return JSON.stringify(e)
    }
    return String(e)
  }
  const fromLog = [...(job.log ?? [])].reverse().find((l) => l.error)?.error
  const text = pick(job.error) ?? pick(fromLog)
  return text ? text.replace(/\s+/g, ' ').trim().slice(0, 180) : null
}

const SAID: Record<ReleaseReason, string> = {
  cut: 'coupé par un redéploiement',
  hung: 'trop long (bloqué ?)',
  failed: 'a échoué',
  late: 'en retard',
}
/** Discord hears of a failed, slow or late run once every 6 hours per task and reason. */
const QUIET_MS = 6 * 3600_000
const lastSaid = new Map<string, number>()

/** What to do with an unfinished job, or null to leave it. Pure, tested. */
export function verdict(job: JobRow, now: Date, bootAt: Date): 'delete' | 'requeue' | null {
  if (job.completedAt) return null
  const task = job.taskSlug ?? ''
  const scheduled = (SCHEDULED_TASKS as readonly string[]).includes(task)
  const maxAge = MAX_AGE_MS[task] ?? STALE_MS
  // Waiting (never started, no error): a redeploy can't have cut it, the
  // runner takes it when its time comes, even one made before this server
  // started (on 12-09 the hourly competitions run, made at 10:23 for 11:23,
  // was dropped at 11:23 because it was older than the boot). Only a scheduled
  // run still waiting long after its time is left over.
  // "Due" is its time, or when it was made if later: after a run longer than
  // its period (the descriptions, a scout tick that drafts), Payload makes
  // the next run for the slot after the last one, already past; it runs at
  // the next minute. It used to be dropped as "en retard" (12-18 to 12-21,
  // several a day), the scheduler then making the next past slot.
  if (!job.processing && !job.hasError) {
    if (!scheduled) return null
    const due = Math.max(
      Date.parse(job.waitUntil ?? job.updatedAt),
      Date.parse(job.createdAt ?? job.updatedAt),
    )
    return due < now.getTime() - maxAge ? 'delete' : null
  }
  const dead = Date.parse(job.updatedAt) < staleBefore(now, bootAt, maxAge).getTime()
  if (!dead) return null
  // A scheduled task's run, cut or failed: it blocks the next ones.
  if (scheduled) return 'delete'
  return job.processing ? 'requeue' : null
}

let lastRun = 0

/**
 * Release the jobs a redeploy cut. Returns what it did. `notify` says it in
 * Discord (the scout's channel). At most once a minute unless `force`.
 */
export async function releaseCutJobs(
  payload: Payload,
  opts: {
    now?: Date
    bootAt?: Date
    force?: boolean
    notify?: (text: string) => Promise<void>
  } = {},
): Promise<Array<{ id: number | string; task: string; action: 'delete' | 'requeue' }>> {
  const now = opts.now ?? new Date()
  if (!opts.force && now.getTime() - lastRun < 60_000) return []
  lastRun = now.getTime()
  const { docs } = await payload.find({
    collection: 'payload-jobs',
    where: { completedAt: { exists: false } },
    limit: 500,
    depth: 0,
    pagination: false,
    overrideAccess: true,
  })
  const done: Array<{
    id: number | string
    task: string
    action: 'delete' | 'requeue'
    reason: ReleaseReason
    error: string | null
  }> = []
  for (const job of docs as unknown as JobRow[]) {
    const action = verdict(job, now, opts.bootAt ?? BOOT_AT)
    if (!action) continue
    const task = job.taskSlug ?? '?'
    const reason = reasonOf(job, opts.bootAt ?? BOOT_AT)
    const error = errorText(job)
    if (action === 'delete') {
      await payload.delete({ collection: 'payload-jobs', id: job.id, overrideAccess: true })
    } else {
      await payload.update({
        collection: 'payload-jobs',
        id: job.id,
        data: { processing: false } as never,
        overrideAccess: true,
      })
    }
    payload.logger.warn({
      msg: '[jobs] cut run released',
      task,
      job: job.id,
      action,
      reason,
      error,
      since: job.updatedAt,
    })
    done.push({ id: job.id, task, action, reason, error })
  }
  const lines = done
    .filter((d) => {
      if (d.reason === 'cut') return true
      const key = `${d.task}:${d.reason}`
      if (now.getTime() - (lastSaid.get(key) ?? 0) < QUIET_MS) return false
      lastSaid.set(key, now.getTime())
      return true
    })
    .map(
      (d) =>
        `${d.task} ${SAID[d.reason]} (${d.action === 'delete' ? 'relancé' : 'remis en file'})` +
        (d.error ? ` : ${d.error}` : ''),
    )
  if (lines.length && opts.notify) {
    await opts.notify(`🔧 **Jobs** : ${lines.join(' · ')}`).catch(() => undefined)
  }
  return done.map(({ id, task, action }) => ({ id, task, action }))
}

/** GET /api/jobs/health (editors): unfinished jobs by task, with their age. */
export const jobsHealthHandler: PayloadHandler = async (req) => {
  if (!isEditorUser(req.user)) return Response.json({ error: 'editors only' }, { status: 403 })
  const { docs } = await req.payload.find({
    collection: 'payload-jobs',
    where: { completedAt: { exists: false } },
    limit: 500,
    depth: 0,
    pagination: false,
    overrideAccess: true,
  })
  const now = new Date()
  const byTask: Record<
    string,
    {
      waiting: number
      running: number
      failed: number
      oldestMinutes: number
      wouldRelease: number
      lastError?: string | null
    }
  > = {}
  for (const j of docs as unknown as JobRow[]) {
    const t = (byTask[j.taskSlug ?? '?'] ??= {
      waiting: 0,
      running: 0,
      failed: 0,
      oldestMinutes: 0,
      wouldRelease: 0,
    })
    if (j.processing) t.running++
    else if (j.hasError) t.failed++
    else t.waiting++
    t.oldestMinutes = Math.max(
      t.oldestMinutes,
      Math.round((now.getTime() - Date.parse(j.updatedAt)) / 60_000),
    )
    if (verdict(j, now, BOOT_AT)) t.wouldRelease++
    if (j.hasError) t.lastError ??= errorText(j)
  }
  // The last day's failed runs, still there (the watchdog drops a scheduled
  // task's 20 minutes after; a queued job's stay).
  const { docs: failed } = await req.payload.find({
    collection: 'payload-jobs',
    where: {
      and: [
        { hasError: { equals: true } },
        { updatedAt: { greater_than: new Date(now.getTime() - 24 * 3600_000).toISOString() } },
      ],
    },
    sort: '-updatedAt',
    limit: 20,
    depth: 0,
    overrideAccess: true,
  })
  const errors = (failed as unknown as JobRow[]).map((j) => ({
    task: j.taskSlug ?? '?',
    at: j.updatedAt,
    error: errorText(j),
  }))
  return Response.json({ bootAt: BOOT_AT.toISOString(), tasks: byTask, errors })
}
