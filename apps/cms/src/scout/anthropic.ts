// ─── Claude API (Messages) ───────────────────────────────────────────────────
// Plain fetch, no SDK: one call shape is all the scout needs. The answer comes
// back through a tool, as JSON matching a schema instead of prose to parse.
//
// Forcing the tool (`tool_choice: tool`) is the reliable way, but some models
// refuse it (Claude Sonnet 5.5 answers 400 "tool_choice: type tool and any are
// not supported for this model"). For those, the call is made with
// `tool_choice: auto`, an explicit instruction to answer only through the tool,
// and up-front thinking off (`between_tools`, the model's way to say "no
// thinking"), so cost and latency stay those of a plain answer. A model that
// refused once is remembered for the life of the process.
//
// Prompt caching (2026-12-07, `cache`): the instructions and the tool, the
// same from one call to the next, are marked cacheable; within its life (5 min,
// or 1 h for the live mode) the next call reads them at a tenth of the price or
// less. Only that prefix: the end of the prompt changes every call, and caching
// it would cost the write (+25 %) for nothing. An API that refuses the cache
// fields gets the call again without them, and the process stops asking.

/** Prompt cache use of one call, in tokens (part of `inputTokens`). */
export interface CacheUse {
  read: number
  write5m: number
  write1h: number
}

export interface ToolCallResult<T> {
  input: T
  /** All the prompt's tokens, cached or not. */
  inputTokens: number
  outputTokens: number
  model: string
  /** How many of them were read from or written to the cache (priced apart: pricing.ts). */
  cache?: CacheUse
}

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>

const noForcedTool = new Set<string>()
let cacheRefused = false

/** Whether a 400 body refuses the prompt cache fields. */
export function isCacheRefusal(status: number, body: string): boolean {
  return status === 400 && /cache_control|ttl/i.test(body)
}

/** Whether a 400 body is the "forced tool_choice not supported" refusal. */
export function isForcedToolRefusal(status: number, body: string): boolean {
  return status === 400 && /tool_choice/.test(body) && /not supported/.test(body)
}

/** For tests: forget which models refused a forced tool. */
export function resetToolModes() {
  noForcedTool.clear()
  cacheRefused = false
}

export async function callTool<T>(args: {
  apiKey: string
  model: string
  system: string
  /** Text, or content blocks (text and images: the game image library, game-images.ts). */
  prompt: string | Array<Record<string, unknown>>
  tool: { name: string; description: string; input_schema: Record<string, unknown> }
  maxTokens?: number
  /** Default 90 s; a long translation needs more. */
  timeoutMs?: number
  fetchImpl?: FetchLike
  /**
   * Cache the instructions and the tool (the same every call) for 5 minutes
   * or an hour. For calls that come in runs: drafts, translations, triage, the live mode.
   */
  cache?: '5m' | '1h'
}): Promise<ToolCallResult<T>> {
  const forced = !noForcedTool.has(args.model)
  const cache = args.cache && !cacheRefused ? args.cache : undefined
  const text = forced
    ? args.system
    : `${args.system}\n\nAnswer only by calling the ${args.tool.name} tool, exactly once, with no text before or after.`
  // The tools come first in the cached prefix, then the system: a mark on
  // the system block caches both.
  const system = cache
    ? [
        {
          type: 'text',
          text,
          cache_control: cache === '1h' ? { type: 'ephemeral', ttl: '1h' } : { type: 'ephemeral' },
        },
      ]
    : text
  const body = forced
    ? { system, tool_choice: { type: 'tool', name: args.tool.name } }
    : { system, tool_choice: { type: 'auto' }, thinking: { type: 'between_tools' } }
  const res = await (args.fetchImpl ?? fetch)('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': args.apiKey,
      // The long-standing version: its response shape (content blocks, usage)
      // is the one this file reads. Newer versions exist (2026-10-21); move
      // when a feature needs it.
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: args.model,
      max_tokens: args.maxTokens ?? 4096,
      tools: [args.tool],
      ...body,
      messages: [{ role: 'user', content: args.prompt }],
    }),
    signal: AbortSignal.timeout(args.timeoutMs ?? 90_000),
  })

  if (!res.ok) {
    const detail = (await res.text().catch(() => '')).slice(0, 300)
    if (forced && isForcedToolRefusal(res.status, detail)) {
      noForcedTool.add(args.model)
      return callTool<T>(args)
    }
    if (cache && isCacheRefusal(res.status, detail)) {
      cacheRefused = true
      return callTool<T>(args)
    }
    throw new Error(`Claude API ${res.status}: ${detail}`)
  }

  const data = (await res.json()) as {
    content?: Array<{ type: string; name?: string; input?: unknown; text?: string }>
    usage?: {
      input_tokens?: number
      output_tokens?: number
      cache_creation_input_tokens?: number
      cache_read_input_tokens?: number
      cache_creation?: { ephemeral_5m_input_tokens?: number; ephemeral_1h_input_tokens?: number }
    }
    model?: string
  }
  const block = data.content?.find((b) => b.type === 'tool_use' && b.name === args.tool.name)
  if (!block) {
    const text = data.content?.find((b) => b.type === 'text')?.text?.slice(0, 150)
    throw new Error(`Claude API: no tool call in the answer${text ? ` ("${text}")` : ''}`)
  }
  const u = data.usage ?? {}
  const read = u.cache_read_input_tokens ?? 0
  const written = u.cache_creation_input_tokens ?? 0
  // The split by life when the API gives it, else the life asked for.
  const write1h = u.cache_creation?.ephemeral_1h_input_tokens ?? (cache === '1h' ? written : 0)
  return {
    input: block.input as T,
    inputTokens: (u.input_tokens ?? 0) + written + read,
    outputTokens: u.output_tokens ?? 0,
    model: args.model,
    ...(read || written
      ? { cache: { read, write1h, write5m: Math.max(0, written - write1h) } }
      : {}),
  }
}
