// ─── The CMS's memory, sampled (2026-12-25) ──────────────────────────────────
// Railway's graphs showed the memory floor climbing from ~1 GB to ~2 GB over
// two weeks between deploys. Two very different causes look the same there:
// JavaScript objects that are never freed (the heap grows: a real leak to
// find in the code), or memory Node's allocator keeps after the native work
// (sharp/libvips resizing images, fonts and card drawing) without the heap
// growing (fixed by a setting, e.g. MALLOC_ARENA_MAX=2, not by code). One
// sample an hour (the monitoring run), kept two weeks in Payload's key-value
// store, tells them apart: GET /api/monitoring → memory.

import type { Payload } from 'payload'
import { BOOT_AT } from '../lib/job-watchdog'

export const MEMORY_KEY = 'monitoring:memory'
const EVERY_MS = 3600_000
const KEEP = 14 * 24

export interface MemorySample {
  at: string
  /** This server's start: the samples reset with each deploy. */
  boot: string
  /** Megabytes. */
  rss: number
  heapUsed: number
  heapTotal: number
  external: number
}

const mb = (n: number) => Math.round(n / 1048576)

export function memoryNow(now = new Date()): MemorySample {
  const m = process.memoryUsage()
  return {
    at: now.toISOString(),
    boot: BOOT_AT.toISOString(),
    rss: mb(m.rss),
    heapUsed: mb(m.heapUsed),
    heapTotal: mb(m.heapTotal),
    external: mb(m.external),
  }
}

/** Adds a sample if the last one is an hour old. Pure, tested. */
export function withSample(
  samples: MemorySample[],
  sample: MemorySample,
  keep = KEEP,
): MemorySample[] {
  const last = samples[samples.length - 1]
  if (last && Date.parse(sample.at) - Date.parse(last.at) < EVERY_MS - 60_000) return samples
  return [...samples, sample].slice(-keep)
}

/**
 * Since this server started: how much the resident memory and the JS heap
 * grew, from the first samples to the last ones (an average of 3 at each end,
 * so one job's spike doesn't decide). Pure, tested.
 */
export function growth(
  samples: MemorySample[],
): { hours: number; rss: number; heap: number } | null {
  const boot = samples[samples.length - 1]?.boot
  const run = samples.filter((s) => s.boot === boot)
  if (run.length < 6) return null
  const avg = (xs: MemorySample[], k: 'rss' | 'heapUsed') =>
    xs.reduce((a, s) => a + s[k], 0) / xs.length
  const head = run.slice(0, 3)
  const tail = run.slice(-3)
  return {
    hours: Math.round((Date.parse(tail[2].at) - Date.parse(head[0].at)) / 3600_000),
    rss: Math.round(avg(tail, 'rss') - avg(head, 'rss')),
    heap: Math.round(avg(tail, 'heapUsed') - avg(head, 'heapUsed')),
  }
}

export async function sampleMemory(payload: Payload, now = new Date()): Promise<void> {
  const samples = (await payload.kv.get<MemorySample[]>(MEMORY_KEY)) ?? []
  const next = withSample(samples, memoryNow(now))
  if (next !== samples) await payload.kv.set(MEMORY_KEY, next)
}
