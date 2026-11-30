import { describe, expect, it } from 'vitest'
import {
  detectPlayers,
  detectTeams,
  lexicalLines,
  lineupsOf,
  playerOf,
  playerSlug,
  teamNames,
  teamSlug,
  teamStanding,
  type RawTournamentWithRosters,
} from './teams'

const navi = {
  id: 3216,
  name: 'Natus Vincere',
  acronym: 'NAVI',
  slug: 'natus-vincere-cs-go',
  image_url: 'x',
  location: 'UA',
}
const player = (id: number, name: string) => ({
  id,
  name,
  first_name: 'A',
  last_name: 'B',
  nationality: 'UA',
  role: null,
})

const stage = (
  id: number,
  serie: number,
  at: string,
  players: string[],
): RawTournamentWithRosters => ({
  id,
  begin_at: at,
  serie: { id: serie },
  league: { id: 1 },
  expected_roster: [{ team: navi, players: players.map((n, i) => player(i + 1, n)) }],
})

describe('teamSlug and playerOf', () => {
  it('puts the game first', () => {
    expect(teamSlug('cs2', 'Natus Vincere')).toBe('cs2-natus-vincere')
    expect(teamSlug('lol', 'Gen.G')).toBe('lol-gen-g')
  })
  it('keeps what a player page needs, nothing without an id and a name', () => {
    expect(
      playerOf({
        id: 1,
        name: 'Aleksib',
        first_name: 'Aleksi',
        last_name: 'Virolainen',
        nationality: 'FI',
        role: null,
      }),
    ).toEqual({
      pandaId: 1,
      name: 'Aleksib',
      firstName: 'Aleksi',
      lastName: 'Virolainen',
      nationality: 'FI',
      role: null,
    })
    expect(playerOf({ name: 'x' })).toBeNull()
  })
})

describe('lineupsOf', () => {
  it('keeps one lineup per team and edition, the latest stage’s, for the editions kept', () => {
    const { teams, lineups } = lineupsOf(
      [
        stage(1, 10, '2026-11-01T00:00:00Z', ['a', 'b']),
        stage(2, 10, '2026-11-05T00:00:00Z', ['a', 'c']),
        stage(3, 99, '2026-11-05T00:00:00Z', ['z']),
      ],
      'cs2',
      new Set([10]),
    )
    expect([...teams.values()].map((t) => [t.name, t.pandaSlug, t.location])).toEqual([
      ['Natus Vincere', 'natus-vincere-cs-go', 'UA'],
    ])
    expect([...lineups.keys()]).toEqual(['10:3216'])
    expect(lineups.get('10:3216')!.players.map((p) => p.name)).toEqual(['a', 'c'])
  })
})

describe('teamStanding', () => {
  it('takes the best tier of the last two years and the latest date', () => {
    const now = new Date('2026-11-27T00:00:00Z')
    expect(
      teamStanding(
        [
          { tier: 's', beginAt: '2020-01-01T00:00:00Z' },
          { tier: 'b', beginAt: '2026-06-01T00:00:00Z' },
          { tier: 'a', beginAt: '2026-10-01T00:00:00Z' },
        ],
        now,
      ),
    ).toEqual({ tier: 'a', lastAt: '2026-10-01T00:00:00Z' })
    expect(teamStanding([{ tier: 's', beginAt: '2019-01-01T00:00:00Z' }], now)).toEqual({
      tier: 's',
      lastAt: '2019-01-01T00:00:00Z',
    })
  })
})

describe('teamNames', () => {
  it('writes a team the ways headlines do', () => {
    expect(teamNames('Team Vitality', 'VIT')).toEqual(
      expect.arrayContaining(['Team Vitality', 'Vitality', 'VITALITY', 'VIT']),
    )
    expect(teamNames('FURIA Esports', 'FURIA')).toContain('FURIA')
    expect(teamNames('fnatic', 'FNC')).toEqual(expect.arrayContaining(['Fnatic', 'FNATIC', 'FNC']))
    expect(teamNames('T1', 'T1')).toEqual(['T1'])
    // Short acronyms without a digit read as words: left out.
    expect(teamNames('Gen.G', 'GE')).not.toContain('GE')
  })
})

describe('detectTeams', () => {
  const teams = [
    { id: 1, game: 'cs2' as const, names: teamNames('Spirit', 'TS') },
    { id: 2, game: 'cs2' as const, names: teamNames('MOUZ', 'MOUZ') },
    { id: 3, game: 'cs2' as const, names: teamNames('Eternal Fire', 'EF') },
    { id: 4, game: 'cs2' as const, names: teamNames('Fire', null) },
    { id: 5, game: 'lol' as const, names: teamNames('T1', 'T1') },
    { id: 6, game: 'valorant' as const, names: teamNames('T1', 'T1') },
    { id: 7, game: 'cs2' as const, names: teamNames('Heroic', 'HERO') },
  ]
  it('finds names as written, capitals too, not plain words', () => {
    expect(detectTeams('Spirit beat MOUZ to reach the final', teams, 'cs2')).toEqual([1, 2])
    expect(detectTeams('Imperial beat HEROIC 13-6', teams, 'cs2')).toEqual([7])
    expect(detectTeams('the spirit of the game', teams, 'cs2')).toEqual([])
  })
  it("keeps the article's game; without one, a shared name counts for none", () => {
    expect(detectTeams('T1 re-signs Zeus', teams, 'lol')).toEqual([5])
    expect(detectTeams('T1 re-signs Zeus', teams, null)).toEqual([])
  })
  it('drops a name found inside a longer one found', () => {
    expect(detectTeams('Eternal Fire reach Stage 2', teams, 'cs2')).toEqual([3])
  })
})

