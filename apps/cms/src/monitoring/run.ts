// ─── Monitoring: the run (2026-12-23) ────────────────────────────────────────
// The `monitoring` task, every 5 minutes: every check (checks.ts, deploy.ts),
// then one Discord message in the monitoring channel with what's new (🔴),
// still wrong 6 hours later (🔴 toujours), and back to normal (✅). The open
// alerts live in Payload's key-value store (`monitoring:state`). Then a ping
// to healthchecks.io (HEALTHCHECK_JOBS_URL): if the CMS or its jobs stop,
// the pings stop and healthchecks.io says so. On Monday morning, the health
// of the week (summary.ts).

import type { Payload, PayloadHandler } from 'payload'
import { BOOT_AT } from '../lib/job-watchdog'
import {
  type CheckResult,
  duration,
  indexLate,
  okKey,
  queuesLate,
  scoutQuiet,
  socialStuck,
  sourcesDown,
  spend,
  tasksSilent,
  translationsLate,
} from './checks'
import { deployDrift } from './deploy'
import { growth, MEMORY_KEY, memoryNow, sampleMemory, type MemorySample } from './memory'
import { notifyOps } from './notify'
import { isoWeek, sendWeeklySummary, summaryDue } from './summary'

export const STATE_KEY = 'monitoring:state'
/** An alert still open is said again after this. */
export const REPEAT_MS = 6 * 3600_000
const DEPLOY_EVERY_MS = 10 * 60_000

export interface OpenAlert {
  since: string
  said: string
  text: string
}
export interface MonitorState {
  open: Record<string, OpenAlert>
  /** Alerts opened this ISO week, per scope (the Monday summary). */
  week?: { id: string; opened: Record<string, number> }
  /** The week before, for the Monday summary (the new week starts that day). */
  prevWeek?: { id: string; opened: Record<string, number> }
  lastSummary?: string
  lastDeployCheck?: string
}

/**
 * What to say, and the state after. A scope that wasn't checked this time
 * (null result) keeps its open alerts. Pure, tested.
 */
export function diffAlerts(
  state: MonitorState,
  results: CheckResult[],
  now: Date,
  repeatMs = REPEAT_MS,
): { lines: string[]; state: MonitorState } {
  const open = { ...state.open }
  const rolled = state.week && state.week.id !== isoWeek(now)
  const prevWeek = rolled ? state.week : state.prevWeek
  const week: { id: string; opened: Record<string, number> } =
    state.week && !rolled
      ? { ...state.week, opened: { ...state.week.opened } }
      : { id: isoWeek(now), opened: {} }
  const lines: string[] = []
  const at = now.toISOString()
  for (const r of results) {
    const keys = new Set<string>()
    for (const f of r.findings) {
      const key = `${r.scope}:${f.key}`
      keys.add(key)
      const was = open[key]
      if (!was) {
        open[key] = { since: at, said: at, text: f.text }
        week.opened[r.scope] = (week.opened[r.scope] ?? 0) + 1
        lines.push(`🔴 ${f.text}`)
      } else if (now.getTime() - Date.parse(was.said) >= repeatMs) {
        open[key] = { ...was, said: at, text: f.text }
        lines.push(
          `🔴 Toujours (depuis ${duration(now.getTime() - Date.parse(was.since))}) : ${f.text}`,
        )
      } else {
        open[key] = { ...was, text: f.text }
      }
    }
    for (const [key, was] of Object.entries(open)) {
      if (!key.startsWith(`${r.scope}:`) || keys.has(key)) continue
      delete open[key]
      lines.push(
        `✅ Rétabli (après ${duration(now.getTime() - Date.parse(was.since))}) : ${was.text}`,
      )
    }
  }
  return { lines, state: { ...state, open, week, ...(prevWeek ? { prevWeek } : {}) } }
}

/** Discord's 2,000 characters: lines grouped into messages. Pure, tested. */
export function messages(lines: string[], max = 1900): string[] {
  const out: string[] = []
  let cur = '**Monitoring**'
  for (const raw of lines) {
    const line = raw.length > max - 20 ? `${raw.slice(0, max - 21)}…` : raw
    if (cur.length + 1 + line.length > max) {
      out.push(cur)
      cur = '**Monitoring** (suite)'
    }
    cur += `\n${line}`
  }
  if (cur.includes('\n')) out.push(cur)
  return out
}

export interface MonitorDeps {
  now?: Date
  fetch?: (url: string, init?: RequestInit) => Promise<Response>
  send?: (text: string) => Promise<void>
  env?: Record<string, string | undefined>
}

