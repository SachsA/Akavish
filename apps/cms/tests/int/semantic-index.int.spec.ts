/**
 * Semantic search, step 1 (src/search/semantic-index.ts) against the local/CI
 * Postgres with pgvector, Voyage faked: a published article gets its passages
 * and vectors in English, then in French once translated; a run with nothing
 * changed calls nothing; a changed article is embedded again; an unpublished
 * one loses its passages; a 429 stops the run without harm.
 */
import { sql } from '@payloadcms/db-postgres'
import { getPayload, type Payload } from 'payload'
import config from '@/payload.config'
import { EMBED_DIMENSIONS, EMBED_PURPOSE, runSemanticIndex } from '@/search/semantic-index'
import type { FetchLike } from '@/scout/anthropic'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

let payload: Payload
const RUN = `si${Date.now().toString(36)}`
const created: Array<{ collection: 'articles' | 'authors'; id: number | string }> = []
let authorId: number | string

const body = (...paragraphs: string[]) => ({
  root: {
    type: 'root',
    format: '',
    indent: 0,
    version: 1,
    direction: 'ltr',
    children: paragraphs.map((t) => ({
      type: 'paragraph',
      format: '',
      indent: 0,
      version: 1,
      direction: 'ltr',
      textFormat: 0,
      children: [
        { type: 'text', text: t, format: 0, style: '', mode: 'normal', detail: 0, version: 1 },
      ],
    })),
  },
})

let calls = 0
let status = 200
const fakeVoyage: FetchLike = async (_url, init) => {
  calls++
  if (status !== 200) return new Response('nope', { status })
  const req = JSON.parse(String(init.body)) as { input: string[] }
  return Response.json({
    data: req.input.map((t, index) => ({
      embedding: Array.from({ length: EMBED_DIMENSIONS }, (_, i) => ((t.length + i) % 7) / 7),
      index,
    })),
    usage: { total_tokens: req.input.join(' ').length },
  })
}
const runOnce = () =>
  runSemanticIndex(payload, { apiKey: 'test', fetch: fakeVoyage, tokensPerRun: 1_000_000 })
/** Runs until nothing is left to do (the test database holds other articles, 50 a run). */
async function run() {
  let out = await runOnce()
  for (let i = 0; i < 10 && !out.stopped && (out.embedded || out.checked); i++)
    out = await runOnce()
  return out
}

const db = () => payload.db as unknown as { drizzle: { execute: (q: unknown) => Promise<unknown> } }
async function chunks(articleId: number | string) {
  const res = (await db().drizzle.execute(sql`
    SELECT "locale", "position", "text", vector_dims("embedding") AS dims, "fts"::text AS fts
    FROM "article_chunks" WHERE "article_id" = ${Number(articleId)}
    ORDER BY "locale", "position"`)) as { rows?: unknown[] } | unknown[]
  return (Array.isArray(res) ? res : (res.rows ?? [])) as Array<{
    locale: string
    position: number
    text: string
    dims: number
    fts: string
  }>
}

let articleId: number | string

beforeAll(async () => {
  payload = await getPayload({ config })
  const author = await payload.create({
    collection: 'authors',
    data: { name: `${RUN} Author` } as never,
  })
  authorId = author.id
  created.push({ collection: 'authors', id: author.id })
  const doc = await payload.create({
    collection: 'articles',
    data: {
      title: `${RUN} Geralt will not be playable in The Witcher 4`,
      excerpt: 'CD Projekt Red confirms Ciri is the lead.',
      content: body('The studio says Geralt appears as a mentor.', 'word '.repeat(400)),
      category: 'news',
      status: 'published',
      _status: 'published',
      author: authorId,
    } as never,
    overrideAccess: true,
  })
  articleId = doc.id
  created.push({ collection: 'articles', id: doc.id })
})

afterAll(async () => {
  for (const c of created.reverse())
    await payload
      .delete({ collection: c.collection, id: c.id, overrideAccess: true })
      .catch(() => {})
  await payload.delete({
    collection: 'scout-usage',
    where: { purpose: { equals: EMBED_PURPOSE } },
    overrideAccess: true,
  })
})

describe('semantic index', () => {
  it('does nothing without a key', async () => {
    const out = await runSemanticIndex(payload, { apiKey: '', fetch: fakeVoyage })
    expect(out.skipped).toBeTruthy()
  })

  it('embeds a published article: header then passages, vectors and keywords', async () => {
    const out = await run()
    expect(out.stopped).toBeUndefined()
    const rows = await chunks(articleId)
    expect(rows.length).toBeGreaterThanOrEqual(3)
    expect(rows.every((r) => r.locale === 'en' && r.dims === EMBED_DIMENSIONS)).toBe(true)
    expect(rows[0].position).toBe(0)
    expect(rows[0].text).toContain('Geralt will not be playable')
    // The header's words weigh A.
    expect(rows[0].fts).toMatch(/'geralt':\d+A/)
  })

  it('calls nothing when nothing changed', async () => {
    const before = calls
    await run()
    expect(calls).toBe(before)
  })

  it('embeds the French once translated, and the article again when it changes', async () => {
    await payload.update({
      collection: 'articles',
      id: articleId,
      data: {
        fr: {
          title: `${RUN} Geralt ne sera pas jouable dans The Witcher 4`,
          excerpt: 'CD Projekt Red confirme que Ciri est l’héroïne.',
          content: body('Le studio dit que Geralt sera un mentor.'),
          status: 'auto',
        },
      } as never,
      context: { translating: true },
      overrideAccess: true,
    })
    const before = calls
    await run()
    expect(calls).toBe(before + 1)
    const rows = await chunks(articleId)
    const fr = rows.filter((r) => r.locale === 'fr')
    expect(fr[0]?.text).toContain('ne sera pas jouable')
    expect(fr[0]?.fts).toMatch(/'jouabl':\d+A/)

    await payload.update({
      collection: 'articles',
      id: articleId,
      data: { excerpt: 'Changed: Ciri is the lead, Geralt a mentor.' } as never,
      overrideAccess: true,
    })
    await run()
    const after = await chunks(articleId)
    expect(after.find((r) => r.locale === 'en' && r.position === 0)?.text).toContain('Changed:')
  })

  it('stops on a 429 and keeps what it had', async () => {
    await payload.update({
      collection: 'articles',
      id: articleId,
      data: { excerpt: 'Changed again.' } as never,
      overrideAccess: true,
    })
    status = 429
    const out = await run()
    status = 200
    expect(out.stopped).toContain('429')
    expect((await chunks(articleId)).length).toBeGreaterThan(0)
  })

  it('drops the passages of an article no longer published', async () => {
    await payload.update({
      collection: 'articles',
      id: articleId,
      data: { status: 'archived' } as never,
      overrideAccess: true,
    })
    const out = await run()
    expect(out.removed).toBeGreaterThan(0)
    expect(await chunks(articleId)).toEqual([])
  })
})
