import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

// Who Clerk says is signed in, and what the CMS was asked.
const state = vi.hoisted(() => ({ userId: null as string | null, calls: [] as unknown[], fail: '' }))

vi.mock('@clerk/nextjs/server', () => ({
  auth: async () => ({ userId: state.userId }),
  currentUser: async () => (state.userId ? { id: state.userId } : null),
}))
vi.mock('@/lib/readers', async () => {
  class ReadersUnavailable extends Error {}
  class ReaderApiError extends Error {
    constructor(
      public code: string,
      public status: number
    ) {
      super(code)
    }
  }
  const guard = () => {
    if (state.fail === 'down') throw new ReadersUnavailable()
    if (state.fail) throw new ReaderApiError(state.fail, 409)
  }
  return {
    ReadersUnavailable,
    ReaderApiError,
    profileFromUser: (u: { id: string }) => ({ clerkId: u.id }),
    fetchMyGames: async () => (guard(), { entries: [], runs: [], games: {}, visibility: {} }),
    fetchMyGame: async (_c: string, id: string) => (guard(), { entry: { game: id, status: 'backlog' }, runs: [] }),
    setMyGame: async (_p: unknown, id: string, input: unknown) => (guard(), void state.calls.push([id, input])),
    removeMyGame: async (_c: string, id: string) => (guard(), void state.calls.push(['remove', id])),
  }
})

const { GET, POST, DELETE } = await import('./route')
const { resetRateLimits } = await import('@/lib/rate-limit')

const url = (q = '') => `https://akavish.gg/api/my-games${q}`
const post = (body: unknown, origin = 'https://akavish.gg') =>
  new NextRequest(url(), { method: 'POST', body: JSON.stringify(body), headers: { origin } })

beforeEach(() => {
  state.userId = 'user_abc'
  state.calls = []
  state.fail = ''
  resetRateLimits()
})

describe('/api/my-games', () => {
  it('needs a signed-in reader, from our own pages', async () => {
    state.userId = null
    expect((await GET(new NextRequest(url()))).status).toBe(401)
    state.userId = 'user_abc'
    expect((await POST(post({ gameId: '1', status: 'backlog' }, 'https://evil.example'))).status).toBe(403)
  })

  it('checks the game and the list, keeps only a real platform and format', async () => {
    expect((await POST(post({ gameId: 'x', status: 'backlog' }))).status).toBe(400)
    expect((await (await POST(post({ gameId: '1', status: 'finished' }))).json()).code).toBe('bad-status')
    const res = await POST(post({ gameId: '12', status: 'next', platform: 'PS 5!', format: 'digital' }))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ entry: { game: '12', status: 'backlog' }, runs: [] })
    expect(state.calls).toEqual([['12', { status: 'next', platform: null, format: 'digital' }]])
  })

  it('passes the CMS refusals on, and removes', async () => {
    state.fail = 'too-many-next'
    const res = await POST(post({ gameId: '1', status: 'next' }))
    expect(res.status).toBe(409)
    expect((await res.json()).code).toBe('too-many-next')
    state.fail = ''
    expect(await (await DELETE(new NextRequest(url('?game=5'), { method: 'DELETE' }))).json()).toEqual({ removed: true })
    expect(state.calls).toEqual([['remove', '5']])
  })
})
