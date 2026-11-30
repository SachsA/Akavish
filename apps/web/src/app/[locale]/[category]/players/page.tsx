// /esport/players: the Players tab, every game (index-view.tsx).
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { LOCALES } from '@/lib/i18n/config'
import { PlayersIndex, playersIndexMetadata } from './index-view'

// The sync runs hourly; the list's cache is the esport lists' 5 minutes.
// 60 min since 2026-11-30 (Vercel bill; the hourly sync). Articles
// (news blocks) still show at once: saving one drops the `articles` tag.
export const revalidate = 3600

export function generateStaticParams() {
  return LOCALES.map((locale) => ({ locale, category: 'esport' }))
}

type Params = { params: Promise<{ locale: string; category: string }> }

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { locale, category } = await params
  if (category !== 'esport') return {}
  return playersIndexMetadata(locale, null)
}

export default async function Page({ params }: Params) {
  const { locale, category } = await params
  if (category !== 'esport') notFound()
  return <PlayersIndex rawLocale={locale} game={null} />
}
