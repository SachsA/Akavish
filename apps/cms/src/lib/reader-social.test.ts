import { describe, expect, it } from 'vitest'
import { DEFAULT_VISIBILITY, type EntryView, type RunView } from './game-list'
import {
  canSee,
  handleOf,
  sharedGames,
  visibleBacklog,
  yearStats,
  type ProfileRun,
} from './reader-social'
import { pushText } from './web-push'

const entry = (game: number, status: EntryView['status']): EntryView => ({
  game,
  status,
  platform: null,
  format: null,
  position: null,
  addedAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
})
const run = (game: number, over: Partial<RunView> = {}): RunView => ({
  id: game,
  game,
  outcome: 'finished',
  kind: 'main',
  platform: 'pc',
  format: 'digital',
  year: 2026,
  date: '2026-03-10',
  hours: 20,
  withDlc: false,
  dlcHours: null,
  rating: 8,
  review: 'Good',
  spoilers: false,
  createdAt: '2026-03-10T00:00:00.000Z',
  ...over,
})

describe('handleOf', () => {
  it('makes an address from the public name', () => {
    expect(handleOf('Alex_99')).toBe('alex-99')
    expect(handleOf('Éloïse')).toBe('eloise')
    expect(handleOf('!!!')).toBe('reader')
    expect(handleOf('a'.repeat(50)).length).toBeLessThanOrEqual(30)
  })
})

describe('canSee', () => {
  it('everyone, friends, only me', () => {
    expect(canSee('public', 'anyone')).toBe(true)
    expect(canSee('friends', 'anyone')).toBe(false)
    expect(canSee('friends', 'friend')).toBe(true)
    expect(canSee('private', 'friend')).toBe(false)
    expect(canSee('private', 'owner')).toBe(true)
  })
})

describe('visibleBacklog', () => {
  const data = {
    entries: [entry(1, 'playing'), entry(2, 'wishlist'), entry(3, 'finished')],
    runs: [run(3)],
    games: { 1: { id: 1 }, 2: { id: 2 }, 3: { id: 3 } } as never,
  }
  it('shows each block as the reader chose', () => {
    const v = visibleBacklog(
      data,
      { ...DEFAULT_VISIBILITY, upcoming: 'friends', reviews: 'private' },
      'anyone',
    )
    expect(v.current?.map((e) => e.game)).toEqual([1])
    expect(v.upcoming).toBeNull()
    expect(v.history?.[0]).toMatchObject({ game: 3, rating: null, review: null })
    expect(Object.keys(v.games)).toEqual(['1', '3'])
    expect(v.years).toEqual([2026])
    expect(v.locked).toEqual({ upcoming: 'friends', reviews: 'private' })
  })
  it('friends see Friends, the owner sees everything', () => {
    const vis = { ...DEFAULT_VISIBILITY, upcoming: 'friends' as const, reviews: 'private' as const }
    expect(visibleBacklog(data, vis, 'friend').upcoming?.map((e) => e.game)).toEqual([2])
    expect(visibleBacklog(data, vis, 'owner').history?.[0].rating).toBe(8)
  })
})

describe('yearStats', () => {
  const runs: ProfileRun[] = [
    run(1, { rating: 9, hours: 40, date: '2026-02-01', platform: 'ps5' }),
    run(2, { rating: 7, hours: 10, date: '2026-02-20', withDlc: true, dlcHours: 15 }),
    run(3, { rating: 9.5, hours: 5, date: '2026-07-01' }),
    run(4, { outcome: 'abandoned', rating: 4, hours: 3, date: '2026-08-01', review: null }),
    run(5, { year: 2025, date: '2025-05-01' }),
  ]
  it('counts the year', () => {
    const s = yearStats(runs, 2026)
    expect(s).toMatchObject({ finished: 3, dropped: 1, hours: 63, avgRating: 7.4, reviews: 3 })
    expect(s.top.map((t) => t.game)).toEqual([3, 1, 2])
    expect(s.platform).toEqual({ slug: 'ps5', hours: 40 })
    expect(s.longest).toEqual({ game: 1, hours: 40 })
    expect(s.finishedGames.map((g) => g.game)).toEqual([1, 2, 3])
    expect(s.months[1]).toBe(2)
    expect(s.bestMonth).toBe(1)
  })
  it('without the ratings', () => {
    const hidden = runs.map((r) => ({ ...r, rating: null, review: null }))
    const s = yearStats(hidden, 2026)
    expect(s.avgRating).toBeNull()
    expect(s.top).toEqual([])
    expect(s.reviews).toBeNull()
  })
})

describe('sharedGames', () => {
  it('counts only what readers show to everyone', () => {
    const vis = new Map([
      [10, { ...DEFAULT_VISIBILITY }],
      [11, { ...DEFAULT_VISIBILITY, upcoming: 'private' as const }],
    ])
    const out = sharedGames(
      [1, 2, 3],
      [
        { reader: 10, game: 1, status: 'playing' },
        { reader: 10, game: 2, status: 'finished' },
        { reader: 11, game: 1, status: 'wishlist' },
        { reader: 11, game: 3, status: 'playing' },
        { reader: 11, game: 9, status: 'playing' },
      ],
      vis,
    )
    expect(out).toEqual([
      { reader: 10, games: [1, 2] },
      { reader: 11, games: [3] },
    ])
  })
})

describe('push texts', () => {
  it('follow and friend', () => {
    expect(pushText('reader_follow', { name: 'Bob' }, 'fr', false).title).toBe('Bob vous suit')
    expect(pushText('reader_friend', { name: 'Bob' }, 'en', false)).toEqual({
      title: 'Bob follows you back',
      body: "You're friends now",
    })
  })
})

describe('the year picture', () => {
  it('its numbers, the rating only when shown', async () => {
    const { yearFigures } = await import('../social/year-card')
    const s = yearStats(
      [run(1, { rating: 8.5 }), run(2, { outcome: 'abandoned', hours: 2.5 })],
      2026,
    )
    expect(yearFigures(s, true, 'fr').map((f) => f.value)).toEqual(['1', '22,5', '8,3/10', '1'])
    expect(yearFigures(s, false, 'en').map((f) => f.label)).toEqual([
      'finished',
      'hours',
      'dropped',
    ])
  })
})
