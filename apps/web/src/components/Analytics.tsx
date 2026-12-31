'use client'

// The site's own audience measurement (lib/analytics-client.ts), mounted once
// in the layout: a view for each page, and on an article, how far it was read
// and for how long (time with the tab visible and the reader active in the
// last 30 seconds). Sent when the reader leaves the page or hides the tab, and
// never before their first gesture on the site (`onHuman`).

import { usePathname } from 'next/navigation'
import { useEffect } from 'react'
import { useI18n } from './I18nProvider'
import { pageKind, readDone, refSource } from '@/lib/analytics-shared'
import { currentArticleId, flush, sessionId, track, trackingOff, visitor } from '@/lib/analytics-client'

const IDLE_MS = 30_000

// The page before, across client-side navigations: "came to this article from…".
let previousKind: string | null = null

export function Analytics() {
  const pathname = usePathname()
  const { locale } = useI18n()

  useEffect(() => {
    if (trackingOff()) return
    let cancelled = false
    let stop = () => {}
    // After the new page is painted, so its <article> is in the DOM.
    const frame = requestAnimationFrame(() => {
      if (cancelled) return
      const s = sessionId()
      const v = visitor()
      if (!s || !v) return
      const kind = pageKind(pathname)
      const article = currentArticleId()
      const params = new URLSearchParams(window.location.search)
      // A new tab's first page is an arrival; after a full reload inside the
      // visit, the page before is the same-site referrer.
      const via = previousKind ?? internalKind(document.referrer)
      // Back from another site in the same tab: an arrival too.
      const entry = s.entry || via === null
      track({
        t: 'view',
        path: pathname,
        kind,
        ...(article ? { article } : {}),
        lang: locale,
        entry,
        ...(entry
          ? { ref: refSource(document.referrer, window.location.hostname, params.get('utm_source')) }
          : { via }),
        device: window.matchMedia('(max-width: 767px), (pointer: coarse)').matches ? 'mobile' : 'desktop',
        newVisitor: v.isNew,
      })
      previousKind = kind
      if (!article) {
        flush()
        return
      }
      stop = followReading(article)
    })
    return () => {
      cancelled = true
      cancelAnimationFrame(frame)
      stop()
    }
  }, [pathname, locale])

  return null
}

/** The kind of page a same-site referrer was, or null. */
function internalKind(referrer: string): string | null {
  try {
    const u = new URL(referrer)
    return u.hostname === window.location.hostname ? pageKind(u.pathname) : null
  } catch {
    return null
  }
}

/** How an article is read, until the reader leaves it. Returns the clean-up. */
function followReading(article: number): () => void {
  const el = document.querySelector<HTMLElement>('[data-akv-article]')
  const end = document.querySelector('[data-akv-end]')
  const minutes = Number(el?.getAttribute('data-akv-minutes')) || 0
  let active = 0
  let depth = 0
  let sawEnd = false
  let lastActivity = Date.now()

  const measureDepth = () => {
    if (!el) return
    const box = el.getBoundingClientRect()
    const seen = window.innerHeight - box.top
    depth = Math.max(depth, Math.min(100, Math.round((100 * seen) / Math.max(1, box.height))))
  }
  const onActivity = () => {
    lastActivity = Date.now()
    measureDepth()
  }
  const tick = setInterval(() => {
    if (document.visibilityState === 'visible' && Date.now() - lastActivity < IDLE_MS) active += 1000
  }, 1000)
  const observer =
    end && 'IntersectionObserver' in window
      ? new IntersectionObserver((entries) => {
          if (entries.some((e) => e.isIntersecting)) sawEnd = true
        })
      : null
  if (end) observer?.observe(end)

  const report = () => {
    track({ t: 'read', article, depth, activeMs: active, done: readDone(sawEnd, active, minutes) })
    flush()
  }
  // A phone may never come back after hiding the tab: report each time.
  const onHide = () => {
    if (document.visibilityState === 'hidden') report()
  }
  const events = ['scroll', 'keydown', 'pointermove', 'touchstart'] as const
  for (const e of events) window.addEventListener(e, onActivity, { passive: true })
  document.addEventListener('visibilitychange', onHide)
  window.addEventListener('pagehide', report)
  measureDepth()

  return () => {
    report()
    clearInterval(tick)
    observer?.disconnect()
    for (const e of events) window.removeEventListener(e, onActivity)
    document.removeEventListener('visibilitychange', onHide)
    window.removeEventListener('pagehide', report)
  }
}
