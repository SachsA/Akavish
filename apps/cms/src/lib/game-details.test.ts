import { describe, expect, it } from 'vitest'
import {
  cleanGameDesc,
  descFacts,
  descKey,
  detailsDue,
  hours,
  staleDescription,
  plainSteam,
  plausibleTtb,
  releasesFromIgdb,
  toAchievements,
  toTimeToBeat,
} from './game-details'

const now = new Date('2026-12-10T12:00:00Z')
const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString()

describe('game details', () => {
  it('when a game is looked at again', () => {
    expect(detailsDue({}, now)).toBe(true)
    // Out since the last look: now.
    expect(detailsDue({ detailsCheckedAt: daysAgo(2), releaseDate: daysAgo(1) }, now)).toBe(true)
    // The first year: every week.
    expect(detailsDue({ detailsCheckedAt: daysAgo(6), releaseDate: daysAgo(30) }, now)).toBe(false)
    expect(detailsDue({ detailsCheckedAt: daysAgo(8), releaseDate: daysAgo(30) }, now)).toBe(true)
    // Older: every month.
    expect(detailsDue({ detailsCheckedAt: daysAgo(20), releaseDate: daysAgo(800) }, now)).toBe(
      false,
    )
    expect(detailsDue({ detailsCheckedAt: daysAgo(31), releaseDate: daysAgo(800) }, now)).toBe(true)
    // Not out yet (or no date): every two weeks.
    expect(detailsDue({ detailsCheckedAt: daysAgo(10), releaseDate: daysAgo(-60) }, now)).toBe(
      false,
    )
    expect(detailsDue({ detailsCheckedAt: daysAgo(15) }, now)).toBe(true)
  })
  it('time to beat: seconds to hours, to the half hour', () => {
    expect(hours(36_000)).toBe(10)
    expect(hours(37_000)).toBe(10.5)
    expect(hours(600)).toBe(0.5)
    expect(hours(0)).toBeNull()
    expect(hours(undefined)).toBeNull()
    expect(
      toTimeToBeat({ hastily: 36_000, normally: 54_000, completely: 90_000, count: 12 }),
    ).toEqual({
      main: 10,
      extras: 15,
      complete: 25,
      count: 12,
    })
    expect(toTimeToBeat({ count: 3 })).toBeNull()
    expect(toTimeToBeat(undefined)).toBeNull()
  })
  it('Steam: plain description, achievements in both languages with their share', () => {
    expect(plainSteam('Fight <b>gods</b> &amp; monsters.<br>Alone &quot;or not&quot;.')).toBe(
      'Fight gods & monsters. Alone "or not".',
    )
    const a = toAchievements(
      [
        {
          name: 'A1',
          displayName: 'First Steps',
          description: 'Finish the tutorial',
          hidden: 0,
          icon: 'https://cdn/a1.jpg',
        },
        { name: 'A2', displayName: 'The End', hidden: 1 },
        { name: 'A3', displayName: '' },
      ],
      [{ name: 'A1', displayName: 'Premiers pas', description: 'Terminer le tutoriel' }],
      [
        { name: 'A1', percent: '87.25' },
        { name: 'A2', percent: 3.4 },
      ],
    )
    expect(a).toEqual([
      {
        id: 'A1',
        name: 'First Steps',
        nameFr: 'Premiers pas',
        description: 'Finish the tutorial',
        descriptionFr: 'Terminer le tutoriel',
        hidden: false,
        icon: 'https://cdn/a1.jpg',
        percent: 87.3,
      },
      { id: 'A2', name: 'The End', hidden: true, percent: 3.4 },
    ])
  })
  it('the description: from IGDB or Steam, rewritten only when they change', () => {
    const base = { name: 'G', released: true, genres: [], developers: [], publishers: [] }
    expect(descFacts(base)).toBeNull()
    const f = descFacts({ ...base, igdbSummary: 'x'.repeat(2000) })!
    expect(f.igdbSummary!.length).toBe(1501)
    expect(descKey(f)).toBe(descKey(descFacts({ ...base, igdbSummary: 'x'.repeat(2000) })))
    expect(descKey(f)).not.toBe(descKey(descFacts({ ...base, steamDescription: 'y' })))
    expect(descKey(null)).toBe('')
    expect(descKey(f)).toMatch(/^v2:/)
    expect(staleDescription({ description: 'x', descriptionKey: 'abc' })).toBe(true)
    expect(staleDescription({ description: 'x', descriptionKey: descKey(f) })).toBe(false)
    expect(
      staleDescription({ description: 'x', descriptionKey: 'abc', descriptionLocked: true }),
    ).toBe(false)
    expect(staleDescription({ descriptionKey: 'abc' })).toBe(false)
    const long = 'A sentence about the game that is long enough to pass. '.repeat(2)
    expect(cleanGameDesc({ en: `${long}— really`, fr: long })?.en).toContain(', really')
    expect(cleanGameDesc({ en: 'short', fr: long })).toBeNull()
    expect(cleanGameDesc(null)).toBeNull()
  })
  it("an old game's date from IGDB, only when we have none", () => {
    const first = Date.parse('2011-04-19T00:00:00Z') / 1000
    expect(releasesFromIgdb([], first, now)).toEqual([
      { platforms: [], precision: 'day', date: '2011-04-19T00:00:00.000Z' },
    ])
    expect(releasesFromIgdb(null, first, now)).toHaveLength(1)
    // Undated rows (consoles known) get the day, their consoles kept.
    expect(
      releasesFromIgdb([{ id: 'r1', precision: 'tba', platforms: [{ id: 3 }, 5] }], first, now),
    ).toEqual([{ id: 'r1', platforms: [3, 5], precision: 'day', date: '2011-04-19T00:00:00.000Z' }])
    // A date here already, none from IGDB, or IGDB's still to come: nothing.
    expect(releasesFromIgdb([{ precision: 'year', date: '2011-01-01' }], first, now)).toBeNull()
    expect(releasesFromIgdb([], undefined, now)).toBeNull()
    expect(releasesFromIgdb([], Date.parse('2027-03-01') / 1000, now)).toBeNull()
  })
  it('time to beat: only when it holds up (the 12-10 data)', () => {
    const t = (main: number | null, extras: number | null, complete: number | null) => ({
      main,
      extras,
      complete,
      count: 10,
    })
    // Fine: Dispatch, Portal 2, a small inversion (The Last of Us Part I).
    expect(plausibleTtb(t(9, 9.5, 14))).toBe(true)
    expect(plausibleTtb(t(4.5, 10.5, 27))).toBe(true)
    expect(plausibleTtb(t(19.5, 19, 24.5))).toBe(true)
    expect(plausibleTtb(t(12, null, null))).toBe(true)
    // Absurd: Meccha Chameleon, Fortnite, LoL, Baldur's Gate 3's 100 %.
    expect(plausibleTtb(t(34004.5, 25017.5, 33338))).toBe(false)
    expect(plausibleTtb(t(3839.5, 298, 12524.5))).toBe(false)
    expect(plausibleTtb(t(128, 132, 5649.5))).toBe(false)
    // Out of order or out of proportion: Battlefield 6, Marvel Rivals, Prince of Persia, Valorant.
    expect(plausibleTtb(t(3, 182, 65))).toBe(false)
    expect(plausibleTtb(t(2, 13.5, 4.5))).toBe(false)
    expect(plausibleTtb(t(10, 29.5, 23))).toBe(false)
    expect(plausibleTtb(t(26, 521.5, 1031.5))).toBe(false)
    // No main story time, or no single-player mode.
    expect(plausibleTtb(t(null, 877, 200))).toBe(false)
    expect(plausibleTtb(t(20, 30, 40), false)).toBe(false)
    expect(plausibleTtb(null)).toBe(false)
  })
})
