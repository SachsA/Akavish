/**
 * The private MCP's article tools (src/mcp/studio.ts): a draft written in the
 * conversation lands as a draft, never published, told on Discord; the drafts
 * list and the article reader; a translation is queued for published articles
 * only. The scout story tools are tested in scout.int.spec.ts (it wipes the
 * scout collections).
 */
import { getPayload, type Payload } from 'payload'
import config from '@/payload.config'
import {
  createDraft,
  getArticle,
  listDrafts,
  queueTranslation,
  type StudioDeps,
} from '@/mcp/studio'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

let payload: Payload
const audits: string[] = []
const created: number[] = []
const deps = (): StudioDeps => ({
  payload,
  serverUrl: 'https://cms.test/',
  audit: async (t) => void audits.push(t),
})

beforeAll(async () => {
  payload = await getPayload({ config: await config })
})

afterAll(async () => {
  await payload.delete({
    collection: 'payload-jobs',
    where: { taskSlug: { equals: 'translateArticle' }, completedAt: { exists: false } } as never,
    overrideAccess: true,
  })
  for (const id of created) {
    await payload
      .delete({ collection: 'articles', id, overrideAccess: true })
      .catch(() => undefined)
  }
})

describe('the private MCP: articles', () => {
  it('creates a draft from text, lists it and reads it back', async () => {
    const out = await createDraft(deps(), {
      title: 'MCP studio draft check',
      excerpt: 'A draft written from a conversation, to check the private MCP.',
      category: 'news',
      blocks: [
        { type: 'paragraph', text: 'First paragraph of the MCP draft.' },
        { type: 'heading', text: 'A heading' },
        { type: 'list', items: ['one', 'two'] },
      ],
      sources: [{ name: 'Example', title: 'The source', url: 'https://example.com/source' }],
    })
    created.push(out.articleId)
    expect(out).toEqual({
      created: true,
      articleId: out.articleId,
      status: 'draft',
      admin: `https://cms.test/admin/collections/articles/${out.articleId}`,
    })
    expect(audits).toEqual([`brouillon créé « MCP studio draft check » → ${out.admin}`])

    const doc = await payload.findByID({
      collection: 'articles',
      id: out.articleId,
      draft: true,
      overrideAccess: true,
    })
    expect(doc).toMatchObject({
      status: 'draft',
      _status: 'draft',
      aiAssisted: true,
      category: 'news',
    })
    expect(doc.publishedAt ?? null).toBeNull()

    const list = await listDrafts(deps(), 50)
    expect(list.drafts.find((d) => d.id === out.articleId)).toMatchObject({
      title: 'MCP studio draft check',
      aiAssisted: true,
    })

    const read = await getArticle(deps(), out.articleId)
    expect(read).toMatchObject({ id: out.articleId, status: 'draft', french: null })
    expect(read!.text).toContain('First paragraph of the MCP draft.')
    expect(read!.text).toContain('The source')
    expect(await getArticle(deps(), 999_999_999)).toBeNull()
  })

  it('queues a translation for a published article only', async () => {
    const [draftId] = created
    expect(await queueTranslation(deps(), draftId, false)).toEqual({
      error: `Article ${draftId} isn't published: only published articles are translated.`,
    })
    expect(await queueTranslation(deps(), 999_999_999, false)).toEqual({
      error: 'No article 999999999.',
    })

    const author = await payload.find({ collection: 'authors', limit: 1, overrideAccess: true })
    const pub = await payload.create({
      collection: 'articles',
      data: {
        title: 'MCP studio published check',
        excerpt: 'A published article for the translation tool.',
        category: 'news',
        status: 'published',
        _status: 'published',
        author: author.docs[0].id,
        content: {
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
                children: [
                  {
                    type: 'text',
                    text: 'Body.',
                    format: 0,
                    version: 1,
                    detail: 0,
                    mode: 'normal',
                    style: '',
                  },
                ],
              },
            ],
          },
        },
      } as never,
      overrideAccess: true,
    })
    created.push(Number(pub.id))
    audits.length = 0
    expect(await queueTranslation(deps(), Number(pub.id), true)).toMatchObject({ queued: true })
    const { docs } = await payload.find({
      collection: 'payload-jobs',
      where: { taskSlug: { equals: 'translateArticle' }, completedAt: { exists: false } } as never,
      overrideAccess: true,
    })
    expect(docs.map((j) => (j as unknown as { input: unknown }).input)).toContainEqual({
      articleId: Number(pub.id),
      force: true,
    })
    expect(audits).toEqual(['traduction relancée pour « MCP studio published check » (forcée)'])
  })
})
