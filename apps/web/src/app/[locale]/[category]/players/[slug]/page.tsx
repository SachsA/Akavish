// /esport/players/<slug> ("zywoo"): one player (views.tsx). Under /esport
// only. Rendered on its first visit, then cached; the sync runs hourly.
import type { Metadata } from 'next'
import { notFound, permanentRedirect } from 'next/navigation'
import { isLocale, localizePath } from '@/lib/i18n/config'
import { fetchMovedSlug, fetchEsportPlayer } from '@/lib/payload'
import { PlayerView, playerMetadata } from './views'

export const revalidate = 300

export function generateStaticParams() {
  return [] as Array<{ locale: string; category: string; slug: string }>
}

type Params = { params: Promise<{ locale: string; category: string; slug: string }> }

const valid = (slug: string) => /^[a-z0-9-]{1,160}$/.test(slug)

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { locale, category, slug } = await params
  if (category !== 'esport' || !valid(slug)) return {}
  return playerMetadata(locale, slug)
}

export default async function Page({ params }: Params) {
  const { locale, category, slug } = await params
  if (category !== 'esport' || !valid(slug)) notFound()
  const found = await fetchEsportPlayer(slug).catch(() => null)
  if (!found) {
    // An old address (its PandaScore id appended): the page moved.
    const moved = await fetchMovedSlug('esport-players', slug).catch(() => null)
    if (moved) permanentRedirect(localizePath(isLocale(locale) ? locale : 'en', `/esport/players/${moved}`))
    notFound()
  }
  return <PlayerView rawLocale={locale} found={found} />
}
