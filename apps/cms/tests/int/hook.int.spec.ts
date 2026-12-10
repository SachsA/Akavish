/**
 * The cards' hook line (lib/hook.ts) against the local/CI Postgres, Claude
 * faked: an article published without one queues the job; the job writes it
 * in English and in French without a new translation; an editor's hook is
 * kept and translated with the article; bait is refused.
 */
import { getPayload, type Payload } from 'payload'
import config from '@/payload.config'
import { writeHook } from '@/lib/hook'
import { sourceHash, translateArticle } from '@/lib/translate'
import type { FetchLike } from '@/scout/anthropic'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

let payload: Payload
const RUN = `hk${Date.now().toString(36)}`
const created: Array<{ collection: 'articles' | 'authors'; id: number | string }> = []
let authorId: number | string

const body = (t: string) => ({
  root: {
    type: 'root',
    format: '',
    indent: 0,
    version: 1,
    direction: 'ltr',
    children: [
      {
        type: 'paragraph',
        format: '',
        indent: 0,
        version: 1,
        direction: 'ltr',
        textFormat: 0,
        children: [
          { type: 'text', text: t, format: 0, style: '', mode: 'normal', detail: 0, version: 1 },
        ],
      },
    ],
  },
})

let hookAnswer = {
  hook_en: 'The studio says which projects survive the cuts.',
  hook_fr: 'Le studio dit quels projets survivent.',
}
const prompts: string[] = []
// Answers given before `hookAnswer`, one per call.
const hookQueue: Array<{ hook_en: string; hook_fr: string }> = []
const fakeClaude: FetchLike = async (_url, init) => {
  const req = JSON.parse(String(init.body)) as {
    tools: Array<{ name: string }>
    messages: Array<{ content: string }>
  }
  const input = JSON.parse(req.messages[0].content)
  if (req.tools[0].name === 'hook_lines') prompts.push(req.messages[0].content)
  const answer =
    req.tools[0].name === 'hook_lines'
      ? (hookQueue.shift() ?? hookAnswer)
      : {
          title: `FR ${input.title}`,
          excerpt: `FR ${input.excerpt}`,
          hook: input.hook ? `FR ${input.hook}` : '',
          seo_title: '',
          seo_description: '',
          cover_alt: '',
          segments: (input.segments as string[]).map((s) => `FR ${s}`),
        }
  return Response.json({
    content: [{ type: 'tool_use', name: req.tools[0].name, input: answer }],
    usage: { input_tokens: 500, output_tokens: 50 },
  })
}

type Doc = {
  title: string
  excerpt: string
  content: unknown
  hook?: string | null
  seo?: { title?: string | null; description?: string | null } | null
  fr?: { title?: string; hook?: string | null; status?: string; sourceHash?: string } | null
}
const get = async (id: number | string) =>
  (await payload.findByID({
    collection: 'articles',
    id,
    depth: 0,
    overrideAccess: true,
  })) as unknown as Doc

async function hookJobs(id: number | string) {
  const { docs } = await payload.find({
    collection: 'payload-jobs',
    where: { and: [{ taskSlug: { equals: 'hookArticle' } }, { completedAt: { exists: false } }] },
    limit: 200,
    overrideAccess: true,
  })
  return docs.filter((j) => (j.input as { articleId?: number })?.articleId === Number(id))
}

async function publish(data: Record<string, unknown>) {
  const doc = await payload.create({
    collection: 'articles',
    data: {
      excerpt: 'Studio X cuts jobs.',
      content: body('Studio X lays off 40 people and cancels a project.'),
      category: 'news',
      status: 'published',
      _status: 'published',
      author: authorId,
      ...data,
    } as never,
    overrideAccess: true,
  })
  created.push({ collection: 'articles', id: doc.id })
  return doc.id
}

beforeAll(async () => {
  payload = await getPayload({ config })
  const author = await payload.create({
    collection: 'authors',
    data: { name: `${RUN} Author` } as never,
  })
  authorId = author.id
  created.push({ collection: 'authors', id: author.id })
})

