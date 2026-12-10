import { describe, expect, it } from 'vitest'
import { shownAchievements, summarize, tierOf } from './achievements'

const items = [
  { id: 'a', name: 'First Steps', nameFr: 'Premiers pas', description: 'Tutorial', percent: 87.3 },
  { id: 'b', name: 'The End', hidden: true, percent: 3.4 },
  { id: 'c', name: 'Collector', description: 'All items', descriptionFr: 'Tous les objets', percent: 12 },
  { id: 'd', name: 'Brand new', percent: null },
  { id: 'e', name: 'Halfway', percent: 35 },
]

describe('achievements in Akavish tiers', () => {
  it('tiers by rarity among Steam players', () => {
    expect([tierOf(87), tierOf(50), tierOf(49.9), tierOf(20), tierOf(19), tierOf(5), tierOf(4.9)]).toEqual([
      'bronze',
      'bronze',
      'silver',
      'silver',
      'gold',
      'gold',
      'diamond',
    ])
    expect(tierOf(null)).toBeNull()
    expect(tierOf(undefined)).toBeNull()
  })
  it('in the page language, most unlocked first', () => {
    const fr = shownAchievements(items, 'fr')
    expect(fr.map((a) => a.id)).toEqual(['a', 'e', 'c', 'b', 'd'])
    expect(fr[0]).toMatchObject({ name: 'Premiers pas', description: 'Tutorial', tier: 'bronze' })
    expect(fr.find((a) => a.id === 'c')).toMatchObject({ name: 'Collector', description: 'Tous les objets' })
    expect(shownAchievements(items, 'en')[0].name).toBe('First Steps')
  })
  it('the summary: count, tiers, the three rarest', () => {
    const s = summarize(items, 'en')!
    expect(s.count).toBe(5)
    expect(s.tiers).toEqual({ bronze: 1, silver: 1, gold: 1, diamond: 1 })
    expect(s.rarest.map((a) => a.id)).toEqual(['b', 'c', 'e'])
    expect(s.rarest[0].hidden).toBe(true)
    expect(summarize([], 'en')).toBeNull()
  })
})

describe('time to beat shown only when it holds up', () => {
  it('the 12-10 data', async () => {
    const { plausibleTtb } = await import('./payload')
    expect(plausibleTtb({ main: 4.5, extras: 10.5, complete: 27 })).toBe(true)
    expect(plausibleTtb({ main: 34004.5, extras: 25017.5, complete: 33338 })).toBe(false)
    expect(plausibleTtb({ main: 3, extras: 182, complete: 65 })).toBe(false)
    expect(plausibleTtb({ main: null, extras: 877, complete: 200 })).toBe(false)
  })
})
