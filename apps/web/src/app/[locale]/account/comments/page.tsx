import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import Link from '@/components/LocaleLink'
import { currentUser } from '@clerk/nextjs/server'
import { getMessages, localHref, setRequestLocale } from '@/lib/i18n/server'
import { MyCommentList } from '@/components/MyCommentList'
import { fetchMyComments, profileFromUser, syncReader, type MyComments } from '@/lib/readers'
import { log } from '@/lib/log'

// The signed-in reader's comments, newest first, 20 at a time ("See more"
// loads the next ones: components/MyCommentList.tsx). Protected by the
// middleware (`/account(.*)`), personal: never cached, never indexed.
export const dynamic = 'force-dynamic'

type Params = { params: Promise<{ locale: string }> }

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  setRequestLocale((await params).locale)
  return { title: getMessages().account.myComments, robots: { index: false } }
}

export default async function MyCommentsPage({ params }: Params) {
  setRequestLocale((await params).locale)
  const t = getMessages()
  const user = await currentUser()
  if (!user) redirect(`${localHref('/sign-in')}?redirect_url=${localHref('/account/comments')}`)

  let list: MyComments | null = null
  try {
    await syncReader(profileFromUser(user))
    list = await fetchMyComments(user.id, 1)
  } catch (error) {
    log.warn('my comments page without reader data', { error })
  }

  return (
    <div className="max-w-3xl mx-auto px-4 py-12">
      <Link href="/account" className="text-sm text-zinc-400 hover:text-white">
        ← {t.account.backToAccount}
      </Link>
      <h1 className="mt-3 mb-6 text-2xl font-black tracking-tight text-white">
        {t.account.myComments}
        {list && list.total > 0 ? ` (${list.total})` : ''}
      </h1>
      {!list ? (
        <p className="text-zinc-400">{t.account.commentsUnavailable}</p>
      ) : list.total === 0 ? (
        <p className="text-zinc-400">{t.account.noComments}</p>
      ) : (
        <MyCommentList initial={list} />
      )}
    </div>
  )
}
