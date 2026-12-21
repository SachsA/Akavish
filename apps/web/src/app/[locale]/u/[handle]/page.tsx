import type { Metadata } from 'next'
import { cache } from 'react'
import { notFound } from 'next/navigation'
import { auth } from '@clerk/nextjs/server'
import Link from '@/components/LocaleLink'
import { RoleBadge } from '@/components/RoleBadge'
import { Initial } from '@/components/readers/ReaderSearch'
import { FollowReaderButton } from '@/components/readers/FollowReaderButton'
import { ProfileEntries, ProfileHistory } from '@/components/readers/ProfileGames'
import { getMessages, setRequestLocale } from '@/lib/i18n/server'
import { formatDate } from '@/lib/i18n/dates'
import { fetchReaderProfile } from '@/lib/readers'
import { fetchAllPlatforms } from '@/lib/payload'
import { profileEntries, type ReaderProfilePage, type VisibilityBlock } from '@/lib/my-games'
import { log } from '@/lib/log'

// A reader's public profile (game lists V3, 2026-12-17; CMS lib/reader-social.ts):
// their backlog block by block, as they chose (Everyone, Friends, Only me),
// the follow button, their years in games. Open to everyone, kept out of
// search engines (noindex, not in the sitemap). Per viewer: never cached.
export const dynamic = 'force-dynamic'

type Params = { params: Promise<{ locale: string; handle: string }> }

const valid = (h: string) => /^[a-z0-9-]{1,40}$/.test(h)

// Once per request: the metadata and the page ask the same.
const load = cache(async (handle: string, viewer: string | null): Promise<ReaderProfilePage | null> => {
  if (!valid(handle)) return null
  try {
    return await fetchReaderProfile(handle, viewer)
  } catch (error) {
    log.warn('reader profile unavailable', { handle, error })
    throw error
  }
})

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { locale, handle } = await params
  setRequestLocale(locale)
  const t = getMessages()
  const { userId } = await auth()
  const p = await load(handle, userId).catch(() => null)
  const name = p?.reader.name ?? handle
  return {
    title: t.readers.profileTitle(name),
    description: t.readers.profileDescription(name),
    robots: { index: false, follow: false },
  }
}

export default async function ReaderProfile({ params }: Params) {
  const { locale: raw, handle } = await params
  const locale = setRequestLocale(raw)
  const t = getMessages()
  const { userId } = await auth()
  const [p, platforms] = await Promise.all([load(handle, userId), fetchAllPlatforms().catch(() => [])])
  if (!p) notFound()

  const hidden = (b: VisibilityBlock) => (
    <p className="text-zinc-400">{p.locked[b] === 'friends' ? t.readers.hiddenFriends : t.readers.hiddenPrivate}</p>
  )

  return (
    <div className="max-w-4xl mx-auto px-4 py-12">
      <header className="flex flex-wrap items-center gap-5 mb-10">
        <Initial name={p.reader.name} big />
        <div className="min-w-0 flex-1">
          <h1 className="flex flex-wrap items-center gap-2 text-3xl font-black tracking-tight text-white">
            {p.reader.name}
            <RoleBadge role={p.reader.role} />
            {p.followedBy && !p.me && (
              <span className="text-xs font-semibold rounded bg-zinc-800 px-1.5 py-0.5 text-zinc-300">
                {t.readers.followsYou}
              </span>
            )}
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            {[
              t.readers.followers(p.counts.followers),
              t.readers.following(p.counts.following),
              p.reader.since ? t.readers.since(formatDate(p.reader.since, { locale, style: 'long' })) : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
        {p.me ? (
          <Link
            href="/account/game-list"
            className="inline-flex items-center px-3 py-1.5 rounded-md border border-zinc-700 text-sm text-zinc-300 hover:text-white hover:border-zinc-500"
          >
            {t.readers.editBacklog}
          </Link>
        ) : (
          <FollowReaderButton
            handle={p.reader.handle}
            name={p.reader.name}
            following={p.following}
            followedBy={p.followedBy}
          />
        )}
      </header>

      <p className="mb-8 -mt-4 flex flex-wrap justify-between gap-3 text-sm text-zinc-400">
        <span>{p.me ? t.readers.yourProfile : ''}</span>
        <Link href="/u" className="text-zinc-400 hover:text-white">
          {t.readers.findReaders} →
        </Link>
      </p>

      {p.years.length > 0 && (
        <nav aria-label={t.readers.yearLinks} className="mb-10">
          {/* The latest year, big enough to be seen (Alex, 12-21: the small chips went unnoticed). */}
          <Link
            href={`/u/${p.reader.handle}/${p.years[0]}`}
            className="flex items-center justify-between gap-4 rounded-lg border border-emerald-700 bg-zinc-900 px-5 py-4 hover:border-emerald-500 transition-colors"
          >
            <span>
              <span className="block text-lg font-bold text-white">
                {t.readers.yearTitle(p.reader.name, p.years[0], p.me)}
              </span>
              <span className="block text-sm text-zinc-400">{t.readers.yearCtaSub}</span>
            </span>
            <span aria-hidden="true" className="text-emerald-400 text-xl">
              →
            </span>
          </Link>
          {p.years.length > 1 && (
            <p className="mt-3 flex flex-wrap items-center gap-2 text-sm text-zinc-400">
              {t.readers.otherYears}
              {p.years.slice(1).map((y) => (
                <Link
                  key={y}
                  href={`/u/${p.reader.handle}/${y}`}
                  className="rounded-md border border-zinc-700 px-2.5 py-1 text-zinc-300 hover:text-white hover:border-zinc-500"
                >
                  {y}
                </Link>
              ))}
            </p>
          )}
        </nav>
      )}

      <section className="mb-12">
        <h2 className="text-xs uppercase tracking-widest text-zinc-400 mb-4 font-bold">{t.readers.sections.current}</h2>
        {p.current ? (
          <ProfileEntries
            entries={profileEntries(p.current, ['playing', 'next'])}
            games={p.games}
            platforms={platforms}
            t={t}
          />
        ) : (
          hidden('current')
        )}
      </section>

      <section className="mb-12">
        <h2 className="text-xs uppercase tracking-widest text-zinc-400 mb-4 font-bold">
          {t.readers.sections.upcoming}
        </h2>
        {p.upcoming ? (
          <ProfileEntries
            entries={profileEntries(p.upcoming, ['backlog', 'wishlist'])}
            games={p.games}
            platforms={platforms}
            t={t}
          />
        ) : (
          hidden('upcoming')
        )}
      </section>

      <section>
        <h2 className="text-xs uppercase tracking-widest text-zinc-400 mb-4 font-bold">{t.readers.sections.history}</h2>
        {p.history ? (
          <>
            {!p.reviews && p.history.length > 0 && (
              <p className="mb-4 text-sm text-zinc-400">{t.readers.privateRatings}</p>
            )}
            <ProfileHistory runs={p.history} games={p.games} platforms={platforms} ratings={p.reviews} t={t} />
          </>
        ) : (
          hidden('history')
        )}
      </section>
    </div>
  )
}
