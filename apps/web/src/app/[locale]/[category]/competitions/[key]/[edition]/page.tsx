// /esport/competitions/<competition>/<edition> (cs2-iem/cologne-2026): one
// edition, 2026-11-30. views.tsx (EditionView). Rendered on its first visit, then cached.
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { fetchEsportEdition } from '@/lib/payload'
import { EditionView, editionMetadata } from '../../views'

// 60 min since 2026-11-30 (Vercel bill; the hourly sync). Articles
// (news blocks) still show at once: saving one drops the `articles` tag.
export const revalidate = 3600

type Params = {
  params: Promise<{ locale: string; category: string; key: string; edition: string }>
}

const valid = (s: string) => /^[a-z0-9-]{1,160}$/.test(s)

async function load(category: string, key: string, edition: string) {
  if (category !== 'esport' || !valid(key) || !valid(edition)) return null
  return fetchEsportEdition(key, edition).catch(() => null)
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { locale, category, key, edition } = await params
  if (category !== 'esport') return {}
  return editionMetadata(locale, await load(category, key, edition))
}

export default async function Page({ params }: Params) {
  const { locale, category, key, edition } = await params
  const found = await load(category, key, edition)
  if (!found) notFound()
  return <EditionView rawLocale={locale} found={found} />
}
