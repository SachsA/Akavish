'use client'

// The Competitions tab's tier C competitions and the older ones (2026-11-30):
// folded, fetched when opened (/api/esport-directory, cached an hour) instead
// of sitting in the page (Vercel bill: the page had grown to 1.9 MB).

import { useState } from 'react'
import Link from '../LocaleLink'
import { useI18n } from '../I18nProvider'
import { ESPORT_GAME_BADGE, ESPORT_GAME_LABEL, type EsportGame } from '@/lib/esport'
import { useMinorTier } from './useMinorTier'

type Row = { slug: string; name: string; game: EsportGame; logo: string | null; editions: number }

export function MinorCompetitions({
  count,
  game,
  set = 'minor',
}: {
  count: number
  game: EsportGame | null
  /** `minor`: tier C; `archive`: tier S to B without an edition in 13 months. */
  set?: 'minor' | 'archive'
}) {
  const { t, locale } = useI18n()
  const [open, setOpen] = useState(false)
  const { rows, failed } = useMinorTier<Row>('competitions', game, locale, open, set)
  if (!count) return null
  return (
    <details className="mt-6" onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}>
      <summary className="cursor-pointer text-sm font-semibold text-zinc-300 hover:text-white">
        {set === 'archive' ? t.esport.compArchive(count) : t.esport.compMinor(count)}
      </summary>
      {!rows ? (
        <p className="mt-3 text-sm text-zinc-400">{failed ? t.esport.minorFailed : t.esport.loading}</p>
      ) : (
        <ul className="mt-2 divide-y divide-zinc-800">
          {rows.map((c) => (
            <li key={c.slug} className="flex items-center gap-3 py-3">
              {c.logo ? (
                // League logos come from PandaScore's CDN, already sized.
                // eslint-disable-next-line @next/next/no-img-element
                <img src={c.logo} alt="" width={32} height={32} loading="lazy" className="h-8 w-8 shrink-0 object-contain" />
              ) : (
                <span aria-hidden="true" className="h-8 w-8 shrink-0 rounded-sm bg-zinc-800" />
              )}
              <div className="min-w-0 flex-1">
                <Link href={`/esport/competitions/${c.slug}`} prefetch={false} className="font-semibold text-white hover:text-emerald-400">
                  {c.name}
                </Link>
                <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                  <span className={`rounded-sm px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wide ${ESPORT_GAME_BADGE[c.game]}`}>
                    {ESPORT_GAME_LABEL[c.game]}
                  </span>
                  {c.editions > 0 && <span>{t.esport.editions(c.editions)}</span>}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </details>
  )
}
