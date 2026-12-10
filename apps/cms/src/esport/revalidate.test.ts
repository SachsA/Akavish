import type { Payload } from 'payload'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  esportRevalidate,
  esportTagsFor,
  liveTick,
  queueEsportTags,
  visibleChange,
} from './revalidate'

type Row = Record<string, unknown>

/** A payload.find over these rows: `in` and `equals` conditions only. */
function fakePayload(db: Record<string, Row[]>): Payload {
  const ok = (doc: Row, where: Record<string, { in?: unknown[]; equals?: unknown }>) =>
    Object.entries(where).every(([k, c]) =>
      c.in ? c.in.map(String).includes(String(doc[k])) : String(doc[k]) === String(c.equals),
    )
  return {
    find: async ({ collection, where }: { collection: string; where: never }) => ({
      docs: (db[collection] ?? []).filter((d) => ok(d, where)),
    }),
    logger: { warn: () => {} },
  } as unknown as Payload
}

const payload = fakePayload({
  'esport-players': [
    { id: 1, slug: 'zywoo' },
    { id: 2, slug: 'apex' },
  ],
  'esport-teams': [
    { id: 10, slug: 'cs2-vitality' },
    { id: 11, slug: 'cs2-g2' },
  ],
  'esport-leagues': [{ id: 20, slug: 'cs2-iem' }],
  'esport-series': [
    { id: 30, pandaId: 900, path: 'cs2-iem/cologne-major-2026', league: 20 },
    { id: 31, pandaId: 901, league: 20 },
  ],
})

describe('visibleChange', () => {
  it('a new document, or a field the page shows', () => {
    expect(visibleChange({ name: 'a' }, undefined)).toBe(true)
    expect(visibleChange({ name: 'b', updatedAt: '2' }, { name: 'a', updatedAt: '1' })).toBe(true)
  })
  it('not the bookkeeping: dates of the last look, lastAt, link names, brackets', () => {
    expect(
      visibleChange(
        { name: 'a', updatedAt: '2', descriptionAt: null, lastAt: '2026-12-07', linkNames: ['x'] },
        {
          name: 'a',
          updatedAt: '1',
          descriptionAt: '2026-12-01',
          lastAt: '2026-12-01',
          linkNames: [],
        },
      ),
    ).toBe(false)
  })
  it('a relation populated on one side and not the other is the same', () => {
    expect(visibleChange({ currentTeam: { id: 10, name: 'V' } }, { currentTeam: 10 })).toBe(false)
    expect(visibleChange({ members: [{ id: 1 }, { id: 2 }] }, { members: [1, 2] })).toBe(false)
  })
})

describe('esportTagsFor', () => {
  it('a player, a team, a competition: their own page (and the old slug)', async () => {
    expect(await esportTagsFor(payload, 'esport-players', { slug: 'zywoo' })).toEqual([
      'esport-player:zywoo',
    ])
    expect(
      await esportTagsFor(
        payload,
        'esport-teams',
        { slug: 'cs2-vitality' },
        { slug: 'cs2-vitality-3455' },
      ),
    ).toEqual(['esport-team:cs2-vitality', 'esport-team:cs2-vitality-3455'])
    expect(await esportTagsFor(payload, 'esport-leagues', { slug: 'cs2-iem' })).toEqual([
      'esport-competition:cs2-iem',
    ])
  })
  it('an edition: its page, its competition, and both teams when the winner changes', async () => {
    const tags = await esportTagsFor(
      payload,
      'esport-series',
      { path: 'cs2-iem/cologne-major-2026', winner: 10 },
      { path: 'cs2-iem/cologne-major-2026', winner: { id: 11 } },
    )
    expect(tags.sort()).toEqual(
      [
        'esport-edition:cs2-iem/cologne-major-2026',
        'esport-competition:cs2-iem',
        'esport-team:cs2-vitality',
        'esport-team:cs2-g2',
      ].sort(),
    )
    // Without a page yet: its competition's.
    expect(await esportTagsFor(payload, 'esport-series', { league: 20 })).toEqual([
      'esport-competition:cs2-iem',
    ])
  })
  it("a lineup: its team's, players' and edition's pages", async () => {
    const tags = await esportTagsFor(payload, 'esport-lineups', {
      team: 10,
      members: [1, 2],
      series: 30,
    })
    expect(tags.sort()).toEqual(
      [
        'esport-team:cs2-vitality',
        'esport-player:zywoo',
        'esport-player:apex',
        'esport-edition:cs2-iem/cologne-major-2026',
        'esport-competition:cs2-iem',
      ].sort(),
    )
  })
  it("a match: its two teams' matches, by PandaScore id", async () => {
    expect(
      await esportTagsFor(payload, 'esport-matches', {
        team1: { pandaId: 3455 },
        team2: { pandaId: 3210 },
      }),
    ).toEqual(['esport-team-matches:3455', 'esport-team-matches:3210'])
    // A team not known yet (TBD): nothing for it.
    expect(
      await esportTagsFor(payload, 'esport-matches', { team1: { pandaId: null }, team2: null }),
    ).toEqual([])
  })
  it("a stage: its edition's and competition's pages", async () => {
    expect(
      (await esportTagsFor(payload, 'esport-tournaments', { serieId: 900, slug: 's' })).sort(),
    ).toEqual(['esport-edition:cs2-iem/cologne-major-2026', 'esport-competition:cs2-iem'].sort())
    expect(await esportTagsFor(payload, 'esport-tournaments', { serieId: 901 })).toEqual([
      'esport-competition:cs2-iem',
    ])
    expect(await esportTagsFor(payload, 'esport-tournaments', { serieId: 999 })).toEqual([])
  })
})

