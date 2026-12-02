/**
 * The esport descriptions (src/esport/descriptions.ts) end to end against the
 * local/CI Postgres, with Claude faked: a competition, an edition, a team and
 * a player get theirs in both languages; the next run makes no call; a
 * transfer gets the player's rewritten; too few facts, no description.
 */
import { getPayload, type Payload } from 'payload'
import config from '@/payload.config'
import { runEsportDescriptions } from '@/esport/descriptions'
import type { FetchLike } from '@/scout/anthropic'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

let payload: Payload
let ids: {
  league: number
  series: number
  team: number
  other: number
  player: number
  bare: number
}
const RUN = Date.now() % 1_000_000_000
const created: Array<{
  collection: 'esport-leagues' | 'esport-series' | 'esport-teams' | 'esport-players'
  id: number
}> = []

const prompts: string[] = []
const fakeClaude: FetchLike = async (_url, init) => {
  const req = JSON.parse(String(init.body)) as { messages: Array<{ content: string }> }
  const content = req.messages[0].content
  prompts.push(content)
  const facts = JSON.parse(
    content.slice(content.indexOf('{'), content.lastIndexOf('}') + 1),
  ) as Record<string, string>
  const who = facts.nickname ?? facts.name ?? facts.edition
  const where = facts.team ?? facts.formerTeam ?? facts.competition ?? facts.game
  return Response.json({
    content: [
      {
        type: 'tool_use',
        name: 'write_description',
        input: {
          en: `${who} is linked to ${where}, in English.`,
          fr: `${who} est lié à ${where}, en français.`,
        },
      },
    ],
    usage: { input_tokens: 500, output_tokens: 150 },
  })
}

const only = () => ({
  league: [ids.league],
  series: [ids.series],
  team: [ids.team, ids.other],
  player: [ids.player, ids.bare],
})

const read = async (collection: (typeof created)[number]['collection'], id: number) =>
  (await payload.findByID({ collection, id, depth: 0, overrideAccess: true })) as unknown as {
    description?: string | null
    descriptionFr?: string | null
    descriptionAt?: string | null
  }

