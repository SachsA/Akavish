import { describe, expect, it } from 'vitest'
import {
  competitionUrls,
  detectLeagues,
  editionDetails,
  editionLinks,
  editionNameSets,
  editionNames,
  editionsOf,
  leagueSlug,
  mergeStages,
  prizeAmount,
  winnerOf,
  type RawTournament,
  type StageData,
} from './competitions'

const NOW = new Date('2026-11-27T12:00:00Z')

const t = (over: Partial<RawTournament> & { id: number }): RawTournament => ({
  name: 'Playoffs',
  slug: `stage-${over.id}`,
  tier: 's',
  begin_at: '2026-11-01T10:00:00Z',
  end_at: '2026-11-08T20:00:00Z',
  winner_id: null,
  winner_type: 'Team',
  league: { id: 1, name: 'IEM', slug: 'cs-go-iem', image_url: 'https://x/iem.png' },
  serie: {
    id: 10,
    full_name: 'Beijing 2026',
    year: 2026,
    slug: 'cs-go-iem-beijing-2026',
    winner_id: null,
    winner_type: 'Team',
  },
  ...over,
})

const stage = (id: number, endAt: string | null, winnerId: number | null = null): StageData => ({
  pandaId: id,
  name: `S${id}`,
  slug: null,
  tier: 's',
  beginAt: endAt,
  endAt,
  winnerId,
})

describe('leagueSlug', () => {
  it('puts the game first and keeps the name readable', () => {
    expect(leagueSlug('cs2', 'PGL Major')).toBe('cs2-pgl-major')
    expect(leagueSlug('r6', 'RE:L0:AD')).toBe('r6-re-l0-ad')
    expect(leagueSlug('lol', 'Ligue Française')).toBe('lol-ligue-francaise')
  })
})

describe('winnerOf', () => {
  it("takes PandaScore's winner first", () => {
    expect(winnerOf(7, [stage(1, '2026-12-01T00:00:00Z')], null, NOW)).toBe(7)
  })
  it('else the winner of the stage that ended last, once all are over', () => {
    const stages = [stage(1, '2026-11-04T00:00:00Z', 5), stage(2, '2026-11-08T00:00:00Z', 9)]
    expect(winnerOf(null, stages, null, NOW)).toBe(9)
  })
  it('nobody while a stage is on or the edition is not over', () => {
    expect(
      winnerOf(
        null,
        [stage(1, '2026-11-04T00:00:00Z', 5), stage(2, '2026-12-01T00:00:00Z')],
        null,
        NOW,
      ),
    ).toBeNull()
    expect(
      winnerOf(null, [stage(1, '2026-11-04T00:00:00Z', 5)], '2026-12-13T00:00:00Z', NOW),
    ).toBeNull()
  })
})

describe('mergeStages', () => {
  it('keeps one copy per stage, the newer, in time order', () => {
    const merged = mergeStages(
      [stage(2, '2026-11-08T00:00:00Z'), stage(1, '2026-11-04T00:00:00Z')],
      [stage(2, '2026-11-08T00:00:00Z', 3)],
    )
    expect(merged.map((s) => [s.pandaId, s.winnerId])).toEqual([
      [1, null],
      [2, 3],
    ])
  })
})

describe('prize pool and country', () => {
  it('reads the amount and keeps the biggest stage', () => {
    expect(prizeAmount('1,250,000 United States Dollar')).toBe(1_250_000)
    expect(prizeAmount('100000 United States Dollar')).toBe(100_000)
    expect(prizeAmount(null)).toBe(0)
    const d = editionDetails([
      { ...stage(1, null), prizePool: '100000 United States Dollar', country: null },
      { ...stage(2, null), prizePool: '1,000,000 United States Dollar', country: 'SG' },
    ])
    expect(d).toEqual({ prizePool: '1,000,000 United States Dollar', country: 'SG' })
  })
})

