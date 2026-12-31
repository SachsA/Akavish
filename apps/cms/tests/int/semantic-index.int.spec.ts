/**
 * Semantic search (src/search/), one file so its runs never race each other
 * on the shared passages. Step 1 (semantic-index.ts) against the local/CI
 * Postgres with pgvector, Voyage faked: a published article gets its passages
 * and vectors in English, then in French once translated; a run with nothing
 * changed calls nothing; a changed article is embedded again; an unpublished
 * one loses its passages; a 429 stops the run without harm.
 */
import { sql } from '@payloadcms/db-postgres'
import { getPayload, type Payload } from 'payload'
import config from '@/payload.config'
import { EMBED_DIMENSIONS, EMBED_PURPOSE, runSemanticIndex } from '@/search/semantic-index'
import {
  closestPublished,
  indexReady,
  relatedArticles,
  searchKeywords,
  searchPassages,
  searchSemantic,
  siteSearch,
} from '@/search/semantic-search'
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
/**
 * Runs until nothing is left to do (the test database holds other articles, 50
 * a run): the last run, with what all of them removed (another test file may
 * publish an article meanwhile, and the run that drops isn't the last one).
 */
async function run() {
  let out = await runOnce()
  let removed = out.removed
  for (let i = 0; i < 10 && !out.stopped && (out.embedded || out.checked); i++) {
    out = await runOnce()
    removed += out.removed
  }
  return { ...out, removed }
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
  // The runs index every published article of the test database: leave no
  // passage behind, or the e2e tests' site search would use them (no Voyage key in CI).
  await (
    payload.db as unknown as { drizzle: { execute: (q: unknown) => Promise<unknown> } }
  ).drizzle.execute(sql`DELETE FROM "article_chunks"`)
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
    // Another article to index at the same time, like another test file
    // publishing one: the run that drops is then not the last one.
    const other = await payload.create({
      collection: 'articles',
      data: {
        title: `${RUN} Another article`,
        excerpt: 'Published meanwhile.',
        content: body('Something else.'),
        category: 'news',
        status: 'published',
        _status: 'published',
        author: authorId,
      } as never,
      overrideAccess: true,
    })
    created.push({ collection: 'articles', id: other.id })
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

describe('semantic search (search.ts)', () => {
  const RUN2 = `ss${Date.now().toString(36)}`
  const created2: Array<{ collection: 'articles' | 'authors'; id: number | string }> = []
  const TOPICS = ['zelda', 'witcher', 'outage']
  const topicVector = (text: string) => {
    const v = Array.from({ length: EMBED_DIMENSIONS }, () => 0)
    const t = text.toLowerCase()
    TOPICS.forEach((topic, i) => {
      if (t.includes(topic) || (topic === 'outage' && t.includes('panne'))) v[i] = 1
    })
    v[EMBED_DIMENSIONS - 1] = 0.01
    return v
  }
  // A query about none of the topics points somewhere no passage does.
  const offTopic = () => Array.from({ length: EMBED_DIMENSIONS }, (_, i) => (i === 10 ? 1 : 0))
  const topicVoyage: FetchLike = async (_url, init) => {
    const req = JSON.parse(String(init.body)) as { input: string[]; input_type: string }
    return Response.json({
      data: req.input.map((t, index) => {
        const v = topicVector(t)
        const none = v.slice(0, TOPICS.length).every((x) => x === 0)
        return { embedding: none && req.input_type === 'query' ? offTopic() : v, index }
      }),
      usage: { total_tokens: 10 },
    })
  }

  const body2 = (t: string) => ({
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

  const ids2: Record<string, number> = {}

  beforeAll(async () => {
    const author = await payload.create({
      collection: 'authors',
      data: { name: `${RUN2} Author` } as never,
    })
    created2.push({ collection: 'authors', id: author.id })
    const make = async (key: string, title: string, text: string, status = 'published') => {
      const doc = await payload.create({
        collection: 'articles',
        data: {
          title: `${title} ${RUN2}`,
          excerpt: text,
          content: body2(text),
          category: 'news',
          status,
          _status: status === 'published' ? 'published' : 'draft',
          author: author.id,
        } as never,
        overrideAccess: true,
      })
      created2.push({ collection: 'articles', id: doc.id })
      ids2[key] = Number(doc.id)
    }
    await make(
      'zelda',
      'Nintendo sets Legend of Zelda movie Direct',
      'A Direct about the Zelda film.',
    )
    await make(
      'witcher',
      'Geralt will not be playable in The Witcher 4',
      'Ciri leads the Witcher sequel.',
    )
    await make(
      'outage',
      'Steam hit by reported global outage',
      'The store went down during the sale.',
    )
    await make('draft', 'Zelda draft never published', 'Zelda again.', 'draft')
    await make('zeldaTwo', 'Ocarina of Time remake sells millions', 'The Zelda remake is a hit.')
    for (let i = 0; i < 10; i++) {
      const out = await runSemanticIndex(payload, {
        apiKey: 'test',
        fetch: topicVoyage,
        tokensPerRun: 1_000_000,
      })
      if (!out.embedded && !out.checked) break
    }
  })

  afterAll(async () => {
    // The runs index every published article of the test database: leave no
    // passage behind, or the e2e tests' site search would use them (no Voyage key in CI).
    await (
      payload.db as unknown as { drizzle: { execute: (q: unknown) => Promise<unknown> } }
    ).drizzle.execute(sql`DELETE FROM "article_chunks"`)
    for (const c of created2.reverse())
      await payload
        .delete({ collection: c.collection, id: c.id, overrideAccess: true })
        .catch(() => {})
  })

  it('keywords: the words, and a typo through the headers', async () => {
    const hits = await searchKeywords(payload, `witcher ${RUN2}`, 10)
    expect(hits[0]?.id).toBe(ids2.witcher)
    const typo = await searchKeywords(payload, `zelad movie direct ${RUN2}`, 10)
    expect(typo.map((h) => h.id)).toContain(ids2.zelda)
  })

  it('semantic: the topic, without the words', async () => {
    const hits = await searchSemantic(payload, topicVector('panne'), 10)
    expect(hits[0]?.id).toBe(ids2.outage)
  })

  it('the site: the meaning, never an unpublished article, the filters', async () => {
    expect(await indexReady(payload)).toBe(true)
    const voyage = { apiKey: 'test', fetch: topicVoyage }
    const res = await siteSearch(payload, { q: 'panne', kind: 'full', facets: true }, voyage)
    expect(res.engine).toBe('semantic')
    expect(res.ids[0]).toBe(ids2.outage)
    expect(res.facets?.news).toBeGreaterThan(0)
    const zelda = await siteSearch(payload, { q: 'zelda', kind: 'full' }, voyage)
    expect(zelda.ids).toContain(ids2.zelda)
    expect(zelda.ids).not.toContain(ids2.draft)
    const filtered = await siteSearch(
      payload,
      { q: 'zelda', kind: 'full', category: 'review' },
      voyage,
    )
    expect(filtered.ids).not.toContain(ids2.zelda)
  })

  it('the site: keywords when the meaning finds nothing close, and for suggestions', async () => {
    const voyage = { apiKey: 'test', fetch: topicVoyage }
    const none = await siteSearch(payload, { q: `geralt ${RUN2}`, kind: 'full' }, voyage)
    expect(none.engine).toBe('keywords')
    expect(none.ids[0]).toBe(ids2.witcher)
    let called = false
    const suggest = await siteSearch(
      payload,
      { q: `geralt ${RUN2}`, kind: 'suggest' },
      { apiKey: 'test', fetch: async (u, i) => ((called = true), topicVoyage(u, i)) },
    )
    expect(called).toBe(false)
    expect(suggest.ids[0]).toBe(ids2.witcher)
    const down = await siteSearch(
      payload,
      { q: `geralt ${RUN2}`, kind: 'full' },
      { apiKey: 'test', fetch: async () => new Response('down', { status: 503 }) },
    )
    expect(down.engine).toBe('keywords')
  })

  it('passages: the best one of each article close in meaning, nothing when none is', async () => {
    const voyage = { apiKey: 'test', fetch: topicVoyage }
    const hits = await searchPassages(payload, 'panne', 5, voyage)
    expect(hits[0]?.id).toBe(ids2.outage)
    expect(hits[0]?.text).toBeTruthy()
    expect(await searchPassages(payload, `geralt ${RUN2}`, 5, voyage)).toEqual([])
  })

  it('read next: the published articles close in meaning, never the far ones', async () => {
    const related = (await relatedArticles(payload, ids2.zelda, 5)).map((r) => r.id)
    expect(related).toContain(ids2.zeldaTwo)
    expect(related).not.toContain(ids2.draft)
    expect(related).not.toContain(ids2.witcher)
  })

  it("the scout's hint: the published article closest to a draft, when very close", async () => {
    const close = await closestPublished(payload, 'Steam outage hits the store', {
      apiKey: 'test',
      fetch: topicVoyage,
    })
    expect(close?.id).toBe(ids2.outage)
    expect(close?.score).toBeGreaterThan(0.75)
    expect(await closestPublished(payload, 'anything', { apiKey: '' })).toBeNull()
  })
})
