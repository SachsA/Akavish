import { beforeEach, describe, expect, it, vi } from 'vitest'

const mockGetSearchClient = vi.fn()
const mockFetchAllGames = vi.fn()
const mockSearchArticles = vi.fn()

vi.mock('@/lib/search', async () => {
  const actual = await vi.importActual<typeof import('@/lib/search')>('@/lib/search')
  return {
    ...actual,
    getSearchClient: () => mockGetSearchClient(),
  }
})

vi.mock('@/lib/payload', () => ({
  fetchAllGames: (...args: unknown[]) => mockFetchAllGames(...args),
  searchArticles: (...args: unknown[]) => mockSearchArticles(...args),
}))

import { searchPublishedArticles } from './article-search'

describe('searchPublishedArticles', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockGetSearchClient.mockReturnValue(null)
    mockFetchAllGames.mockResolvedValue([
      { id: '10', slug: 'gta-vi', name: 'Grand Theft Auto VI', releaseDate: '2026-11-19' },
    ])
    mockSearchArticles.mockResolvedValue({
      articles: [
        {
          id: '1',
          slug: 'gta-vi-news',
          title: 'Grand Theft Auto VI launch',
          excerpt: 'Out now.',
          content: '{}',
          category: 'news',
          status: 'published',
          tags: [],
          author: { id: '2', name: 'Alex' },
          createdAt: '2026-12-01T00:00:00.000Z',
          updatedAt: '2026-12-01T00:00:00.000Z',
        },
      ],
      total: 1,
      page: 1,
      totalPages: 1,
    })
  })

  it('matches game acronyms and falls back to the CMS when Meilisearch is unset', async () => {
    const res = await searchPublishedArticles({
      query: { q: 'GTA', page: 1 },
      limit: 10,
      locale: 'en',
    })

    expect(res.engine).toBe('cms')
    expect(res.gameIds).toEqual(['10'])
    expect(mockSearchArticles).toHaveBeenCalledWith({
      q: 'GTA',
      page: 1,
      limit: 10,
      locale: 'en',
      gameIds: ['10'],
    })
    expect(res.hits[0].slug).toBe('gta-vi-news')
  })

  it('falls back to the CMS if Meilisearch throws', async () => {
    mockGetSearchClient.mockReturnValue({
      index: () => ({
        search: vi.fn().mockRejectedValue(new Error('boom')),
      }),
    })

    const res = await searchPublishedArticles({
      query: { q: 'GTA', page: 1 },
      limit: 10,
      locale: 'en',
    })

    expect(res.engine).toBe('cms')
    expect(mockSearchArticles).toHaveBeenCalledTimes(1)
  })

  it('skips Meilisearch for French queries and game filters', async () => {
    const search = vi.fn()
    mockGetSearchClient.mockReturnValue({ index: () => ({ search }) })

    await searchPublishedArticles({
      query: { q: 'GTA', page: 1 },
      limit: 10,
      locale: 'fr',
    })
    await searchPublishedArticles({
      query: { q: 'GTA', game: 'gta-vi', page: 1 },
      limit: 10,
      locale: 'en',
    })

    expect(search).not.toHaveBeenCalled()
    expect(mockSearchArticles).toHaveBeenCalledTimes(2)
  })
})
