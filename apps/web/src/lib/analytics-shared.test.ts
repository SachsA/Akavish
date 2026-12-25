import { describe, expect, it } from 'vitest'
import { isBot, mcpToolsCalled, pageKind, readDone, refSource } from './analytics-shared'

describe('pageKind', () => {
  it('names each kind of page, in both languages', () => {
    expect(pageKind('/')).toBe('home')
    expect(pageKind('/fr')).toBe('home')
    expect(pageKind('/fr/article/gta-6?utm_source=x')).toBe('article')
    expect(pageKind('/leaks')).toBe('category')
    expect(pageKind('/esport')).toBe('category')
    expect(pageKind('/esport/cs2')).toBe('esport')
    expect(pageKind('/conferences/calendar')).toBe('conference')
    expect(pageKind('/game/elden-ring')).toBe('game')
    expect(pageKind('/games/releases')).toBe('games')
    expect(pageKind('/fr/search')).toBe('search')
    expect(pageKind('/u/alex')).toBe('profile')
    expect(pageKind('/account/game-list')).toBe('account')
    expect(pageKind('/privacy')).toBe('other')
  })
})

describe('refSource', () => {
  const host = 'akavish.gg'
  it('our own utm_source first, then the referrer, else direct', () => {
    expect(refSource('https://www.google.com/', host, 'discord')).toBe('discord')
    expect(refSource('', host, 'IG')).toBe('instagram')
    expect(refSource('', host, 'something')).toBe('other')
    expect(refSource('', host)).toBe('direct')
    expect(refSource('not a url', host)).toBe('direct')
    expect(refSource('https://www.google.fr/', host)).toBe('google')
    expect(refSource('https://news.google.com/', host)).toBe('google-news')
    expect(refSource('https://duckduckgo.com/', host)).toBe('search-engine')
    expect(refSource('https://l.instagram.com/', host)).toBe('instagram')
    expect(refSource('https://t.co/abc', host)).toBe('x')
    expect(refSource('https://chatgpt.com/', host)).toBe('ai')
    expect(refSource('https://akavish.gg/leaks', host)).toBe('internal')
    expect(refSource('https://example.org/', host)).toBe('other')
  })
})

describe('readDone', () => {
  it('the end reached after a third of the reading time, 15 s at least', () => {
    expect(readDone(false, 600_000, 3)).toBe(false)
    expect(readDone(true, 10_000, 0)).toBe(false)
    expect(readDone(true, 15_000, 0)).toBe(true)
    expect(readDone(true, 50_000, 6)).toBe(false) // 6 min → 2 min needed
    expect(readDone(true, 120_000, 6)).toBe(true)
  })
})

describe('isBot and mcpToolsCalled', () => {
  it('drops robots and scripts', () => {
    expect(isBot(null)).toBe(true)
    expect(isBot('Mozilla/5.0 (compatible; Googlebot/2.1)')).toBe(true)
    expect(isBot('curl/8.0')).toBe(true)
    expect(isBot('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 Safari/605.1.15')).toBe(false)
  })

  it('finds the tools called, in one message or a batch', () => {
    expect(mcpToolsCalled({ jsonrpc: '2.0', method: 'tools/call', params: { name: 'get_game' } })).toEqual(['get_game'])
    expect(
      mcpToolsCalled([
        { method: 'tools/list' },
        { method: 'tools/call', params: { name: 'search_articles' } },
        { method: 'tools/call', params: { name: 'bad name!' } },
      ])
    ).toEqual(['search_articles'])
    expect(mcpToolsCalled(undefined)).toEqual([])
  })
})
