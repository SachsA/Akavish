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

/**
 * The longest hook kept. The cards show two lines, ~75 characters on a narrow
 * one: the first hooks (100 to 115) were cut with "…" (Alex, 12-10).
 */
export const HOOK_MAX = 90
/**
 * What fits two lines of a card on a desktop (266 px, ~39 characters a line,
 * measured on the site at 1280 px and up; 72 still got cut once the words
 * wrap): the job asks again once when a hook is longer, and a hook written
 * before that limit is redone (backfill `redo`). The cards give a hook three
 * lines, for the narrower ones (~30 characters a line at 1024 px).
 */
export const HOOK_FIT = 64
/**
 * Kept when two answers in a row run longer than HOOK_FIT: three lines on
 * any card from 1024 px (Haiku often lands at 65-75; refusing those left a
 * third of the articles without a hook on 12-10). Longer than this, redone.
 */
export const HOOK_FIT_MAX = 80

/**
 * The rule, the same for the scout's drafts and the job. English: the French
 * one is a translation of it.
 */
export const HOOK_RULE = `Hook: one short line shown under the headline on the site's cards, in place of the summary. It makes a reader want to open the article by pointing at what they will find in it: the key detail, the number, the reason, the open question, what it changes for players. It adds to the headline, never repeats it, and leads with what the article tells, not with what is still unknown. One short sentence, 35 to 60 characters: it must fit on two lines of a small card (a plain statement, or a real question the article answers). Only facts from the article; never promise what it doesn't deliver. Honest, never clickbait: no exclamation mark, no all caps, no emoji, no hype words ("shocking", "huge", "insane", "this changes everything"), no "you won't believe", no "here's why" teasers that hide the subject, no talking to the reader ("you need to see this"). A leak or a rumour stays hedged ("reportedly", "if true"). For an esport result, a final or a qualification, never give away a winner, a score or who goes through.`

export const HOOK_SYSTEM = `You write the hook lines of Akavish, a video game and esports news site, in English and in French.

${HOOK_RULE}

Examples of the tone (not facts to reuse):
- Headline "Studio X announces layoffs after its last game underperformed" → "The studio says which projects survive the cuts, and which don't."
- Headline "Rumour: Game Y's next expansion leaks ahead of its reveal" → "The leaked roadmap dates three updates, if it's real."

When the input already has a hook, return it word for word as hook_en and write its French version as hook_fr.

The French hook says the same thing in natural French, as a French games journalist would (French typography: « guillemets », a space before : ; ? and %), not word for word, same rules, under 64 characters. When the input has "too_long", write both again shorter as it says. Answer with the tool.`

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
      ...(a.hook?.trim() ? { hook: a.hook.trim() } : {}),
      article: articleText(a.content),
    },
    null,
    1,
  )
}

export type HookNeed = 'both' | 'french' | 'has-one' | 'not-published' | 'spoiler'

/**
 * What the job has to write for this article. 'both': no hook yet. 'french':
 * an English hook (an editor's, or from before the French version) and a
 * French version without one (unless a translation is coming, which makes
 * it). Never on an esport result (spoiler): its card keeps the excerpt, as a
 * hook would hint at the score (12-10, the first try said "four series ended
 * 3-0"). Pure, tested.
 */
export function hookNeed(a: Pick<HookArticle, 'status' | 'spoiler' | 'hook' | 'fr'>): HookNeed {
  if (a.status !== 'published') return 'not-published'
  if (a.spoiler) return 'spoiler'
  if (!a.hook?.trim()) return 'both'
  if (a.fr?.title && !a.fr.hook?.trim() && a.fr.status !== 'pending') return 'french'
  return 'has-one'
}

/**
 * Write the hook of one published article, in English and in French (or the
 * French one alone, for an English hook that has none). The French version's
 * fingerprint follows when it was up to date, so the new English hook doesn't
 * trigger a whole new translation; a stale one keeps its state.
 */
export async function writeHook(
  payload: Payload,
  articleId: number | string,
  {
    fetchImpl,
    apiKey,
    redo = false,
  }: {
    fetchImpl?: FetchLike
    apiKey?: string
    /** Write it again, French included (a hook from before the length limit); none on an esport result. */
    redo?: boolean
  } = {},
): Promise<
  | 'cleared'
  | 'written'
  | 'french-added'
  | 'has-one'
  | 'not-published'
  | 'spoiler'
  | 'no-key'
  | 'over-budget'
  | 'refused'
