/**
 * Semantic search, step 2 (src/search/semantic-search.ts) against the
 * local/CI Postgres with pgvector, Voyage faked with vectors that only say
 * which topic a text is about: keywords find words and typos, semantic finds
 * the topic, hybrid both; only published articles come back.
 */
import { getPayload, type Payload } from 'payload'
import config from '@/payload.config'
import { EMBED_DIMENSIONS, runSemanticIndex } from '@/search/semantic-index'
import { indexReady, searchKeywords, searchSemantic, siteSearch } from '@/search/semantic-search'
import type { FetchLike } from '@/scout/anthropic'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

let payload: Payload
const RUN = `ss${Date.now().toString(36)}`
const created: Array<{ collection: 'articles' | 'authors'; id: number | string }> = []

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
const fakeVoyage: FetchLike = async (_url, init) => {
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

const ids: Record<string, number> = {}

beforeAll(async () => {
  payload = await getPayload({ config })
  const author = await payload.create({
    collection: 'authors',
    data: { name: `${RUN} Author` } as never,
  })
  created.push({ collection: 'authors', id: author.id })
  const make = async (key: string, title: string, text: string, status = 'published') => {
    const doc = await payload.create({
      collection: 'articles',
      data: {
        title: `${title} ${RUN}`,
        excerpt: text,
        content: body(text),
        category: 'news',
        status,
        _status: status === 'published' ? 'published' : 'draft',
        author: author.id,
      } as never,
      overrideAccess: true,
    })
    created.push({ collection: 'articles', id: doc.id })
    ids[key] = Number(doc.id)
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
  for (let i = 0; i < 10; i++) {
    const out = await runSemanticIndex(payload, {
      apiKey: 'test',
      fetch: fakeVoyage,
      tokensPerRun: 1_000_000,
    })
    if (!out.embedded && !out.checked) break
  }
})

afterAll(async () => {
  for (const c of created.reverse())
    await payload
      .delete({ collection: c.collection, id: c.id, overrideAccess: true })
      .catch(() => {})
})

describe('semantic search', () => {
  it('keywords: the words, and a typo through the headers', async () => {
    const hits = await searchKeywords(payload, `witcher ${RUN}`, 10)
    expect(hits[0]?.id).toBe(ids.witcher)
    const typo = await searchKeywords(payload, `zelad movie direct ${RUN}`, 10)
    expect(typo.map((h) => h.id)).toContain(ids.zelda)
  })

  it('semantic: the topic, without the words', async () => {
    const hits = await searchSemantic(payload, topicVector('panne'), 10)
    expect(hits[0]?.id).toBe(ids.outage)
  })

  it('the site: the meaning, never an unpublished article, the filters', async () => {
    expect(await indexReady(payload)).toBe(true)
    const voyage = { apiKey: 'test', fetch: fakeVoyage }
    const res = await siteSearch(payload, { q: 'panne', kind: 'full', facets: true }, voyage)
    expect(res.engine).toBe('semantic')
    expect(res.ids[0]).toBe(ids.outage)
    expect(res.facets?.news).toBeGreaterThan(0)
    const zelda = await siteSearch(payload, { q: 'zelda', kind: 'full' }, voyage)
    expect(zelda.ids).toContain(ids.zelda)
    expect(zelda.ids).not.toContain(ids.draft)
    const filtered = await siteSearch(
      payload,
      { q: 'zelda', kind: 'full', category: 'review' },
      voyage,
    )
    expect(filtered.ids).not.toContain(ids.zelda)
  })

  it('the site: keywords when the meaning finds nothing close, and for suggestions', async () => {
    const voyage = { apiKey: 'test', fetch: fakeVoyage }
    const none = await siteSearch(payload, { q: `geralt ${RUN}`, kind: 'full' }, voyage)
    expect(none.engine).toBe('keywords')
    expect(none.ids[0]).toBe(ids.witcher)
    let called = false
    const suggest = await siteSearch(
      payload,
      { q: `geralt ${RUN}`, kind: 'suggest' },
      { apiKey: 'test', fetch: async (u, i) => ((called = true), fakeVoyage(u, i)) },
    )
    expect(called).toBe(false)
    expect(suggest.ids[0]).toBe(ids.witcher)
    const down = await siteSearch(
      payload,
      { q: `geralt ${RUN}`, kind: 'full' },
      { apiKey: 'test', fetch: async () => new Response('down', { status: 503 }) },
    )
    expect(down.engine).toBe('keywords')
  })
})
