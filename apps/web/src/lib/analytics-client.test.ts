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
let listeners = new Map<string, Set<(e: { isTrusted: boolean }) => void>>()

/** An input event on the page: a reader's, or a script's (`isTrusted: false`). */
const gesture = (type = 'pointermove', isTrusted = true) => {
  for (const fn of [...(listeners.get(type) ?? [])]) fn({ isTrusted })
}

beforeEach(() => {
  vi.resetModules()
  fetchCalls = []
  listeners = new Map()
  vi.stubGlobal('window', {
    localStorage: fakeStorage(),
    sessionStorage: fakeStorage(),
    addEventListener: (t: string, fn: () => void) => {
      listeners.set(t, (listeners.get(t) ?? new Set()).add(fn))
    },
    removeEventListener: (t: string, fn: () => void) => void listeners.get(t)?.delete(fn),
  })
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
    gesture()
    expect(fetchCalls).toHaveLength(1)
    expect(fetchCalls[0].url).toBe('/api/e')
    const { events } = JSON.parse(fetchCalls[0].body)
    expect(events).toHaveLength(2)
    expect(events[0].vid).toMatch(/^[0-9a-f-]{36}$/)
    expect(events[0].vid).toBe(events[1].vid)
    expect(events[0].sid).toMatch(/^[0-9a-f]{16}$/)
  })

  it('nothing leaves before a real gesture: a robot sends nothing, a reader loses nothing', async () => {
    const a = await import('./analytics-client')
    a.track({ t: 'view', path: '/esport/cs2' })
    a.flush()
    a.flush()
    gesture('scroll')
    gesture('pointermove', false)
    expect(fetchCalls).toHaveLength(0)
    gesture('wheel')
    expect(fetchCalls).toHaveLength(1)
    // Once known, pages are sent as before.
    a.track({ t: 'view', path: '/leaks' })
    expect(fetchCalls).toHaveLength(1)
    a.flush()
    expect(fetchCalls).toHaveLength(2)
    expect([...listeners.values()].every((s) => s.size === 0)).toBe(true)
  })

  it('a gesture alone sends nothing until the page is left', async () => {
    const a = await import('./analytics-client')
    a.onHuman(() => {})
    a.track({ t: 'view', path: '/article/x' })
    gesture('touchstart')
    expect(fetchCalls).toHaveLength(0)
    a.flush()
    expect(fetchCalls).toHaveLength(1)
  })

  it('what waits for a gesture is bounded to one batch', async () => {
    const a = await import('./analytics-client')
    for (let i = 0; i < 50; i++) a.track({ t: 'view', path: `/p/${i}` })
    expect(fetchCalls).toHaveLength(0)
    gesture('touchstart')
    expect(fetchCalls).toHaveLength(1)
    expect(JSON.parse(fetchCalls[0].body).events).toHaveLength(20)
  })

  it('onHuman: called once, right away when already known, never once cleaned up', async () => {
    const a = await import('./analytics-client')
    const first = vi.fn()
    const gone = vi.fn()
    a.onHuman(first)
    a.onHuman(gone)()
    gesture('keydown')
    gesture('keydown')
    expect(first).toHaveBeenCalledTimes(1)
    expect(gone).not.toHaveBeenCalled()
    const late = vi.fn()
    a.onHuman(late)
    expect(late).toHaveBeenCalledTimes(1)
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
    gesture()
    await new Promise((r) => setTimeout(r, 0))
    await new Promise((r) => setTimeout(r, 0))
    expect(a.trackingOff()).toBe(true)
  })
})
