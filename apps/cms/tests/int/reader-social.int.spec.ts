/**
 * Game lists V3 (src/lib/reader-social.ts): handles, follows and friends,
 * profiles by visibility, "Mon année", search, readers with the same games,
 * and what goes with an account. Local/CI Postgres, unique prefix, cleaned.
 */
import { getPayload, type Payload } from 'payload'
import config from '@/payload.config'
import { deleteReader, ensureReader, type ReaderDoc } from '@/lib/readers'
import { addRun, setEntry } from '@/lib/game-list'
import { listReviews } from '@/lib/game-reviews'
import {
  followLists,
  followReader,
  profileView,
  searchReaders,
  similarReaders,
  unfollowReader,
  yearView,
} from '@/lib/reader-social'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

let payload: Payload
const RUN = `rs${Date.now().toString(36)}`
const clerk = (name: string) => `user_${RUN}${name}0000`.replace(/[^A-Za-z0-9_]/g, '')
const OUT = { releases: [{ platforms: [], precision: 'day', date: '2020-01-01T00:00:00.000Z' }] }

type R = ReaderDoc & { id: number; handle: string }
const reader = async (name: string, data: Record<string, unknown> = {}): Promise<R> => {
  const r = await ensureReader(payload, clerk(name))
  return (await payload.update({
    collection: 'readers',
    id: r.id,
    data: { username: `${RUN}${name}`, emailVerified: true, ...data } as never,
    overrideAccess: true,
  })) as never as R
}
const game = async (name: string) =>
  Number(
    (
      await payload.create({
        collection: 'games',
        data: { name: `${RUN} ${name}`, ...OUT } as never,
        overrideAccess: true,
      })
    ).id,
  )
const notes = async (readerId: number) =>
  (
    await payload.find({
      collection: 'reader-notifications',
      where: { reader: { equals: readerId } },
      depth: 0,
      overrideAccess: true,
      sort: 'createdAt',
    })
  ).docs as unknown as Array<{ kind: string; url: string; data: Record<string, unknown> }>

let alice: R, bob: R, carol: R, g1: number, g2: number

