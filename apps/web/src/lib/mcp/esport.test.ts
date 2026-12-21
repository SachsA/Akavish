import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { EsportRow } from '@/lib/esport'

const mockFetchEsportMatches = vi.fn()

vi.mock('@/lib/payload', async () => {
  const actual = await vi.importActual<typeof import('@/lib/payload')>('@/lib/payload')
  return { ...actual, fetchEsportMatches: (...args: unknown[]) => mockFetchEsportMatches(...args) }
})

import { selectMatches, toMatchItem } from './esport'
import { createMcpServer } from './server'

function row(over: Partial<EsportRow>): EsportRow {
  return {
    id: 1,
    game: 'cs2',
    status: 'not_started',
    at: '2026-12-22T15:00:00Z',
    endAt: null,
    bestOf: 3,
    name: 'Vitality vs NAVI',
    t1: { id: 10, name: 'Vitality', acronym: 'VIT', logo: null },
    t2: { id: 11, name: 'NAVI', acronym: 'NAVI', logo: null },
    s1: null,
    s2: null,
    winner: null,
    forfeit: false,
    stream: 'https://www.twitch.tv/eslcs',
    event: 'IEM Katowice 2027',
    stage: 'Playoffs',
    tier: 's',
    tournamentId: 100,
    tournamentSlug: 'iem-katowice-2027-playoffs',
    ...over,
  } as EsportRow
}

const CALENDAR = [
  row({ id: 1, status: 'running', name: 'Vitality vs NAVI', s1: 1, s2: 0 }),
  row({ id: 2, status: 'not_started', name: 'G2 vs FaZe', at: '2026-12-22T18:00:00Z' }),
  row({ id: 3, status: 'not_started', game: 'valorant', name: 'FNATIC vs Sentinels', tournamentSlug: null }),
]

const RESULTS = [
  row({ id: 4, status: 'finished', name: 'MOUZ vs Spirit', s1: 2, s2: 1, winner: 1, tournamentSlug: null }),
]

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

describe('esport helpers', () => {
  it('picks matches by status and game', () => {
    const rows = { calendar: CALENDAR, results: RESULTS }
    expect(selectMatches(rows, 'live', undefined).map((r) => r.id)).toEqual([1])
    expect(selectMatches(rows, 'upcoming', undefined).map((r) => r.id)).toEqual([2, 3])
    expect(selectMatches(rows, 'upcoming', 'valorant').map((r) => r.id)).toEqual([3])
    expect(selectMatches(rows, 'finished', undefined).map((r) => r.id)).toEqual([4])
  })

  it('never returns scores, winners, streams or teams, and links to the site', () => {
    const item = toMatchItem(RESULTS[0], 'finished', 'fr')
    expect(Object.keys(item).sort()).toEqual(
      ['beginAt', 'game', 'gameLabel', 'name', 'stage', 'status', 'tournament', 'url'].sort()
    )
    expect(item.url).toBe('http://localhost:3000/fr/esport/results')
    expect(toMatchItem(CALENDAR[0], 'live', 'en').url).toBe(
      'http://localhost:3000/esport/tournaments/iem-katowice-2027-playoffs'
    )
    expect(toMatchItem(CALENDAR[2], 'upcoming', 'en').url).toBe('http://localhost:3000/esport/calendar')
  })
})

describe('list_esport_matches tool', () => {
  beforeEach(() => {
    mockFetchEsportMatches.mockReset()
    mockFetchEsportMatches.mockImplementation(async (kind: 'results' | 'calendar') =>
      kind === 'results' ? RESULTS : CALENDAR
    )
  })

  it('lists live matches by default with the PandaScore source and no score in the text', async () => {
    await withClient(async (client) => {
      const result = await client.callTool({ name: 'list_esport_matches', arguments: {} })
      expect(result.isError).toBeFalsy()
      const structured = result.structuredContent as {
        status: string
        source: string
        matches: Array<{ name: string }>
      }
      expect(structured.status).toBe('live')
      expect(structured.source).toContain('PandaScore')
      expect(structured.matches.map((m) => m.name)).toEqual(['Vitality vs NAVI'])
      const text = (result.content as Array<{ type: string; text: string }>)[0].text
      expect(text).not.toMatch(/1\s*[-:]\s*0/)
      expect(text).not.toContain('twitch.tv')
    })
  })

  it('reads only the Results for finished matches and validates its inputs', async () => {
    await withClient(async (client) => {
      const finished = await client.callTool({ name: 'list_esport_matches', arguments: { status: 'finished' } })
      expect(mockFetchEsportMatches).toHaveBeenCalledWith('results')
      expect(mockFetchEsportMatches).not.toHaveBeenCalledWith('calendar')
      const structured = finished.structuredContent as { matches: Array<Record<string, unknown>> }
      expect(structured.matches[0]).not.toHaveProperty('winner')

      const badGame = await client.callTool({ name: 'list_esport_matches', arguments: { game: 'fortnite' } })
      expect(badGame.isError).toBe(true)
      const tooMany = await client.callTool({ name: 'list_esport_matches', arguments: { limit: 26 } })
      expect(tooMany.isError).toBe(true)
    })
  })
})
