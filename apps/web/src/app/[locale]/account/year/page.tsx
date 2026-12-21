import { redirect } from 'next/navigation'
import { currentUser } from '@clerk/nextjs/server'
import { localHref, setRequestLocale } from '@/lib/i18n/server'
import { fetchReaderProfile, profileFromUser, syncReader } from '@/lib/readers'
import { log } from '@/lib/log'

// "Mon année" in the avatar menu (2026-12-21): the signed-in reader's latest
// year in games (/u/<handle>/<year>), else their profile. Protected by the
// middleware (`/account(.*)`).
export const dynamic = 'force-dynamic'

export default async function MyYear({ params }: { params: Promise<{ locale: string }> }) {
  setRequestLocale((await params).locale)
  const user = await currentUser()
  if (!user) redirect(`${localHref('/sign-in')}?redirect_url=${localHref('/account/year')}`)
  let target = '/account/game-list'
  try {
    const handle = (await syncReader(profileFromUser(user))).handle
    if (handle) {
      const p = await fetchReaderProfile(handle, user.id)
      target = p?.years.length ? `/u/${handle}/${p.years[0]}` : `/u/${handle}`
    }
  } catch (error) {
    log.warn('my year: reader unavailable', { error })
  }
  redirect(localHref(target))
}
