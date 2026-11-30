'use client'

// The Players tab's list (/esport/players, 2026-11-30): a search, then the
// players by their team's level, 60 at a time per level ("Show more"), each
// to their page. Every player is in the page data (two thousand small rows);
// the search filters here. lib/esport-player-directory.ts has the logic.

import { useMemo, useState } from 'react'
import Link from '../LocaleLink'
import { useI18n } from '../I18nProvider'
import { ESPORT_GAME_BADGE, ESPORT_GAME_LABEL, type Tier } from '@/lib/esport'
import { groupPlayersByTier, searchPlayers, type DirectoryPlayer } from '@/lib/esport-player-directory'
import { TierSection } from './TierSection'

/** The levels shown open; tier C folded (2026-11-30). */
const MAIN = ['s', 'a', 'b']

const STEP = 60

export function PlayersDirectory({ players, showGame }: { players: DirectoryPlayer[]; showGame: boolean }) {
  const { t } = useI18n()
  const [q, setQ] = useState('')
  const [shown, setShown] = useState<Partial<Record<Tier, number>>>({})
  const groups = useMemo(() => groupPlayersByTier(searchPlayers(players, q)), [players, q])
  return (
    <div>
      <form role="search" onSubmit={(e) => e.preventDefault()} className="mb-8">
        <input
          type="search"
          value={q}
          onChange={(e) => {
            setQ(e.target.value)
            setShown({})
          }}
          placeholder={t.esport.playersSearch}
          aria-label={t.esport.playersSearch}
          className="h-10 w-full max-w-md rounded-md border border-zinc-800 bg-zinc-900 px-3 text-sm text-zinc-200 focus:border-emerald-500 focus:outline-hidden"
        />
      </form>
      {groups.length === 0 && <p className="text-zinc-400">{t.esport.playersNone}</p>}
      {groups.map((g) => {
        const limit = shown[g.tier] ?? STEP
        return (
          <TierSection
            key={g.tier}
            id={`ptier-${g.tier}`}
            title={`${t.esport.playersOfTier(g.tier)} (${g.players.length})`}
            folded={!q.trim() && !MAIN.includes(g.tier)}
          >
            <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {g.players.slice(0, limit).map((p) => {
                const where = p.country ?? null
                return (
                  <li key={p.slug} className="min-w-0">
                    <Link
                      href={`/esport/players/${p.slug}`}
                      className="block h-full rounded-lg border border-zinc-800 bg-zinc-900/50 px-3 py-2.5 transition-colors hover:border-emerald-600"
                    >
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="truncate font-bold text-white">{p.name}</span>
                        {showGame && (
                          <span
                            className={`rounded-sm px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${ESPORT_GAME_BADGE[p.game]}`}
                          >
                            {ESPORT_GAME_LABEL[p.game]}
                          </span>
                        )}
                      </span>
                      {p.realName && <span className="block truncate text-xs text-zinc-400">{p.realName}</span>}
                      <span className="mt-0.5 block truncate text-xs text-zinc-500">
                        {[p.team?.name, where, p.role].filter(Boolean).join(' · ')}
                      </span>
                    </Link>
                  </li>
                )
              })}
            </ul>
            {g.players.length > limit && (
              <button
                type="button"
                onClick={() => setShown((s) => ({ ...s, [g.tier]: limit + STEP * 4 }))}
                className="mt-4 rounded-full border border-zinc-700 px-4 py-1.5 text-sm text-zinc-200 hover:border-emerald-500 hover:text-white"
              >
                {t.esport.showMore(g.players.length - limit)}
              </button>
            )}
          </TierSection>
        )
      })}
    </div>
  )
}
