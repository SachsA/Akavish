// ─── The hook line on the cards (2026-12-10) ─────────────────────────────────
// Under a card's title (home, sections, game and tag pages, search), a short
// line that makes you want to open the article, in place of the excerpt cut
// with "…". Honest, never clickbait (Alex: "pas de putaclic, mais inviter à
// cliquer"; Google News frowns on bait too): it points at what the article
// holds, in a plain sentence.
//
// - `hook` (English) and `fr.hook` (French) on Articles, editable in /admin.
// - The scout writes it with each draft (draft-prompt.ts, HOOK_RULE), shown on
//   the Discord card; the translation makes the French one.
// - Any article published without one (written by hand, a live page, a recap,
//   the articles from before) gets both from Haiku: the `hookArticle` job,
//   queued on publication (collections/Articles.ts) and by
//   POST /api/hooks/backfill (editors, the one-off for the old ones). An
//   editor's hook is never replaced.
// - The excerpt stays for search engines, RSS, the social posts and the
//   article's own page. A card without a hook shows the excerpt, as before.

import type { Payload, PayloadHandler } from 'payload'
import { isEditorUser } from '../access/roles'
import { callTool, type FetchLike } from '../scout/anthropic'
import { scoutConfig } from '../scout/config'
import { costUsd } from '../scout/pricing'
import {
  collectBlocks,
  plainText,
  sourceHash,
  spentOnTexts,
  textBudgetUsd,
  toMarkup,
} from './translate'

/** The longest hook kept (the cards show two lines). */
export const HOOK_MAX = 120

/**
 * The rule, the same for the scout's drafts and the job. English: the French
 * one is a translation of it.
 */
export const HOOK_RULE = `Hook: one short line shown under the headline on the site's cards, in place of the summary. It makes a reader want to open the article by pointing at what they will find in it: the key detail, the number, the reason, the open question, what it changes for players. It adds to the headline, never repeats it. Under 100 characters, one sentence (a plain statement, or a real question the article answers). Only facts from the article; never promise what it doesn't deliver. Honest, never clickbait: no exclamation mark, no all caps, no emoji, no hype words ("shocking", "huge", "insane", "this changes everything"), no "you won't believe", no "here's why" teasers that hide the subject, no talking to the reader ("you need to see this"). A leak or a rumour stays hedged ("reportedly", "if true"). For an esport result, a final or a qualification, never give away a winner, a score or who goes through.`

export const HOOK_SYSTEM = `You write the hook lines of Akavish, a video game and esports news site, in English and in French.

${HOOK_RULE}

Examples of the tone (not facts to reuse):
- Headline "Studio X announces layoffs after its last game underperformed" → "The studio says which projects survive the cuts, and which don't."
- Headline "Rumour: Game Y's next expansion leaks ahead of its reveal" → "The leaked roadmap dates three updates, if it's real."

The French hook says the same thing in natural French, as a French games journalist would (French typography: « guillemets », a space before : ; ? and %), not word for word, same rules, under 110 characters. Answer with the tool.`

export const HOOK_TOOL = {
  name: 'hook_lines',
  description: 'The hook line of the article, in English and in French.',
  input_schema: {
    type: 'object',
    properties: {
      hook_en: { type: 'string' },
      hook_fr: { type: 'string' },
    },
    required: ['hook_en', 'hook_fr'],
  },
} as const

const BAIT =
  /you won.?t believe|vous n.allez (pas|jamais) croire|shocking|choquant|insane|this changes everything|ça change tout|here.?s why|voici pourquoi/i