describe('players', () => {
  it('slugs a nickname', () => {
    expect(playerSlug('ZywOo')).toBe('zywoo')
    expect(playerSlug('s1mple')).toBe('s1mple')
    expect(playerSlug('???')).toBe('player')
  })
  const players = [
    { id: 1, game: 'cs2' as const, names: ['NiKo'], teams: [10] },
    { id: 2, game: 'cs2' as const, names: ['frozen'], teams: [20] },
    { id: 3, game: 'lol' as const, names: ['Zeus'], teams: [30] },
    { id: 4, game: 'cs2' as const, names: ['karrigan'], teams: [20] },
  ]
  it('finds nicknames with a capital or a digit on their own', () => {
    expect(detectPlayers('NiKo to become IGL', players, 'cs2', [])).toEqual([1])
    expect(detectPlayers('T1 re-signs Zeus', players, 'cs2', [])).toEqual([])
    expect(detectPlayers('T1 re-signs Zeus', players, 'lol', [30])).toEqual([3])
  })
  it('a plain-word nickname only with one of its teams named', () => {
    expect(detectPlayers('a frozen lake, karrigan benched', players, 'cs2', [])).toEqual([])
    expect(detectPlayers('FaZe bench karrigan; frozen stays', players, 'cs2', [20])).toEqual([2, 4])
  })
})

describe('2026-11-30: names as articles write them, every mention', () => {
  it('writes an all-capitals name the way articles do', () => {
    expect(teamNames('1WIN', '1WIN')).toEqual(expect.arrayContaining(['1WIN', '1win']))
    expect(teamNames('HEROIC', null)).toEqual(expect.arrayContaining(['Heroic']))
  })
  it('two teams by the same name: the more recent', () => {
    const teams = [
      { id: 1, game: 'cs2' as const, lastAt: '2026-10-09', names: teamNames('1WIN', '1WIN') },
      {
        id: 2,
        game: 'cs2' as const,
        lastAt: '2026-11-28',
        names: teamNames('THE ONE', 'ONE', ['1win']),
      },
    ]
    expect(detectTeams('1win beat Nemiga 2-1', teams, 'cs2')).toEqual([2])
  })
  it('a Titlecase plain-word nickname needs its team too; same nickname, the more recent', () => {
    const players = [
      { id: 1, game: 'valorant' as const, names: ['Spring'], teams: [5] },
      { id: 2, game: 'cs2' as const, names: ['NAF'], teams: [6], lastAt: '2026-11-01' },
      { id: 3, game: 'cs2' as const, names: ['NAF'], teams: [7], lastAt: '2019-01-01' },
    ]
    expect(detectPlayers('BLAST Rivals Spring 2026', players, 'valorant', [])).toEqual([])
    expect(detectPlayers('All Gamers sign Spring', players, 'valorant', [5])).toEqual([1])
    expect(detectPlayers('NAF top-fragged', players, 'cs2', [])).toEqual([2])
  })
  it('reads an article text line by line', () => {
    const content = {
      root: {
        children: [
          { type: 'heading', children: [{ type: 'text', text: 'Stage 2' }] },
          {
            type: 'paragraph',
            children: [
              { type: 'text', text: 'MIBR beat ' },
              { type: 'link', children: [{ type: 'text', text: 'Liquid' }] },
            ],
          },
          {
            type: 'list',
            children: [{ type: 'listitem', children: [{ type: 'text', text: 'NAF: 20 kills' }] }],
          },
        ],
      },
    }
    expect(lexicalLines(content)).toEqual(['Stage 2', 'MIBR beat Liquid', 'NAF: 20 kills'])
    expect(lexicalLines(null)).toEqual([])
  })
})

describe('tier C teams and players (2026-11-30)', () => {
  it('a tier C team: not by a plain-word name, and it loses a shared name to a bigger team', () => {
    const teams = [
      { id: 1, game: 'cs2' as const, tier: 'c' as const, names: teamNames('Rebels', null) },
      { id: 2, game: 'cs2' as const, tier: 'a' as const, lastAt: '2025-01-01', names: ['Nemiga'] },
      { id: 3, game: 'cs2' as const, tier: 'c' as const, lastAt: '2026-11-01', names: ['Nemiga'] },
      { id: 4, game: 'cs2' as const, tier: 'c' as const, names: ['ENTERPRISE'] },
    ]
    expect(detectTeams('The Rebels beat Nemiga and ENTERPRISE', teams, 'cs2')).toEqual([2, 4])
  })
  it('a tier C player loses a shared nickname to one of a bigger team', () => {
    const players = [
      { id: 1, game: 'cs2' as const, names: ['s1mple'], teams: [], lastAt: '2025-01-01' },
      {
        id: 2,
        game: 'cs2' as const,
        names: ['s1mple'],
        teams: [],
        lastAt: '2026-11-01',
        minor: true,
      },
    ]
    expect(detectPlayers('s1mple is back', players, 'cs2', [])).toEqual([1])
  })
})
