import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import Link from '@/components/LocaleLink'
import { currentUser } from '@clerk/nextjs/server'
import { getMessages, localHref, setRequestLocale } from '@/lib/i18n/server'
import { GameList } from '@/components/games/GameList'
import { BacklogSocial } from '@/components/readers/BacklogSocial'
import { fetchMyGames, profileFromUser, syncReader } from '@/lib/readers'
import { fetchAllPlatforms } from '@/lib/payload'
import type { MyGames } from '@/lib/my-games'
import type { PlatformInfo } from '@/lib/platforms'
import { log } from '@/lib/log'

// The reader's game list: En cours, Prochains, Backlog, Envies, and the
// history year by year (components/games/GameList.tsx; the CMS side is
// apps/cms/src/lib/game-list.ts). Protected by the middleware
// (`/account(.*)`), personal: never cached, never indexed.
export const dynamic = 'force-dynamic'

type Params = { params: Promise<{ locale: string }> }

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  setRequestLocale((await params).locale)
  return { title: getMessages().gameList.title, robots: { index: false } }
}

export default async function GameListPage({ params }: Params) {
  setRequestLocale((await params).locale)
  const t = getMessages()
  const user = await currentUser()
  if (!user) redirect(`${localHref('/sign-in')}?redirect_url=${localHref('/account/game-list')}`)

  let data: MyGames | null = null
  let platforms: PlatformInfo[] = []
  let handle: string | null = null
  try {
    handle = (await syncReader(profileFromUser(user))).handle ?? null
    ;[data, platforms] = await Promise.all([fetchMyGames(user.id), fetchAllPlatforms().catch(() => [])])
  } catch (error) {
    log.warn('game list page without reader data', { error })
  }

  return (
    <div className="max-w-4xl mx-auto px-4 py-12">
      <Link href="/account" className="text-sm text-zinc-400 hover:text-white">
        ← {t.account.backToAccount}
      </Link>
      <div className="mt-3 flex flex-wrap items-baseline justify-between gap-3">
        <h1 className="text-3xl font-black tracking-tight text-white">{t.gameList.title}</h1>
        <span className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {handle && (
            <>
              <Link href={`/u/${handle}`} className="font-semibold text-emerald-400 hover:text-emerald-300">
                {t.readers.seeProfile} →
              </Link>
              <Link href="/account/year" className="font-semibold text-emerald-400 hover:text-emerald-300">
                {t.readers.menuYear} →
              </Link>
            </>
          )}
          <Link href="/u" className="text-zinc-400 hover:text-white">
            {t.readers.findReaders}
          </Link>
        </span>
      </div>
      <p className="mt-2 mb-8 text-zinc-400">{t.gameList.intro}</p>
      {data ? (
        <>
          <GameList initial={data} platforms={platforms} />
          <BacklogSocial handle={handle} />
        </>
      ) : (
        <p className="text-zinc-400">{t.gameList.unavailable}</p>
      )}
    </div>
  )
}
