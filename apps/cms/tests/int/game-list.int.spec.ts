/**
 * game lists (src/lib/game-list.ts, game-create.ts, game-list-http.ts): a
 * reader's lists, playthroughs, new game pages from IGDB, and what goes with
 * a deleted game or account. Runs against the local/CI Postgres; everything
 * is made under a unique prefix and deleted afterwards.
 */
import { getPayload, type Payload } from 'payload'
import config from '@/payload.config'
import { deleteReader, ensureReader } from '@/lib/readers'
import {
  addRun,
  deleteRun,
  gameInList,
  listGames,
  MAX_NEXT,
  orderNext,
  removeEntry,
  setEntry,
  updateRun,
} from '@/lib/game-list'
import { createFromIgdb, MAX_CREATED_PER_DAY, searchGames } from '@/lib/game-create'
import {
  readerGameCreateHandler,
  readerGameOneHandler,
  readerGameRunsHandler,
  readerGamesHandler,
  readerListVisibilityHandler,
} from '@/lib/game-list-http'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

let payload: Payload
const RUN = `gl${Date.now().toString(36)}`
const clerk = (name: string) => `user_${RUN}${name}0000`.replace(/[^A-Za-z0-9_]/g, '')
const IGDB_BASE = 900_000_000 + (Date.now() % 1_000_000) * 10

let games: number[] = []
// Out since 2020 unless said otherwise (a playthrough needs a released game).
const OUT = { releases: [{ platforms: [], precision: 'day', date: '2020-01-01T00:00:00.000Z' }] }
const game = async (name: string, data: Record<string, unknown> = OUT) => {
  const doc = await payload.create({
    collection: 'games',
    data: { name: `${RUN} ${name}`, ...data } as never,
    overrideAccess: true,
  })
  games.push(Number(doc.id))
  return Number(doc.id)
}

const run = (over: Record<string, unknown> = {}) => ({
  outcome: 'finished',
  kind: 'main',
  platform: 'ps5',
  format: 'digital',
  year: 2025,
  hours: 30,
  rating: 8,
  // One date since 2026-12-16: the year's June 1st unless given.
  date: `${(over.year as number | undefined) ?? 2025}-06-01`,
  ...over,
})

const count = async (collection: 'game-entries' | 'game-runs', readerId: number | string) =>
  (
    await payload.count({
      collection,
      where: { reader: { equals: readerId } },
      overrideAccess: true,
    })
  ).totalDocs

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

describe('lists', () => {
  it('adds, moves, keeps Prochains in order and short, and removes', async () => {
    const reader = await ensureReader(payload, clerk('a'))
    const a = await game('A')
    const b = await game('B')
    expect(await setEntry(payload, reader.id, 99_999_999, { status: 'backlog' })).toEqual({
      ok: false,
      error: 'not-found',
    })
    expect(await setEntry(payload, reader.id, a, { status: 'finished' })).toEqual({
      ok: false,
      error: 'bad-status',
    })
    expect(
      await setEntry(payload, reader.id, a, { status: 'backlog', platform: 'gameboy' }),
    ).toEqual({
      ok: false,
      error: 'bad-platform',
    })
    expect(
      await setEntry(payload, reader.id, a, {
        status: 'wishlist',
        platform: 'switch-2',
        format: 'physical',
      }),
    ).toEqual({ ok: true })
    // Twice (double click): still one entry.
    expect(await setEntry(payload, reader.id, a, { status: 'wishlist' })).toEqual({ ok: true })
    expect(await count('game-entries', reader.id)).toBe(1)
    expect((await gameInList(payload, reader.id, a)).entry).toMatchObject({
      status: 'wishlist',
      platform: 'switch-2',
      format: 'physical',
    })

    await setEntry(payload, reader.id, a, { status: 'next' })
    await setEntry(payload, reader.id, b, { status: 'next' })
    const order = async () =>
      (await listGames(payload, reader.id)).entries
        .filter((e) => e.status === 'next')
        .sort((x, y) => (x.position ?? 0) - (y.position ?? 0))
        .map((e) => e.game)
    expect(await order()).toEqual([a, b])
    await orderNext(payload, reader.id, [b, a])
    expect(await order()).toEqual([b, a])

    // Prochains is a short list.
    const more: number[] = []
    for (let i = 0; i < MAX_NEXT - 2; i++) more.push(await game(`N${i}`))
    for (const g of more)
      expect(await setEntry(payload, reader.id, g, { status: 'next' })).toEqual({ ok: true })
    const extra = await game('Extra')
    expect(await setEntry(payload, reader.id, extra, { status: 'next' })).toEqual({
      ok: false,
      error: 'too-many-next',
    })

    await removeEntry(payload, reader.id, a)
    expect((await gameInList(payload, reader.id, a)).entry).toBeNull()
  })
})

