import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { CalendarEvent } from '@/lib/events'

const mockFetchEvents = vi.fn()

vi.mock('@/lib/payload', async () => {
  const actual = await vi.importActual<typeof import('@/lib/payload')>('@/lib/payload')
  return { ...actual, fetchEvents: (...args: unknown[]) => mockFetchEvents(...args) }
})

import { selectEvents, toEventItem } from './events'
import { createMcpServer } from './server'

const NOW = Date.parse('2026-12-10T20:00:00Z')

const EVENTS: CalendarEvent[] = [
  {
    slug: 'summer-game-fest-2026',
    name: 'Summer Game Fest 2026',
    kind: 'showcase',
    startAt: '2026-06-05T21:00:00Z',
    timeKnown: true,
    endAt: null,
    location: 'Los Angeles',
    streamUrl: 'https://www.youtube.com/@summergamefest',
    officialUrl: 'https://www.summergamefest.com',
    summary: 'The summer showcase.',
    summaryFr: 'La conférence de l’été.',
    article: { slug: 'sgf-2026-recap', title: 'Summer Game Fest 2026 recap', titleFr: 'Le récap du Summer Game Fest' },
  },
  {
    slug: 'the-game-awards-2026',
    name: 'The Game Awards 2026',
    kind: 'awards',
    startAt: '2026-12-10T19:30:00Z',
    timeKnown: true,
    endAt: null,
    location: null,
    streamUrl: null,
    officialUrl: null,
    summary: 'The awards.',
    summaryFr: null,
    article: null,
  },
  {
    slug: 'nintendo-direct-february',
    name: 'Nintendo Direct',
    kind: 'showcase',
    startAt: '2027-02-12T00:00:00Z',
    timeKnown: false,
    endAt: null,
    location: null,
    streamUrl: null,
    officialUrl: null,
    summary: null,
    summaryFr: null,
    article: null,
  },
  {
    slug: 'gamescom-2027',
    name: 'Gamescom 2027',
    kind: 'expo',
    startAt: '2027-08-25T00:00:00Z',
    timeKnown: false,
    endAt: '2027-08-29T00:00:00Z',
    location: 'Cologne',
    streamUrl: null,
    officialUrl: null,
    summary: null,
    summaryFr: null,
    article: null,
  },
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

describe('events helpers', () => {
  it('splits the calendar like the site: on now, upcoming soonest first, past latest first', () => {
    expect(selectEvents(EVENTS, 'live', NOW).map((e) => e.slug)).toEqual(['the-game-awards-2026'])
    expect(selectEvents(EVENTS, 'upcoming', NOW).map((e) => e.slug)).toEqual([
      'nintendo-direct-february',
      'gamescom-2027',
    ])
    expect(selectEvents(EVENTS, 'past', NOW).map((e) => e.slug)).toEqual(['summer-game-fest-2026'])
  })

  it('localizes the summary and the recap, with English fallback', () => {
    const fr = toEventItem(EVENTS[0], 'fr')
    expect(fr.summary).toBe('La conférence de l’été.')
    expect(fr.articleTitle).toBe('Le récap du Summer Game Fest')
    expect(fr.articleUrl).toBe('http://localhost:3000/fr/article/sgf-2026-recap')
    expect(fr.url).toBe('http://localhost:3000/fr/conferences/calendar#summer-game-fest-2026')

    const fallback = toEventItem(EVENTS[1], 'fr')
    expect(fallback.summary).toBe('The awards.')
    expect(fallback.articleUrl).toBeNull()
  })
})

describe('list_events tool', () => {
  beforeEach(() => {
    mockFetchEvents.mockReset()
    mockFetchEvents.mockResolvedValue(EVENTS)
  })

  it('lists upcoming events by default, capped by limit', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
    try {
      await withClient(async (client) => {
        const result = await client.callTool({ name: 'list_events', arguments: { limit: 1 } })
        expect(result.isError).toBeFalsy()
        const structured = result.structuredContent as { when: string; total: number; events: Array<{ slug: string }> }
        expect(structured.when).toBe('upcoming')
        expect(structured.total).toBe(2)
        expect(structured.events.map((e) => e.slug)).toEqual(['nintendo-direct-february'])
      })
    } finally {
      vi.useRealTimers()
    }
  })

  it('rejects a limit above the cap and returns a readable error when the CMS fails', async () => {
    await withClient(async (client) => {
      const tooMany = await client.callTool({ name: 'list_events', arguments: { limit: 100 } })
      expect(tooMany.isError).toBe(true)

      mockFetchEvents.mockRejectedValue(new Error('CMS events: 500'))
      const failed = await client.callTool({ name: 'list_events', arguments: {} })
      expect(failed.isError).toBe(true)
      const text = (failed.content as Array<{ type: string; text: string }>)[0].text
      expect(text).toContain('Unable to load the events calendar')
    })
  })
})
