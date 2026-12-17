import { describe, expect, it } from 'vitest'
import {
  blendTtb,
  defaultStatus,
  entriesOf,
  historyByYear,
  isReleased,
  moveInList,
  profileEntries,
  timeToFinish,
  toCsv,
  type MyEntry,
  type MyRun,
} from './my-games'

const now = new Date('2026-12-15T12:00:00Z')

const entry = (game: string, status: MyEntry['status'], over: Partial<MyEntry> = {}): MyEntry => ({
  game,
  status,
  platform: null,
  format: null,
  position: null,
  addedAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  ...over,
})

const run = (id: number, game: string, year: number, over: Partial<MyRun> = {}): MyRun => ({
  id,
  game,
  outcome: 'finished',
  kind: 'main',
  platform: 'ps5',
  format: 'digital',
  year,
  date: null,
  hours: 10,
  withDlc: false,
  dlcHours: null,
  rating: 8,
  review: null,
  spoilers: false,
  createdAt: `${year}-06-01T00:00:00Z`,
  ...over,
})

describe('isReleased / defaultStatus', () => {
  it('a dated release that has started is out', () => {
    expect(isReleased({ date: '2019-04-26T00:00:00Z', precision: 'day' }, now)).toBe(true)
    expect(isReleased({ date: '2027-03-01T00:00:00Z', precision: 'month' }, now)).toBe(false)
    expect(isReleased({ date: null, precision: 'tba' }, now)).toBe(false)
    expect(isReleased(undefined, now)).toBe(false)
    expect(defaultStatus(true)).toBe('backlog')
    expect(defaultStatus(false)).toBe('wishlist')
  })
})

describe('entriesOf', () => {
  it('Prochains by position, the others newest first', () => {
    const list = [
      entry('1', 'next', { position: 2 }),
      entry('2', 'next', { position: 1 }),
      entry('3', 'backlog', { updatedAt: '2026-01-01T00:00:00Z' }),
      entry('4', 'backlog', { updatedAt: '2026-05-01T00:00:00Z' }),
      entry('5', 'finished'),
    ]
    expect(entriesOf(list, 'next').map((e) => e.game)).toEqual(['2', '1'])
    expect(entriesOf(list, 'backlog').map((e) => e.game)).toEqual(['4', '3'])
    expect(entriesOf(list, 'playing')).toEqual([])
  })
})

describe('historyByYear', () => {
  it('groups by year, newest first, with the year’s hours', () => {
    const years = historyByYear([
      run(1, 'a', 2024, { hours: 12.5 }),
      run(2, 'b', 2026, { date: '2026-02-01T00:00:00Z' }),
      run(3, 'c', 2026, { date: '2026-09-01T00:00:00Z', hours: 4.25 }),
    ])
    expect(years.map((y) => [y.year, y.runs.map((r) => r.id), y.hours])).toEqual([
      [2026, [3, 2], 14.3],
      [2024, [1], 12.5],
    ])
  })
})

describe('timeToFinish', () => {
  it('adds the main story times, counts the unknown ones', () => {
    const games = {
      a: {
        id: 'a',
        name: 'A',
        slug: 'a',
        releaseDate: null,
        releasePrecision: null,
        platforms: [],
        timeToBeat: { main: 20.4 },
      },
      b: {
        id: 'b',
        name: 'B',
        slug: 'b',
        releaseDate: null,
        releasePrecision: null,
        platforms: [],
        timeToBeat: null,
      },
    }
    expect(timeToFinish(['a', 'b', 'zz'], games)).toEqual({ hours: 20, unknown: 2 })
  })
})

describe('toCsv', () => {
  it('one row per listed game and per run, quoted and formula-safe', () => {
    const csv = toCsv({
      entries: [entry('a', 'backlog', { platform: 'pc' }), entry('b', 'finished')],
      runs: [run(1, 'b', 2025, { review: 'Great, "really"\nyes', date: '2025-03-04T00:00:00.000Z' })],
      games: {
        a: {
          id: 'a',
          name: '=HYPERLINK()',
          slug: 'a',
          releaseDate: null,
          releasePrecision: null,
          platforms: [],
          timeToBeat: null,
        },
        b: {
          id: 'b',
          name: 'Days Gone',
          slug: 'b',
          releaseDate: null,
          releasePrecision: null,
          platforms: [],
          timeToBeat: null,
        },
      },
    })
    expect(csv.split('\r\n')).toEqual([
      'game,list,platform,format,outcome,run,year,date,hours,dlc,dlc hours,rating,review,spoilers',
      "'=HYPERLINK(),backlog,pc,,,,,,,,,,,",
      'Days Gone,history,ps5,digital,finished,main,2025,2025-03-04,10,,,8,"Great, ""really""\nyes",',
      '',
    ])
  })
})

describe('moveInList', () => {
  it('swaps with the neighbour, stays put at the ends', () => {
    expect(moveInList(['a', 'b', 'c'], 'b', -1)).toEqual(['b', 'a', 'c'])
    expect(moveInList(['a', 'b', 'c'], 'c', 1)).toEqual(['a', 'b', 'c'])
    expect(moveInList(['a', 'b', 'c'], 'x', 1)).toEqual(['a', 'b', 'c'])
  })
})

describe('blendTtb', () => {
  const players = { ratingAvg: 8, ratingCount: 3, main: 30, mainRuns: 2, extras: null, extrasRuns: 0, complete: 90, completeRuns: 1 }
  it('weighs IGDB by its players and ours by their runs, to the half hour', () => {
    expect(blendTtb({ main: 20, extras: 40, complete: 60, count: 8 }, players)).toEqual({
      main: 22, // (20 × 8 + 30 × 2) / 10
      extras: 40,
      complete: 63.5, // (60 × 8 + 90) / 9 = 63.3
      count: 11,
    })
  })
  it('ours alone, IGDB alone, nothing', () => {
    expect(blendTtb(null, players)).toEqual({ main: 30, extras: null, complete: 90, count: 3 })
    expect(blendTtb({ main: 20, extras: null, complete: null, count: 4 }, null)).toEqual({ main: 20, extras: null, complete: null, count: 4 })
    expect(blendTtb(null, null)).toBeNull()
  })
})

describe('profileEntries', () => {
  const e = (game: string, status: MyEntry['status'], position: number | null = null, updatedAt = '2026-01-01') => ({
    game,
    status,
    platform: null,
    format: null,
    position,
    addedAt: updatedAt,
    updatedAt,
  })
  it('one block in the page’s order: the list, then Up next by rank, then the latest', () => {
    const out = profileEntries(
      [e('a', 'next', 2), e('b', 'playing'), e('c', 'next', 1), e('d', 'finished'), e('f', 'playing', null, '2026-02-01')],
      ['playing', 'next']
    )
    expect(out.map((x) => x.game)).toEqual(['f', 'b', 'c', 'a'])
    expect(profileEntries(null, ['backlog'])).toEqual([])
  })
})
