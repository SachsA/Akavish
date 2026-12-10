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
// Each release is logged and said in the scout's Discord channel.
// GET /api/jobs/health (editors): what's waiting, running or stuck.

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
] as const

/** How long a run may last while this server still holds it. */
export const MAX_AGE_MS: Record<string, number> = {
  esportCompetitions: 2 * 3600_000,
  // 25 games, ~6 requests each, IGDB at 4 a second.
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
}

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
  if (!job.processing && !job.hasError) {
    if (!scheduled) return null
    const due = Date.parse(job.waitUntil ?? job.updatedAt)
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
  const done: Array<{ id: number | string; task: string; action: 'delete' | 'requeue' }> = []
  for (const job of docs as unknown as JobRow[]) {
    const action = verdict(job, now, opts.bootAt ?? BOOT_AT)
    if (!action) continue
    const task = job.taskSlug ?? '?'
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
      since: job.updatedAt,
    })
    done.push({ id: job.id, task, action })
  }
  if (done.length && opts.notify) {
    const list = done
      .map((d) => `${d.task} (${d.action === 'delete' ? 'relancé' : 'remis en file'})`)
      .join(', ')
    await opts
      .notify(`🔧 **Jobs** : coupés par un redéploiement, débloqués : ${list}`)
      .catch(() => undefined)
  }
  return done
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
  }
  return Response.json({ bootAt: BOOT_AT.toISOString(), tasks: byTask })
}
