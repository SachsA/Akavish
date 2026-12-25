import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const state = vi.hoisted(() => ({
  userId: null as string | null,
  sent: [] as Array<{ events: unknown[]; clerkId: string | null }>,
  staff: false,
  down: false,
}))

vi.mock('@clerk/nextjs/server', () => ({ auth: async () => ({ userId: state.userId }) }))
vi.mock('@/lib/readers', () => ({
  readersConfigured: () => true,
  sendAnalytics: async (events: unknown[], clerkId: string | null) => {
    if (state.down) throw new Error('CMS unreachable')
    state.sent.push({ events, clerkId })
    return { staff: state.staff }
  },
}))

const { POST } = await import('./route')
const { resetRateLimits } = await import('@/lib/rate-limit')

const BROWSER = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 Safari/605.1.15'
const post = (body: unknown, ua: string | null = BROWSER) =>
  new NextRequest('https://akavish.gg/api/e', {
    method: 'POST',
    body: typeof body === 'string' ? body : JSON.stringify(body),
    headers: ua ? { 'user-agent': ua } : {},
  })
const events = [{ t: 'view', path: '/', vid: '00000000-0000-4000-8000-000000000000', sid: 'abcdef0123456789' }]

beforeEach(() => {
  state.userId = null
  state.sent = []
  state.staff = false
  state.down = false
  resetRateLimits()
})

describe('/api/e', () => {
  it('forwards a page’s events to the CMS, with the Clerk id only to leave staff out', async () => {
    const res = await POST(post({ events }))
    expect(await res.json()).toEqual({ staff: false })
    expect(state.sent).toEqual([{ events, clerkId: null }])
    state.userId = 'user_1'
    await POST(post({ events }))
    expect(state.sent[1].clerkId).toBe('user_1')
  })

  it('says so when the account is staff', async () => {
    state.userId = 'user_owner'
    state.staff = true
    expect(await (await POST(post({ events }))).json()).toEqual({ staff: true })
  })

  it('drops robots, junk and empty batches; a CMS down is not the page’s problem', async () => {
    expect((await POST(post({ events }, 'Googlebot/2.1'))).status).toBe(204)
    expect((await POST(post({ events }, null))).status).toBe(204)
    expect((await POST(post('not json'))).status).toBe(204)
    expect((await POST(post({ events: [] }))).status).toBe(204)
    expect(state.sent).toEqual([])
    state.down = true
    expect((await POST(post({ events }))).status).toBe(204)
  })
})
