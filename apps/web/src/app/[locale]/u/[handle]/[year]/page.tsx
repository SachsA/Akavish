import type { Metadata } from 'next'
import Image from 'next/image'
import { notFound } from 'next/navigation'
import { cache } from 'react'
import { auth } from '@clerk/nextjs/server'
import Link from '@/components/LocaleLink'
import { YearShare } from '@/components/readers/YearShare'
import { getMessages, setRequestLocale } from '@/lib/i18n/server'
import { fetchReaderYear, yearImageUrl } from '@/lib/readers'
import { fetchAllPlatforms } from '@/lib/payload'
import { platformShort } from '@/lib/platforms'
import type { YearPage } from '@/lib/my-games'
import { log } from '@/lib/log'

// "Mon année" (game lists V3, 2026-12-17): a reader's year in games, from
// their finished and dropped playthroughs (CMS lib/reader-social.ts,
// yearStats). Shown when their history is visible to this viewer; ratings
// only when their ratings are. The share image is drawn by the CMS
// (src/social/year-card.tsx). Per viewer: never cached, never indexed.
export const dynamic = 'force-dynamic'

type Params = { params: Promise<{ locale: string; handle: string; year: string }> }

const load = cache(async (handle: string, year: string, viewer: string | null): Promise<YearPage | null> => {
  const y = Number(year)
  if (!/^[a-z0-9-]{1,40}$/.test(handle) || !/^\d{4}$/.test(year) || y < 1970) return null
  try {
    return await fetchReaderYear(handle, y, viewer)
  } catch (error) {
    log.warn('reader year unavailable', { handle, year, error })
    throw error
  }
})

const num = (n: number, locale: string) =>
  n.toLocaleString(locale === 'fr' ? 'fr-FR' : 'en-US', { maximumFractionDigits: 1 })

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { locale: raw, handle, year } = await params
  const locale = setRequestLocale(raw)
  const t = getMessages()
  const { userId } = await auth()
  const p = await load(handle, year, userId).catch(() => null)
  if (!p) return { title: t.readers.yearCard(Number(year) || 0), robots: { index: false, follow: false } }
  const s = p.stats
  const title = t.readers.yearTitle(p.reader.name, s.year, false)
  const description = t.readers.yearDescription(p.reader.name, s.year, s.finished, num(s.hours, locale))
  // The picture's URL changes with the year's numbers (Discord and X keep images by URL).
  const image = yearImageUrl(p.reader.handle, s.year, locale, false, `${s.finished}-${s.dropped}-${s.hours}`)
  return {
    title,
    description,
    robots: { index: false, follow: false },
    openGraph: { title, description, images: [{ url: image, width: 1200, height: 630 }] },
    twitter: { card: 'summary_large_image', title, description, images: [image] },
  }
}

