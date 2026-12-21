import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { GameEntity, GameListItem } from '@/lib/payload'

const mockFetchAllGames = vi.fn()
const mockFetchAllPlatforms = vi.fn()
const mockFetchGameBySlug = vi.fn()
const mockFetchGameStats = vi.fn()
const mockFetchArticles = vi.fn()

vi.mock('@/lib/payload', async () => {
  const actual = await vi.importActual<typeof import('@/lib/payload')>('@/lib/payload')
  return {
    ...actual,
    fetchAllGames: (...args: unknown[]) => mockFetchAllGames(...args),
    fetchAllPlatforms: (...args: unknown[]) => mockFetchAllPlatforms(...args),
    fetchGameBySlug: (...args: unknown[]) => mockFetchGameBySlug(...args),
    fetchGameStats: (...args: unknown[]) => mockFetchGameStats(...args),
    fetchArticles: (...args: unknown[]) => mockFetchArticles(...args),
  }
})

import { filterReleasesInWindow, parseIsoDate, platformNames, RELEASE_SOURCE, resolveReleaseWindow } from './games'
import { createMcpServer } from './server'

const PLATFORMS = [
  { value: 'ps5', label: 'PlayStation 5', short: 'PS5', family: 'playstation', position: 1 },
  { value: 'pc', label: 'PC', short: 'PC', family: 'pc', position: 2 },
  { value: 'switch-2', label: 'Nintendo Switch 2', short: 'Switch 2', family: 'nintendo', position: 3 },
]

const GAMES: GameListItem[] = [
  {
    id: '1',
    slug: 'gta-vi',
    name: 'Grand Theft Auto VI',
    cover: 'https://media.akavish.gg/gta-vi.webp',
    releaseDate: '2026-11-19',
    releases: [{ platforms: ['ps5'], date: '2026-11-19', precision: 'day' }],
    developers: ['rockstar'],
    publishers: ['take-two'],
    genres: ['Action'],
  },
  {
    id: '2',
    slug: 'metro-2039',
    name: 'Metro 2039',
    releaseDate: '2027-11-01',
    releases: [
      { platforms: ['pc', 'ps5'], date: '2027-11-01', precision: 'month' },
      { platforms: ['switch-2'], date: '2028-01-01', precision: 'year' },
    ],
    developers: [],
    publishers: [],
    genres: ['FPS'],
  },
  {
    id: '3',
    slug: 'mystery-rpg',
    name: 'Mystery RPG',
    releaseDate: '2027-01-01',
    releases: [
      { platforms: ['ps5'], date: '2027-01-01', precision: 'year' },
      { platforms: ['pc'], date: null, precision: 'tba' },
    ],
    developers: [],
    publishers: [],
    genres: ['RPG'],
  },
]

