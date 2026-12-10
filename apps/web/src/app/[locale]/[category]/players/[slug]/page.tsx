// /esport/players/<slug> ("zywoo"): one player (views.tsx), or
// /esport/players/cs2: the Players tab for one game (../index-view.tsx; no
// player has a game's name as slug). Under /esport only. Rendered on its first
// visit, then cached; the sync runs hourly.
import type { Metadata } from 'next'
import { notFound, permanentRedirect } from 'next/navigation'
import { LOCALES, isLocale, localizePath } from '@/lib/i18n/config'
import { ESPORT_GAMES, isEsportGame } from '@/lib/esport'
import { fetchMovedSlug, fetchEsportPlayer } from '@/lib/payload'
import { PlayerView, playerMetadata } from './views'
import { PlayersIndex, playersIndexMetadata } from '../index-view'

// A day since 2026-12-07 (Vercel bill: robots rebuilt ~70,000 player pages a day),
// two days since 2026-12-10 (CACHE.roster).
// The CMS pings the page when the player, their lineups, their team's matches or
// an article naming them change (TAGS.esportPlayer, esportTeamMatches). The
// game lists (/esport/players/cs2) keep their 5 minutes (their reads).
// CACHE.roster (a literal: Next reads it at build time).
export const revalidate = 172800

// The five game lists are built ahead; a player is rendered on their first visit.
export function generateStaticParams() {
  return LOCALES.flatMap((locale) => ESPORT_GAMES.map((slug) => ({ locale, category: 'esport', slug })))
}

type Params = { params: Promise<{ locale: string; category: string; slug: string }> }

const valid = (slug: string) => /^[a-z0-9-]{1,160}$/.test(slug)

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { locale, category, slug } = await params
  if (category !== 'esport' || !valid(slug)) return {}
  if (isEsportGame(slug)) return playersIndexMetadata(locale, slug)
  return playerMetadata(locale, slug)
}

export default async function Page({ params }: Params) {
  const { locale, category, slug } = await params
  if (category !== 'esport' || !valid(slug)) notFound()
  if (isEsportGame(slug)) return <PlayersIndex rawLocale={locale} game={slug} />
  const found = await fetchEsportPlayer(slug).catch(() => null)
  if (!found) {
    // An old address (its PandaScore id appended): the page moved.
    const moved = await fetchMovedSlug('esport-players', slug).catch(() => null)
    if (moved) permanentRedirect(localizePath(isLocale(locale) ? locale : 'en', `/esport/players/${moved}`))
    notFound()
  }
  return <PlayerView rawLocale={locale} found={found} />
}
