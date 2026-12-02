import type { Metadata } from 'next'
import { currentUser } from '@clerk/nextjs/server'
import Link from '@/components/LocaleLink'
import { ArticleCard } from '@/components/ArticleCard'
import { GameCard } from '@/components/GameCard'
import { GamesNav } from '@/components/GamesNav'
import { getMessages, localHref, setRequestLocale } from '@/lib/i18n/server'
import { fetchFollowedGames, type FollowedGame } from '@/lib/readers'
import { fetchArticles } from '@/lib/payload'
import type { Article } from '@akavish/types'
import { log } from '@/lib/log'

// "My games" (2026-12-02): the Games section's tab with the games the reader
// follows and their latest news, the same list as on /account, where nobody
// looked for it (a reader followed a game and didn't see what it did).
// Personal, so rendered per visit and never indexed; only this tab is: /games
// and /games/releases stay cached. Signed out, it says what it's for and
// offers to sign in.
export const dynamic = 'force-dynamic'

type Params = { params: Promise<{ locale: string }> }

/** Latest articles about the followed games, under them. */
const GAMES_NEWS = 12

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  setRequestLocale((await params).locale)
  return { title: getMessages().games.followedTitle, robots: { index: false } }
}

export default async function FollowedGamesPage({ params }: Params) {
  setRequestLocale((await params).locale)
  const t = getMessages()
  const user = await currentUser()

  let games: FollowedGame[] | null = null
  let news: Article[] = []
  if (user) {
    games = await fetchFollowedGames(user.id).catch((error) => {
      log.warn('followed games unavailable', { error })
      return null
    })
    if (games?.length) {
      news = (await fetchArticles({ gameIds: games.map((g) => g.id), limit: GAMES_NEWS }).catch(() => null))?.data ?? []
    }
  }

  return (
    <div className="max-w-7xl mx-auto px-4 py-12">
      <header className="mb-8">
        <h1 className="text-4xl font-black tracking-tight text-white">{t.games.title}</h1>
      </header>
      <GamesNav active="followed" />

      {!user ? (
        <div className="max-w-xl">
          <p className="text-zinc-300 mb-4">{t.games.followedSignedOut}</p>
          <a
            href={`${localHref('/sign-in')}?redirect_url=${encodeURIComponent(localHref('/games/followed'))}`}
            className="inline-flex px-4 py-2 rounded-md bg-emerald-700 text-on-accent text-sm font-semibold hover:bg-emerald-600 transition-colors"
          >
            {t.games.followedSignIn}
          </a>
        </div>
      ) : !games ? (
        <p className="text-zinc-400">{t.account.gamesUnavailable}</p>
      ) : games.length === 0 ? (
        <p className="text-zinc-400">
          {t.account.nothingFollowed(t.follow.follow)}{' '}
          <Link href="/games" className="text-emerald-400 underline underline-offset-2 hover:text-emerald-300">
            {t.games.libraryTab}
          </Link>
        </p>
      ) : (
        <>
          <p className="text-zinc-400 mb-6">{t.games.followedIntro}</p>
          <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mb-10">
            {games.map((g) => (
              <li key={g.id}>
                <GameCard slug={g.slug} name={g.name} cover={g.cover} />
              </li>
            ))}
          </ul>
          <h2 className="text-xl font-bold text-white mb-4">{t.account.gamesNews}</h2>
          {news.length === 0 ? (
            <p className="text-zinc-400">{t.account.noGamesNews}</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {news.map((a) => (
                <ArticleCard key={a.id} article={a} />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  )
}
