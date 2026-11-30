// /esport/teams and /esport/teams/<game> (2026-11-30): the Teams tab. Every
// team of a tier S to C competition in the last 13 months, by level, with
// a search (components/esport/TeamsDirectory.tsx). One team: [slug]/views.tsx.
import type { Metadata } from 'next'
import { EsportNav } from '@/components/EsportNav'
import { EsportGameFilter } from '@/components/EsportGameFilter'
import { JsonLd } from '@/components/JsonLd'
import { ContentUnavailable } from '@/components/StatusMessage'
import { TeamsDirectory } from '@/components/esport/TeamsDirectory'
import { ESPORT_GAME_LABEL, type EsportGame } from '@/lib/esport'
import { countryName } from '@/lib/esport-competitions'
import { DIRECTORY_STEP, groupByTier, isMainTier } from '@/lib/esport-team-directory'
import { alternates } from '@/lib/i18n/metadata'
import { getMessages, setRequestLocale } from '@/lib/i18n/server'
import { fetchEsportTeamDirectory } from '@/lib/payload'
import { breadcrumbList } from '@/lib/structured-data'

export async function teamsIndexMetadata(rawLocale: string, game: EsportGame | null): Promise<Metadata> {
  const locale = setRequestLocale(rawLocale)
  const t = getMessages()
  const title = game ? t.esport.withGame(t.esport.teamsTitle, ESPORT_GAME_LABEL[game]) : t.esport.teamsTitle
  return {
    title,
    description: t.esport.teamsBlurb,
    alternates: alternates(locale, game ? `/esport/teams/${game}` : '/esport/teams'),
  }
}

export async function TeamsIndex({ rawLocale, game }: { rawLocale: string; game: EsportGame | null }) {
  const locale = setRequestLocale(rawLocale)
  const t = getMessages()
  // Tier S to B in the page; tier C (counted here) loads on demand.
  const all = await fetchEsportTeamDirectory(game).catch(() => null)
  const teams = all
    ? all.filter((x) => isMainTier(x.tier)).map((x) => ({ ...x, country: countryName(x.location, locale) }))
    : null
  const minorCount = all ? all.length - (teams?.length ?? 0) : 0
  // The first 60 of each level in the page; the rest comes with "Show more" or a search.
  const groups = teams ? groupByTier(teams) : []
  const counts = Object.fromEntries(groups.map((g) => [g.tier, g.teams.length]))
  const first = groups.flatMap((g) => g.teams.slice(0, DIRECTORY_STEP))
  const title = game ? t.esport.withGame(t.esport.teamsTitle, ESPORT_GAME_LABEL[game]) : t.esport.teamsTitle
  return (
    <div className="max-w-5xl mx-auto px-4 py-12">
      <JsonLd
        data={breadcrumbList(
          [
            { name: t.categories.esport.label, path: '/esport' },
            { name: t.esport.teamsTitle, path: '/esport/teams' },
            ...(game ? [{ name: ESPORT_GAME_LABEL[game], path: `/esport/teams/${game}` }] : []),
          ],
          locale
        )}
      />
      <header className="mb-10">
        <h1 className="text-4xl font-black tracking-tight text-white">{title}</h1>
        <p className="text-zinc-400 mt-2">{t.esport.teamsBlurb}</p>
      </header>
      <EsportNav active="teams" game={game} />
      <EsportGameFilter base="/esport/teams" active={game} />
      {teams === null ? <ContentUnavailable /> : <TeamsDirectory teams={first} counts={counts} showGame={!game} minorCount={minorCount} game={game} />}
      <p className="mt-10 text-xs text-zinc-400">{t.esport.teamsSource}</p>
    </div>
  )
}
