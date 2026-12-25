import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// A browser, enough of it: storage, navigator, fetch.
function fakeStorage() {
  const m = new Map<string, string>()
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  }
}

let fetchCalls: Array<{ url: string; body: string }> = []

beforeEach(() => {
  vi.resetModules()
  fetchCalls = []
  vi.stubGlobal('window', { localStorage: fakeStorage(), sessionStorage: fakeStorage() })
  vi.stubGlobal('navigator', { webdriver: false })
  vi.stubGlobal('fetch', async (url: string, init: { body: string }) => {
    fetchCalls.push({ url, body: init.body })
    return Response.json({ staff: false })
  })
})
afterEach(() => vi.unstubAllGlobals())

describe('analytics client', () => {
  it('queues events with the visitor and session, and sends them in one request', async () => {
    const a = await import('./analytics-client')
    a.track({ t: 'view', path: '/' })
    a.track({ t: 'view', path: '/leaks' })
    expect(fetchCalls).toHaveLength(0)
    a.flush()
    expect(fetchCalls).toHaveLength(1)
    expect(fetchCalls[0].url).toBe('/api/e')
    const { events } = JSON.parse(fetchCalls[0].body)
    expect(events).toHaveLength(2)
    expect(events[0].vid).toMatch(/^[0-9a-f-]{36}$/)
    expect(events[0].vid).toBe(events[1].vid)
    expect(events[0].sid).toMatch(/^[0-9a-f]{16}$/)
  })

  it('a new visitor id after 13 months', async () => {
    const a = await import('./analytics-client')
    const first = a.visitor(new Date('2026-01-01T10:00:00Z'))!
    expect(first.isNew).toBe(true)
    expect(a.visitor(new Date('2026-06-01T10:00:00Z'))!.id).toBe(first.id)
    expect(a.visitor(new Date('2027-02-01T10:00:00Z'))!.id).not.toBe(first.id)
  })

  it('nothing when opted out (which forgets the id), with GPC or DNT, or for a robot', async () => {
    const a = await import('./analytics-client')
    a.visitor()
    a.setOptOut(true)
    expect(a.isOptedOut()).toBe(true)
    expect(window.localStorage.getItem('akv-vid')).toBeNull()
    a.track({ t: 'view', path: '/' })
    a.flush()
    expect(fetchCalls).toHaveLength(0)
    a.setOptOut(false)
    expect(a.trackingOff()).toBe(false)
    vi.stubGlobal('navigator', { globalPrivacyControl: true })
    expect(a.trackingOff()).toBe(true)
    vi.stubGlobal('navigator', { doNotTrack: '1' })
    expect(a.trackingOff()).toBe(true)
    vi.stubGlobal('navigator', { webdriver: true })
    expect(a.trackingOff()).toBe(true)
  })

  it('staff, once told by the server: never counted again', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ staff: true }))
    const a = await import('./analytics-client')
    a.track({ t: 'view', path: '/' })
    a.flush()
    await new Promise((r) => setTimeout(r, 0))
    await new Promise((r) => setTimeout(r, 0))
    expect(a.trackingOff()).toBe(true)
  })
})
