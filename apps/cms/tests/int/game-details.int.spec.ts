/**
 * Game pages' description, time to beat and achievements (lib/game-details.ts)
 * against the local/CI Postgres, IGDB, Steam and Claude faked: a new game is
 * due, gets everything; the description isn't rewritten while its sources
 * stay the same; an editor's locked text is kept; a look that changes nothing
 * shown only moves the date.
 */
import { getPayload, type Payload } from 'payload'
import config from '@/payload.config'
import { refreshGameDetails, runGameDetails } from '@/lib/game-details'
import type { FetchLike } from '@/scout/anthropic'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

let payload: Payload
const RUN = `gd${Date.now().toString(36)}`
const NAME = `${RUN} Hollow Quest`
const created: Array<{ collection: 'games' | 'game-achievements'; id: number }> = []
const calls: string[] = []
let ttbCount = 12
let summary = 'A knight explores a ruined kingdom of bugs.'

const fake: FetchLike = async (url, init) => {
  const u = String(url)
  calls.push(u.replace(/key=[^&]+/, 'key=***'))
  if (u.startsWith('https://id.twitch.tv'))
    return Response.json({ access_token: 't', expires_in: 3600 })
  if (u === 'https://api.igdb.com/v4/games')
    return Response.json([{ id: 777, name: NAME, first_release_date: 1700000000, summary }])
  if (u === 'https://api.igdb.com/v4/game_time_to_beats')
    return Response.json([
      { game_id: 777, hastily: 90_000, normally: 144_000, completely: 216_000, count: ttbCount },
    ])
  if (u.includes('storesearch')) return Response.json({ items: [{ id: 4242, name: NAME }] })
  if (u.includes('appdetails'))
    return Response.json({
      '4242': { success: true, data: { short_description: 'Descend into <b>Hallownest</b>.' } },
    })
  if (u.includes('GetSchemaForGame'))
    return Response.json({
      game: {
        availableGameStats: {
          achievements: u.includes('l=french')
            ? [{ name: 'A1', displayName: 'Protégé' }]
            : [
                {
                  name: 'A1',
                  displayName: 'Protected',
                  description: 'Get a mask shard',
                  hidden: 0,
                  icon: 'https://cdn/a1.jpg',
                },
                { name: 'A2', displayName: 'Sealed', hidden: 1 },
              ],
        },
      },
    })
  if (u.includes('GetGlobalAchievementPercentages'))
    return Response.json({
      achievementpercentages: {
        achievements: [
          { name: 'A1', percent: '61.2' },
          { name: 'A2', percent: '2.1' },
        ],
      },
    })
  if (u.startsWith('https://api.anthropic.com')) {
    const body = JSON.parse(String(init?.body))
    return Response.json({
      content: [
        {
          type: 'tool_use',
          name: body.tools[0].name,
          input: {
            en: 'Hollow Quest is an action game in which a small knight explores a ruined underground kingdom of insects, made by a tiny studio.',
            fr: 'Hollow Quest est un jeu d’action dans lequel un petit chevalier explore un royaume souterrain d’insectes en ruine, créé par un petit studio.',
          },
        },
      ],
      usage: { input_tokens: 600, output_tokens: 150 },
    })
  }
  return new Response('not found', { status: 404 })
}

const game = async (id: number) =>
  (await payload.findByID({
    collection: 'games',
    id,
    depth: 0,
    overrideAccess: true,
  })) as unknown as Record<string, unknown> & {
    timeToBeat?: Record<string, number>
  }

let id: number
beforeAll(async () => {
  payload = await getPayload({ config })
  process.env.IGDB_CLIENT_ID = 'c'
  process.env.IGDB_CLIENT_SECRET = 's'
  process.env.STEAM_WEB_API_KEY = 'k'
  const g = await payload.create({
    collection: 'games',
    data: {
      name: NAME,
      releases: [{ precision: 'day', date: '2023-11-14T12:00:00.000Z' }],
    } as never,
    overrideAccess: true,
  })
  id = Number(g.id)
  created.push({ collection: 'games', id })
})

