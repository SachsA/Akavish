import { describe, expect, it } from 'vitest'
import { directoryPlayerOf, groupPlayersByTier, searchPlayers } from './esport-player-directory'

const zywoo = directoryPlayerOf({
  slug: 'zywoo',
  name: 'ZywOo',
  firstName: 'Mathieu',
  lastName: 'Herbaut',
  game: 'cs2',
  nationality: 'FR',
  role: null,
  aliases: [],
  currentTeam: null,
  lastTeam: { name: 'Vitality', slug: 'cs2-vitality', tier: 's' },
})!
const faker = directoryPlayerOf({
  slug: 'faker',
  name: 'Faker',
  firstName: 'Sang-hyeok',
  lastName: 'Lee',
  game: 'lol',
  currentTeam: { name: 'T1', slug: 'lol-t1', tier: 's' },
  lastTeam: { name: 'Old', slug: 'lol-old', tier: 'b' },
})!
const nobody = directoryPlayerOf({ slug: 'abc', name: 'abc', game: 'rl' })!

describe('directoryPlayerOf', () => {
  it('maps a player with their team now, else their latest one', () => {
    expect(zywoo.realName).toBe('Mathieu Herbaut')
    expect(zywoo.team).toEqual({ name: 'Vitality', slug: 'cs2-vitality', tier: 's' })
    expect(faker.team?.name).toBe('T1')
    expect(nobody.team).toBeNull()
  })
  it('drops a player without slug, name or known game', () => {
    expect(directoryPlayerOf({ slug: 'x', name: 'X', game: 'chess' })).toBeNull()
  })
})

describe('searchPlayers and groupPlayersByTier', () => {
  const all = [zywoo, faker, nobody]
  it('finds by nickname, real name or team, accents and case aside', () => {
    expect(searchPlayers(all, 'zyw').map((p) => p.slug)).toEqual(['zywoo'])
    expect(searchPlayers(all, 'herbaut').map((p) => p.slug)).toEqual(['zywoo'])
    expect(searchPlayers(all, 't1').map((p) => p.slug)).toEqual(['faker'])
    expect(searchPlayers(all, '')).toHaveLength(3)
  })
  it("groups by their team's level, then by nickname", () => {
    expect(groupPlayersByTier(all).map((g) => [g.tier, g.players.map((p) => p.name)])).toEqual([
      ['s', ['Faker', 'ZywOo']],
      ['unranked', ['abc']],
    ])
  })
})
