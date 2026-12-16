// The list itself, shared by page.tsx (page 1) and page/[n]/page.tsx (page
// n). The public URL stays `?page=N`: the proxy rewrites it to /page/N, so
// the page reads a path param instead of searchParams and can be cached.
import Image from 'next/image'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import type { Article } from '@akavish/types'
import { alternates } from '@/lib/i18n/metadata'
import { getMessages, setRequestLocale } from '@/lib/i18n/server'
import {
  fetchAllPlatforms,
  fetchGameBySlug,
  fetchArticles,
  fetchGameAchievements,
  fetchGameDlcs,
  fetchGameStats,
  TTB_MIN_COUNT,
} from '@/lib/payload'
import { blendTtb } from '@/lib/my-games'
import { GameReviews } from '@/components/games/GameReviews'
import { summarize } from '@/lib/achievements'
import { Achievements, TimeToBeat } from '@/components/game/GameDetails'
import { TAGS } from '@/lib/revalidate'
import { breadcrumbList } from '@/lib/structured-data'
import { JsonLd } from '@/components/JsonLd'
import { ArticleCard } from '@/components/ArticleCard'
import { ScoreBadge } from '@/components/ScoreBadge'
import { PAGE_SIZE, pagedTitle, pageHref, parsePage } from '@/lib/pagination'
import { Pagination } from '@/components/Pagination'
import Link from '@/components/LocaleLink'
import { FollowButton } from '@/components/FollowButton'
import { AddToList } from '@/components/games/AddToList'
import { ReleaseDate } from '@/components/ReleaseDate'
import { platformLabel, platformShort, sortPlatforms, type PlatformInfo } from '@/lib/platforms'


function CompanyLinks({ companies }: { companies: Array<{ slug: string; name: string }> }) {
  return (
    <>
      {companies.map((c, i) => (
        <span key={c.slug}>
          {i > 0 && ', '}
          <Link href={`/company/${c.slug}`} className="text-emerald-400 hover:text-emerald-300 underline-offset-2 hover:underline">
            {c.name}
          </Link>
        </span>
      ))}
    </>
  )
}

export async function listMetadata({
  params,
}: {
  params: Promise<{ locale: string; slug: string; n?: string }>
}): Promise<Metadata> {
  const { slug, locale: raw } = await params
  const locale = setRequestLocale(raw)
  const t = getMessages()
  const page = parsePage((await params).n) ?? 1
  const game = await fetchGameBySlug(slug).catch(() => null)
  if (!game) return { title: t.game.notFound }
  const description = t.game.description(game.name)
  const links = alternates(locale, pageHref(`/game/${slug}`, page))
  // A page a reader just added from IGDB (game lists) is bare until its
  // description is written: out of search engines until then, unless an
  // article is about it (same request as the page's list: cached once).
  const bare =
    !game.description &&
    (await fetchArticles({ gameId: game.id, page, limit: PAGE_SIZE, cacheTags: [TAGS.game(slug)] })
      .then((r) => r.total === 0)
      .catch(() => false))
  return {
    title: pagedTitle(game.name, page),
    description,
    alternates: links,
    ...(bare ? { robots: { index: false, follow: true } } : {}),
    openGraph: {
      title: game.name,
      description,
      url: links.canonical as string,
      images: game.cover ? [game.cover] : undefined,
    },
  }
}

