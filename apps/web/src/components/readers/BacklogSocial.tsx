'use client'

import { useEffect, useState } from 'react'
import Link from '../LocaleLink'
import { RoleBadge } from '../RoleBadge'
import { useI18n } from '../I18nProvider'
import { FollowReaderButton } from './FollowReaderButton'
import type { FollowPerson, SimilarReader } from '@/lib/my-games'

const tabClass = (on: boolean) =>
  `px-3 py-1.5 text-sm font-semibold rounded-md ${on ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:text-white'}`

/**
 * Mon backlog: the reader's profile link, their followers and follows
 * (friends first), and readers with the same games to follow (CMS
 * lib/reader-social.ts). Loaded after the page.
 */
export function BacklogSocial({ handle }: { handle: string | null }) {
  const { t } = useI18n()
  const [tab, setTab] = useState<'followers' | 'following'>('followers')
  const [lists, setLists] = useState<{ followers: FollowPerson[]; following: FollowPerson[] } | null>(null)
  const [similar, setSimilar] = useState<SimilarReader[] | null>(null)

  useEffect(() => {
    if (!handle) return
    fetch('/api/reader-follows')
      .then((r) => (r.ok ? r.json() : Promise.reject(r)))
      .then(setLists)
      .catch(() => setLists({ followers: [], following: [] }))
    fetch('/api/readers/similar')
      .then((r) => (r.ok ? r.json() : Promise.reject(r)))
      .then((d: { readers: SimilarReader[] }) => setSimilar(d.readers))
      .catch(() => setSimilar([]))
  }, [handle])

  if (!handle)
    return (
      <section className="mt-12 rounded-lg border border-zinc-800 p-4">
        <h2 className="text-base font-bold text-white">{t.readers.social}</h2>
        <p className="mt-1 text-sm text-zinc-400">{t.readers.noHandle}</p>
      </section>
    )

  const people = lists?.[tab] ?? []
  return (
    <section className="mt-12 rounded-lg border border-zinc-800 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-bold text-white">{t.readers.social}</h2>
        <div className="flex flex-wrap gap-3 text-sm">
          <Link href={`/u/${handle}`} className="text-emerald-400 hover:text-emerald-300 font-semibold">
            {t.readers.seeProfile}
          </Link>
          <Link href="/u" className="text-zinc-400 hover:text-white">
            {t.readers.findReaders}
          </Link>
        </div>
      </div>

      <div role="tablist" className="mt-4 flex gap-1">
        {(['followers', 'following'] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            className={tabClass(tab === k)}
            onClick={() => setTab(k)}
          >
            {k === 'followers' ? t.readers.followersTab : t.readers.followingTab}
            {lists && <span className="ml-1.5 text-zinc-500">{lists[k].length}</span>}
          </button>
        ))}
      </div>
      <div role="tabpanel" className="mt-3">
        {lists && !people.length && (
          <p className="text-sm text-zinc-400">{tab === 'followers' ? t.readers.noFollowers : t.readers.noFollowing}</p>
        )}
        <ul className="flex flex-wrap gap-2">
          {people.map((r) => (
            <li key={r.handle}>
              <Link
                href={`/u/${r.handle}`}
                rel="nofollow"
                className="inline-flex items-center gap-1.5 rounded-full border border-zinc-800 px-3 py-1 text-sm text-zinc-200 hover:border-zinc-600 hover:text-white"
              >
                {r.name}
                <RoleBadge role={r.role} />
                {r.friend && <span className="text-xs text-emerald-400">{t.readers.friendTag}</span>}
              </Link>
            </li>
          ))}
        </ul>
      </div>

      <h3 className="mt-6 text-sm font-bold text-white">{t.readers.similarTitle}</h3>
      {similar && !similar.length && <p className="mt-1 text-sm text-zinc-400">{t.readers.similarNone}</p>}
      <ul className="mt-2 divide-y divide-zinc-800">
        {(similar ?? []).map((r) => (
          <li key={r.handle} className="flex flex-wrap items-center gap-3 py-2.5">
            <div className="min-w-0 flex-1">
              <Link
                href={`/u/${r.handle}`}
                rel="nofollow"
                className="font-semibold text-zinc-100 hover:text-emerald-400"
              >
                {r.name}
              </Link>{' '}
              <RoleBadge role={r.role} />
              <p className="text-xs text-zinc-400">
                {t.readers.shared(r.shared)}
                {r.sample.length > 0 && ` · ${r.sample.join(', ')}`}
              </p>
            </div>
            <FollowReaderButton
              handle={r.handle}
              name={r.name}
              following={r.following}
              followedBy={lists?.followers.some((f) => f.handle === r.handle) ?? false}
              small
            />
          </li>
        ))}
      </ul>
    </section>
  )
}