export async function runMonitoring(payload: Payload, deps: MonitorDeps = {}) {
  const now = deps.now ?? new Date()
  const env = deps.env ?? process.env
  const send = deps.send ?? ((text: string) => notifyOps(payload, text))
  const state: MonitorState = (await payload.kv.get<MonitorState>(STATE_KEY)) ?? { open: {} }

  const checks: Array<[string, () => Promise<CheckResult | CheckResult[] | null>]> = [
    ['scout', () => scoutQuiet(payload, now)],
    ['sources', () => sourcesDown(payload, now)],
    ['index', () => indexLate(payload, now)],
    ['translate', () => translationsLate(payload, now)],
    ['queue', () => queuesLate(payload, now)],
    ['social', () => socialStuck(payload, now)],
    ['tasks', () => tasksSilent(payload, now)],
    ['spend', () => spend(payload, now)],
  ]
  const token = env.GITHUB_MONITOR_TOKEN
  const deployDue =
    !state.lastDeployCheck ||
    now.getTime() - Date.parse(state.lastDeployCheck) >= DEPLOY_EVERY_MS - 30_000
  if (token && deployDue) {
    state.lastDeployCheck = now.toISOString()
    checks.push([
      'deploy',
      () =>
        deployDrift({
          token,
          repo: env.GITHUB_REPO || 'SachsA/Akavish',
          webUrl: (env.WEB_URL || 'https://akavish.gg').replace(/\/+$/, ''),
          cmsSha: env.RAILWAY_GIT_COMMIT_SHA || undefined,
          fetch: deps.fetch,
          now,
        }),
    ])
  }

  const results: CheckResult[] = []
  const failed: string[] = []
  for (const [name, check] of checks) {
    try {
      const r = await check()
      if (r) results.push(...(Array.isArray(r) ? r : [r]))
    } catch (err) {
      failed.push(name)
      payload.logger.warn({ msg: '[monitoring] check failed', check: name, error: String(err) })
    }
  }

  const diff = diffAlerts(state, results, now)
  for (const text of messages(diff.lines)) await send(text).catch(() => undefined)

  let next = diff.state
  if (summaryDue(next, now)) {
    await sendWeeklySummary(payload, next, now, send).catch((err) =>
      payload.logger.warn({ msg: '[monitoring] weekly summary failed', error: String(err) }),
    )
    next = { ...next, lastSummary: isoWeek(now) }
  }
  await payload.kv.set(STATE_KEY, next)
  // One memory sample an hour (memory.ts): leak or allocator, the trend says.
  await sampleMemory(payload, now).catch(() => undefined)

  // Alive: healthchecks.io hears from us every 5 minutes.
  const ping = env.HEALTHCHECK_JOBS_URL
  if (ping)
    await (deps.fetch ?? fetch)(ping, {
      method: 'POST',
      body: failed.length ? `checks failed: ${failed.join(', ')}` : 'ok',
      signal: AbortSignal.timeout(10_000),
    }).catch(() => undefined)

  return { said: diff.lines.length, open: Object.keys(next.open).length, failed }
}

/** A scheduled task's `onSuccess`: its last good run, for `tasksSilent`. */
export const markOk =
  (task: string) =>
  async ({ req }: { req: { payload: Payload } }) => {
    await req.payload.kv.set(okKey(task), new Date().toISOString()).catch(() => undefined)
  }

/** GET /api/monitoring (editors): the open alerts and the tasks' last good runs. */
export const monitoringHandler: PayloadHandler = async (req) => {
  if (!req.user) return Response.json({ error: 'unauthorized' }, { status: 401 })
  const state = (await req.payload.kv.get<MonitorState>(STATE_KEY)) ?? { open: {} }
  const { TASK_SILENT_MS } = await import('./checks')
  const tasks: Record<string, string | null> = {}
  for (const task of Object.keys(TASK_SILENT_MS))
    tasks[task] = await req.payload.kv.get<string>(okKey(task))
  const samples = (await req.payload.kv.get<MemorySample[]>(MEMORY_KEY)) ?? []
  return Response.json(
    {
      bootAt: BOOT_AT.toISOString(),
      commit: process.env.RAILWAY_GIT_COMMIT_SHA ?? null,
      open: state.open,
      week: state.week ?? null,
      lastSummary: state.lastSummary ?? null,
      lastDeployCheck: state.lastDeployCheck ?? null,
      tasks,
      memory: memoryNow(),
      memoryGrowth: growth(samples),
      memorySamples: samples,
    },
    { headers: { 'cache-control': 'no-store' } },
  )
}