describe('editionsOf', () => {
  it('groups the stages into editions of a league, with the winner', () => {
    const { leagues, series } = editionsOf(
      [
        t({ id: 1, name: 'Group A', end_at: '2026-11-04T20:00:00Z', winner_id: 5 }),
        t({
          id: 2,
          name: 'Playoffs',
          winner_id: 3240,
          prizepool: '1,000,000 United States Dollar',
          country: 'CN',
        }),
      ],
      'cs2',
      NOW,
    )
    expect([...leagues.values()]).toEqual([
      {
        pandaId: 1,
        game: 'cs2',
        name: 'IEM',
        slug: 'cs2-iem',
        pandaSlug: 'cs-go-iem',
        logoUrl: 'https://x/iem.png',
      },
    ])
    const s = series.get(10)!
    expect(s.name).toBe('Beijing 2026')
    expect(s.stages.map((x) => x.name)).toEqual(['Group A', 'Playoffs'])
    expect(s.winnerPandaId).toBe(3240)
    expect(s.tier).toBe('s')
    expect(s.prizePool).toBe('1,000,000 United States Dollar')
    expect(s.country).toBe('CN')
    expect(s.endAt).toBe('2026-11-08T20:00:00Z')
  })
  it('leaves out the editions under tier C, and their leagues', () => {
    const { leagues, series } = editionsOf([t({ id: 1, tier: 'd' })], 'cs2', NOW)
    expect(series.size).toBe(0)
    expect(leagues.size).toBe(0)
  })
  it('keeps the tier C ones (2026-11-30)', () => {
    expect(editionsOf([t({ id: 1, tier: 'c' })], 'cs2', NOW).series.get(10)?.tier).toBe('c')
  })
  it('skips a winner that is not a team', () => {
    const { series } = editionsOf([t({ id: 1, winner_id: 4, winner_type: 'Player' })], 'cs2', NOW)
    expect(series.get(10)!.winnerPandaId).toBeNull()
  })
})

describe('competitionUrls', () => {
  it('reads tier S, A, B and C: on now, coming, finished', () => {
    const urls = competitionUrls('cs2')
    expect(urls).toHaveLength(3)
    expect(
      urls.every((u) => u.includes('/csgo/tournaments/') && /filter\[tier\]=s,a,b,c(&|$)/.test(u)),
    ).toBe(true)
    expect(urls[2]).toContain('/past?')
  })
})

describe('editionNames', () => {
  it('names an edition the ways articles do', () => {
    const pgl = editionNames('PGL Major', 'Singapore 2026', 'cs2')
    expect(pgl).toEqual(
      expect.arrayContaining(['PGL Major Singapore', 'PGL Singapore Major', 'Singapore Major']),
    )
    expect(editionNames('VCT', 'Champions 2026', 'valorant')).toEqual([
      'VCT Champions',
      'Valorant Champions',
    ])
    expect(editionNames('VCT', 'Masters London 2026', 'valorant')).toContain('Masters London')
  })
  it('skips qualifiers and editions with no name but a year', () => {
    expect(editionNames('PGL', 'Astana: European Qualifier 2025', 'cs2')).toEqual([])
    expect(editionNames('Worlds', '2026', 'lol')).toEqual([])
  })
})