/** A hook as kept: one line, under HOOK_MAX, no bait; null otherwise. Pure, tested. */
export function cleanHook(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const s = raw
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^["'«“\s]+|["'»”\s]+$/g, '')
    .trim()
  if (!s || s.length > HOOK_MAX) return null
  if (s.includes('!') || BAIT.test(s)) return null
  // Emoji and pictographs.
  if (/\p{Extended_Pictographic}/u.test(s)) return null
  return s
}

/** The article's text for the prompt: its blocks as plain text, at most `max` characters. Pure. */
export function articleText(content: unknown, max = 4000): string {
  const root = (content as { root?: Parameters<typeof collectBlocks>[0] } | null)?.root
  if (!root) return ''
  const text = collectBlocks(root)
    .map((b) => plainText(toMarkup((b.children ?? []) as never).markup).trim())
    .filter(Boolean)
    .join('\n')
  return text.length > max ? `${text.slice(0, max)}…` : text
}

interface HookArticle {
  id: number | string
  title?: string | null
  excerpt?: string | null
  content?: unknown
  category?: string | null
  spoiler?: boolean | null
  status?: string | null
  hook?: string | null
  seo?: { title?: string | null; description?: string | null } | null
  fr?:
    | (Record<string, unknown> & {
        hook?: string | null
        sourceHash?: string | null
        status?: string | null
      })
    | null
}

/** The user turn. Pure, tested. */
export function hookPrompt(a: HookArticle): string {
  return JSON.stringify(
    {
      headline: a.title ?? '',
      summary: a.excerpt ?? '',
      category: a.category ?? 'news',
      ...(a.spoiler
        ? { spoiler: 'esport result: never give away a winner, a score or who goes through' }
        : {}),
      article: articleText(a.content),
    },
    null,
    1,
  )
}

/**
 * Write the hook of one published article that has none, in English and in
 * French. The French one only when the French version is up to date (else the
 * coming translation makes it); its fingerprint then follows, so the new
 * English hook doesn't trigger a whole new translation.
 */
export async function writeHook(
  payload: Payload,
  articleId: number | string,
  { fetchImpl, apiKey }: { fetchImpl?: FetchLike; apiKey?: string } = {},
): Promise<'written' | 'has-one' | 'not-published' | 'no-key' | 'over-budget' | 'refused'> {
  const config = scoutConfig()
  const key = apiKey ?? config.anthropicKey
  const doc = (await payload.findByID({
    collection: 'articles',
    id: articleId,
    depth: 0,
    overrideAccess: true,
  })) as unknown as HookArticle
  if (doc.status !== 'published') return 'not-published'
  if (doc.hook?.trim()) return 'has-one'
  if (!key) return 'no-key'
  if ((await spentOnTexts(payload)) >= textBudgetUsd()) return 'over-budget'

  const result = await callTool<{ hook_en?: string; hook_fr?: string }>({
    apiKey: key,
    model: config.triageModel,
    system: HOOK_SYSTEM,
    prompt: hookPrompt(doc),
    tool: HOOK_TOOL as unknown as Parameters<typeof callTool>[0]['tool'],
    maxTokens: 400,
    // The backfill comes in a run.
    cache: '5m',
    fetchImpl,
  })
  await payload.create({
    collection: 'scout-usage',
    data: {
      kind: 'llm',
      purpose: 'hook',
      model: result.model,
      inputTokens: result.inputTokens,
      outputTokens: result.outputTokens,
      costUsd: costUsd(result.model, result.inputTokens, result.outputTokens, result.cache),
    },
    overrideAccess: true,
  })
  const en = cleanHook(result.input?.hook_en)
  if (!en) {
    payload.logger.warn({ msg: '[hook] refused', article: articleId, got: result.input?.hook_en })
    return 'refused'
  }
  const fr = cleanHook(result.input?.hook_fr)
  const before = doc.fr ?? null
  const upToDate =
    !!before?.title && before.sourceHash === sourceHash(doc) && before.status !== 'pending'
  const data: Record<string, unknown> = { hook: en }
  if (upToDate && fr && !before?.hook?.trim())
    data.fr = { ...before, hook: fr, sourceHash: sourceHash({ ...doc, hook: en }) }
  await payload.update({
    collection: 'articles',
    id: articleId,
    data: data as never,
    overrideAccess: true,
    // Not an English edit: no new translation from it (Articles.ts).
    context: { translating: true },
  })
  return 'written'
}

/** Queue the hook job of one article (the "hooks" queue, ten a minute). */
export async function queueHook(
  payload: Payload,
  articleId: number,
  opts: { req?: Parameters<Payload['jobs']['queue']>[0]['req']; delayMs?: number } = {},
) {
  await payload.jobs.queue({
    task: 'hookArticle' as never,
    input: { articleId } as never,
    queue: 'hooks',
    ...(opts.delayMs ? { waitUntil: new Date(Date.now() + opts.delayMs) } : {}),
    ...(opts.req ? { req: opts.req } : {}),
  })
}

/**
 * POST /api/hooks/backfill { limit? } (editors): a hook job for every
 * published article without a hook, the newest first (`limit`: a first look
 * at a few). Returns how many were queued.
 */
export const hooksBackfillHandler: PayloadHandler = async (req) => {
  if (!isEditorUser(req.user)) return Response.json({ error: 'editors only' }, { status: 403 })
  const body = ((await req.json?.().catch(() => ({}))) ?? {}) as { limit?: unknown }
  const limit =
    Number.isInteger(body.limit) && (body.limit as number) > 0 ? (body.limit as number) : 0
  const { docs } = await req.payload.find({
    collection: 'articles',
    where: {
      and: [
        { status: { equals: 'published' } },
        { or: [{ hook: { exists: false } }, { hook: { equals: '' } }] },
      ],
    },
    sort: '-publishedAt',
    pagination: false,
    limit,
    depth: 0,
    select: { id: true },
    overrideAccess: true,
  } as never)
  for (const d of docs as unknown as Array<{ id: number }>)
    await queueHook(req.payload, Number(d.id))
  return Response.json({ queued: docs.length })
}
