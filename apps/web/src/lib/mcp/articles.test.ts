import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Client } from '@modelcontextprotocol/client'
import { InMemoryTransport } from '@modelcontextprotocol/server'
import type { Article } from '@akavish/types'

const mockSearchPublishedArticles = vi.fn()
const mockFetchArticleBySlug = vi.fn()
const mockFetchArticles = vi.fn()

const mockSearchPassages = vi.fn()
vi.mock('@/lib/article-search', () => ({
  searchPublishedArticles: (...args: unknown[]) => mockSearchPublishedArticles(...args),
  searchPassages: (...args: unknown[]) => mockSearchPassages(...args),
}))

vi.mock('@/lib/payload', () => ({
  fetchArticleBySlug: (...args: unknown[]) => mockFetchArticleBySlug(...args),
  fetchArticles: (...args: unknown[]) => mockFetchArticles(...args),
}))

import { createMcpServer } from './server'

function sampleArticle(overrides: Partial<Article> = {}): Article {
  return {
    id: '1',
    slug: 'gta-vi-review',
    title: 'GTA VI Review',
    excerpt: 'An ambitious return to Vice City.',
    content: JSON.stringify({
      root: {
        type: 'root',
        children: [{ type: 'paragraph', children: [{ type: 'text', text: 'Full review text.' }] }],
      },
    }),
    category: 'review',
    status: 'published',
    tags: ['GTA', 'Rockstar'],
    game: { id: '10', slug: 'gta-vi', name: 'Grand Theft Auto VI', platforms: ['ps5'], genre: ['Action'] },
    author: { id: '2', name: 'Alex' },
    publishedAt: '2026-12-20T10:00:00.000Z',
    createdAt: '2026-12-20T09:00:00.000Z',
    updatedAt: '2026-12-20T10:00:00.000Z',
    score: 9.5,
    spoiler: false,
    ...overrides,
  }
}

async function withClient<T>(fn: (client: Client) => Promise<T>): Promise<T> {
  const server = createMcpServer()
  const client = new Client({ name: 'test-client', version: '1.0.0' })
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)])
  try {
    return await fn(client)
  } finally {
    await Promise.all([client.close(), server.close()])
  }
}

