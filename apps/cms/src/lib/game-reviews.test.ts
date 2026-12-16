import { describe, expect, it } from 'vitest'
import { reviewModerationMessage, statsOf, type RunForStats } from './game-reviews'
import { parisDay, periodEnd, releaseMoved } from './game-alerts'
import { pushText, releaseText } from './web-push'

const run = (reader: number, over: Partial<RunForStats> = {}): RunForStats => ({
  reader,
  outcome: 'finished',
  kind: 'main',
  hours: 20,
  rating: 8,
  year: 2025,
  ...over,
})

describe('statsOf', () => {
  it('one rating per reader (their latest), hours of believable finished runs by kind', () => {
    const s = statsOf([
      run(1, { rating: 6, year: 2023 }),
      run(1, { rating: 9, year: 2025, kind: 'complete', hours: 80 }),
      run(2, { rating: 7.5, outcome: 'abandoned', kind: null, hours: 3 }),
      run(3, { rating: 8, hours: 30 }),
      run(4, { rating: 10, hours: 5000 }), // a forgotten timer: rating yes, hours no
      run(1, { rating: 9, year: 2025, kind: 'complete', hours: 80, withDlc: true, dlcHours: 150 }),
    ])
    expect(s.ratingCount).toBe(4)
    expect(s.ratingAvg).toBe(8.6) // (9 + 7.5 + 8 + 10) / 4 = 8.625
    expect([s.main, s.mainRuns]).toEqual([25, 2]) // runs of 20 h and 30 h (the abandoned one never counts)
    expect([s.extras, s.extrasRuns]).toEqual([null, 0])
    expect([s.complete, s.completeRuns]).toEqual([80, 2])
    expect([s.withDlc, s.withDlcRuns]).toEqual([150, 1])
  })
  it('nothing yet', () => {
    expect(statsOf([])).toMatchObject({ ratingAvg: null, ratingCount: 0, main: null, mainRuns: 0 })
  })
})

describe('reviewModerationMessage', () => {
  it('says what and where, no names', () => {
    const m = reviewModerationMessage({
      runId: 7,
      reason: 'spam',
      note: 'ads',
      review: 'Buy now\nhttp://x',
      reports: 3,
      threshold: 3,
      autoHidden: true,
      gameSlug: 'cyberpunk-2077',
      webUrl: 'https://akavish.gg',
      cmsUrl: 'https://cms.akavish.gg',
    })
    expect(m).toContain('Review report: Spam** (3/3) · **hidden automatically**')
    expect(m).toContain('> Buy now\n> http://x')
    expect(m).toContain('https://akavish.gg/game/cyberpunk-2077#review-7')
    expect(m).toContain('https://cms.akavish.gg/admin/collections/game-runs/7')
  })
})

describe('release alerts', () => {
  const now = new Date('2026-12-16T10:00:00Z')
  it('a date announced or moved, for a game not out yet', () => {
    expect(
      releaseMoved(
        { releaseDatePrecision: 'tba' },
        { releaseDate: '2027-03-12T00:00:00.000Z', releaseDatePrecision: 'day' },
        now,
      ),
    ).toBe(true)
    expect(
      releaseMoved(
        { releaseDate: '2027-01-01T00:00:00.000Z', releaseDatePrecision: 'year' },
        { releaseDate: '2027-03-12T00:00:00.000Z', releaseDatePrecision: 'day' },
        now,
      ),
    ).toBe(true)
    // Same date saved again (another field changed).
    expect(
      releaseMoved(
        { releaseDate: '2027-03-12T00:00:00.000Z', releaseDatePrecision: 'day' },
        { releaseDate: '2027-03-12T00:00:00.000Z', releaseDatePrecision: 'day' },
        now,
      ),
    ).toBe(false)
    // Already out: a correction.
    expect(
      releaseMoved(
        { releaseDate: '2020-12-10T00:00:00.000Z', releaseDatePrecision: 'day' },
        { releaseDate: '2020-12-09T00:00:00.000Z', releaseDatePrecision: 'day' },
        now,
      ),
    ).toBe(false)
    // A new date already past.
    expect(
      releaseMoved(
        { releaseDatePrecision: 'tba' },
        { releaseDate: '2025-01-01T00:00:00.000Z', releaseDatePrecision: 'year' },
        now,
      ),
    ).toBe(false)
    // This year still counts.
    expect(
      releaseMoved(
        { releaseDatePrecision: 'tba' },
        { releaseDate: '2026-01-01T00:00:00.000Z', releaseDatePrecision: 'year' },
        now,
      ),
    ).toBe(true)
  })
  it('periods and the Paris day', () => {
    expect(
      periodEnd({ releaseDate: '2027-02-01T00:00:00.000Z', releaseDatePrecision: 'month' }),
    ).toBe('2027-02-28')
    expect(
      periodEnd({ releaseDate: '2027-04-01T00:00:00.000Z', releaseDatePrecision: 'quarter' }),
    ).toBe('2027-06-30')
    expect(
      periodEnd({ releaseDate: '2027-01-01T00:00:00.000Z', releaseDatePrecision: 'year' }),
    ).toBe('2027-12-31')
    expect(periodEnd({ releaseDatePrecision: 'tba' })).toBeNull()
    expect(parisDay(new Date('2026-12-16T23:30:00Z'))).toBe('2026-12-17')
  })
  it('push texts', () => {
    expect(releaseText('2027-03-12T00:00:00.000Z', 'day', 'fr')).toBe('12 mars 2027')
    expect(releaseText('2027-03-12T00:00:00.000Z', 'day', 'en')).toBe('March 12, 2027')
    expect(releaseText('2027-04-01T00:00:00.000Z', 'quarter', 'fr')).toBe('T2 2027')
    expect(releaseText(null, 'tba', 'en')).toBe('TBA')
    expect(pushText('game_release', { game: 'Hades II' }, 'fr', false)).toEqual({
      title: 'Hades II est sorti',
      body: 'Un jeu de vos envies',
    })
    expect(
      pushText(
        'game_date',
        {
          game: 'GTA VI',
          date: '2026-11-19T00:00:00.000Z',
          precision: 'day',
          before: { date: '2026-05-26T00:00:00.000Z', precision: 'day' },
        },
        'en',
        false,
      ),
    ).toEqual({ title: 'GTA VI: new release date', body: 'November 19, 2026 (was May 26, 2026)' })
    expect(
      pushText(
        'game_date',
        {
          game: 'X',
          date: '2027-01-01T00:00:00.000Z',
          precision: 'year',
          before: { precision: 'tba' },
        },
        'fr',
        false,
      ),
    ).toEqual({
      title: 'X : date annoncée',
      body: '2027',
    })
  })
})
