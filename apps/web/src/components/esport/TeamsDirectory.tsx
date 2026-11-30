'use client'

// The Teams tab's list (/esport/teams, 2026-11-30): a search, then the teams
// by level, each to its page. Every team is in the page (a few hundred small
// rows, rendered on the server for the links); the search filters here.
// lib/esport-team-directory.ts has the logic.

import { useMemo, useState } from 'react'
import Link from '../LocaleLink'
import { useI18n } from '../I18nProvider'
import { ESPORT_GAME_BADGE, ESPORT_GAME_LABEL } from '@/lib/esport'
import { groupByTier, searchTeams, type DirectoryTeam } from '@/lib/esport-team-directory'
import { TierSection } from './TierSection'

/** The levels shown open; tier C folded (2026-11-30). */
const MAIN = ['s', 'a', 'b']

export function TeamsDirectory({ teams, showGame }: { teams: DirectoryTeam[]; showGame: boolean }) {
  const { t } = useI18n()
  const [q, setQ] = useState('')
  const groups = useMemo(() => groupByTier(searchTeams(teams, q)), [teams, q])
  return (
    <div>
      <form role="search" onSubmit={(e) => e.preventDefault()} className="mb-8">
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t.esport.teamsSearch}
          aria-label={t.esport.teamsSearch}
          className="h-10 w-full max-w-md rounded-md border border-zinc-800 bg-zinc-900 px-3 text-sm text-zinc-200 focus:border-emerald-500 focus:outline-hidden"
        />
      </form>
      {groups.length === 0 && <p className="text-zinc-400">{t.esport.teamsNone}</p>}
      {groups.map((g) => (
        <TierSection
          key={g.tier}
          id={`tier-${g.tier}`}
          title={`${t.esport.tierLabel(g.tier)} (${g.teams.length})`}
          folded={!q.trim() && !MAIN.includes(g.tier)}
        >
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {g.teams.map((team) => {
              const where = team.country ?? null
              return (
                <li key={team.slug} className="min-w-0">
                  <Link
                    href={`/esport/teams/${team.slug}`}
                    className="flex h-full items-start gap-3 rounded-lg border border-zinc-800 bg-zinc-900/50 px-3 py-3 transition-colors hover:border-emerald-600"
                  >
                    {team.logo ? (
                      // Team logos come from PandaScore's CDN, already sized.
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={team.logo}
                        alt=""
                        width={36}
                        height={36}
                        loading="lazy"
                        className="h-9 w-9 shrink-0 object-contain"
                      />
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
                      {where && <span className="block text-xs text-zinc-400">{where}</span>}
                      {team.players.length > 0 && (
                        <span className="mt-1 block truncate text-xs text-zinc-500">{team.players.join(', ')}</span>
                      )}
                    </span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </TierSection>
      ))}
    </div>
  )
}
