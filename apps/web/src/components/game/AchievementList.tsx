'use client'

// The whole achievement list, loaded on demand (/api/game-achievements): the
// page only carries the summary (Vercel bill, 2026-12-10).
import { useState } from 'react'
import type { ShownAchievement } from '@/lib/achievements'
import { useI18n } from '../I18nProvider'
import { AchievementItem } from './AchievementItem'

export function AchievementList({ gameId, slug, count }: { gameId: string; slug: string; count: number }) {
  const { t, locale } = useI18n()
  const [items, setItems] = useState<ShownAchievement[] | null>(null)
  const [open, setOpen] = useState(false)
  const [state, setState] = useState<'idle' | 'loading' | 'failed'>('idle')

  const load = async () => {
    setOpen(true)
    if (items) return
    setState('loading')
    try {
      const qs = new URLSearchParams({ game: gameId, slug, locale })
      const res = await fetch(`/api/game-achievements?${qs.toString()}`)
      if (!res.ok) throw new Error(String(res.status))
      setItems(((await res.json()) as { items: ShownAchievement[] }).items)
      setState('idle')
    } catch {
      setState('failed')
    }
  }

  return (
    <div className="mt-4">
      <button
        type="button"
        onClick={() => (open ? setOpen(false) : load())}
        aria-expanded={open}
        className="rounded-full border border-zinc-700 px-3 py-1 text-sm text-zinc-300 hover:border-emerald-500 hover:text-white"
      >
        {open ? t.game.seeLess : t.game.seeAll(count)}
      </button>
      {open && state === 'loading' && <p className="mt-3 text-sm text-zinc-400">{t.game.loading}</p>}
      {open && state === 'failed' && <p className="mt-3 text-sm text-zinc-400">{t.game.loadFailed}</p>}
      {open && items && (
        <ul className="mt-3 divide-y divide-zinc-800">
          {items.map((a) => (
            <AchievementItem key={a.id} a={a} />
          ))}
        </ul>
      )}
    </div>
  )
}
