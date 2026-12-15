// /esport/players/<slug> ("zywoo"): one player (views.tsx), or
// /esport/players/cs2: the Players tab for one game (../index-view.tsx; no
// player has a game's name as slug). Under /esport only. A player's page is
// built on each visit (not cached, 2026-12-15); the game lists are cached.
import type { Metadata } from 'next'
import { notFound, permanentRedirect } from 'next/navigation'
import { connection } from 'next/server'
import { isLocale, localizePath } from '@/lib/i18n/config'
import { isEsportGame } from '@/lib/esport'
import { fetchMovedSlug, fetchEsportPlayer } from '@/lib/payload'
import { PlayerView, playerMetadata } from './views'
import { PlayersIndex, playersIndexMetadata } from '../index-view'

// Built on each visit (2026-12-15, Vercel bill): robots read ~23,000 player
// pages a day, each about once, so storing them cost 56 % of the ISR writes for
// pages nobody read again. A player's page and its own reads aren't cached at
// all (`connection()` below, CACHE.none); a game list's reads keep their cache
// (5 minutes, pinged). It was a day from 2026-12-07, two days from 2026-12-10.
// No `revalidate` and no generateStaticParams here: either makes Next try to
// store the page, and a player's page then fails (DYNAMIC_SERVER_USAGE).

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
  // Built on this visit, never stored (see above).
  await connection()
  const found = await fetchEsportPlayer(slug).catch(() => null)
  if (!found) {
    // An old address (its PandaScore id appended): the page moved.
    const moved = await fetchMovedSlug('esport-players', slug).catch(() => null)
    if (moved) permanentRedirect(localizePath(isLocale(locale) ? locale : 'en', `/esport/players/${moved}`))
    notFound()
  }
  return <PlayerView rawLocale={locale} found={found} />
}
