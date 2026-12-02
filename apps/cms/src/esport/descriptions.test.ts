import { describe, expect, it } from 'vitest'
import { descriptionOutdated } from './description-fields'
import {
  cleanDesc,
  DESC_SYSTEM,
  countryOf,
  factsKey,
  leagueFacts,
  playerFacts,
  seriesFacts,
  seriesStatus,
  transientFailure,
  teamFacts,
} from './descriptions'

const NOW = new Date('2026-12-02T12:00:00Z')

describe('player facts', () => {
  const zywoo = {
    name: 'ZywOo',
    firstName: 'Mathieu',
    lastName: 'Herbaut',
    nationality: 'FR',
    role: 'AWPer',
    game: 'cs2',
  }

  it('who, where, for whom', () => {
    expect(playerFacts(zywoo, { name: 'Team Vitality', tier: 's' }, null)).toEqual({
      kind: 'player',
      nickname: 'ZywOo',
      realName: 'Mathieu Herbaut',
      nationality: 'France',
      role: 'AWPer',
      game: 'Counter-Strike 2',
      team: 'Team Vitality',
      teamTier: 'S (the top level)',
    })
  })
  it('without a team now: the last one, never as current', () => {
    const f = playerFacts(zywoo, null, { name: 'Team Vitality', tier: 's' })
    expect(f?.formerTeam).toBe('Team Vitality')
    expect(f?.team).toBeUndefined()
  })
  it('too little to say: no facts, so no description', () => {
    expect(playerFacts({ name: 'x', game: 'cs2' }, { name: 'T' }, null)).toBeNull()
    expect(playerFacts(zywoo, null, null)).toBeNull()
    expect(playerFacts({ ...zywoo, game: 'overwatch' }, { name: 'T' }, null)).toBeNull()
  })
})

describe('team facts', () => {
  it('roster nicknames, country, titles we track', () => {
    const f = teamFacts(
      {
        name: 'Team Vitality',
        acronym: 'VIT',
        game: 'cs2',
        location: 'FR',
        tier: 's',
        players: [{ name: 'ZywOo' }, { name: 'apEX' }],
      },
      [{ edition: 'IEM Cologne 2026', year: 2026 }],
    )
    expect(f).toMatchObject({
      roster: ['ZywOo', 'apEX'],
      country: 'France',
      titlesInOurRecords: 1,
      recentTitles: ['IEM Cologne 2026 (2026)'],
    })
  })
  it('a bare name is not enough', () => {
    expect(teamFacts({ name: 'Nobody', game: 'cs2', tier: 'c' }, [])).toBeNull()
  })
})

describe('competition and edition facts', () => {
  it('a competition with its editions, never its winners (anti-spoil)', () => {
    const f = leagueFacts({ name: 'IEM', game: 'cs2', tier: 's' }, [
      { name: 'IEM Katowice 2027', year: 2027 },
      { name: 'IEM Cologne 2026', year: 2026 },
      { name: 'IEM Dallas 2025', year: 2025 },
    ])
    expect(f).toMatchObject({
      editionsInOurRecords: 3,
      firstYearInOurRecords: 2025,
      latestEdition: 'IEM Katowice 2027',
    })
    expect(leagueFacts({ name: 'IEM', game: 'cs2' }, [])).toBeNull()
  })
  it('an edition: its status moves with the calendar, never a winner', () => {
    const doc = {
      name: 'Cologne 2026',
      game: 'cs2',
      tier: 's',
      beginAt: '2026-11-23T08:00:00Z',
      endAt: '2026-12-13T20:00:00Z',
      country: 'DE',
      stages: [{ name: 'Stage 1' }, { name: 'Playoffs' }],
    }
    expect(seriesStatus(doc, NOW)).toBe('running')
    const running = seriesFacts(doc, 'IEM', NOW)
    expect(running).toMatchObject({
      status: 'running',
      country: 'Germany',
      stages: ['Stage 1', 'Playoffs'],
    })
    expect(running?.winner).toBeUndefined()
    const later = seriesFacts(doc, 'IEM', new Date('2026-12-20T00:00:00Z'))
    expect(later).toMatchObject({ status: 'past' })
    expect(later?.winner).toBeUndefined()
    // Different facts, different fingerprint: written again.
    expect(factsKey(running)).not.toBe(factsKey(later))
    expect(seriesFacts(doc, null, NOW)).toBeNull()
    // "edition", not PandaScore's "series" (the model wrote "a Dota 2 series").
    expect(running?.kind).toBe('edition')
  })
  it('the prompt: a level without "rated", an edition without "series" or "cagnotte"', () => {
    expect(DESC_SYSTEM).toMatch(/Never the words "rated"/)
    expect(DESC_SYSTEM).toMatch(/Never "series" \/ "série"/)
    expect(DESC_SYSTEM).toMatch(/never "cagnotte"/)
  })
})