beforeAll(async () => {
  payload = await getPayload({ config })
  alice = await reader('alice')
  bob = await reader('bob')
  carol = await reader('carol')
  g1 = await game('one')
  g2 = await game('two')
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

describe('handles', () => {
  it('come from the public name, unique, and follow a new name', async () => {
    expect(alice.handle).toBe(`${RUN}alice`)
    const twin = await reader('twin', { username: `${RUN}alice` })
    expect(twin.handle).toBe(`${RUN}alice-2`)
    const renamed = await reader('twin', { username: `${RUN}Twin Peaks` })
    expect(renamed.handle).toBe(`${RUN}twin-peaks`)
  })
})

describe('follows and friends', () => {
  it('a follow tells them, a follow back makes friends', async () => {
    expect(await followReader(payload, alice, bob.handle)).toEqual({
      ok: true,
      following: true,
      friends: false,
    })
    // Twice: nothing more.
    expect(await followReader(payload, alice, bob.handle)).toMatchObject({
      ok: true,
      friends: false,
    })
    expect(await followReader(payload, alice, alice.handle)).toEqual({ ok: false, error: 'own' })
    expect(await followReader(payload, alice, 'nobody-here')).toEqual({
      ok: false,
      error: 'not-found',
    })
    const b = await notes(bob.id)
    expect(b.map((n) => n.kind)).toEqual(['reader_follow'])
    expect(b[0].url).toBe(`/u/${alice.handle}`)

    expect(await followReader(payload, bob, alice.handle)).toMatchObject({
      ok: true,
      friends: true,
    })
    expect((await notes(alice.id)).map((n) => n.kind)).toEqual(['reader_friend'])

    const lists = await followLists(payload, alice.id)
    expect(lists.followers).toEqual([expect.objectContaining({ handle: bob.handle, friend: true })])
    expect(lists.following).toEqual([expect.objectContaining({ handle: bob.handle, friend: true })])
  })

  it('no bell with the switch off', async () => {
    await payload.update({
      collection: 'readers',
      id: carol.id,
      data: { notify: { followers: false } } as never,
      overrideAccess: true,
    })
    await followReader(payload, alice, carol.handle)
    expect(await notes(carol.id)).toEqual([])
    expect(await unfollowReader(payload, alice.id, carol.handle)).toBe(true)
    expect((await followLists(payload, carol.id)).followers).toEqual([])
  })
})

describe('profiles', () => {
  beforeAll(async () => {
    const r = await addRun(
      payload,
      alice.id,
      g1,
      {
        outcome: 'finished',
        kind: 'main',
        platform: 'pc',
        format: 'digital',
        hours: 30,
        rating: 9,
        review: 'Great',
        date: '2025-04-02',
      },
      new Date(),
    )
    expect(r.ok).toBe(true)
    // Played again now (a run puts the game in the history: back in the list after).
    await setEntry(payload, alice.id, g1, { status: 'playing' } as never)
    await setEntry(payload, alice.id, g2, { status: 'wishlist' } as never)
    await payload.update({
      collection: 'readers',
      id: alice.id,
      data: { listVisibility: { upcoming: 'friends', reviews: 'private' } } as never,
      overrideAccess: true,
    })
  })

  it('shows each block to whom the reader chose', async () => {
    const anyone = await profileView(payload, alice.handle, null)
    expect(anyone).toMatchObject({
      me: false,
      friends: false,
      visibility: null,
      upcoming: null,
      reviews: false,
    })
    expect(anyone!.current!.map((e) => e.game)).toEqual([g1])
    expect(anyone!.history![0]).toMatchObject({ game: g1, rating: null, review: null })

    const friend = await profileView(payload, alice.handle, bob)
    expect(friend).toMatchObject({ friends: true, following: true, followedBy: true })
    expect(friend!.upcoming!.map((e) => e.game)).toEqual([g2])
    expect(friend!.history![0].rating).toBeNull()

    const owner = await profileView(payload, alice.handle, alice)
    expect(owner).toMatchObject({ me: true, reviews: true, counts: { followers: 1, following: 1 } })
    expect(owner!.visibility).toMatchObject({ upcoming: 'friends', reviews: 'private' })
    expect(owner!.history![0].rating).toBe(9)

    expect(await profileView(payload, 'nobody-here', null)).toBeNull()
  })

  it('Mon année', async () => {
    const y = await yearView(payload, alice.handle, 2025, null)
    expect(y!.stats).toMatchObject({ finished: 1, hours: 30, avgRating: null })
    expect(Object.keys(y!.games)).toEqual([String(g1)])
    expect((await yearView(payload, alice.handle, 2025, alice))!.stats.avgRating).toBe(9)
    expect(await yearView(payload, alice.handle, 2024, null)).toBeNull()
  })

  it('a review for Friends shows on the game page to friends only', async () => {
    await payload.update({
      collection: 'readers',
      id: alice.id,
      data: { listVisibility: { reviews: 'friends' } } as never,
      overrideAccess: true,
    })
    const seen = async (viewer: R | null) =>
      (await listReviews(payload, g1, 1, viewer as never)).reviews
    expect(await seen(null)).toEqual([])
    expect(await seen(carol)).toEqual([])
    const forBob = await seen(bob)
    expect(forBob.map((r) => r.author)).toEqual([expect.objectContaining({ handle: alice.handle })])
    await payload.update({
      collection: 'readers',
      id: alice.id,
      data: { listVisibility: { reviews: 'private' } } as never,
      overrideAccess: true,
    })
  })

  it('a banned reader has no profile', async () => {
    const eve = await reader('eve', { banned: true })
    expect(await profileView(payload, eve.handle, null)).toBeNull()
  })
})

describe('finding readers', () => {
  it('by public name', async () => {
    const found = await searchReaders(payload, `${RUN}bo`)
    expect(found.map((r) => r.handle)).toEqual([bob.handle])
    expect(await searchReaders(payload, 'b')).toEqual([])
  })

  it('with the same games, through what they show to everyone', async () => {
    await setEntry(payload, carol.id, g1, { status: 'playing' } as never)
    await setEntry(payload, bob.id, g2, { status: 'wishlist' } as never)
    await payload.update({
      collection: 'readers',
      id: bob.id,
      data: { listVisibility: { upcoming: 'private' } } as never,
      overrideAccess: true,
    })
    const similar = await similarReaders(payload, alice.id)
    expect(similar.map((r) => r.handle)).toEqual([carol.handle])
    expect(similar[0]).toMatchObject({ shared: 1, sample: [`${RUN} one`], following: false })
  })
})

describe('an account deleted', () => {
  it('takes its follows and the bells naming it', async () => {
    expect(await deleteReader(payload, clerk('bob'))).toBe(true)
    expect((await followLists(payload, alice.id)).followers).toEqual([])
    expect(await notes(alice.id)).toEqual([])
  })
})