describe('playthroughs', () => {
  it('a run moves the game to the history, the latest one decides, none left sends it back', async () => {
    const reader = await ensureReader(payload, clerk('r'))
    const g = await game('Runs')
    await setEntry(payload, reader.id, g, { status: 'playing' })
    expect(await addRun(payload, reader.id, g, run({ rating: 11 }))).toEqual({
      ok: false,
      error: 'bad-rating',
    })
    expect(await addRun(payload, reader.id, g, run({ platform: 'gameboy' }))).toEqual({
      ok: false,
      error: 'bad-platform',
    })
    const first = await addRun(payload, reader.id, g, run({ year: 2024 }))
    expect(first.ok).toBe(true)
    expect((await gameInList(payload, reader.id, g)).entry?.status).toBe('finished')

    const second = await addRun(
      payload,
      reader.id,
      g,
      run({ outcome: 'abandoned', year: 2026, hours: 4, review: 'Not for me', spoilers: true }),
    )
    expect(second.ok).toBe(true)
    const mine = await gameInList(payload, reader.id, g)
    expect(mine.entry?.status).toBe('abandoned')
    expect(mine.runs.map((r) => [r.year, r.outcome, r.kind])).toEqual([
      [2026, 'abandoned', null],
      [2024, 'finished', 'main'],
    ])
    expect(mine.runs[0]).toMatchObject({ platform: 'ps5', review: 'Not for me', spoilers: true })

    // Edited: now the latest is finished again.
    if (!second.ok) throw new Error()
    expect(
      await updateRun(payload, reader.id, second.id, run({ year: 2026, kind: 'complete' })),
    ).toEqual({
      ok: true,
      id: second.id,
    })
    expect((await gameInList(payload, reader.id, g)).entry?.status).toBe('finished')

    // Someone else's run: untouched.
    const other = await ensureReader(payload, clerk('o'))
    expect(await deleteRun(payload, other.id, second.id)).toBe(false)
    expect(await updateRun(payload, other.id, second.id, run())).toEqual({
      ok: false,
      error: 'not-found',
    })

    if (!first.ok) throw new Error()
    expect(await deleteRun(payload, reader.id, second.id)).toBe(true)
    expect(await deleteRun(payload, reader.id, first.id)).toBe(true)
    // Its last playthrough deleted: the game leaves the backlog (2026-12-16, Alex).
    expect((await gameInList(payload, reader.id, g)).entry).toBeNull()
  })

  it('a list and the playthroughs are independent: a game can be in Playing with a finished run', async () => {
    const reader = await ensureReader(payload, clerk('b'))
    const g = await game('Came with its run')
    const made = await addRun(payload, reader.id, g, run())
    if (!made.ok) throw new Error()
    expect(await deleteRun(payload, reader.id, made.id)).toBe(true)
    expect((await gameInList(payload, reader.id, g)).entry).toBeNull()

    const h = await game('Moved by hand')
    await setEntry(payload, reader.id, h, { status: 'wishlist' })
    const second = await addRun(payload, reader.id, h, run())
    if (!second.ok) throw new Error()
    await setEntry(payload, reader.id, h, { status: 'playing' }) // played again: back in Playing by hand
    await updateRun(payload, reader.id, second.id, run({ year: 2026, rating: 9 })) // editing the run: it stays in Playing
    expect((await gameInList(payload, reader.id, h)).entry?.status).toBe('playing')
    // The × on its row: out of Playing, back to the history with its run.
    await removeEntry(payload, reader.id, h, true)
    expect((await gameInList(payload, reader.id, h)).entry?.status).toBe('finished')
    await setEntry(payload, reader.id, h, { status: 'playing' })
    await deleteRun(payload, reader.id, second.id) // its review deleted: still in Playing
    expect((await gameInList(payload, reader.id, h)).entry?.status).toBe('playing')
    // The × with no playthrough left: out of the backlog.
    await removeEntry(payload, reader.id, h, true)
    expect((await gameInList(payload, reader.id, h)).entry).toBeNull()
  })

  it('no playthrough of a game not out yet (a date ahead, or TBA)', async () => {
    const reader = await ensureReader(payload, clerk('u'))
    const next = new Date().getUTCFullYear() + 1
    const ahead = await game('Ahead', {
      releases: [{ platforms: [], precision: 'year', date: `${next}-01-01T00:00:00.000Z` }],
    })
    const tba = await game('Tba', { releases: [{ platforms: [], precision: 'tba' }] })
    expect(await addRun(payload, reader.id, ahead, run())).toEqual({
      ok: false,
      error: 'not-released',
    })
    expect(await addRun(payload, reader.id, tba, run())).toEqual({
      ok: false,
      error: 'not-released',
    })
    // Still fine in a list.
    expect(await setEntry(payload, reader.id, tba, { status: 'wishlist' })).toEqual({ ok: true })
  })

  it('a run on a game not in a list puts it in the history, with its platform', async () => {
    const reader = await ensureReader(payload, clerk('h'))
    const g = await game('Straight')
    await addRun(payload, reader.id, g, run({ platform: 'pc', format: 'subscription' }))
    expect((await gameInList(payload, reader.id, g)).entry).toMatchObject({
      status: 'finished',
      platform: 'pc',
      format: 'subscription',
    })
    const page = await listGames(payload, reader.id)
    expect(page.games[g]).toMatchObject({ id: g, name: `${RUN} Straight` })
  })
})