describe('the pings', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  it('gathers the tags of many saves into a few pings of 100 at most', async () => {
    vi.useFakeTimers()
    vi.stubEnv('REVALIDATE_SECRET', 'x')
    const bodies: Array<{ tags?: string[] }> = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: { body: string }) => {
        bodies.push(JSON.parse(init.body))
        return new Response('{}')
      }),
    )
    for (let i = 0; i < 230; i++) queueEsportTags(payload, [`esport-team-matches:${i}`])
    queueEsportTags(payload, ['esport-team-matches:1'])
    expect(bodies).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(10_000)
    expect(bodies.map((b) => b.tags?.length)).toEqual([100, 100, 30])
  })

  it('a save that changes nothing shown, or the descriptions job, pings nothing', async () => {
    vi.useFakeTimers()
    vi.stubEnv('REVALIDATE_SECRET', 'x')
    const fetch = vi.fn(async () => new Response('{}'))
    vi.stubGlobal('fetch', fetch)
    const args = (extra: Record<string, unknown>) =>
      ({
        doc: { slug: 'zywoo', updatedAt: '2' },
        previousDoc: { slug: 'zywoo', updatedAt: '1' },
        operation: 'update',
        context: {},
        req: { payload },
        collection: { slug: 'esport-players' },
        ...extra,
      }) as never
    esportRevalidate(args({}))
    esportRevalidate(
      args({ doc: { slug: 'zywoo', role: 'AWPer' }, context: { skipRevalidate: true } }),
    )
    await vi.advanceTimersByTimeAsync(10_000)
    expect(fetch).not.toHaveBeenCalled()
    esportRevalidate(args({ doc: { slug: 'zywoo', role: 'AWPer' } }))
    await vi.advanceTimersByTimeAsync(10_000)
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it("a live match: its teams' pages change when it starts and ends, not with each point", async () => {
    const m = (status: string, score1: number) => ({ status, score1, score2: 0 })
    expect(liveTick(m('running', 1), m('running', 0))).toBe(true)
    expect(liveTick(m('running', 0), m('not_started', 0))).toBe(false)
    expect(liveTick(m('finished', 2), m('running', 1))).toBe(false)
    expect(liveTick(m('finished', 2), m('finished', 1))).toBe(false)
    expect(liveTick(m('running', 0), undefined)).toBe(false)
    expect(visibleChange({ modifiedAt: '2' }, { modifiedAt: '1' })).toBe(false)

    vi.useFakeTimers()
    vi.stubEnv('REVALIDATE_SECRET', 'x')
    const fetch = vi.fn(async () => new Response('{}'))
    vi.stubGlobal('fetch', fetch)
    const team1 = { pandaId: 7 }
    const save = (doc: Record<string, unknown>, previousDoc: Record<string, unknown>) =>
      esportRevalidate({
        doc: { team1, ...doc },
        previousDoc: { team1, ...previousDoc },
        operation: 'update',
        context: {},
        req: { payload },
        collection: { slug: 'esport-matches' },
      } as never)
    save(m('running', 1), m('running', 0))
    await vi.advanceTimersByTimeAsync(10_000)
    expect(fetch).not.toHaveBeenCalled()
    save(m('finished', 2), m('running', 1))
    await vi.advanceTimersByTimeAsync(10_000)
    expect(fetch).toHaveBeenCalledTimes(1)
  })
})
