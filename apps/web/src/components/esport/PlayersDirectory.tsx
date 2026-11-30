'use client'

// The Players tab's list (/esport/players, 2026-11-30): a search, then the
// players by their team's level, 60 at a time per level ("Show more"), each
// to their page. Tier S to B come with the page; tier C (folded) is fetched
// when opened or when a search is typed (useMinorTier).
// lib/esport-player-directory.ts has the logic.

import { useMemo, useState } from 'react'
import Link from '../LocaleLink'
import { useI18n } from '../I18nProvider'
import { ESPORT_GAME_BADGE, ESPORT_GAME_LABEL, type EsportGame, type Tier } from '@/lib/esport'
import { groupPlayersByTier, searchPlayers, type DirectoryPlayer } from '@/lib/esport-player-directory'
import { TierSection } from './TierSection'
import { useMinorTier } from './useMinorTier'

/** The levels shown open; tier C folded (2026-11-30). */
const MAIN = ['s', 'a', 'b']

const STEP = 60

export function PlayersDirectory({
  players,
  counts,
  showGame,
  minorCount,
  game,
}: {
  /** The first 60 of each level S to B. */
  players: DirectoryPlayer[]
  /** Each level's full count. */
  counts: Record<string, number>
  showGame: boolean
  /** Players of a tier C team (or none), not in the page: loaded on demand. */
  minorCount: number
  game: EsportGame | null
}) {
  const { t, locale } = useI18n()
  const [q, setQ] = useState('')
  const [shown, setShown] = useState<Partial<Record<Tier, number>>>({})
  const searching = q.trim().length > 0
  const [more, setMore] = useState(false)
  const minor = useMinorTier<DirectoryPlayer>('players', game, locale, searching && minorCount > 0)
  const full = useMinorTier<DirectoryPlayer>('players', game, locale, searching || more, 'main')
  const groups = useMemo(
    () => groupPlayersByTier(searchPlayers([...(full.rows ?? players), ...(minor.rows ?? [])], q)),
    [players, full.rows, minor.rows, q]
  )
  // A level's size: counted on the server until the full list is here.
  const sizeOf = (tier: Tier, shownNow: number) => (full.rows || searching ? shownNow : (counts[tier] ?? shownNow))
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
      {groups.length === 0 && (!searching || minor.rows) && <p className="text-zinc-400">{t.esport.playersNone}</p>}
      {groups.map((g) => {
        const limit = shown[g.tier] ?? STEP
        return (
          <TierSection
            key={g.tier}
            id={`ptier-${g.tier}`}
            title={`${t.esport.playersOfTier(g.tier)} (${sizeOf(g.tier, g.players.length)})`}
            folded={!searching && !minor.rows && !MAIN.includes(g.tier)}
          >
            <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {g.players.slice(0, limit).map((p) => {
                const where = p.country ?? null
                return (
                  <li key={p.slug} className="min-w-0">
                    <Link
                      href={`/esport/players/${p.slug}`}
                      prefetch={false}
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
            {sizeOf(g.tier, g.players.length) > limit && (
              <button
                type="button"
                onClick={() => {
                  setMore(true)
                  setShown((s) => ({ ...s, [g.tier]: limit + STEP * 4 }))
                }}
                className="mt-4 rounded-full border border-zinc-700 px-4 py-1.5 text-sm text-zinc-200 hover:border-emerald-500 hover:text-white"
              >
                {t.esport.showMore(sizeOf(g.tier, g.players.length) - limit)}
              </button>
            )}
          </TierSection>
        )
      })}
      {/* Tier C before it's loaded: folded, fetched when opened. */}
      {!minor.rows && minorCount > 0 && !searching && (
        <details className="mb-10" onToggle={(e) => (e.currentTarget as HTMLDetailsElement).open && minor.load()}>
          <summary className="mb-4 pb-2 border-b border-zinc-800 text-sm font-semibold uppercase tracking-wider text-zinc-400 cursor-pointer hover:text-white">
            {t.esport.playersOfTier('c')} ({minorCount})
          </summary>
          <p className="text-sm text-zinc-400">{minor.failed ? t.esport.minorFailed : t.esport.loading}</p>
        </details>
      )}
    </div>
  )
}
