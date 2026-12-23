/**
 * Game lists V2 (src/lib/game-reviews.ts, game-alerts.ts, game-create.ts):
 * the players' stats and reviews on a game page, reports and moderation,
 * the backlog alerts, DLC pages. Local/CI Postgres, unique prefix, cleaned.
 */
import { getPayload, type Payload } from 'payload'
import config from '@/payload.config'
import { deleteReader, ensureReader } from '@/lib/readers'
import { addRun, deleteRun, setEntry } from '@/lib/game-list'
import { gameStats, listReviews, moderateReview, reportReview } from '@/lib/game-reviews'
import { runReleaseAlerts } from '@/lib/game-alerts'
import { createFromIgdb, searchGames } from '@/lib/game-create'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

let payload: Payload
const RUN = `gr${Date.now().toString(36)}`
const clerk = (name: string) => `user_${RUN}${name}0000`.replace(/[^A-Za-z0-9_]/g, '')
const IGDB_BASE = 800_000_000 + (Date.now() % 1_000_000) * 10

// Out since 2020 unless said otherwise (a playthrough needs a released game).
const OUT = { releases: [{ platforms: [], precision: 'day', date: '2020-01-01T00:00:00.000Z' }] }
const game = async (name: string, data: Record<string, unknown> = OUT) =>
  Number(
    (
      await payload.create({
        collection: 'games',
        data: { name: `${RUN} ${name}`, ...data } as never,
        overrideAccess: true,
      })
    ).id,
  )
const reader = async (name: string, data: Record<string, unknown> = {}) => {
  const r = await ensureReader(payload, clerk(name))
  await payload.update({
    collection: 'readers',
    id: r.id,
    data: { username: `${RUN}${name}`, emailVerified: true, ...data } as never,
    overrideAccess: true,
  })
  return (await payload.findByID({
    collection: 'readers',
    id: r.id,
    depth: 0,
    overrideAccess: true,
  })) as never as {
    id: number
    role?: string
  } & Parameters<typeof listReviews>[3] &
    object
}
const run = (over: Record<string, unknown> = {}) => ({
  outcome: 'finished',
  kind: 'main',
  platform: 'pc',
  format: 'digital',
  year: 2025,
  hours: 20,
  rating: 8,
  // One date since 2026-12-16: the year's June 1st unless given.
  date: `${(over.year as number | undefined) ?? 2025}-06-01`,
  ...over,
})
const notes = async (readerId: number, kind: string) =>
  (
    await payload.find({
      collection: 'reader-notifications',
      where: { and: [{ reader: { equals: readerId } }, { kind: { equals: kind } }] },
      depth: 0,
      overrideAccess: true,
    })
  ).docs as unknown as Array<{ data: Record<string, unknown>; url: string }>

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.delete({
    collection: 'readers',
    where: { clerkId: { like: RUN } },
    overrideAccess: true,
  })
  await payload.delete({
    collection: 'games',
    where: { name: { like: RUN } },
    overrideAccess: true,
  })
})

