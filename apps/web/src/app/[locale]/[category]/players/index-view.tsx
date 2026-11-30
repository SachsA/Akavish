// /esport/players and /esport/players/<game> (2026-11-30): the Players tab.
// Every player of a tier S to C competition in the last 13 months, by
// their team's level, with a search (components/esport/PlayersDirectory.tsx).
// One player: [slug]/views.tsx.
import type { Metadata } from 'next'
import { EsportNav } from '@/components/EsportNav'
import { EsportGameFilter } from '@/components/EsportGameFilter'
import { JsonLd } from '@/components/JsonLd'
import { ContentUnavailable } from '@/components/StatusMessage'
import { PlayersDirectory } from '@/components/esport/PlayersDirectory'
import { ESPORT_GAME_LABEL, type EsportGame } from '@/lib/esport'
import { countryName } from '@/lib/esport-competitions'
import { DIRECTORY_STEP, isMainTier } from '@/lib/esport-team-directory'
import { groupPlayersByTier } from '@/lib/esport-player-directory'
import { alternates } from '@/lib/i18n/metadata'
import { getMessages, setRequestLocale } from '@/lib/i18n/server'
import { fetchEsportPlayerDirectory } from '@/lib/payload'
import { breadcrumbList } from '@/lib/structured-data'

export async function playersIndexMetadata(rawLocale: string, game: EsportGame | null): Promise<Metadata> {
  const locale = setRequestLocale(rawLocale)
  const t = getMessages()
  const title = game ? t.esport.withGame(t.esport.playersTitle, ESPORT_GAME_LABEL[game]) : t.esport.playersTitle
  return {
    title,
    description: t.esport.playersBlurb,
    alternates: alternates(locale, game ? `/esport/players/${game}` : '/esport/players'),
  }
}

export async function PlayersIndex({ rawLocale, game }: { rawLocale: string; game: EsportGame | null }) {
  const locale = setRequestLocale(rawLocale)
  const t = getMessages()
  // Tier S to B in the page; tier C (counted here) loads on demand.
  const all = await fetchEsportPlayerDirectory(game).catch(() => null)
  const players = all
    ? all.filter((x) => isMainTier(x.team?.tier ?? 'unranked')).map((x) => ({ ...x, country: countryName(x.nationality, locale) }))
    : null
  const minorCount = all ? all.length - (players?.length ?? 0) : 0
  // The first 60 of each level in the page; the rest comes with "Show more" or a search.
  const groups = players ? groupPlayersByTier(players) : []
  const counts = Object.fromEntries(groups.map((g) => [g.tier, g.players.length]))
  const first = groups.flatMap((g) => g.players.slice(0, DIRECTORY_STEP))
  const title = game ? t.esport.withGame(t.esport.playersTitle, ESPORT_GAME_LABEL[game]) : t.esport.playersTitle
  return (
    <div className="max-w-5xl mx-auto px-4 py-12">
      <JsonLd
        data={breadcrumbList(
          [
            { name: t.categories.esport.label, path: '/esport' },
            { name: t.esport.playersTitle, path: '/esport/players' },
            ...(game ? [{ name: ESPORT_GAME_LABEL[game], path: `/esport/players/${game}` }] : []),
          ],
          locale
        )}
      />
      <header className="mb-10">
        <h1 className="text-4xl font-black tracking-tight text-white">{title}</h1>
        <p className="text-zinc-400 mt-2">{t.esport.playersBlurb}</p>
      </header>
      <EsportNav active="players" game={game} />
      <EsportGameFilter base="/esport/players" active={game} />
      {players === null ? <ContentUnavailable /> : <PlayersDirectory players={first} counts={counts} showGame={!game} minorCount={minorCount} game={game} />}
      <p className="mt-10 text-xs text-zinc-400">{t.esport.playersSource}</p>
    </div>
  )
}