> {
  const config = scoutConfig()
  const key = apiKey ?? config.anthropicKey
  const doc = (await payload.findByID({
    collection: 'articles',
    id: articleId,
    depth: 0,
    overrideAccess: true,
  })) as unknown as HookArticle
  const before = doc.fr ?? null
  if (redo && doc.status === 'published' && doc.spoiler) {
    // An esport result given one before 12-10's rule: taken away.
    const upToDate = before?.sourceHash === sourceHash(doc) && before?.status !== 'pending'
    await payload.update({
      collection: 'articles',
      id: articleId,
      data: {
        hook: null,
        ...(before?.title
          ? {
              fr: {
                ...before,
                hook: null,
                ...(upToDate ? { sourceHash: sourceHash({ ...doc, hook: null }) } : {}),
              },
            }
          : {}),
      } as never,
      overrideAccess: true,
      context: { translating: true },
    })
    return 'cleared'
  }
  const need = redo && doc.status === 'published' ? 'both' : hookNeed(doc)
  if (need !== 'both' && need !== 'french') return need
  if (!key) return 'no-key'
  if ((await spentOnTexts(payload)) >= textBudgetUsd()) return 'over-budget'

  const base = hookPrompt(redo ? { ...doc, hook: null } : doc)
  const fits = (s: string | null): s is string => !!s && s.length <= HOOK_FIT
  const shorter = (a: string | null, b: string | null) =>
    !b || b.length > HOOK_FIT_MAX ? a : !a || b.length < a.length ? b : a
  let enLong: string | null = null
  let frLong: string | null = null
  let en: string | null = null
  let fr: string | null = null
  let tooLong: string | undefined
  // Asked again once when a line doesn't fit the card (Haiku runs long).
  for (let attempt = 0; attempt < 2; attempt++) {
    const result = await callTool<{ hook_en?: string; hook_fr?: string }>({
      apiKey: key,
      model: config.triageModel,
      system: HOOK_SYSTEM,
      prompt: tooLong ? JSON.stringify({ ...JSON.parse(base), too_long: tooLong }, null, 1) : base,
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
    const e = need === 'both' ? cleanHook(result.input?.hook_en) : doc.hook!.trim()
    const f = cleanHook(result.input?.hook_fr)
    en = need === 'french' || fits(e) ? e : en
    fr = fits(f) ? f : fr
    enLong = shorter(enLong, e)
    frLong = shorter(frLong, f)
    if (en && fr) break
    tooLong = `Too long for the card: English ${e?.length ?? '?'} characters, French ${f?.length ?? '?'}. Write both again, English under 58 characters, French under 62.`
  }
  // Still long after asking again: the shorter answer, if it fits three lines.
  en = en ?? enLong
  fr = fr ?? frLong
  if (!en || (need === 'french' && !fr)) {
    payload.logger.warn({ msg: '[hook] refused', article: articleId, en, fr })
    return 'refused'
  }
  const data: Record<string, unknown> = need === 'both' ? { hook: en } : {}
  if (before?.title && fr && (redo || !before.hook?.trim())) {
    const upToDate = before.sourceHash === sourceHash(doc) && before.status !== 'pending'
    data.fr = {
      ...before,
      hook: fr,
      ...(upToDate ? { sourceHash: sourceHash({ ...doc, hook: en }) } : {}),
    }
  }
  await payload.update({
    collection: 'articles',
    id: articleId,
    data: data as never,
    overrideAccess: true,
    // Not an English edit: no new translation from it (Articles.ts).
    context: { translating: true },
  })
  return need === 'both' ? 'written' : 'french-added'
}

/** Whether a hook written before 12-10's length limit needs redoing (or taking away). Pure, tested. */
export function needsRedo(a: Pick<HookArticle, 'status' | 'spoiler' | 'hook' | 'fr'>): boolean {
  if (a.status !== 'published' || !a.hook?.trim()) return false
  return (
    !!a.spoiler ||
    a.hook.trim().length > HOOK_FIT_MAX ||
    (a.fr?.hook?.trim().length ?? 0) > HOOK_FIT_MAX
  )
}

/** Queue the hook job of one article (the "hooks" queue, ten a minute). */
export async function queueHook(
  payload: Payload,
  articleId: number,
  opts: {
    req?: Parameters<Payload['jobs']['queue']>[0]['req']
    delayMs?: number
    redo?: boolean
  } = {},
) {
  await payload.jobs.queue({
    task: 'hookArticle' as never,
    input: { articleId, ...(opts.redo ? { redo: true } : {}) } as never,
    queue: 'hooks',
    ...(opts.delayMs ? { waitUntil: new Date(Date.now() + opts.delayMs) } : {}),
    ...(opts.req ? { req: opts.req } : {}),
  })
}

/**
 * POST /api/hooks/backfill { limit?, redo? } (editors): a hook job for every
 * published article that needs one (hookNeed), the newest first (`limit`: a
 * first look at a few). `redo`: instead, the hooks written before 12-10's
 * length limit (too long for the cards) and any on an esport result. Returns
 * how many were queued.
 */
export const hooksBackfillHandler: PayloadHandler = async (req) => {
  if (!isEditorUser(req.user)) return Response.json({ error: 'editors only' }, { status: 403 })
  const body = ((await req.json?.().catch(() => ({}))) ?? {}) as { limit?: unknown; redo?: unknown }
  const limit =
    Number.isInteger(body.limit) && (body.limit as number) > 0 ? (body.limit as number) : Infinity
  const redo = body.redo === true
  const { docs } = await req.payload.find({
    collection: 'articles',
    where: { status: { equals: 'published' } },
    sort: '-publishedAt',
    pagination: false,
    limit: 0,
    depth: 0,
    select: {
      status: true,
      spoiler: true,
      hook: true,
      fr: { title: true, hook: true, status: true },
    },
    overrideAccess: true,
  } as never)
  const ids = (docs as unknown as Array<HookArticle>)
    .filter((d) => (redo ? needsRedo(d) : ['both', 'french'].includes(hookNeed(d))))
    .slice(0, limit)
    .map((d) => Number(d.id))
  for (const id of ids) await queueHook(req.payload, id, { redo })
  return Response.json({ queued: ids.length, redo })
}
