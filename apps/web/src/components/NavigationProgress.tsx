'use client'

// The bar at the top while a click on a link waits for the next page
// (2026-12-02). Links don't prefetch since 2026-11-30 (the Vercel bill), so a
// click showed nothing until the new page blinked in. Not a loading.tsx: a
// Suspense boundary over every page streams its 200 before the page can say
// 404, and wrong URLs answered 200 (caught by the e2e tests on the first
// push). Here nothing changes how a page renders: a click on a link to
// another page of the site shows the bar, the new path hides it.

import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { LoadingBar } from './LoadingBar'

/** Never stuck: hidden after this even if the page never changed. */
const MAX_MS = 15_000

export function NavigationProgress() {
  const pathname = usePathname()
  const [busy, setBusy] = useState(false)
  // A new path (the click's, or back / forward): done. Set during render,
  // React's way to reset state when a value changes.
  const [seen, setSeen] = useState(pathname)
  if (pathname !== seen) {
    setSeen(pathname)
    setBusy(false)
  }

  useEffect(() => {
    // Capture phase: before Next's Link handles the click.
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const a = (e.target as Element | null)?.closest?.('a')
      if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return
      let url: URL
      try {
        url = new URL(a.href, window.location.href)
      } catch {
        return
      }
      // Another site, or the same page (an anchor, a filter in the query).
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return
      setBusy(true)
    }
    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
  }, [])

  useEffect(() => {
    if (!busy) return
    const t = setTimeout(() => setBusy(false), MAX_MS)
    return () => clearTimeout(t)
  }, [busy])

  return busy ? <LoadingBar /> : null
}
