import { describe, expect, it } from 'vitest'
import { directoryTeamOf, groupByTier, searchTeams, type DirectoryTeam } from './esport-team-directory'

const team = (over: Partial<DirectoryTeam> & { slug: string; name: string }): DirectoryTeam => ({
  acronym: null,
  game: 'cs2',
  tier: 's',
  logo: null,
  location: null,
  players: [],
  aliases: [],
  ...over,
})

describe('directoryTeamOf', () => {
  it('maps a CMS team with its roster nicknames', () => {
    expect(
      directoryTeamOf({
        slug: 'cs2-vitality',
        name: 'Vitality',
        acronym: 'VIT',
        game: 'cs2',
        tier: 's',
        logoUrl: 'https://x/v.png',
        location: 'FR',
        players: [{ name: 'ZywOo', pandaId: 1 }, { name: '' }, null],
        aliases: ['Team Vitality'],
      })
    ).toEqual({
      slug: 'cs2-vitality',
      name: 'Vitality',
      acronym: 'VIT',
      game: 'cs2',
      tier: 's',
      logo: 'https://x/v.png',
      location: 'FR',
      players: ['ZywOo'],
      aliases: ['Team Vitality'],
    })
  })
  it('drops a team without slug, name or known game', () => {
    expect(directoryTeamOf({ slug: 'x', name: 'X', game: 'chess' })).toBeNull()
    expect(directoryTeamOf({ name: 'X', game: 'cs2' })).toBeNull()
  })
})

describe('searchTeams and groupByTier', () => {
  const teams = [
    team({ slug: 'cs2-navi', name: 'Natus Vincere', acronym: "NA'VI", players: ['iM', 'b1t'] }),
    team({ slug: 'cs2-vitality', name: 'Vitality', players: ['ZywOo', 'apEX'], aliases: ['Team Vitality'] }),
    team({ slug: 'cs2-the-one', name: 'THE ONE', tier: 'a', aliases: ['1win'] }),
    team({ slug: 'cs2-akuma', name: 'Akuma', tier: 'b' }),
  ]
  it('finds by name, acronym or alias, accents and punctuation aside, and by a player', () => {
    expect(searchTeams(teams, 'navi').map((t) => t.slug)).toEqual(['cs2-navi'])
    expect(searchTeams(teams, '1WIN').map((t) => t.slug)).toEqual(['cs2-the-one'])
    expect(searchTeams(teams, 'zywoo').map((t) => t.slug)).toEqual(['cs2-vitality'])
    expect(searchTeams(teams, '  ')).toHaveLength(4)
  })
  it('a player matches from the start of the nickname only ("im" is not in "ZywOo")', () => {
    expect(searchTeams(teams, 'wo').map((t) => t.slug)).toEqual([])
  })
  it('groups by level, then by name, without the empty levels', () => {
    expect(groupByTier(teams).map((g) => [g.tier, g.teams.map((t) => t.name)])).toEqual([
      ['s', ['Natus Vincere', 'Vitality']],
      ['a', ['THE ONE']],
      ['b', ['Akuma']],
    ])
  })
})