afterAll(async () => {
  await payload.delete({
    collection: 'game-achievements' as never,
    where: { game: { equals: id } },
    overrideAccess: true,
  })
  for (const c of created.reverse())
    await payload
      .delete({ collection: c.collection as 'games', id: c.id, overrideAccess: true })
      .catch(() => {})
  await payload.delete({
    collection: 'scout-usage',
    where: { purpose: { equals: 'game-desc' } },
    overrideAccess: true,
  })
  delete process.env.IGDB_CLIENT_ID
  delete process.env.IGDB_CLIENT_SECRET
  delete process.env.STEAM_WEB_API_KEY
})

describe('game details', () => {
  it('a new game: description, time to beat, achievements, ids', async () => {
    const r = await refreshGameDetails(payload, id, { fetch: fake, apiKey: 'test' })
    expect(r).toMatchObject({
      igdb: 777,
      steam: 4242,
      summary: true,
      steamDescription: true,
      achievements: 2,
      description: 'written',
    })
    const g = await game(id)
    expect(g.description).toMatch(/^Hollow Quest is an action game/)
    expect(g.descriptionFr).toMatch(/^Hollow Quest est un jeu/)
    expect([g.igdbId, g.steamAppId]).toEqual([777, 4242])
    expect(g.timeToBeat).toMatchObject({ main: 25, extras: 40, complete: 60, count: 12 })
    expect(g.detailsCheckedAt).toBeTruthy()
    const { docs } = await payload.find({
      collection: 'game-achievements' as never,
      where: { game: { equals: id } },
      overrideAccess: true,
    })
    const row = docs[0] as unknown as { count: number; items: Array<Record<string, unknown>> }
    expect(row.count).toBe(2)
    expect(row.items[0]).toMatchObject({
      id: 'A1',
      nameFr: 'Protégé',
      percent: 61.2,
      hidden: false,
    })
    expect(row.items[1]).toMatchObject({ id: 'A2', hidden: true, percent: 2.1 })
    // Its ids are used from now on: no search.
    calls.length = 0
    await refreshGameDetails(payload, id, { fetch: fake, apiKey: 'test' })
    expect(calls.some((c) => c.includes('storesearch'))).toBe(false)
  })

  it('same sources: the description stays; new times are saved', async () => {
    ttbCount = 20
    calls.length = 0
    const r = await refreshGameDetails(payload, id, { fetch: fake, apiKey: 'test' })
    expect(r.description).toBe('kept')
    expect(calls.some((c) => c.startsWith('https://api.anthropic.com'))).toBe(false)
    expect((await game(id)).timeToBeat?.count).toBe(20)
  })

  it("an editor's locked text is kept, even when the sources change", async () => {
    await payload.update({
      collection: 'games',
      id,
      data: { description: 'My own text.', descriptionLocked: true } as never,
      overrideAccess: true,
    })
    summary = 'A knight explores a ruined kingdom of bugs, and more.'
    const r = await refreshGameDetails(payload, id, { fetch: fake, apiKey: 'test' })
    expect(r.description).toBe('locked')
    expect((await game(id)).description).toBe('My own text.')
  })

  it("a game out with no date here gets IGDB's", async () => {
    const g = await payload.create({
      collection: 'games',
      data: { name: NAME } as never,
      overrideAccess: true,
    })
    created.push({ collection: 'games', id: Number(g.id) })
    await refreshGameDetails(payload, Number(g.id), { fetch: fake, apiKey: 'test' })
    const doc = await game(Number(g.id))
    expect(String(doc.releaseDate)).toMatch(/^2023-11-14/)
    expect((doc.releases as Array<{ precision: string }>)[0].precision).toBe('day')
  })

  it('the task: due games only', async () => {
    const now = new Date()
    const first = await runGameDetails(payload, { fetch: fake, now, limit: 1000 })
    expect(first.looked).toBeGreaterThanOrEqual(0)
    // Ours was just looked at: not due again.
    const again = await runGameDetails(payload, { fetch: fake, now, limit: 1000 })
    const g = await game(id)
    expect(Date.parse(String(g.detailsCheckedAt))).toBeLessThanOrEqual(now.getTime())
    expect(again.looked).toBe(0)
  })
})
