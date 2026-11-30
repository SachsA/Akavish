'use client'

// Rows of the Teams, Players and Competitions tabs left out of the page,
// fetched once on demand (a folded level opened, "Show more", a search):
// /api/esport-directory, cached an hour at the CDN. 2026-11-30, to keep the
// pages light (Vercel bill: they had grown to 1-2 MB, cached and sent again
// on every regeneration).

import { useCallback, useEffect, useRef, useState } from 'react'
import type { EsportGame } from '@/lib/esport'

export function useMinorTier<T>(
  kind: 'teams' | 'players' | 'competitions',
  game: EsportGame | null,
  locale: string,
  wanted: boolean,
  /** `minor`: tier C (and below); `main`: tier S to B in full; `archive`: older competitions. */
  set: 'minor' | 'main' | 'archive' = 'minor'
): { rows: T[] | null; failed: boolean; load: () => void } {
  const [rows, setRows] = useState<T[] | null>(null)
  const [failed, setFailed] = useState(false)
  const started = useRef(false)
  const load = useCallback(() => {
    if (started.current) return
    started.current = true
    const qs = new URLSearchParams({ kind, set, locale, ...(game ? { game } : {}) })
    fetch(`/api/esport-directory?${qs}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: Record<string, T[]>) => setRows(d[kind] ?? []))
      .catch(() => {
        started.current = false
        setFailed(true)
      })
  }, [kind, game, locale, set])
  useEffect(() => {
    if (wanted) load()
  }, [wanted, load])
  return { rows, failed, load }
}