describe('esport descriptions', () => {
  beforeAll(async () => {
    payload = await getPayload({ config })
    const make = async (
      collection: (typeof created)[number]['collection'],
      data: Record<string, unknown>,
    ) => {
      const doc = (await payload.create({
        collection,
        data: data as never,
        overrideAccess: true,
      })) as unknown as { id: number }
      created.push({ collection, id: doc.id })
      return doc.id
    }
    const team = await make('esport-teams', {
      pandaId: 900_000_000 + RUN,
      game: 'cs2',
      name: `Desc Team ${RUN}`,
      location: 'FR',
      tier: 's',
      players: [{ name: 'deskZ' }],
    })
    const other = await make('esport-teams', {
      pandaId: 900_000_001 + RUN,
      game: 'cs2',
      name: `Other Team ${RUN}`,
      location: 'DE',
      tier: 'a',
    })
    const league = await make('esport-leagues', {
      pandaId: 900_000_002 + RUN,
      game: 'cs2',
      name: `Desc League ${RUN}`,
      slug: `desc-league-${RUN}`,
      tier: 's',
    })
    const series = await make('esport-series', {
      pandaId: 900_000_003 + RUN,
      game: 'cs2',
      league,
      name: 'Winter 2025',
      slug: `desc-winter-${RUN}`,
      year: 2025,
      beginAt: '2025-01-10T10:00:00Z',
      endAt: '2025-01-20T20:00:00Z',
      tier: 's',
      winner: team,
    })
    const player = await make('esport-players', {
      pandaId: 900_000_004 + RUN,
      game: 'cs2',
      name: `deskZ${RUN}`,
      firstName: 'Desk',
      lastName: 'Zed',
      nationality: 'FR',
      role: 'AWPer',
      currentTeam: team,
    })
    // A nickname and nothing else: nothing to write.
    const bare = await make('esport-players', {
      pandaId: 900_000_005 + RUN,
      game: 'cs2',
      name: `bare${RUN}`,
    })
    ids = { league, series, team, other, player, bare }
  })

  afterAll(async () => {
    for (const c of created.reverse()) {
      await payload
        .delete({ collection: c.collection, id: c.id, overrideAccess: true })
        .catch(() => {})
    }
    await payload.delete({
      collection: 'scout-usage',
      where: { purpose: { equals: 'esport-desc' } },
      overrideAccess: true,
    })
  })

  it('writes each one in both languages, from the stored facts only', async () => {
    const run = await runEsportDescriptions(payload, {
      fetchImpl: fakeClaude,
      apiKey: 'test',
      only: only(),
    })
    expect(run.written).toBeGreaterThanOrEqual(4)
    expect((await read('esport-players', ids.player)).description).toBe(
      `deskZ${RUN} is linked to Desc Team ${RUN}, in English.`,
    )
    expect((await read('esport-players', ids.player)).descriptionFr).toContain('en français')
    expect((await read('esport-teams', ids.team)).description).toContain(`Desc Team ${RUN}`)
    expect((await read('esport-leagues', ids.league)).description).toContain(`Desc League ${RUN}`)
    expect((await read('esport-series', ids.series)).description).toContain('Winter 2025')
    // The team's prompt carried its title (over for two weeks); no winner anywhere (anti-spoil).
    expect(prompts.some((p) => p.includes(`Desc League ${RUN} Winter 2025 (2025)`))).toBe(true)
    expect(prompts.some((p) => p.includes('"winner"'))).toBe(false)
    // Too few facts: looked at, nothing written, no call.
    const bare = await read('esport-players', ids.bare)
    expect(bare.description ?? null).toBeNull()
    expect(bare.descriptionAt).toBeTruthy()
    expect(prompts.some((p) => p.includes(`bare${RUN}`))).toBe(false)
    const usage = await payload.find({
      collection: 'scout-usage',
      where: { purpose: { equals: 'esport-desc' } },
      limit: 0,
      overrideAccess: true,
    })
    expect(usage.totalDocs).toBe(prompts.length)
  })

  it('the next run makes no call; a transfer gets the player rewritten', async () => {
    const before = prompts.length
    const again = await runEsportDescriptions(payload, {
      fetchImpl: fakeClaude,
      apiKey: 'test',
      only: only(),
    })
    expect(prompts.length).toBe(before)
    // Not even looked at: nothing to do before the re-check (2026-12-02: a
    // query matched the up-to-date ones and the job turned on them forever).
    expect(again.looked).toBe(0)

    await payload.update({
      collection: 'esport-players',
      id: ids.player,
      data: { currentTeam: ids.other } as never,
      overrideAccess: true,
    })
    expect((await read('esport-players', ids.player)).descriptionAt ?? null).toBeNull()
    await runEsportDescriptions(payload, { fetchImpl: fakeClaude, apiKey: 'test', only: only() })
    expect(prompts.length).toBe(before + 1)
    expect((await read('esport-players', ids.player)).description).toContain(`Other Team ${RUN}`)
  })

  it('a description from an older prompt is written again at its re-check', async () => {
    await payload.update({
      collection: 'esport-leagues',
      id: ids.league,
      data: { descriptionKey: 'v2:0123456789abcdef' } as never,
      overrideAccess: true,
      context: { descriptionJob: true },
    })
    const before = prompts.length
    // Not before its re-check: a week for a competition.
    await runEsportDescriptions(payload, { fetchImpl: fakeClaude, apiKey: 'test', only: only() })
    expect(prompts.length).toBe(before)
    await runEsportDescriptions(payload, {
      fetchImpl: fakeClaude,
      apiKey: 'test',
      only: only(),
      now: new Date(Date.now() + 8 * 86_400_000),
    })
    expect(prompts.length).toBeGreaterThanOrEqual(before + 1)
    expect(prompts[prompts.length - 1]).toContain(`Desc League ${RUN}`)
  })

  it('stops at its monthly cap', async () => {
    process.env.ESPORT_DESC_MONTHLY_BUDGET_USD = '0.0000001'
    try {
      await payload.update({
        collection: 'esport-players',
        id: ids.player,
        data: { role: 'Rifler' } as never,
        overrideAccess: true,
      })
      const run = await runEsportDescriptions(payload, {
        fetchImpl: fakeClaude,
        apiKey: 'test',
        only: only(),
      })
      expect(run.skipped).toMatch(/budget/)
    } finally {
      delete process.env.ESPORT_DESC_MONTHLY_BUDGET_USD
    }
  })
})