describe("the players' stats and reviews", () => {
  it('average of each reader’s latest rating, hours of finished runs, reviews by visibility', async () => {
    const g = await game('Reviewed')
    const a = await reader('a')
    const b = await reader('b', { listVisibility: { reviews: 'private' } })
    const c = await reader('c')
    const banned = await reader('x', { banned: true })
    await addRun(payload, a.id, g, run({ rating: 6, year: 2023, review: 'Old take' }))
    await addRun(
      payload,
      a.id,
      g,
      run({ rating: 9, year: 2025, hours: 30, review: 'Better the second time', spoilers: true }),
    )
    await addRun(payload, b.id, g, run({ rating: 7, review: 'Private thoughts' }))
    await addRun(payload, c.id, g, run({ outcome: 'abandoned', kind: null, rating: 5.5, hours: 2 }))
    await addRun(payload, banned.id, g, run({ rating: 1, review: 'Spam spam' }))

    const stats = await gameStats(payload, g)
    expect(stats).toMatchObject({ ratingCount: 4, mainRuns: 4 })
    expect(stats?.ratingAvg).toBe(5.6) // (9 + 7 + 5.5 + 1) / 4 = 5.625
    expect(stats?.main).toBe(22.5) // 20, 30, 20, 20

    const asNobody = await listReviews(payload, g, 1, null)
    expect(asNobody.reviews.map((r) => r.review)).toEqual(['Better the second time', 'Old take'])
    expect(asNobody.reviews[0]).toMatchObject({
      rating: 9,
      spoilers: true,
      platform: 'pc',
      author: { name: `${RUN}a` },
    })
    // B sees their own private review, marked.
    const asB = await listReviews(payload, g, 1, b as never)
    expect(asB.reviews.find((r) => r.mine)).toMatchObject({
      review: 'Private thoughts',
      onlyMe: true,
    })

    // Deleting runs updates the stats; no run left, no stats.
    for (const who of [a, b, c, banned])
      await deleteReader(payload, clerk(who === a ? 'a' : who === b ? 'b' : who === c ? 'c' : 'x'))
    expect(await gameStats(payload, g)).toBeNull()
  })

  it('reports hide a review after the threshold, a moderator restores it; deleting it takes its reports', async () => {
    const g = await game('Reported')
    const author = await reader('w')
    const run1 = await addRun(payload, author.id, g, run({ review: 'Rude words' }))
    if (!run1.ok) throw new Error()
    const { autoHideReports } = (await payload.findGlobal({
      slug: 'community-settings' as never,
      overrideAccess: true,
    })) as {
      autoHideReports?: number
    }
    const threshold = autoHideReports ?? 3
    await expect(reportReview(payload, author as never, run1.id, 'spam', '')).rejects.toMatchObject(
      { code: 'own' },
    )
    for (let i = 0; i < threshold; i++) {
      const r = await reader(`r${i}`)
      await expect(reportReview(payload, r as never, run1.id, 'nope', '')).rejects.toMatchObject({
        code: 'bad-reason',
      })
      const res = await reportReview(payload, r as never, run1.id, 'harassment', 'mean')
      expect(res.hidden).toBe(i === threshold - 1)
      // Twice: still one report.
      await reportReview(payload, r as never, run1.id, 'harassment', 'mean')
    }
    expect((await listReviews(payload, g, 1, null)).reviews).toEqual([])
    const mod = await reader('m', { role: 'moderator' })
    expect((await listReviews(payload, g, 1, mod as never)).reviews[0]).toMatchObject({
      hidden: true,
    })
    const plain = await reader('p')
    await expect(moderateReview(payload, plain as never, run1.id, 'restore')).rejects.toMatchObject(
      { code: 'forbidden' },
    )
    await moderateReview(payload, mod as never, run1.id, 'restore')
    expect((await listReviews(payload, g, 1, null)).reviews).toHaveLength(1)

    expect(await deleteRun(payload, author.id, run1.id)).toBe(true)
    const { totalDocs } = await payload.count({
      collection: 'review-reports',
      where: { run: { equals: run1.id } },
      overrideAccess: true,
    })
    expect(totalDocs).toBe(0)
  })
})