export default async function ReaderYear({ params }: Params) {
  const { locale: raw, handle, year } = await params
  const locale = setRequestLocale(raw)
  const t = getMessages()
  const { userId } = await auth()
  const [p, platforms] = await Promise.all([load(handle, year, userId), fetchAllPlatforms().catch(() => [])])
  if (!p) notFound()
  const s = p.stats
  const title = t.readers.yearTitle(p.reader.name, s.year, p.me)
  const figures = [
    { value: String(s.finished), label: t.readers.finished },
    { value: num(s.hours, locale), label: t.readers.hours },
    ...(p.ratings && s.avgRating != null
      ? [{ value: `${num(s.avgRating, locale)}/10`, label: t.readers.average }]
      : []),
    ...(s.dropped ? [{ value: String(s.dropped), label: t.readers.dropped }] : []),
    ...(p.ratings && s.reviews ? [{ value: String(s.reviews), label: t.readers.reviewsWritten }] : []),
  ]
  const month = (m: number) => {
    const name = new Date(Date.UTC(s.year, m, 1)).toLocaleDateString(locale === 'fr' ? 'fr-FR' : 'en-US', {
      month: 'long',
      timeZone: 'UTC',
    })
    return name.charAt(0).toUpperCase() + name.slice(1)
  }
  const highlights = [
    s.platform ? { label: t.readers.favouritePlatform, value: platformShort(s.platform.slug, platforms) } : null,
    s.longest && p.games[s.longest.game]
      ? {
          label: t.readers.longest,
          value: `${p.games[s.longest.game].name} (${t.gameList.hoursValue(s.longest.hours)})`,
        }
      : null,
    s.bestMonth != null
      ? {
          label: t.readers.busiestMonth,
          value: `${month(s.bestMonth)} (${t.readers.gamesFinished(s.months[s.bestMonth])})`,
        }
      : null,
  ].filter((x): x is { label: string; value: string } => !!x)
  const top = p.ratings ? s.top : []
  // Downloaded from our own domain (a link to the CMS only opened a tab).
  const image = `/api/year-image?${new URLSearchParams({ handle: p.reader.handle, year: String(s.year), locale })}`

  return (
    <div className="max-w-5xl mx-auto px-4 py-12">
      <Link href={`/u/${p.reader.handle}`} className="text-sm text-zinc-400 hover:text-white">
        {t.readers.backToProfile(p.reader.name)}
      </Link>
      <h1 className="mt-3 text-4xl sm:text-5xl font-black tracking-tight text-white">{title}</h1>

      <dl className="mt-8 flex flex-wrap gap-x-10 gap-y-4">
        {figures.map((f) => (
          <div key={f.label} className="flex flex-col-reverse">
            <dt className="text-sm text-zinc-400">{f.label}</dt>
            <dd className="text-4xl font-black text-white">{f.value}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-6">
        <YearShare title={title} image={image} />
      </div>

      {top.length > 0 && (
        <section className="mt-12">
          <h2 className="text-xs uppercase tracking-widest text-emerald-400 mb-4 font-bold">{t.readers.top3}</h2>
          <ol className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {top.map((x, i) => {
              const g = p.games[x.game]
              if (!g) return null
              return (
                <li key={x.game} className="rounded-lg border border-zinc-800 overflow-hidden">
                  <span className="relative block aspect-video bg-zinc-800">
                    {g.cover && (
                      <Image
                        src={g.cover}
                        alt=""
                        fill
                        sizes="(min-width: 640px) 33vw, 100vw"
                        className="object-cover"
                      />
                    )}
                    <span className="absolute left-2 top-2 rounded bg-zinc-950/85 px-2 py-0.5 text-lg font-black text-white">
                      {i + 1}
                    </span>
                  </span>
                  <span className="flex items-baseline justify-between gap-3 p-3">
                    <Link
                      href={`/game/${g.slug}`}
                      className="font-semibold text-zinc-100 hover:text-emerald-400 line-clamp-1"
                    >
                      {g.name}
                    </Link>
                    <span className="text-lg font-black text-emerald-400">{num(x.rating, locale)}</span>
                  </span>
                </li>
              )
            })}
          </ol>
        </section>
      )}

      {highlights.length > 0 && (
        <dl className="mt-10 grid grid-cols-1 sm:grid-cols-3 gap-4">
          {highlights.map((h) => (
            <div key={h.label} className="rounded-lg border border-zinc-800 p-4">
              <dt className="text-xs uppercase tracking-widest text-zinc-400 font-bold">{h.label}</dt>
              <dd className="mt-1 font-semibold text-zinc-100">{h.value}</dd>
            </div>
          ))}
        </dl>
      )}

      {s.finishedGames.length > 0 && (
        <section className="mt-12">
          <h2 className="text-xs uppercase tracking-widest text-zinc-400 mb-4 font-bold">{t.readers.finishedGames}</h2>
          <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {s.finishedGames.map((x, i) => {
              const g = p.games[x.game]
              if (!g) return null
              return (
                <li key={`${x.game}-${i}`}>
                  <Link href={`/game/${g.slug}`} className="group block">
                    <span className="relative block aspect-video rounded-md bg-zinc-800 overflow-hidden">
                      {g.cover && (
                        <Image
                          src={g.cover}
                          alt=""
                          fill
                          sizes="(min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw"
                          className="object-cover"
                        />
                      )}
                      {p.ratings && x.rating != null && (
                        <span className="absolute right-1.5 bottom-1.5 rounded bg-zinc-950/85 px-1.5 py-0.5 text-sm font-black text-white">
                          {num(x.rating, locale)}
                        </span>
                      )}
                    </span>
                    <span className="mt-1 block text-sm font-semibold text-zinc-200 group-hover:text-emerald-400 line-clamp-1">
                      {g.name}
                    </span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {p.years.length > 1 && (
        <nav aria-label={t.readers.otherYears} className="mt-12 flex flex-wrap items-center gap-2">
          <span className="text-sm text-zinc-400">{t.readers.otherYears}</span>
          {p.years
            .filter((y) => y !== s.year)
            .map((y) => (
              <Link
                key={y}
                href={`/u/${p.reader.handle}/${y}`}
                className="rounded-md border border-zinc-700 px-2.5 py-1 text-sm text-zinc-300 hover:text-white hover:border-zinc-500"
              >
                {y}
              </Link>
            ))}
        </nav>
      )}
    </div>
  )
}