describe('what goes with a game or an account', () => {
  it('a deleted game takes its entries and runs; a deleted account takes all of them', async () => {
    const reader = await ensureReader(payload, clerk('d'))
    const keep = await game('Keep')
    const temp = await game('Temp')
    for (const g of [keep, temp]) {
      await setEntry(payload, reader.id, g, { status: 'backlog' })
      await addRun(payload, reader.id, g, run())
    }
    await payload.delete({ collection: 'games', id: temp, overrideAccess: true })
    games = games.filter((g) => g !== temp)
    expect(await count('game-entries', reader.id)).toBe(1)
    expect(await count('game-runs', reader.id)).toBe(1)
    await deleteReader(payload, clerk('d'))
    expect(await count('game-entries', reader.id)).toBe(0)
    expect(await count('game-runs', reader.id)).toBe(0)
  })
})

describe('new game pages from IGDB', () => {
  const fakeFetch = (hits: Record<number, unknown>) =>
    (async (url: string, init?: { body?: string }) => {
      if (url.startsWith('https://id.twitch.tv/'))
        return new Response(JSON.stringify({ access_token: 't', expires_in: 3600 }))
      if (url === 'https://api.igdb.com/v4/games') {
        const body = String(init?.body ?? '')
        const id = Number(/where id = (\d+)/.exec(body)?.[1])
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

  it('makes the page once per IGDB game, with its consoles and date', async () => {
    const reader = await ensureReader(payload, clerk('c'))
    const id = IGDB_BASE + 1
    const hits = {
      [id]: {
        id,
        name: `${RUN} Gone Days`,
        first_release_date: Date.UTC(2019, 3, 26) / 1000,
        platforms: [
          { name: 'PlayStation 4', abbreviation: 'PS4' },
          { name: 'PC (Microsoft Windows)', abbreviation: 'PC' },
        ],
      },
    }
    const deps = { fetch: fakeFetch(hits), background: false }
    expect(await createFromIgdb(payload, reader.id, IGDB_BASE + 2, deps)).toEqual({
      ok: false,
      error: 'not-found',
    })
    const made = await createFromIgdb(payload, reader.id, id, deps)
    expect(made).toMatchObject({ ok: true, created: true })
    if (!made.ok) throw new Error()
    games.push(made.gameId)
    const doc = (await payload.findByID({
      collection: 'games',
      id: made.gameId,
      depth: 0,
      overrideAccess: true,
    })) as unknown as {
      igdbId: number
      addedBy: number
      releases: Array<{ platforms: number[]; date: string }>
    }
    expect(doc.igdbId).toBe(id)
    expect(Number(doc.addedBy)).toBe(Number(reader.id))
    expect(doc.releases[0].date.slice(0, 10)).toBe('2019-04-26')
    expect([...doc.releases[0].platforms].map(Number).sort((a, b) => a - b)).toEqual([1, 4])

    // The same game again: the same page.
    expect(await createFromIgdb(payload, reader.id, id, deps)).toEqual({
      ok: true,
      gameId: made.gameId,
      slug: made.slug,
      created: false,
    })
    // And search shows it as ours, not as IGDB's.
    const found = await searchGames(payload, `${RUN} Gone`, deps)
    expect(found.ours.map((h) => h.gameId)).toContain(made.gameId)
    expect(found.igdb).toEqual([])
  })

  it('never offers nor makes an erotic game', async () => {
    const reader = await ensureReader(payload, clerk('x'))
    const id = IGDB_BASE + 5
    const clean = IGDB_BASE + 6
    const deps = {
      fetch: fakeFetch({
        [id]: { id, name: `${RUN} Adult Thing`, themes: [42] },
        [clean]: { id: clean, name: `${RUN} Adult Free`, themes: [1] },
      }),
      background: false,
    }
    const found = await searchGames(payload, `${RUN} Adult`, deps)
    expect(found.igdb.map((h) => h.igdbId)).toEqual([clean])
    expect(await createFromIgdb(payload, reader.id, id, deps)).toEqual({
      ok: false,
      error: 'not-found',
    })
  })

  it(`at most ${MAX_CREATED_PER_DAY} new pages a day per reader`, async () => {
    const reader = await ensureReader(payload, clerk('l'))
    for (let i = 0; i < MAX_CREATED_PER_DAY; i++)
      await game(`Made ${i}`).then((g) =>
        payload.update({
          collection: 'games',
          id: g,
          data: { addedBy: reader.id } as never,
          overrideAccess: true,
        }),
      )
    const id = IGDB_BASE + 3
    const deps = {
      fetch: fakeFetch({ [id]: { id, name: `${RUN} One Too Many` } }),
      background: false,
    }
    expect(await createFromIgdb(payload, reader.id, id, deps)).toEqual({
      ok: false,
      error: 'too-many-created',
    })
  })

  it('IGDB down: the search still gives ours, creating says unavailable', async () => {
    const reader = await ensureReader(payload, clerk('u'))
    const down = (async () => new Response('down', { status: 500 })) as never
    const g = await game('Searchable')
    const found = await searchGames(payload, `${RUN} Searchable`, { fetch: down })
    expect(found.ours.map((h) => h.gameId)).toEqual([g])
    expect(found.igdb).toEqual([])
    expect(
      await createFromIgdb(payload, reader.id, IGDB_BASE + 4, { fetch: down, background: false }),
    ).toEqual({
      ok: false,
      error: 'unavailable',
    })
  })
})

describe('the website endpoints', () => {
  const SECRET = 'test-reader-secret'
  const req = (init: { method?: string; body?: unknown; query?: string }) =>
    ({
      payload,
      method: init.method ?? 'POST',
      headers: new Headers({ authorization: `Bearer ${SECRET}` }),
      searchParams: new URLSearchParams(init.query ?? ''),
      json: async () => init.body ?? {},
    }) as never

  beforeAll(() => {
    process.env.READER_API_SECRET = SECRET
  })
  afterAll(() => {
    delete process.env.READER_API_SECRET
  })

  it('lists, adds a run, sets visibility, removes; writes need a verified email', async () => {
    const id = clerk('w')
    const profile = { clerkId: id, emailVerified: true }
    const g = await game('Web')
    const empty = await (
      await readerGamesHandler(req({ method: 'GET', query: `clerkId=${id}` }))
    ).json()
    expect(empty).toMatchObject({ entries: [], runs: [], visibility: { history: 'public' } })

    expect(
      (
        await readerGamesHandler(
          req({
            body: { profile: { clerkId: id, emailVerified: false }, gameId: g, status: 'backlog' },
          }),
        )
      ).status,
    ).toBe(403)
    expect(
      (await readerGamesHandler(req({ body: { profile, gameId: 99_999_999, status: 'backlog' } })))
        .status,
    ).toBe(404)
    const added = await readerGamesHandler(
      req({ body: { profile, gameId: g, status: 'backlog', platform: 'switch' } }),
    )
    expect((await added.json()).entry).toMatchObject({ status: 'backlog', platform: 'switch' })

    expect(
      (await readerGameRunsHandler(req({ body: { profile, gameId: g, run: run({ hours: 0 }) } })))
        .status,
    ).toBe(400)
    const r = await readerGameRunsHandler(req({ body: { profile, gameId: g, run: run() } }))
    expect(r.status).toBe(200)
    const one = await (
      await readerGameOneHandler(req({ method: 'GET', query: `clerkId=${id}&game=${g}` }))
    ).json()
    expect(one.entry.status).toBe('finished')
    expect(one.runs).toHaveLength(1)

    const vis = await readerListVisibilityHandler(
      req({ body: { clerkId: id, visibility: { reviews: 'private' } } }),
    )
    expect((await vis.json()).visibility).toEqual({
      current: 'public',
      upcoming: 'public',
      history: 'public',
      reviews: 'private',
    })
    const page = await (
      await readerGamesHandler(req({ method: 'GET', query: `clerkId=${id}` }))
    ).json()
    expect(page.visibility.reviews).toBe('private')
    expect(page.games[g].name).toBe(`${RUN} Web`)

    expect(
      await (
        await readerGamesHandler(req({ method: 'DELETE', body: { clerkId: id, gameId: g } }))
      ).json(),
    ).toEqual({
      removed: true,
    })
    const after = await (
      await readerGameOneHandler(req({ method: 'GET', query: `clerkId=${id}&game=${g}` }))
    ).json()
    expect(after).toEqual({ entry: null, runs: [] })

    // Creating a page needs a verified email too.
    expect(
      (
        await readerGameCreateHandler(
          req({ body: { profile: { clerkId: id, emailVerified: false }, igdbId: 1 } }),
        )
      ).status,
    ).toBe(403)
  })
})