describe('MCP article tools', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('registers the three article tools', async () => {
    await withClient(async (client) => {
      const { tools } = await client.listTools()
      const names = tools.map((t) => t.name)
      expect(names).toContain('get_article')
      expect(names).toContain('list_latest_articles')
      expect(names).toContain('search_articles')
    })
  })

  it('searches published articles and returns localized URLs', async () => {
    mockSearchPublishedArticles.mockResolvedValue({
      hits: [
        {
          id: '1',
          slug: 'gta-vi-review',
          title: 'Test de GTA VI',
          excerpt: 'Un retour ambitieux.',
          category: 'review',
          game: 'Grand Theft Auto VI',
          publishedAt: '2026-12-20T10:00:00.000Z',
        },
      ],
      total: 1,
      page: 1,
      totalPages: 1,
      engine: 'cms',
      matchedGames: [],
      gameIds: ['10'],
    })

    await withClient(async (client) => {
      const result = await client.callTool({
        name: 'search_articles',
        arguments: { query: 'GTA', category: 'review', limit: 5, lang: 'fr' },
      })

      expect(result.isError).toBeFalsy()
      expect(mockSearchPublishedArticles).toHaveBeenCalledWith({
        query: { q: 'GTA', category: 'review', page: 1 },
        limit: 5,
        locale: 'fr',
        withFacets: false,
        route: '/api/mcp',
      })
      const structured = result.structuredContent as {
        total: number
        lang: string
        articles: Array<{ slug: string; url: string; game: string | null }>
      }
      expect(structured.total).toBe(1)
      expect(structured.lang).toBe('fr')
      expect(structured.articles[0].url).toBe('http://localhost:3000/fr/article/gta-vi-review')
      expect(structured.articles[0].game).toBe('Grand Theft Auto VI')
    })
  })

  it('semantic_search returns each article with its passage, or says none is close', async () => {
    mockSearchPassages.mockResolvedValueOnce([
      {
        id: 1,
        slug: 'witcher-4',
        title: 'The Witcher 4',
        locale: 'en',
        position: 2,
        text: 'Ciri leads.',
        score: 0.71234,
      },
    ])
    await withClient(async (client) => {
      const result = await client.callTool({
        name: 'semantic_search',
        arguments: { query: 'who is the hero', lang: 'en' },
      })
      expect(result.isError).toBeFalsy()
      const structured = result.structuredContent as { results: Array<{ passage: string; url: string; score: number }> }
      expect(structured.results[0]).toMatchObject({
        passage: 'Ciri leads.',
        url: 'http://localhost:3000/article/witcher-4',
        score: 0.712,
      })
    })
    mockSearchPassages.mockResolvedValueOnce([])
    await withClient(async (client) => {
      const result = await client.callTool({ name: 'semantic_search', arguments: { query: 'crêpes' } })
      expect(result.isError).toBeFalsy()
      expect(JSON.stringify(result.content)).toContain('No article')
    })
  })

  it('rejects limits above 25 and unknown categories', async () => {
    await withClient(async (client) => {
      const tooHigh = await client.callTool({
        name: 'list_latest_articles',
        arguments: { limit: 100 },
      })
      expect(tooHigh.isError).toBe(true)

      const badCat = await client.callTool({
        name: 'search_articles',
        arguments: { query: 'gta', category: 'reviews' },
      })
      expect(badCat.isError).toBe(true)

      const badSlug = await client.callTool({
        name: 'get_article',
        arguments: { slug: '../secret' },
      })
      expect(badSlug.isError).toBe(true)
    })
  })

  it('returns article content, spoiler warning, and FR fallback notice', async () => {
    mockFetchArticleBySlug.mockResolvedValue(sampleArticle({ spoiler: true, fr: undefined }))

    await withClient(async (client) => {
      const result = await client.callTool({
        name: 'get_article',
        arguments: { slug: 'gta-vi-review', lang: 'fr' },
      })

      expect(mockFetchArticleBySlug).toHaveBeenCalledWith('gta-vi-review', 'fr')
      expect(result.isError).toBeFalsy()
      const text = (result.content as Array<{ type: string; text: string }>)[0].text
      expect(text).toContain('SPOILER')
      expect(text).toContain('traduction française indisponible')
      const structured = result.structuredContent as {
        spoiler: boolean
        translated: boolean
        score: number | null
        url: string
        content: string
      }
      expect(structured.spoiler).toBe(true)
      expect(structured.translated).toBe(false)
      expect(structured.score).toBe(9.5)
      expect(structured.url).toBe('http://localhost:3000/fr/article/gta-vi-review')
      expect(structured.content).toBe('Full review text.')
    })
  })

  it('returns a readable error when an article is missing or unpublished', async () => {
    mockFetchArticleBySlug.mockResolvedValue(null)

    await withClient(async (client) => {
      const result = await client.callTool({
        name: 'get_article',
        arguments: { slug: 'draft-secret' },
      })

      expect(result.isError).toBe(true)
      const text = (result.content as Array<{ type: string; text: string }>)[0].text
      expect(text).toContain('No published article found with slug "draft-secret"')
    })
  })

  it('lists latest articles with default limit 10 and catches CMS failures', async () => {
    mockFetchArticles.mockResolvedValue({
      data: [sampleArticle()],
      total: 42,
      page: 1,
      perPage: 10,
      totalPages: 5,
    })

    await withClient(async (client) => {
      const result = await client.callTool({
        name: 'list_latest_articles',
        arguments: {},
      })
      expect(mockFetchArticles).toHaveBeenCalledWith({
        category: undefined,
        limit: 10,
        page: 1,
        locale: 'en',
      })
      expect(result.isError).toBeFalsy()
      const structured = result.structuredContent as { total: number; articles: Array<{ url: string }> }
      expect(structured.total).toBe(42)
      expect(structured.articles[0].url).toBe('http://localhost:3000/article/gta-vi-review')
    })

    mockFetchArticles.mockRejectedValue(new Error('CMS exploded'))
    await withClient(async (client) => {
      const result = await client.callTool({
        name: 'list_latest_articles',
        arguments: {},
      })
      expect(result.isError).toBe(true)
      const text = (result.content as Array<{ type: string; text: string }>)[0].text
      expect(text).not.toContain('CMS exploded')
      expect(text).toContain('Unable to list the latest articles')
    })
  })
})
