'use client'

import { SignInButton, useAuth } from '@clerk/nextjs'
import { useState } from 'react'
import { useI18n } from '../I18nProvider'
import { readerMessage } from '@/lib/reader-messages'

const base =
  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border text-sm font-medium transition-colors disabled:opacity-60'
const idle = 'border-emerald-700 bg-emerald-600 text-white hover:bg-emerald-500'
const on = 'border-zinc-700 text-zinc-300 hover:text-white hover:border-zinc-500'

/**
 * "Follow" on a reader's profile (and in the lists of readers): no approval,
 * following each other makes friends (CMS lib/reader-social.ts). The state
 * comes from the page (profiles are never cached). Signed out, it opens
 * Clerk's sign-in.
 */
export function FollowReaderButton({
  handle,
  name,
  following: initial,
  followedBy,
  small = false,
  onChange,
}: {
  handle: string
  name: string
  following: boolean
  followedBy: boolean
  small?: boolean
  onChange?: (following: boolean) => void
}) {
  const { t, locale } = useI18n()
  const { isLoaded, isSignedIn } = useAuth()
  const [following, setFollowing] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const size = small ? ' px-2.5 py-1 text-xs' : ''

  if (!isLoaded || !isSignedIn) {
    const button = (
      <button type="button" className={`${base} ${idle}${size}`} disabled={!isLoaded}>
        {t.readers.follow}
      </button>
    )
    return isLoaded ? <SignInButton mode="modal">{button}</SignInButton> : button
  }

  async function toggle() {
    if (busy) return
    const next = !following
    setBusy(true)
    setError(null)
    setFollowing(next)
    try {
      const res = await fetch(
        next ? '/api/reader-follows' : `/api/reader-follows?handle=${encodeURIComponent(handle)}`,
        next
          ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ handle }) }
          : { method: 'DELETE' }
      )
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(readerMessage(data.code, locale))
      }
      onChange?.(next)
    } catch (err) {
      setFollowing(!next)
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const label = following
    ? followedBy
      ? t.readers.friendsButton
      : t.readers.followingButton
    : followedBy
      ? t.readers.followBack
      : t.readers.follow
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button
        type="button"
        className={`${base} ${following ? on : idle}${size}`}
        onClick={toggle}
        disabled={busy}
        aria-pressed={following}
        title={following ? t.readers.unfollow(name) : undefined}
      >
        {following && <span aria-hidden>✓</span>}
        {label}
      </button>
      {error && (
        <span role="status" className="text-xs text-danger">
          {error}
        </span>
      )}
    </span>
  )
}
