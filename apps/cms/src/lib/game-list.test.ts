import { describe, expect, it } from 'vitest'
import { cleanRun, cleanVisibility, isOut, latestOutcome, visibilityOf } from './game-list'
import { isAdult, matchPlatforms, searchText } from './game-create'

const now = new Date('2026-12-15T12:00:00Z')
const run = (over: Record<string, unknown> = {}) => ({
  outcome: 'finished',
  kind: 'main',
  platform: 'ps5',
  format: 'digital',
  date: '2026-03-04',
  hours: 42,
  rating: 8,
  ...over,
})

describe('cleanRun', () => {
  it('keeps a full finished run', () => {
    const r = cleanRun(
      run({ date: '2026-03-04', review: '  Great.\r\nReally. ', spoilers: true }),
      now,
    )
    expect(r).toEqual({
      ok: true,
      run: {
        outcome: 'finished',
        kind: 'main',
        platform: 'ps5',
        format: 'digital',
        year: 2026,
        date: '2026-03-04T00:00:00.000Z',
        hours: 42,
        withDlc: false,
        dlcHours: null,
        rating: 8,
        review: 'Great.\nReally.',
        spoilers: true,
      },
    })
  })
  it('an abandoned run has no kind, and needs hours and a rating too', () => {
    const r = cleanRun(run({ outcome: 'abandoned', kind: 'complete', hours: 3.25 }), now)
    expect(r.ok && r.run.kind).toBeNull()
    expect(r.ok && r.run.hours).toBe(3.3)
    expect(cleanRun(run({ outcome: 'abandoned', hours: undefined }), now)).toEqual({
      ok: false,
      error: 'bad-hours',
    })
    expect(cleanRun(run({ outcome: 'abandoned', rating: undefined }), now)).toEqual({
      ok: false,
      error: 'bad-rating',
    })
  })
  it('refuses what is missing or wrong', () => {
    expect(cleanRun(run({ outcome: 'paused' }), now)).toEqual({ ok: false, error: 'bad-outcome' })
    expect(cleanRun(run({ kind: undefined }), now)).toEqual({ ok: false, error: 'bad-kind' })
    expect(cleanRun(run({ platform: 'PS 5' }), now)).toEqual({ ok: false, error: 'bad-platform' })
    expect(cleanRun(run({ format: 'cartridge' }), now)).toEqual({ ok: false, error: 'bad-format' })
    expect(cleanRun(run({ hours: 0 }), now)).toEqual({ ok: false, error: 'bad-hours' })
    expect(cleanRun(run({ hours: 10_001 }), now)).toEqual({ ok: false, error: 'bad-hours' })
    expect(cleanRun(run({ rating: 0 }), now)).toEqual({ ok: false, error: 'bad-rating' })
    expect(cleanRun(run({ rating: 11 }), now)).toEqual({ ok: false, error: 'bad-rating' })
    expect(cleanRun(run({ rating: 7.25 }), now)).toEqual({ ok: false, error: 'bad-rating' })
    expect(cleanRun(run({ rating: 0.5 }), now)).toEqual({ ok: false, error: 'bad-rating' })
    expect(cleanRun(run({ rating: 7.5 }), now)).toMatchObject({ ok: true, run: { rating: 7.5 } })
    expect(cleanRun(run({ review: 'x'.repeat(5001) }), now)).toEqual({
      ok: false,
      error: 'review-too-long',
    })
  })
  it('one date, required, real, not in the future; the year comes from it', () => {
    expect(cleanRun(run({ date: '2026-02-30' }), now)).toEqual({ ok: false, error: 'bad-date' })
    expect(cleanRun(run({ date: '2026-12-20' }), now)).toEqual({ ok: false, error: 'bad-date' })
    expect(cleanRun(run({ date: '1969-12-31' }), now)).toEqual({ ok: false, error: 'bad-date' })
    expect(cleanRun(run({ date: '' }), now)).toEqual({ ok: false, error: 'bad-date' })
    expect(cleanRun(run({ date: undefined }), now)).toEqual({ ok: false, error: 'bad-date' })
    expect(cleanRun(run({ date: '2019-01-01', year: 2026 }), now)).toMatchObject({
      ok: true,
      run: { year: 2019, date: '2019-01-01T00:00:00.000Z' },
    })
  })
  it('with the DLC: their hours, at least the base ones', () => {
    expect(cleanRun(run({ withDlc: true, dlcHours: 60 }), now)).toMatchObject({
      ok: true,
      run: { withDlc: true, dlcHours: 60, hours: 42 },
    })
    expect(cleanRun(run({ withDlc: true }), now)).toEqual({ ok: false, error: 'bad-dlc-hours' })
    expect(cleanRun(run({ withDlc: true, dlcHours: 30 }), now)).toEqual({
      ok: false,
      error: 'bad-dlc-hours',
    })
    expect(cleanRun(run({ withDlc: false, dlcHours: 60 }), now)).toMatchObject({
      ok: true,
      run: { withDlc: false, dlcHours: null },
    })
  })
  it('no review, no spoiler flag', () => {
    expect(cleanRun(run({ review: '   ', spoilers: true }), now)).toMatchObject({
      ok: true,
      run: { review: null, spoilers: false },
    })
  })
})

