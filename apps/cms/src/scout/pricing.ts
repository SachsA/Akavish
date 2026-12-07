// ─── Cost of an AI call ──────────────────────────────────────────────────────
// Pure. Public API prices in USD per million tokens (platform.claude.com,
// checked 2026-11-09). Haiku 5.5 doubles past 100k prompt tokens; the scout's
// prompts stay far below that. An unknown model is priced like the most
// expensive one listed, so a typo in SCOUT_TRIAGE_MODEL can't hide spending.

import type { CacheUse } from './anthropic'

interface Price {
  input: number
  output: number
  /** A cache read, as a share of the input price (platform.claude.com, prompt caching, 2026-12-07). */
  cacheRead: number
}

const PRICES: Record<string, Price> = {
  'claude-haiku-5-5': { input: 0.1, output: 0.5, cacheRead: 0.1 },
  'claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.05 },
}

const FALLBACK: Price = { input: 5, output: 25, cacheRead: 0.1 }

/** Writing to the cache costs more than plain input: 1.25 × for 5 minutes, 2 × for an hour. */
const WRITE_5M = 1.25
const WRITE_1H = 2

/**
 * `inputTokens` counts every prompt token; `cache` says how many of them were
 * read from or written to the cache, which are priced apart.
 */
export function costUsd(
  model: string,
  inputTokens: number,
  outputTokens: number,
  cache?: CacheUse,
): number {
  const p = PRICES[model] ?? FALLBACK
  const read = cache?.read ?? 0
  const w5 = cache?.write5m ?? 0
  const w1 = cache?.write1h ?? 0
  const plain = Math.max(0, inputTokens - read - w5 - w1)
  const input = plain + read * p.cacheRead + w5 * WRITE_5M + w1 * WRITE_1H
  return (input * p.input + outputTokens * p.output) / 1_000_000
}
