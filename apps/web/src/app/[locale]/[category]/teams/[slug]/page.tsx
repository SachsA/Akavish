// /esport/teams/<slug> ("cs2-vitality"): one team (views.tsx), or
// /esport/teams/cs2: the Teams tab for one game (../index-view.tsx). Under
// /esport only. Rendered on its first visit, then cached; the sync runs hourly.
import type { Metadata } from 'next'
import { notFound, permanentRedirect } from 'next/navigation'
import { LOCALES, isLocale, localizePath } from '@/lib/i18n/config'
import { ESPORT_GAMES, isEsportGame } from '@/lib/esport'
import { fetchMovedSlug, fetchEsportTeam } from '@/lib/payload'
import { TeamView, teamMetadata } from './views'
import { TeamsIndex, teamsIndexMetadata } from '../index-view'

// A day since 2026-12-07 (Vercel bill: robots rebuilt ~20,000 team pages a day),
// two days since 2026-12-10 (CACHE.roster).
// The CMS pings the page when the team, its lineups, titles, matches or an
// article naming it change (TAGS.esportTeam, esportTeamMatches). The game
// lists (/esport/teams/cs2) keep their 5 minutes (their reads).
// CACHE.roster (a literal: Next reads it at build time).
export const revalidate = 172800

// The five game lists are built ahead; a team is rendered on its first visit.
export function generateStaticParams() {
  return LOCALES.flatMap((locale) => ESPORT_GAMES.map((slug) => ({ locale, category: 'esport', slug })))
}

type Params = { params: Promise<{ locale: string; category: string; slug: string }> }

const valid = (slug: string) => /^[a-z0-9-]{1,160}$/.test(slug)

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { locale, category, slug } = await params
  if (category !== 'esport' || !valid(slug)) return {}
  if (isEsportGame(slug)) return teamsIndexMetadata(locale, slug)
  return teamMetadata(locale, slug)
}

export default async function Page({ params }: Params) {
  const { locale, category, slug } = await params
  if (category !== 'esport' || !valid(slug)) notFound()
  if (isEsportGame(slug)) return <TeamsIndex rawLocale={locale} game={slug} />
  const found = await fetchEsportTeam(slug).catch(() => null)
  if (!found) {
    // An old address (its PandaScore id appended): the page moved.
    const moved = await fetchMovedSlug('esport-teams', slug).catch(() => null)
    if (moved) permanentRedirect(localizePath(isLocale(locale) ? locale : 'en', `/esport/teams/${moved}`))
    notFound()
  }
  return <TeamView rawLocale={locale} found={found} />
}