describe('helpers', () => {
  it('country codes', () => {
    expect(countryOf('fr')).toBe('France')
    expect(countryOf('EU')).not.toBe('EU')
    expect(countryOf('XX')).toBeNull()
    expect(countryOf('')).toBeNull()
  })
  it('same facts, same key; none, a fixed key', () => {
    const f = teamFacts({ name: 'A', game: 'lol', location: 'KR' }, [])
    expect(factsKey(f)).toBe(factsKey(teamFacts({ name: 'A', game: 'lol', location: 'KR' }, [])))
    expect(factsKey(null)).toBe('none')
    expect(factsKey(f)).toMatch(/^v3:[0-9a-f]{16}$/)
  })
  it('the answer: trimmed, no em dash, sane length', () => {
    expect(
      cleanDesc({
        en: '  ZywOo is a French player — AWPer for Vitality.  ',
        fr: 'ZywOo est un joueur français, AWPer de Vitality.',
      }),
    ).toEqual({
      en: 'ZywOo is a French player, AWPer for Vitality.',
      fr: 'ZywOo est un joueur français, AWPer de Vitality.',
    })
    expect(cleanDesc({ en: 'short', fr: 'court' })).toBeNull()
    expect(cleanDesc(null)).toBeNull()
  })
})

describe('the outdated hook', () => {
  const hook = descriptionOutdated(['currentTeam', 'players'])
  const run = (args: Record<string, unknown>) =>
    hook({ collection: {} as never, req: {} as never, context: {}, ...args } as never) as Record<
      string,
      unknown
    >

  it('a new doc is looked at', () => {
    expect(run({ operation: 'create', data: { name: 'x' } }).descriptionAt).toBeNull()
  })
  it('a fact that changes empties descriptionAt; the rest leaves it', () => {
    const originalDoc = {
      currentTeam: 4,
      players: [{ id: 'a', name: 'ZywOo' }],
      descriptionAt: '2026-12-01',
    }
    expect(
      run({ operation: 'update', originalDoc, data: { currentTeam: 7 } }).descriptionAt,
    ).toBeNull()
    // Same roster, new row ids: no change.
    expect(
      run({ operation: 'update', originalDoc, data: { players: [{ id: 'b', name: 'ZywOo' }] } }),
    ).not.toHaveProperty('descriptionAt')
    expect(
      run({ operation: 'update', originalDoc, data: { lastAt: '2026-12-02' } }),
    ).not.toHaveProperty('descriptionAt')
  })
  it("the job's own writes are left alone", () => {
    const out = hook({
      operation: 'update',
      originalDoc: { currentTeam: 4 },
      data: { currentTeam: 7 },
      context: { descriptionJob: true },
    } as never) as Record<string, unknown>
    expect(out).not.toHaveProperty('descriptionAt')
  })
})

describe('transientFailure', () => {
  it('rate limit or overload: retry, and stop the run', () => {
    expect(transientFailure('Claude API 429: rate_limit_error')).toEqual({
      retry: true,
      stop: true,
    })
    expect(transientFailure('Claude API 529: overloaded')).toEqual({ retry: true, stop: true })
  })
  it('a server error or a timeout: retry, carry on', () => {
    expect(transientFailure('Claude API 500: oops')).toEqual({ retry: true, stop: false })
    expect(transientFailure('The operation was aborted due to timeout')).toEqual({
      retry: true,
      stop: false,
    })
  })
  it('anything else: not again before the re-check', () => {
    expect(transientFailure('Claude API 400: bad request')).toEqual({ retry: false, stop: false })
    expect(transientFailure('Claude API: no tool call in the answer')).toEqual({
      retry: false,
      stop: false,
    })
  })
})