describe('backlog alerts', () => {
  it('a date announced or moved tells the readers with it in Envies or À faire', async () => {
    const g = await game('Dated', { releases: [{ platforms: [], precision: 'tba' }] })
    const wish = await reader('d1')
    const todo = await reader('d2')
    const off = await reader('d3', { notify: { releaseDates: false } })
    const playing = await reader('d4')
    await setEntry(payload, wish.id, g, { status: 'wishlist' })
    await setEntry(payload, todo.id, g, { status: 'backlog' })
    await setEntry(payload, off.id, g, { status: 'wishlist' })
    await setEntry(payload, playing.id, g, { status: 'playing' })
    const year = new Date().getUTCFullYear() + 1
    await payload.update({
      collection: 'games',
      id: g,
      data: {
        releases: [{ platforms: [], precision: 'day', date: `${year}-03-12T00:00:00.000Z` }],
      } as never,
      overrideAccess: true,
    })
    // The hook doesn't wait: give it a moment, for both readers (it writes
    // them one after the other: waiting for one only failed the CI on 12-23).
    const both = async () =>
      (await notes(todo.id, 'game_date')).length && (await notes(wish.id, 'game_date')).length
    for (let i = 0; i < 40 && !(await both()); i++) await new Promise((r) => setTimeout(r, 100))
    const [n] = await notes(wish.id, 'game_date')
    expect(n.data).toMatchObject({
      gameId: g,
      precision: 'day',
      before: { precision: 'tba', date: null },
    })
    expect(n.url).toMatch(/^\/game\//)
    expect(await notes(todo.id, 'game_date')).toHaveLength(1)
    expect(await notes(off.id, 'game_date')).toHaveLength(0)
    expect(await notes(playing.id, 'game_date')).toHaveLength(0)
  })

  it('the morning of the release, the wishlists hear about it, once', async () => {
    const today = new Date()
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(today)
    const g = await game('Out today', {
      releases: [{ platforms: [], precision: 'day', date: `${day}T00:00:00.000Z` }],
    })
    const wish = await reader('o1')
    const todo = await reader('o2')
    await setEntry(payload, wish.id, g, { status: 'wishlist' })
    await setEntry(payload, todo.id, g, { status: 'backlog' })
    await runReleaseAlerts(payload, today)
    await runReleaseAlerts(payload, today)
    expect(await notes(wish.id, 'game_release')).toHaveLength(1)
    expect(await notes(todo.id, 'game_release')).toHaveLength(0)
  })
})

describe('DLC', () => {
  const fakeFetch = (hits: Record<number, unknown>) =>
    (async (url: string, init?: { body?: string }) => {
      if (url.startsWith('https://id.twitch.tv/'))
        return new Response(JSON.stringify({ access_token: 't', expires_in: 3600 }))
      if (url === 'https://api.igdb.com/v4/games') {
        const id = Number(/where id = (\d+)/.exec(String(init?.body ?? ''))?.[1])
        if (id) return new Response(JSON.stringify(hits[id] ? [hits[id]] : []))
        return new Response(JSON.stringify(Object.values(hits)))
      }
      return new Response('no', { status: 404 })
    }) as never

  beforeAll(() => {
    process.env.IGDB_CLIENT_ID = 'test-client'
    process.env.IGDB_CLIENT_SECRET = 'test-secret'
  })
  afterAll(() => {
    delete process.env.IGDB_CLIENT_ID
    delete process.env.IGDB_CLIENT_SECRET
  })

  it('adding a DLC makes its game’s page too, and links them', async () => {
    const r = await reader('dlc')
    const base = IGDB_BASE + 1
    const dlc = IGDB_BASE + 2
    const deps = {
      fetch: fakeFetch({
        [base]: { id: base, name: `${RUN} Base Game` },
        [dlc]: {
          id: dlc,
          name: `${RUN} Base Game: Expansion`,
          parent_game: { id: base, name: `${RUN} Base Game` },
        },
      }),
      background: false,
    }
    const found = await searchGames(payload, `${RUN} Base`, deps)
    expect(found.igdb.find((h) => h.igdbId === dlc)?.parentName).toBe(`${RUN} Base Game`)
    const made = await createFromIgdb(payload, r.id, dlc, deps)
    if (!made.ok) throw new Error(made.error)
    const doc = (await payload.findByID({
      collection: 'games',
      id: made.gameId,
      depth: 1,
      overrideAccess: true,
    })) as unknown as {
      parentGame?: { igdbId?: number; name?: string } | null
    }
    expect(doc.parentGame).toMatchObject({ igdbId: base, name: `${RUN} Base Game` })
  })
})
