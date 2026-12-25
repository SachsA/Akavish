import { describe, expect, it } from 'vitest'
import { tagged } from '../social/text'
import { cleanEvent } from './ingest'
import { daysToRoll } from './rollup'
import { periodOf } from './stats'

const VID = '0f8fad5b-d9cb-469f-a165-70867728950e'

describe('cleanEvent', () => {
  it('keeps a page view, cleaned and capped', () => {
    expect(
      cleanEvent({
        t: 'view',
        vid: VID.toUpperCase(),
        sid: 'abcdef0123456789',
        path: '/fr/article/x?utm_source=discord#top',
        kind: 'Article',
        article: 846,
        lang: 'fr',
        ref: 'discord',
        device: 'mobile',
        newVisitor: true,
        entry: true,
        extra: 'dropped',
      }),
    ).toMatchObject({
      type: 'view',
      visitor: VID,
      session: 'abcdef0123456789',
      path: '/fr/article/x',
      kind: 'article',
      articleId: 846,
      lang: 'fr',
      ref: 'discord',
      device: 'mobile',
      newVisitor: true,
      entry: true,
      query: null,
    })
  })

  it('drops what it can’t trust', () => {
    expect(cleanEvent(null)).toBeNull()
    expect(cleanEvent({ t: 'click', vid: VID, path: '/' })).toBeNull() // unknown type
    expect(cleanEvent({ t: 'view', vid: 'not-a-uuid', path: '/' })).toBeNull() // no visitor
    expect(cleanEvent({ t: 'view', vid: VID, path: 'https://evil.test/' })).toBeNull() // not a path
    expect(cleanEvent({ t: 'read', vid: VID, depth: 50 })).toBeNull() // no article
    expect(cleanEvent({ t: 'search', vid: VID, q: '   ' })).toBeNull()
    expect(cleanEvent({ t: 'mcp', tool: 'get_game' })).toMatchObject({
      type: 'mcp',
      visitor: null,
      tool: 'get_game',
    })
    // Out-of-range numbers are clamped; odd words dropped.
    expect(
      cleanEvent({ t: 'read', vid: VID, article: 1, depth: 250, activeMs: -5, ref: 'Bad Word!' }),
    ).toMatchObject({
      depth: 100,
      activeMs: 0,
      ref: null,
    })
    expect(cleanEvent({ t: 'search', vid: VID, q: '  GTA VI  ', n: 3 })).toMatchObject({
      query: 'gta vi',
      results: 3,
    })
  })
})

describe('daysToRoll', () => {
  const now = new Date('2026-12-25T03:40:00Z')
  it('from the day after the last one done, up to yesterday', () => {
    expect(daysToRoll('2026-12-22', null, now)).toEqual(['2026-12-23', '2026-12-24'])
    expect(daysToRoll('2026-12-24', null, now)).toEqual([])
    expect(daysToRoll(null, '2026-12-23T10:00:00.000Z', now)).toEqual(['2026-12-23', '2026-12-24'])
    expect(daysToRoll(null, null, now)).toEqual([])
    expect(daysToRoll(null, '2026-12-25T01:00:00.000Z', now)).toEqual([]) // today isn't over
  })
})

describe('periodOf', () => {
  it('the last N days, today included, 1 to 90', () => {
    const now = new Date('2026-12-25T15:00:00Z')
    expect(periodOf(7, now).from.toISOString()).toBe('2026-12-19T00:00:00.000Z')
    expect(periodOf(7, now).prevFrom.toISOString()).toBe('2026-12-12T00:00:00.000Z')
    expect(periodOf(500, now).days).toBe(90)
    expect(periodOf(0, now).days).toBe(30)
  })
})

describe('tagged', () => {
  it('our links on the networks say which network', () => {
    expect(tagged('https://akavish.gg/article/x', 'discord')).toBe(
      'https://akavish.gg/article/x?utm_source=discord&utm_medium=social',
    )
    expect(tagged('not a url', 'x')).toBe('not a url')
  })
})
