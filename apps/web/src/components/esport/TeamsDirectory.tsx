'use client'

// The Teams tab's list (/esport/teams, 2026-11-30): a search, then the teams
// by level, 60 at a time per level, each to its page. Tier S to B come with
// the page; tier C (folded) is fetched when opened or when a search is typed
// (useMinorTier: the page stays light). lib/esport-team-directory.ts has the
// logic.

import { useMemo, useState } from 'react'
import Link from '../LocaleLink'
import { useI18n } from '../I18nProvider'
import { ESPORT_GAME_BADGE, ESPORT_GAME_LABEL, type EsportGame, type Tier } from '@/lib/esport'
import { DIRECTORY_STEP, groupByTier, searchTeams, type DirectoryTeam } from '@/lib/esport-team-directory'
import { TierSection } from './TierSection'
import { useMinorTier } from './useMinorTier'

const STEP = DIRECTORY_STEP
const MORE = 'mt-4 rounded-full border border-zinc-700 px-4 py-1.5 text-sm text-zinc-200 hover:border-emerald-500 hover:text-white'

function Card({ team, showGame }: { team: DirectoryTeam; showGame: boolean }) {
  return (
    <li className="min-w-0">
      <Link
        href={`/esport/teams/${team.slug}`}
        prefetch={false}
        className="flex h-full items-start gap-3 rounded-lg border border-zinc-800 bg-zinc-900/50 px-3 py-3 transition-colors hover:border-emerald-600"
      >
        {team.logo ? (
          // Team logos come from PandaScore's CDN, already sized.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={team.logo} alt="" width={36} height={36} loading="lazy" className="h-9 w-9 shrink-0 object-contain" />
        ) : (
          <span aria-hidden="true" className="h-9 w-9 shrink-0 rounded-sm bg-zinc-800" />
        )}
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="truncate font-bold text-white">{team.name}</span>
            {showGame && (
              <span
                className={`rounded-sm px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${ESPORT_GAME_BADGE[team.game]}`}
              >
                {ESPORT_GAME_LABEL[team.game]}
              </span>
            )}
          </span>
          {team.country && <span className="block text-xs text-zinc-400">{team.country}</span>}
          {team.players.length > 0 && (
            <span className="mt-1 block truncate text-xs text-zinc-500">{team.players.join(', ')}</span>
          )}
        </span>
      </Link>
    </li>
  )
}

export function TeamsDirectory({
  teams,
  counts,
  showGame,
  minorCount,
  game,
}: {
  /** The first 60 of each level S to B. */
  teams: DirectoryTeam[]
  /** Each level's full count. */
  counts: Record<string, number>
  showGame: boolean
  /** Tier C teams, not in the page: loaded on demand. */
  minorCount: number
  game: EsportGame | null
}) {
  const { t, locale } = useI18n()
  const [q, setQ] = useState('')
  const [shown, setShown] = useState<Partial<Record<Tier, number>>>({})
  const searching = q.trim().length > 0
  const [more, setMore] = useState(false)
  const minor = useMinorTier<DirectoryTeam>('teams', game, locale, searching && minorCount > 0)
  const full = useMinorTier<DirectoryTeam>('teams', game, locale, searching || more, 'main')
  const groups = useMemo(
    () => groupByTier(searchTeams([...(full.rows ?? teams), ...(minor.rows ?? [])], q)),
    [teams, full.rows, minor.rows, q]
  )
  // A level's size: counted on the server until the full list is here.
  const sizeOf = (tier: Tier, shownNow: number) => (full.rows || searching ? shownNow : (counts[tier] ?? shownNow))
  const hasMinor = groups.some((g) => g.tier === 'c')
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
          placeholder={t.esport.teamsSearch}
          aria-label={t.esport.teamsSearch}
          className="h-10 w-full max-w-md rounded-md border border-zinc-800 bg-zinc-900 px-3 text-sm text-zinc-200 focus:border-emerald-500 focus:outline-hidden"
        />
      </form>
      {groups.length === 0 && (!searching || minor.rows) && <p className="text-zinc-400">{t.esport.teamsNone}</p>}
      {groups.map((g) => {
        const limit = shown[g.tier] ?? STEP
        return (
          <TierSection
            key={g.tier}
            id={`tier-${g.tier}`}
            title={`${t.esport.tierLabel(g.tier)} (${sizeOf(g.tier, g.teams.length)})`}
            folded={!searching && !minor.rows && g.tier === 'c'}
          >
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {g.teams.slice(0, limit).map((team) => (
                <Card key={team.slug} team={team} showGame={showGame} />
              ))}
            </ul>
            {sizeOf(g.tier, g.teams.length) > limit && (
              <button
                type="button"
                onClick={() => {
                  setMore(true)
                  setShown((s) => ({ ...s, [g.tier]: limit + STEP * 4 }))
                }}
                className={MORE}
              >
                {t.esport.showMore(sizeOf(g.tier, g.teams.length) - limit)}
              </button>
            )}
          </TierSection>
        )
      })}
      {/* Tier C before it's loaded: folded, fetched when opened. */}
      {!hasMinor && !minor.rows && minorCount > 0 && !searching && (
        <details className="mb-10" onToggle={(e) => (e.currentTarget as HTMLDetailsElement).open && minor.load()}>
          <summary className="mb-4 pb-2 border-b border-zinc-800 text-sm font-semibold uppercase tracking-wider text-zinc-400 cursor-pointer hover:text-white">
            {t.esport.tierLabel('c')} ({minorCount})
          </summary>
          <p className="text-sm text-zinc-400">{minor.failed ? t.esport.minorFailed : t.esport.loading}</p>
        </details>
      )}
    </div>
  )
}
