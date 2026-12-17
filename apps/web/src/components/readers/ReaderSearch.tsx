'use client'

import { useEffect, useId, useState } from 'react'
import Link from '../LocaleLink'
import { RoleBadge } from '../RoleBadge'
import { useI18n } from '../I18nProvider'
import type { ReaderCard } from '@/lib/my-games'

/** /u: find a reader by their public name (CMS lib/reader-social.ts, searchReaders). */
export function ReaderSearch() {
  const { t } = useI18n()
  const id = useId()
  const [q, setQ] = useState('')
  const [found, setFound] = useState<ReaderCard[] | null>(null)

  useEffect(() => {
    const text = q.trim()
    if (text.length < 2) return
    const ctrl = new AbortController()
    const timer = setTimeout(() => {
      fetch(`/api/readers/search?q=${encodeURIComponent(text)}`, { signal: ctrl.signal })
        .then((r) => (r.ok ? r.json() : Promise.reject(r)))
        .then((d: { readers: ReaderCard[] }) => setFound(d.readers))
        .catch(() => {})
    }, 250)
    return () => {
      clearTimeout(timer)
      ctrl.abort()
    }
  }, [q])

  const shown = q.trim().length >= 2 ? found : null
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-medium text-zinc-400 mb-1">
        {t.readers.searchLabel}
      </label>
      <input
        id={id}
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={t.readers.searchPlaceholder}
        maxLength={40}
        autoComplete="off"
        className="w-full max-w-md rounded-md border border-zinc-700 bg-zinc-950 px-3 py-2 text-zinc-100 focus:border-emerald-600 focus:outline-none"
      />
      {shown && (
        <ul className="mt-6 divide-y divide-zinc-800" aria-live="polite">
          {shown.length === 0 && <li className="py-3 text-zinc-400">{t.readers.noResults}</li>}
          {shown.map((r) => (
            <li key={r.handle} className="py-3">
              <Link href={`/u/${r.handle}`} rel="nofollow" className="inline-flex items-center gap-3 group">
                <Initial name={r.name} />
                <span className="font-semibold text-zinc-100 group-hover:text-emerald-400">{r.name}</span>
                <RoleBadge role={r.role} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function Initial({ name, big = false }: { name: string; big?: boolean }) {
  return (
    <span
      aria-hidden
      className={`${big ? 'w-16 h-16 text-2xl' : 'w-9 h-9 text-sm'} shrink-0 rounded-full bg-zinc-800 flex items-center justify-center font-black text-zinc-300`}
    >
      {name.charAt(0).toUpperCase()}
    </span>
  )
}
