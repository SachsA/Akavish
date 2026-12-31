// The site's own audience measurement, in the browser (2026-12-25). Events
// are queued and sent in one request when the page is left or hidden, to our
// own /api/e (which forwards them to the CMS). No cookie, no third party:
//
// - a random visitor id in localStorage, renewed every 13 months, never tied
//   to an account (CNIL exemption for audience measurement);
// - a session id in sessionStorage (one tab's visit);
// - nothing at all when the reader opted out (/privacy), asks not to be
//   tracked (Global Privacy Control, Do Not Track), is an automated browser,
//   or was seen signed in as staff (the CMS answers `staff`);
// - nothing sent before the reader's first gesture (`onHuman`, 2026-12-31): a
//   robot driving a real browser, one new visitor a page, was 99 % of the views.
//
// Browser only: every function is a no-op on the server.

const VISITOR_KEY = 'akv-vid'
const OPT_OUT_KEY = 'akv-optout'
const STAFF_KEY = 'akv-staff'
const SESSION_KEY = 'akv-sid'
/** 13 months, the CNIL's ceiling for an audience identifier. */
export const VISITOR_TTL_DAYS = 395
const ENDPOINT = '/api/e'
const MAX_QUEUE = 20

type Event = Record<string, unknown> & { t: string }

const local = (): Storage | null => {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}
const session = (): Storage | null => {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage
  } catch {
    return null
  }
}

export function isOptedOut(): boolean {
  return local()?.getItem(OPT_OUT_KEY) === '1'
}

/** The reader's choice on /privacy. Opting out forgets the visitor id too. */
export function setOptOut(off: boolean): void {
  const ls = local()
  if (!ls) return
  if (off) {
    ls.setItem(OPT_OUT_KEY, '1')
    ls.removeItem(VISITOR_KEY)
    queue = []
  } else {
    ls.removeItem(OPT_OUT_KEY)
  }
}

/** Nothing is measured: opted out, GPC or DNT, a robot, or staff. */
export function trackingOff(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return true
  const ls = local()
  if (!ls) return true
  if (ls.getItem(OPT_OUT_KEY) === '1' || ls.getItem(STAFF_KEY) === '1') return true
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean }
  if (nav.globalPrivacyControl === true || nav.doNotTrack === '1') return true
  return nav.webdriver === true
}

const today = () => new Date().toISOString().slice(0, 10)

/** The visitor id, made (or renewed after 13 months) when needed. `isNew`: first seen today. Exported for tests. */
export function visitor(now = new Date()): { id: string; isNew: boolean } | null {
  const ls = local()
  if (!ls) return null
  let saved: { id?: string; since?: string } | null = null
  try {
    saved = JSON.parse(ls.getItem(VISITOR_KEY) ?? 'null')
  } catch {
    saved = null
  }
  const age = saved?.since ? (now.getTime() - Date.parse(`${saved.since}T00:00:00Z`)) / 86_400_000 : Infinity
  if (!saved?.id || !(age < VISITOR_TTL_DAYS)) {
    const fresh = { id: crypto.randomUUID(), since: now.toISOString().slice(0, 10) }
    ls.setItem(VISITOR_KEY, JSON.stringify(fresh))
    return { id: fresh.id, isNew: true }
  }
  return { id: saved.id, isNew: saved.since === today() }
}

/** This tab's visit; `entry` the first time it's asked. */
export function sessionId(): { id: string; entry: boolean } | null {
  const ss = session()
  if (!ss) return null
  const had = ss.getItem(SESSION_KEY)
  if (had) return { id: had, entry: false }
  const id = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('')
  ss.setItem(SESSION_KEY, id)
  return { id, entry: true }
}

// What a reader does and a page left open by a robot doesn't. Not `scroll`: a
// script's scrollTo() and the browser's own scroll restoration fire it too.
const GESTURES = ['pointermove', 'pointerdown', 'touchstart', 'wheel', 'keydown'] as const

let human = false
let waiting: Array<() => void> = []

function onGesture(e: { isTrusted: boolean }): void {
  // Made by a script (dispatchEvent), not by a hand.
  if (!e.isTrusted) return
  for (const g of GESTURES) window.removeEventListener(g, onGesture, true)
  human = true
  const callbacks = waiting
  waiting = []
  for (const cb of callbacks) cb()
}

/**
 * Calls `cb` at the reader's first gesture on this page load, or right away
 * when it already happened. Returns the clean-up.
 */
export function onHuman(cb: () => void): () => void {
  if (typeof window === 'undefined') return () => {}
  if (human) {
    cb()
    return () => {}
  }
  // The same listener added twice counts once.
  for (const g of GESTURES) window.addEventListener(g, onGesture, { capture: true, passive: true })
  waiting.push(cb)
  return () => {
    waiting = waiting.filter((w) => w !== cb)
  }
}

let queue: Event[] = []
// A flush asked before the first gesture: done when it comes.
let held = false

export function track(event: Event): void {
  if (trackingOff()) return
  const v = visitor()
  const s = sessionId()
  if (!v || !s) return
  // Still no gesture after a full batch: not a reader.
  if (!human && queue.length >= MAX_QUEUE) return
  queue.push({ ...event, vid: v.id, sid: s.id })
  if (queue.length >= MAX_QUEUE) flush()
}

/**
 * Send what's queued, in one request that survives the page closing. Before the
 * reader's first gesture it's kept, and lost if the page closes without one.
 */
export function flush(): void {
  if (!queue.length || trackingOff()) {
    queue = []
    return
  }
  if (!human) {
    if (!held) onHuman(flush)
    held = true
    return
  }
  const body = JSON.stringify({ events: queue })
  queue = []
  fetch(ENDPOINT, { method: 'POST', body, keepalive: true, headers: { 'content-type': 'application/json' } })
    .then((r) => (r.ok ? r.json() : null))
    .then((res: { staff?: boolean } | null) => {
      // Signed in as staff: this browser is never counted again.
      if (res?.staff) local()?.setItem(STAFF_KEY, '1')
    })
    .catch(() => {
      // Lost: never retried, nothing is worth bothering the reader for.
    })
}

/** The article on the page, if any (`data-akv-article` on its <article>). */
export function currentArticleId(): number | null {
  if (typeof document === 'undefined') return null
  const id = Number(document.querySelector('[data-akv-article]')?.getAttribute('data-akv-article'))
  return Number.isInteger(id) && id > 0 ? id : null
}
