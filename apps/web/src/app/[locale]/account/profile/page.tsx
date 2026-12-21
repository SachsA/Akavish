import { redirect } from 'next/navigation'
import { currentUser } from '@clerk/nextjs/server'
import { localHref, setRequestLocale } from '@/lib/i18n/server'
import { profileFromUser, syncReader } from '@/lib/readers'
import { log } from '@/lib/log'

// "Mon profil" in the avatar menu (2026-12-21): the signed-in reader's own
// public profile, /u/<handle>. Without a public name, Mon backlog says how to
// get one. Protected by the middleware (`/account(.*)`).
export const dynamic = 'force-dynamic'

export default async function MyProfile({ params }: { params: Promise<{ locale: string }> }) {
  setRequestLocale((await params).locale)
  const user = await currentUser()
  if (!user) redirect(`${localHref('/sign-in')}?redirect_url=${localHref('/account/profile')}`)
  let handle: string | null = null
  try {
    handle = (await syncReader(profileFromUser(user))).handle ?? null
  } catch (error) {
    log.warn('my profile: reader unavailable', { error })
  }
  redirect(localHref(handle ? `/u/${handle}` : '/account/game-list'))
}