describe('latestOutcome', () => {
  it('follows the latest run: year, then day, then when it was logged', () => {
    expect(latestOutcome([])).toBeNull()
    expect(
      latestOutcome([
        { outcome: 'finished', year: 2024 },
        { outcome: 'abandoned', year: 2026 },
      ]),
    ).toBe('abandoned')
    expect(
      latestOutcome([
        { outcome: 'abandoned', year: 2026, date: '2026-01-01T00:00:00.000Z' },
        { outcome: 'finished', year: 2026, date: '2026-05-01T00:00:00.000Z' },
      ]),
    ).toBe('finished')
    expect(
      latestOutcome([
        { outcome: 'finished', year: 2026, createdAt: '2026-12-01T00:00:00Z' },
        { outcome: 'abandoned', year: 2026, createdAt: '2026-12-10T00:00:00Z' },
      ]),
    ).toBe('abandoned')
  })
})

describe('visibility', () => {
  it('keeps known blocks and values only, public by default', () => {
    expect(cleanVisibility({ history: 'private', reviews: 'everyone', other: 'private' })).toEqual({
      history: 'private',
    })
    expect(visibilityOf({ listVisibility: { current: 'followers', upcoming: null } })).toEqual({
      current: 'followers',
      upcoming: 'public',
      history: 'public',
      reviews: 'public',
    })
  })
})

describe('isAdult', () => {
  it("IGDB's erotic theme", () => {
    expect(isAdult({ themes: [1, 42] })).toBe(true)
    expect(isAdult({ themes: [1, 17] })).toBe(false)
    expect(isAdult({})).toBe(false)
  })
})

describe('searchText', () => {
  it('makes a search safe for IGDB', () => {
    expect(searchText('  Days   "Gone"; ')).toBe('Days Gone')
    expect(searchText('a')).toBeNull()
    expect(searchText(12)).toBeNull()
    expect(searchText('x'.repeat(200))?.length).toBe(80)
  })
})

describe('matchPlatforms', () => {
  // The site's consoles (prod, 2026-12-15).
  const ours = [
    { id: 1, name: 'PC', slug: 'pc' },
    { id: 2, name: 'Mac', slug: 'mac' },
    { id: 3, name: 'PlayStation 5', short: 'PS5', slug: 'ps5' },
    { id: 4, name: 'PlayStation 4', short: 'PS4', slug: 'ps4' },
    { id: 7, name: 'PlayStation', short: 'PS1', slug: 'ps1' },
    { id: 9, name: 'PS Vita', slug: 'vita' },
    { id: 10, name: 'Xbox Series X|S', short: 'Xbox Series', slug: 'xbox-series' },
    { id: 11, name: 'Xbox One', slug: 'xbox-one' },
    { id: 13, name: 'Xbox (2001)', short: 'Xbox', slug: 'xbox' },
    { id: 14, name: 'Nintendo Switch 2', short: 'Switch 2', slug: 'switch-2' },
    { id: 15, name: 'Nintendo Switch', short: 'Switch', slug: 'switch' },
    { id: 18, name: 'GameCube', slug: 'gamecube' },
    { id: 19, name: 'Nintendo 64', slug: 'n64' },
    { id: 21, name: 'Nintendo DS', slug: 'ds' },
    { id: 22, name: 'iOS', slug: 'ios' },
    { id: 24, name: 'Meta Quest', slug: 'quest' },
  ]
  it("maps IGDB's names to ours", () => {
    expect(
      matchPlatforms(
        [
          { name: 'PC (Microsoft Windows)', abbreviation: 'PC' },
          { name: 'PlayStation 5', abbreviation: 'PS5' },
          { name: 'Xbox Series X|S', abbreviation: 'Series X|S' },
          { name: 'Nintendo Switch 2', abbreviation: 'NS2' },
          { name: 'Nintendo Switch', abbreviation: 'Switch' },
          { name: 'Xbox One', abbreviation: 'XONE' },
          { name: 'Nintendo GameCube', abbreviation: 'NGC' },
          { name: 'PlayStation Vita', abbreviation: 'Vita' },
          { name: 'Meta Quest 3' },
          { name: 'Linux', abbreviation: 'Linux' },
        ],
        ours,
      ).sort((a, b) => a - b),
    ).toEqual([1, 3, 9, 10, 11, 14, 15, 18, 24])
  })
  it('the original Xbox and PlayStation stay themselves', () => {
    expect(
      matchPlatforms(
        [
          { name: 'Xbox', abbreviation: 'XBOX' },
          { name: 'PlayStation', abbreviation: 'PS1' },
        ],
        ours,
      ),
    ).toEqual([13, 7])
  })
})

describe('isOut', () => {
  it('a release that has started; never a TBA one', () => {
    expect(
      isOut({ releaseDate: '2026-12-15T00:00:00.000Z', releaseDatePrecision: 'day' }, now),
    ).toBe(true)
    expect(
      isOut({ releaseDate: '2026-12-16T00:00:00.000Z', releaseDatePrecision: 'day' }, now),
    ).toBe(false)
    expect(
      isOut({ releaseDate: '2026-01-01T00:00:00.000Z', releaseDatePrecision: 'year' }, now),
    ).toBe(true)
    expect(
      isOut({ releaseDate: '2027-01-01T00:00:00.000Z', releaseDatePrecision: 'year' }, now),
    ).toBe(false)
    expect(isOut({ releaseDatePrecision: 'tba' }, now)).toBe(false)
    expect(isOut({}, now)).toBe(false)
  })
})