const GAME_DETAIL: GameEntity = {
  id: '1',
  slug: 'gta-vi',
  name: 'Grand Theft Auto VI',
  description: 'Open-world crime saga in Vice City.',
  platforms: ['ps5'],
  releases: [{ platforms: ['ps5'], date: '2026-11-19', precision: 'day' }],
  genre: ['Action'],
  developers: [{ slug: 'rockstar-games', name: 'Rockstar Games' }],
  publishers: [{ slug: 'take-two', name: 'Take-Two' }],
  timeToBeat: { main: 40, extras: 70, complete: 110, count: 10 },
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

describe('release window helpers', () => {
  it('validates real calendar dates', () => {
    expect(parseIsoDate('2027-11-01')?.date).toBe('2027-11-01')
    expect(parseIsoDate('2027-02-30')).toBeNull()
    expect(parseIsoDate('not-a-date')).toBeNull()
  })

  it('defaults to 30 days and enforces the 1-year cap', () => {
    expect(resolveReleaseWindow(undefined, undefined, '2027-01-01')).toEqual({
      ok: true,
      from: '2027-01-01',
      to: '2027-01-31',
    })
    expect(resolveReleaseWindow('2027-05-01', '2027-04-01').ok).toBe(false)
    expect(resolveReleaseWindow('2027-01-01', '2028-06-01').ok).toBe(false)
    expect(resolveReleaseWindow('2027-01-01', '2028-01-01').ok).toBe(true)
  })

  it('filters overlapping releases by platform and excludes TBA', () => {
    const matches = filterReleasesInWindow(GAMES, '2027-11-01', '2027-11-30', 'ps5', 'en', PLATFORMS as never)
    expect(matches.map((m) => m.slug)).toEqual(['metro-2039', 'mystery-rpg'])
    expect(matches[0].platforms).toEqual(['pc', 'ps5'])
    expect(matches[0].url).toBe('http://localhost:3000/game/metro-2039')
  })
})

describe('MCP game tools', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockFetchAllGames.mockResolvedValue(GAMES)
    mockFetchAllPlatforms.mockResolvedValue(PLATFORMS)
    mockFetchGameBySlug.mockResolvedValue(GAME_DETAIL)
    mockFetchGameStats.mockResolvedValue({
      ratingAvg: 9,
      ratingCount: 2,
      main: 50,
      mainRuns: 2,
      extras: null,
      extrasRuns: 0,
      complete: null,
      completeRuns: 0,
      withDlc: null,
      withDlcRuns: 0,
    })
    mockFetchArticles.mockResolvedValue({
      data: [
        {
          id: '9',
          slug: 'gta-vi-review',
          title: 'GTA VI Review',
          category: 'review',
          publishedAt: '2026-11-20T12:00:00.000Z',
        },
      ],
      total: 1,
      page: 1,
      perPage: 5,
      totalPages: 1,
    })
  })

  it('finds games by acronym with search_games', async () => {
    await withClient(async (client) => {
      const result = await client.callTool({
        name: 'search_games',
        arguments: { query: 'GTA' },
      })
      expect(result.isError).toBeFalsy()
      const structured = result.structuredContent as { games: Array<{ slug: string; url: string }> }
      expect(structured.games.map((g) => g.slug)).toEqual(['gta-vi'])
      expect(structured.games[0].url).toBe('http://localhost:3000/game/gta-vi')
    })
  })

  it('returns blended timeToBeat with IGDB.com attribution and latest articles on get_game', async () => {
    await withClient(async (client) => {
      const result = await client.callTool({
        name: 'get_game',
        arguments: { slug: 'gta-vi', lang: 'fr' },
      })
      expect(mockFetchGameBySlug).toHaveBeenCalledWith('gta-vi', 'fr')
      expect(result.isError).toBeFalsy()
      const structured = result.structuredContent as {
        releaseSource: string | null
        timeToBeat: { main: number | null; count: number; source: string } | null
        recentArticles: Array<{ url: string }>
        url: string
      }
      expect(structured.url).toBe('http://localhost:3000/fr/game/gta-vi')
      expect(structured.releaseSource).toBe(RELEASE_SOURCE)
      // (40 * 10 + 50 * 2) / 12 = 41.666... -> rounded to nearest 0.5 = 41.5
      expect(structured.timeToBeat?.main).toBe(41.5)
      expect(structured.timeToBeat?.count).toBe(12)
      expect(structured.timeToBeat?.source).toContain('IGDB.com')
      expect(structured.recentArticles[0].url).toBe('http://localhost:3000/fr/article/gta-vi-review')
    })
  })

  it('returns null timeToBeat when neither IGDB nor Akavish players have data', async () => {
    mockFetchGameBySlug.mockResolvedValue({ ...GAME_DETAIL, timeToBeat: undefined })
    mockFetchGameStats.mockResolvedValue(null)

    await withClient(async (client) => {
      const result = await client.callTool({
        name: 'get_game',
        arguments: { slug: 'gta-vi' },
      })
      const structured = result.structuredContent as { timeToBeat: unknown }
      expect(structured.timeToBeat).toBeNull()
    })
  })

  it('returns a readable error when the game is not found', async () => {
    mockFetchGameBySlug.mockResolvedValue(null)
    await withClient(async (client) => {
      const result = await client.callTool({
        name: 'get_game',
        arguments: { slug: 'missing-game' },
      })
      expect(result.isError).toBe(true)
      const text = (result.content as Array<{ type: string; text: string }>)[0].text
      expect(text).toContain('No game found with slug "missing-game"')
    })
  })

  it('enforces date range and limit validation on list_upcoming_releases', async () => {
    await withClient(async (client) => {
      const ok = await client.callTool({
        name: 'list_upcoming_releases',
        arguments: { from: '2027-11-01', to: '2027-11-30', platform: 'ps5' },
      })
      expect(ok.isError).toBeFalsy()
      const structured = ok.structuredContent as { total: number; source: string; releases: Array<{ slug: string }> }
      expect(structured.source).toBe(RELEASE_SOURCE)
      expect(structured.total).toBe(2)
      expect(structured.releases.map((r) => r.slug)).toEqual(['metro-2039', 'mystery-rpg'])

      const tooWide = await client.callTool({
        name: 'list_upcoming_releases',
        arguments: { from: '2027-01-01', to: '2029-01-01' },
      })
      expect(tooWide.isError).toBe(true)

      const tooMany = await client.callTool({
        name: 'list_upcoming_releases',
        arguments: { limit: 100 },
      })
      expect(tooMany.isError).toBe(true)
    })
  })
})

describe('platformNames', () => {
  it('shows the short console names and keeps an unknown slug as is', () => {
    const all = [
      { value: 'ps5', short: 'PS5', label: 'PlayStation 5' },
      { value: 'switch-2', short: 'Switch 2', label: 'Nintendo Switch 2' },
    ] as unknown as Parameters<typeof platformNames>[1]
    expect(platformNames(['switch-2', 'ps5', 'amiga'], all)).toBe('Switch 2, PS5, amiga')
  })
})