describe('detectLeagues', () => {
  const leagues = [
    { id: 1, game: 'cs2' as const, names: ['PGL Major', 'Singapore Major'] },
    { id: 2, game: 'cs2' as const, names: ['PGL'] },
    { id: 3, game: 'cs2' as const, names: ['Esports World Cup'] },
    { id: 4, game: 'lol' as const, names: ['Esports World Cup', 'Worlds', 'LCK'] },
    { id: 5, game: 'cs2' as const, names: ['ESL'] },
  ]
  it('finds whole names, case and accents aside', () => {
    expect(detectLeagues('NIP beat Liquid at the singapore MAJOR', leagues, 'cs2')).toEqual([1])
    expect(detectLeagues('Bilibili win Worlds 2026', leagues, 'lol')).toEqual([4])
    expect(detectLeagues('Wesley joins the team', leagues, 'cs2')).toEqual([])
  })
  it("keeps the article's game only", () => {
    expect(detectLeagues('Esports World Cup', leagues, 'lol')).toEqual([4])
    // No game: a name several games share counts for none.
    expect(detectLeagues('Esports World Cup', leagues, null)).toEqual([])
  })
  it('drops a name found inside a longer one found', () => {
    expect(detectLeagues('PGL\nSingapore Major', leagues, 'cs2')).toEqual([1])
  })
  it('reads the lines apart', () => {
    expect(detectLeagues('Team news\nPGL', leagues, 'cs2')).toEqual([2])
    expect(detectLeagues('Singapore\nMajor', leagues, 'cs2')).toEqual([])
  })
})

describe('edition pages and their names (2026-11-30)', () => {
  const iem = { name: 'IEM', slug: 'cs2-iem', game: 'cs2' as const }
  const editions = [
    { pandaId: 1, name: 'Cologne 2025', beginAt: '2025-07-20T00:00:00Z' },
    { pandaId: 2, name: 'Cologne Major 2026', beginAt: '2026-06-02T00:00:00Z' },
    { pandaId: 3, name: 'Beijing 2026', beginAt: '2026-11-25T00:00:00Z' },
    { pandaId: 4, name: 'Beijing 2026', beginAt: '2026-11-26T00:00:00Z' },
    { pandaId: 5, name: 'Rio 2027', beginAt: '2027-04-10T00:00:00Z' },
  ]
  it('names an edition dated, and the city and year as articles write it', () => {
    expect(editionNameSets('IEM', 'Cologne Major 2026', 'cs2').dated).toContain('IEM Cologne 2026')
  })
  it('a region and a phase is not a city: no "VCT China" for China Kickoff (2026-12-03)', () => {
    const s = editionNameSets('VCT', 'China Kickoff 2026', 'valorant')
    expect([...s.dated, ...s.undated]).not.toContain('VCT China')
    expect([...s.dated, ...s.undated]).not.toContain('VCT China 2026')
    expect(s.dated).toContain('VCT China Kickoff 2026')
  })
  it('gives each edition a page, the PandaScore id when two share a name', () => {
    const links = editionLinks(iem, editions, NOW)
    expect(links.get(2)?.path).toBe('cs2-iem/cologne-major-2026')
    expect(links.get(3)?.editionSlug).toBe('beijing-2026')
    expect(links.get(4)?.editionSlug).toBe('beijing-2026-4')
  })
  it('the undated names go to the latest edition begun (not one months ahead)', () => {
    const links = editionLinks(iem, editions, NOW)
    expect(links.get(1)?.linkNames).toContain('IEM Cologne 2025')
    // "Cologne 2026" was Cologne Major: the undated "IEM Cologne" is the 2026 one.
    expect(links.get(2)?.linkNames).toContain('IEM Cologne 2026')
    expect(links.get(1)?.linkNames).not.toContain('IEM Cologne')
    expect(links.get(2)?.linkNames).toContain('IEM Cologne')
    expect(links.get(5)?.linkNames.some((n) => !/\d{4}$/.test(n))).toBe(false)
    // Two editions named the same: neither takes the dated name.
    expect(links.get(3)?.linkNames).not.toContain('IEM Beijing 2026')
  })
  it('yearless: an undated name skips a dated mention', () => {
    const named = [...editionLinks(iem, editions, NOW)].map(([id, l]) => ({
      id,
      game: 'cs2' as const,
      names: l.linkNames,
    }))
    expect(
      detectLeagues('Vitality win IEM Cologne 2025', named, 'cs2', { yearless: true }),
    ).toEqual([1])
    expect(detectLeagues('Back to IEM Cologne 2024', named, 'cs2', { yearless: true })).toEqual([])
  })
})
