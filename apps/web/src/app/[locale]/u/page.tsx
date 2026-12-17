import type { Metadata } from 'next'
import { ReaderSearch } from '@/components/readers/ReaderSearch'
import { getMessages, setRequestLocale } from '@/lib/i18n/server'

// Find readers by their public name (game lists V3, 2026-12-17): the list
// comes from /api/readers/search. Not indexed, like the profiles.
type Params = { params: Promise<{ locale: string }> }

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  setRequestLocale((await params).locale)
  return { title: getMessages().readers.searchTitle, robots: { index: false, follow: false } }
}

export default async function FindReaders({ params }: Params) {
  setRequestLocale((await params).locale)
  const t = getMessages()
  return (
    <div className="max-w-3xl mx-auto px-4 py-12">
      <h1 className="text-3xl font-black tracking-tight text-white">{t.readers.searchTitle}</h1>
      <p className="mt-2 mb-8 text-zinc-400">{t.readers.searchIntro}</p>
      <ReaderSearch />
    </div>
  )
}