export async function ListPage({
  params,
}: {
  params: Promise<{ locale: string; slug: string; n?: string }>
}) {
  const { slug, locale: raw } = await params
  const locale = setRequestLocale(raw)
  const t = getMessages()
  const page = parsePage((await params).n)
  if (page === null) notFound()

  const platforms: PlatformInfo[] = await fetchAllPlatforms().catch(() => [])
  let game
  try {
    game = await fetchGameBySlug(slug)
  } catch {
    game = null
  }
  if (!game) notFound()

  let articles: Article[] = []
  let totalPages = 1
  try {
    const result = await fetchArticles({ gameId: game.id, page, limit: PAGE_SIZE, cacheTags: [TAGS.game(slug)] })
    articles = result.data
    totalPages = result.totalPages
  } catch {
    // Game still renders even if the article list fails.
  }

  // Past the last page (or a later page of an empty list): no such URL.
  if (page > 1 && page > totalPages) notFound()

  // Time to beat and achievements: on the first page only (lib/game-details in the CMS).
  const achievements =
    page === 1 ? summarize(await fetchGameAchievements(game.id, slug).catch(() => []), locale) : null
  // IGDB's time to beat and Akavish players' finished playthroughs together (game lists V2).
  const [stats, dlcs, reviews] =
    page === 1
      ? await Promise.all([
          fetchGameStats(game.id, slug).catch(() => null),
          fetchGameDlcs(game.id, slug).catch(() => []),
          // Our own review of it, if we wrote one (2026-12-16, Alex: "the only way to
          // find it was the news list"): its main game first.
          fetchArticles({ gameId: game.id, category: 'review', limit: 5, cacheTags: [TAGS.game(slug)] })
            .then((r) => r.data)
            .catch(() => [] as Article[]),
        ])
      : [null, [], [] as Article[]]
  const ourReview = reviews.find((a) => a.game?.id === game.id) ?? reviews[0]
  const ourRuns = (stats?.mainRuns ?? 0) + (stats?.extrasRuns ?? 0) + (stats?.completeRuns ?? 0)
  const blended = page === 1 ? blendTtb(game.timeToBeat ?? null, stats) : null
  // With the DLC: only Akavish's players have it (IGDB doesn't).
  const dlcHours = stats?.withDlcRuns ? (stats.withDlc ?? null) : null
  const ttb =
    blended && blended.count >= TTB_MIN_COUNT
      ? blended
      : dlcHours
        ? { main: null, extras: null, complete: null, count: ourRuns }
        : undefined

  return (
    <div className="max-w-7xl mx-auto px-4 py-12">
      <JsonLd data={breadcrumbList([{ name: t.games.title, path: '/games' }, { name: game.name, path: `/game/${slug}` }], locale)} />
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'VideoGame',
          name: game.name,
          ...(game.cover ? { image: game.cover } : {}),
          ...(game.platforms.length ? { gamePlatform: game.platforms.map((p) => platformLabel(p, platforms)) } : {}),
          ...(game.genre.length ? { genre: game.genre } : {}),
          ...(game.developers.length ? { author: game.developers.map((c) => ({ '@type': 'Organization', name: c.name })) } : {}),
          ...(game.publishers.length ? { publisher: game.publishers.map((c) => ({ '@type': 'Organization', name: c.name })) } : {}),
          ...(game.releases[0]?.precision === 'day' && game.releases[0].date ? { datePublished: game.releases[0].date } : {}),
          ...(game.description ? { description: game.description } : {}),
        }}
      />
      <header className="flex flex-col sm:flex-row gap-6 mb-10">
        {game.cover && (
          // Landscape: covers are key art or stills from official trailers.
          <div className="relative w-full sm:w-80 aspect-video bg-zinc-800 rounded-lg overflow-hidden shrink-0">
            <Image
              src={game.cover}
              alt={game.name}
              fill
              sizes="(max-width: 640px) 100vw, 320px"
              className="object-cover"
            />
          </div>
        )}
        <div className="space-y-4 min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-4xl font-black tracking-tight text-white">{game.name}</h1>
            <FollowButton gameId={game.id} />
            <AddToList
              gameId={game.id}
              gameName={game.name}
              firstRelease={game.releases[0]}
              gamePlatforms={game.platforms}
              platforms={platforms}
            />
          </div>
          {(game.platforms.length > 0 || game.genre.length > 0) && (
            <div className="flex flex-wrap gap-2">
              {game.platforms.map((p) => (
                <Link
                  key={p}
                  href={`/platform/${p}`}
                  className="px-2.5 py-1 rounded-full border border-emerald-800 text-xs font-medium text-emerald-400 hover:border-emerald-500 hover:text-emerald-300 transition-colors"
                >
                  {platformShort(p, platforms)}
                </Link>
              ))}
              {game.genre.map((g) => (
                <Link
                  key={g}
                  href={`/games?genre=${encodeURIComponent(g)}`}
                  className="px-2.5 py-1 rounded-full border border-zinc-800 text-xs text-zinc-400 hover:border-zinc-600 hover:text-white transition-colors"
                >
                  {g}
                </Link>
              ))}
            </div>
          )}
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
            {game.developers.length > 0 && (
              <>
                <dt className="text-zinc-400">{t.game.developers(game.developers.length)}</dt>
                <dd className="text-zinc-200">
                  <CompanyLinks companies={game.developers} />
                </dd>
              </>
            )}
            {game.publishers.length > 0 && (
              <>
                <dt className="text-zinc-400">{t.game.publishers(game.publishers.length)}</dt>
                <dd className="text-zinc-200">
                  <CompanyLinks companies={game.publishers} />
                </dd>
              </>
            )}
            <dt className="text-zinc-400">{t.game.releases}</dt>
            <dd className="text-zinc-200">
              {game.releases.length === 0 ? (
                t.game.tba
              ) : (
                <ul className="space-y-0.5">
                  {game.releases.map((r, i) => (
                    <li key={i}>
                      <ReleaseDate release={r} />
                      {r.platforms.length > 0 && (
                        <span className="text-zinc-400">
                          {' · '}
                          {sortPlatforms(r.platforms, platforms).map((p, j) => (
                            <span key={p}>
                              {j > 0 && ', '}
                              <Link href={`/platform/${p}`} className="hover:text-emerald-400 underline-offset-2 hover:underline">
                                {platformShort(p, platforms)}
                              </Link>
                            </span>
                          ))}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </dd>
          </dl>
          {game.parent && (
            <p className="text-sm text-zinc-400">
              {t.game.dlcOf}{' '}
              <Link href={`/game/${game.parent.slug}`} className="text-emerald-400 hover:text-emerald-300 underline-offset-2 hover:underline">
                {game.parent.name}
              </Link>
            </p>
          )}
          {game.description && page === 1 && <p className="max-w-3xl text-zinc-300 leading-relaxed">{game.description}</p>}
          {dlcs.length > 0 && (
            <div className="text-sm">
              <span className="text-zinc-400">{t.game.dlcs} </span>
              {dlcs.map((d, i) => (
                <span key={d.slug}>
                  {i > 0 && ', '}
                  <Link href={`/game/${d.slug}`} className="text-emerald-400 hover:text-emerald-300 underline-offset-2 hover:underline">
                    {d.name}
                  </Link>
                </span>
              ))}
            </div>
          )}
        </div>
      </header>

      {ourReview && (
        <Link
          href={`/article/${ourReview.slug}`}
          className="group mb-6 flex items-center gap-5 rounded-lg border border-zinc-800 bg-zinc-900 p-5 hover:border-emerald-700 transition-colors"
        >
          {typeof ourReview.score === 'number' && <ScoreBadge score={ourReview.score} size="lg" />}
          <span className="min-w-0 flex-1">
            <span className="block text-xs uppercase tracking-widest text-zinc-400 font-bold">{t.game.ourReview}</span>
            <span className="mt-1 block text-lg font-bold text-white group-hover:text-emerald-400 transition-colors">
              {ourReview.title}
            </span>
            {ourReview.excerpt && <span className="mt-1 block text-sm text-zinc-400 line-clamp-2">{ourReview.excerpt}</span>}
          </span>
          <span className="hidden sm:block shrink-0 text-sm text-emerald-400">{t.game.readReview} →</span>
        </Link>
      )}

      {(ttb || achievements) && (
        <div className={`mb-12 grid gap-4 ${ttb && achievements ? 'lg:grid-cols-[1fr_2fr]' : ''} items-start`}>
          {ttb && (
            <TimeToBeat ttb={ttb} dlc={dlcHours} source={{ igdb: game.timeToBeat?.count ?? 0, ours: ourRuns }} t={t} />
          )}
          {achievements && <Achievements summary={achievements} gameId={game.id} slug={slug} t={t} />}
        </div>
      )}

      {page === 1 && <GameReviews gameId={game.id} platforms={platforms} />}

      <h2 className="text-xs uppercase tracking-widest text-zinc-400 mb-6 font-bold">{t.game.coverage}</h2>
      {articles.length === 0 ? (
        <p className="text-zinc-400">{t.game.none}</p>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {articles.map((article) => (
              <ArticleCard key={article.id} article={article} />
            ))}
          </div>
          <Pagination basePath={`/game/${slug}`} page={page} totalPages={totalPages} />
        </>
      )}
      {page === 1 && (game.description || ttb || achievements) && (
        <p className="mt-12 text-xs text-zinc-500">
          {t.game.sources.split('IGDB.com')[0]}
          <a href="https://www.igdb.com" rel="noopener" target="_blank" className="underline-offset-2 hover:underline">
            IGDB.com
          </a>
          {t.game.sources.split('IGDB.com')[1]}
        </p>
      )}
    </div>
  )
}