afterAll(async () => {
  for (const c of created.reverse())
    await payload
      .delete({ collection: c.collection, id: c.id, overrideAccess: true })
      .catch(() => {})
  await payload.delete({
    collection: 'payload-jobs',
    where: { taskSlug: { in: ['hookArticle', 'translateArticle', 'socialPost'] } },
    overrideAccess: true,
  })
  await payload.delete({
    collection: 'scout-usage',
    where: { purpose: { in: ['hook', 'translate'] } },
    overrideAccess: true,
  })
})

describe('hook lines', () => {
  it('published without one: the job writes it in English and French, no new translation', async () => {
    const id = await publish({ title: `${RUN} Studio X layoffs` })
    expect(await hookJobs(id)).toHaveLength(1)
    // The French first (the translation runs a minute after publishing)…
    expect(await translateArticle(payload, id, { fetchImpl: fakeClaude, apiKey: 'test' })).toBe(
      'translated',
    )
    // …then the hook.
    expect(await writeHook(payload, id, { fetchImpl: fakeClaude, apiKey: 'test' })).toBe('written')
    const doc = await get(id)
    expect(doc.hook).toBe(hookAnswer.hook_en)
    expect(doc.fr?.hook).toBe(hookAnswer.hook_fr)
    expect(doc.fr?.title).toBe(`FR ${RUN} Studio X layoffs`)
    expect(doc.fr?.status).toBe('auto')
    expect(doc.fr?.sourceHash).toBe(sourceHash(doc))
    expect(await translateArticle(payload, id, { fetchImpl: fakeClaude, apiKey: 'test' })).toBe(
      'up-to-date',
    )
    // Once only, and its own save queues nothing more.
    expect(await writeHook(payload, id, { fetchImpl: fakeClaude, apiKey: 'test' })).toBe('has-one')
    expect(JSON.parse(prompts[0]).article).toContain('lays off 40 people')
  })

  it('the hook before the translation: the translation makes the French one', async () => {
    const id = await publish({ title: `${RUN} Studio Y layoffs` })
    expect(await writeHook(payload, id, { fetchImpl: fakeClaude, apiKey: 'test' })).toBe('written')
    expect((await get(id)).fr?.hook ?? null).toBeNull()
    expect(await translateArticle(payload, id, { fetchImpl: fakeClaude, apiKey: 'test' })).toBe(
      'translated',
    )
    expect((await get(id)).fr?.hook).toBe(`FR ${hookAnswer.hook_en}`)
  })

  it("an editor's hook: no job, kept, translated with the article", async () => {
    const id = await publish({
      title: `${RUN} Studio Z layoffs`,
      hook: 'Two games survive, one is gone.',
    })
    expect(await hookJobs(id)).toHaveLength(0)
    expect(await writeHook(payload, id, { fetchImpl: fakeClaude, apiKey: 'test' })).toBe('has-one')
    expect(await translateArticle(payload, id, { fetchImpl: fakeClaude, apiKey: 'test' })).toBe(
      'translated',
    )
    const doc = await get(id)
    expect(doc.hook).toBe('Two games survive, one is gone.')
    expect(doc.fr?.hook).toBe('FR Two games survive, one is gone.')
  })

  it('an English hook without a French one: the French alone, the English kept', async () => {
    const id = await publish({ title: `${RUN} Studio V layoffs` })
    await translateArticle(payload, id, { fetchImpl: fakeClaude, apiKey: 'test' })
    // An English hook set without its French (as the job wrote before 12-10's fix).
    await payload.update({
      collection: 'articles',
      id,
      data: { hook: 'Two games survive.' } as never,
      overrideAccess: true,
      context: { translating: true },
    })
    expect(await writeHook(payload, id, { fetchImpl: fakeClaude, apiKey: 'test' })).toBe(
      'french-added',
    )
    const doc = await get(id)
    expect([doc.hook, doc.fr?.hook]).toEqual(['Two games survive.', hookAnswer.hook_fr])
    expect(JSON.parse(prompts.at(-1)!).hook).toBe('Two games survive.')
  })

  it('an esport result: never a hook', async () => {
    const id = await publish({ title: `${RUN} Results`, category: 'esport', spoiler: true })
    expect(await hookJobs(id)).toHaveLength(0)
    expect(await writeHook(payload, id, { fetchImpl: fakeClaude, apiKey: 'test' })).toBe('spoiler')
  })

  it('redo: a hook too long is written again, French included; one on a result is taken away', async () => {
    const id = await publish({ title: `${RUN} Studio U layoffs`, hook: 'x'.repeat(85) })
    await translateArticle(payload, id, { fetchImpl: fakeClaude, apiKey: 'test' })
    hookAnswer = { hook_en: 'Two games survive the cuts.', hook_fr: 'Deux jeux survivent.' }
    expect(
      await writeHook(payload, id, { fetchImpl: fakeClaude, apiKey: 'test', redo: true }),
    ).toBe('written')
    let doc = await get(id)
    expect([doc.hook, doc.fr?.hook]).toEqual([
      'Two games survive the cuts.',
      'Deux jeux survivent.',
    ])
    expect(doc.fr?.sourceHash).toBe(sourceHash(doc))
    // The redo prompt doesn't carry the old hook (it would be kept word for word).
    expect(JSON.parse(prompts.at(-1)!).hook).toBeUndefined()

    const res = await publish({
      title: `${RUN} Results 2`,
      category: 'esport',
      spoiler: true,
      hook: 'A 3-0 night.',
    })
    await translateArticle(payload, res, { fetchImpl: fakeClaude, apiKey: 'test' })
    expect(
      await writeHook(payload, res, { fetchImpl: fakeClaude, apiKey: 'test', redo: true }),
    ).toBe('cleared')
    doc = await get(res)
    expect([doc.hook ?? null, doc.fr?.hook ?? null]).toEqual([null, null])
    expect(doc.fr?.sourceHash).toBe(sourceHash(doc))
  })

  it('too long for the card: asked again once, shorter', async () => {
    const id = await publish({ title: `${RUN} Studio T layoffs` })
    await translateArticle(payload, id, { fetchImpl: fakeClaude, apiKey: 'test' })
    hookQueue.push({ hook_en: 'y'.repeat(85), hook_fr: 'z'.repeat(88) })
    hookAnswer = { hook_en: 'Two games survive the cuts.', hook_fr: 'Deux jeux survivent.' }
    const before = prompts.length
    expect(await writeHook(payload, id, { fetchImpl: fakeClaude, apiKey: 'test' })).toBe('written')
    expect(prompts.length - before).toBe(2)
    expect(JSON.parse(prompts.at(-1)!).too_long).toMatch(/English 85 characters, French 88/)
    const doc = await get(id)
    expect([doc.hook, doc.fr?.hook]).toEqual([
      'Two games survive the cuts.',
      'Deux jeux survivent.',
    ])
  })

  it('still long when asked again: the shorter one, if it fits three lines', async () => {
    const id = await publish({ title: `${RUN} Studio S layoffs` })
    hookQueue.push({ hook_en: 'a'.repeat(75), hook_fr: 'b'.repeat(95) })
    hookQueue.push({ hook_en: 'c'.repeat(70), hook_fr: 'd'.repeat(78) })
    expect(await writeHook(payload, id, { fetchImpl: fakeClaude, apiKey: 'test' })).toBe('written')
    expect((await get(id)).hook).toBe('c'.repeat(70))
  })

  it('bait is refused: no hook', async () => {
    const id = await publish({ title: `${RUN} Studio W layoffs` })
    hookAnswer = { hook_en: "You won't believe which game got cancelled!", hook_fr: 'Incroyable !' }
    expect(await writeHook(payload, id, { fetchImpl: fakeClaude, apiKey: 'test' })).toBe('refused')
    expect((await get(id)).hook ?? null).toBeNull()
  })
})
