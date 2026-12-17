'use client'

// The players' rating and reviews on a game page (game lists V2,
// 2026-12-16; CMS lib/game-reviews.ts). The average counts every reader's
// latest rating; the written reviews are those of readers who show them to
// everyone, newest first, 10 at a time. Like comments: Report once (spam,
// harassment, illegal, other), Owner / Admin / Mod hide and restore. A review
// with spoilers stays folded until opened. The page is cached for everyone:
// this part is asked once loaded.

import { SignInButton, useAuth } from '@clerk/nextjs'
import { useCallback, useEffect, useState } from 'react'
import Link from '../LocaleLink'
import { useI18n } from '../I18nProvider'
import { RoleBadge } from '../RoleBadge'
import { ReportForm } from '../Comments'
import { platformShort, type PlatformInfo } from '@/lib/platforms'
import type { GameReview, GameReviews as Reviews } from '@/lib/my-games'
import { linkButton, useListApi } from './shared'

export function GameReviews({ gameId, platforms }: { gameId: string; platforms: PlatformInfo[] }) {
  const { t } = useI18n()
  const { isSignedIn, isLoaded } = useAuth()
  const ask = useListApi()
  const [data, setData] = useState<Reviews | null>(null)
  const [failed, setFailed] = useState(false)
  const [more, setMore] = useState(false)

  const load = useCallback(
    async (page: number) => {
      const next = await ask<Reviews>(`/api/game-reviews?game=${encodeURIComponent(gameId)}&page=${page}`)
      setData((before) => (page > 1 && before ? { ...next, reviews: [...before.reviews, ...next.reviews] } : next))
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [gameId]
  )

  // Asked at once (anyone can read), again once signed in (rights, reports).
  useEffect(() => {
    let cancelled = false
    ask<Reviews>(`/api/game-reviews?game=${encodeURIComponent(gameId)}&page=1`)
      .then((d) => !cancelled && setData(d))
      .catch(() => !cancelled && setFailed(true))
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameId, isSignedIn])

  if (failed) return null
  const stats = data?.stats
  return (
    <section id="reviews" className="mb-12 scroll-mt-24">
      <div className="flex flex-wrap items-end justify-between gap-4 mb-4">
        <h2 className="text-xs uppercase tracking-widest text-zinc-400 font-bold">{t.gameReviews.title}</h2>
      </div>
      <div className="rounded-lg border border-zinc-800 bg-zinc-900 p-5">
        {!data ? (
          <p className="text-sm text-zinc-500">…</p>
        ) : stats?.ratingCount ? (
          <p className="flex items-baseline gap-3">
            <span className="text-4xl font-black text-white">{t.gameList.ratingOf(stats.ratingAvg ?? 0)}</span>
            <span className="text-sm text-zinc-400">{t.gameReviews.ratings(stats.ratingCount)}</span>
          </p>
        ) : (
          <p className="text-sm text-zinc-400">{t.gameReviews.none}</p>
        )}
        <p className="mt-2 text-xs text-zinc-500">
          {t.gameReviews.how}{' '}
          {!isSignedIn && isLoaded && (
            <SignInButton mode="modal">
              <button type="button" className="text-emerald-400 underline underline-offset-2">
                {t.gameReviews.signIn}
              </button>
            </SignInButton>
          )}
        </p>
      </div>

      {data && data.reviews.length > 0 && (
        <ul className="mt-4 space-y-3">
          {data.reviews.map((r) => (
            <ReviewItem
              key={r.id}
              review={r}
              platforms={platforms}
              canReport={!!isSignedIn && !r.mine}
              canModerate={data.viewer?.canModerate === true}
              onChanged={() => load(1).catch(() => {})}
            />
          ))}
        </ul>
      )}
      {data && data.page < data.pages && (
        <button
          type="button"
          className="mt-4 text-sm text-emerald-400 hover:text-emerald-300"
          disabled={more}
          onClick={async () => {
            setMore(true)
            await load(data.page + 1).catch(() => {})
            setMore(false)
          }}
        >
          {more ? '…' : t.gameReviews.more(data.total - data.reviews.length)}
        </button>
      )}
    </section>
  )
}

function ReviewItem({
  review: r,
  platforms,
  canReport,
  canModerate,
  onChanged,
}: {
  review: GameReview
  platforms: PlatformInfo[]
  canReport: boolean
  canModerate: boolean
  onChanged: () => void
}) {
  const { t } = useI18n()
  const ask = useListApi()
  const [open, setOpen] = useState(!r.spoilers)
  const [reporting, setReporting] = useState(false)
  const [reported, setReported] = useState(r.reported)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const details = [
    t.gameList.outcomes[r.outcome],
    r.kind ? t.gameList.kinds[r.kind] : null,
    r.platform ? platformShort(r.platform, platforms) : null,
    t.gameList.hoursValue(r.hours),
    r.withDlc && r.dlcHours ? t.gameList.dlcRun(t.gameList.hoursValue(r.dlcHours)) : null,
    r.year,
  ].filter(Boolean)

  async function moderate(action: 'hide' | 'restore') {
    setBusy(true)
    setError(null)
    try {
      await ask('/api/game-reviews/moderate', { method: 'POST', body: { runId: r.id, action } })
      onChanged()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <li
      id={`review-${r.id}`}
      className={`rounded-lg border border-zinc-800 p-4 scroll-mt-24 ${r.hidden ? 'opacity-60' : ''}`}
    >
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        {r.author.handle ? (
          <Link href={`/u/${r.author.handle}`} rel="nofollow" className="font-semibold text-zinc-100 hover:text-emerald-400">
            {r.author.name}
          </Link>
        ) : (
          <span className="font-semibold text-zinc-100">{r.author.name}</span>
        )}
        <RoleBadge role={r.author.role} />
        <span className="text-sm font-bold text-white">{t.gameList.ratingOf(r.rating)}</span>
        <span className="text-xs text-zinc-400">{details.join(' · ')}</span>
      </div>
      {r.hidden && <p className="mt-1 text-xs text-danger">{t.gameReviews.hidden}</p>}
      {r.onlyMe && <p className="mt-1 text-xs text-zinc-500">{t.gameReviews.onlyMe}</p>}
      {open ? (
        <p className="mt-2 text-sm text-zinc-300 whitespace-pre-line">{r.review}</p>
      ) : (
        <button
          type="button"
          className="mt-2 text-sm text-zinc-400 underline underline-offset-2"
          onClick={() => setOpen(true)}
        >
          {t.gameList.showReview}
        </button>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-3">
        {r.mine && (
          <Link href="/account/game-list" className={linkButton}>
            {t.gameReviews.yours}
          </Link>
        )}
        {canReport && (
          <button type="button" className={linkButton} onClick={() => setReporting((v) => !v)} disabled={reported}>
            {reported ? t.comments.reported : t.comments.report}
          </button>
        )}
        {canModerate && (
          <button
            type="button"
            className={linkButton}
            disabled={busy}
            onClick={() => moderate(r.hidden ? 'restore' : 'hide')}
          >
            {r.hidden ? t.gameReviews.restore : t.gameReviews.hide}
          </button>
        )}
      </div>
      {error && (
        <p role="status" className="mt-2 text-sm text-danger">
          {error}
        </p>
      )}
      {reporting && (
        <ReportForm
          commentId={r.id}
          url="/api/game-reviews/report"
          idKey="runId"
          onDone={() => {
            setReporting(false)
            setReported(true)
          }}
          onCancel={() => setReporting(false)}
        />
      )}
    </li>
  )
}
