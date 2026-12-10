'use client'

// One achievement (the game page's summary and its full list, 2026-12-10).
// A hidden one (Steam's flag: often a boss, a twist or the ending) stays
// veiled until the reader asks.
import { useState } from 'react'
import type { ShownAchievement } from '@/lib/achievements'
import { useI18n } from '../I18nProvider'
import { TierGem } from './TierGem'

export function AchievementItem({ a }: { a: ShownAchievement }) {
  const { t } = useI18n()
  const [shown, setShown] = useState(!a.hidden)
  return (
    <li className="flex items-center gap-3 py-2.5">
      {a.icon && shown ? (
        // Steam's own icon, served by Steam (64 px).
        // eslint-disable-next-line @next/next/no-img-element
        <img src={a.icon} alt="" width={40} height={40} loading="lazy" className="h-10 w-10 rounded shrink-0" />
      ) : (
        <span className="h-10 w-10 rounded bg-zinc-800 shrink-0" aria-hidden="true" />
      )}
      <div className="min-w-0 flex-1">
        {shown ? (
          <>
            <p className="text-sm font-semibold text-white">{a.name}</p>
            {a.description && <p className="text-xs text-zinc-400">{a.description}</p>}
          </>
        ) : (
          <p className="text-sm text-zinc-400">
            {t.game.hiddenAchievement}{' '}
            <button
              type="button"
              onClick={() => setShown(true)}
              className="ml-1 rounded-full border border-zinc-700 px-2 py-0.5 text-xs text-zinc-300 hover:border-emerald-500 hover:text-white"
            >
              {t.game.reveal}
            </button>
          </p>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-2 text-right">
        {a.percent !== null && <span className="text-xs text-zinc-400">{t.game.percentOf(a.percent)}</span>}
        {a.tier && <TierGem tier={a.tier} label={t.game.tiers[a.tier]} />}
      </div>
    </li>
  )
}
