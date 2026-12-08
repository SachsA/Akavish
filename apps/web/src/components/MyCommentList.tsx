'use client'

// The reader's own comments, newest first (/account/comments, and the 3
// latest on /account): the article, the date, the text (3 lines, "Read more"),
// likes and replies, "See in the discussion" (the comment's anchor in the
// article), Delete. 20 at a time: "See more" adds the next 20
// (/api/comments/mine). A comment hidden by a moderator is shown to its
// author only, with a note.

import { useState } from 'react'
import Link from './LocaleLink'
import { DateText } from './DateText'
import { useI18n } from './I18nProvider'
import type { MyComment, MyComments } from '@/lib/readers'

/** Long enough to be cut at 3 lines. */
const isLong = (body: string) => body.length > 220 || body.split('\n').length > 3

function Item({ c, onDeleted }: { c: MyComment; onDeleted: () => void }) {
  const { t, locale } = useI18n()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const title = locale === 'fr' && c.article.titleFr ? c.article.titleFr : c.article.title
  const href = `/article/${c.article.slug}#comment-${c.id}`

  async function remove() {
    if (!window.confirm(t.comments.confirmDeleteOwn)) return
    setBusy(true)
    setFailed(false)
    const res = await fetch(`/api/comments?id=${c.id}`, { method: 'DELETE' }).catch(() => null)
    setBusy(false)
    if (res?.ok) onDeleted()
    else setFailed(true)
  }

  return (
    <li className="py-4">
      <p className="text-xs text-zinc-400">
        {t.account.onArticle}{' '}
        <Link href={`/article/${c.article.slug}`} className="font-semibold text-zinc-200 hover:text-white">
          {title}
        </Link>
        {' · '}
        <DateText iso={c.createdAt} />
      </p>
      {c.replyToName && <p className="mt-1 text-xs text-zinc-500">{t.account.replyTo(c.replyToName)}</p>}
      {c.hidden && <p className="mt-1 text-xs font-semibold text-amber-400">{t.account.hiddenNote}</p>}
      <p
        className={`mt-2 whitespace-pre-line break-words text-sm text-zinc-200 ${
          open ? '' : 'line-clamp-3'
        } ${c.hidden ? 'opacity-70' : ''}`}
      >
        {c.body}
      </p>
      {isLong(c.body) && (
        <button
          type="button"
          onClick={() => setOpen(!open)}
          className="mt-1 text-xs font-semibold text-zinc-400 hover:text-white"
        >
          {open ? t.account.readLess : t.account.readMore}
        </button>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-400">
        <span>{t.account.likes(c.likes)}</span>
        <span>{t.account.replies(c.replies)}</span>
        <Link href={href} className="font-semibold text-emerald-400 hover:text-emerald-300">
          {t.account.viewInThread}
        </Link>
        <button
          type="button"
          onClick={remove}
          disabled={busy}
          className="font-semibold text-zinc-400 hover:text-danger disabled:opacity-60"
        >
          {t.comments.delete}
        </button>
        {failed && <span className="text-danger">{t.account.deleteFailed}</span>}
      </div>
    </li>
  )
}

export function MyCommentList({ initial, more = true }: { initial: MyComments; more?: boolean }) {
  const { t } = useI18n()
  const [docs, setDocs] = useState(initial.docs)
  const [page, setPage] = useState(initial.page)
  const [hasMore, setHasMore] = useState(initial.hasMore)
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)

  async function loadMore() {
    setLoading(true)
    setFailed(false)
    try {
      const r = await fetch(`/api/comments/mine?page=${page + 1}`)
      if (!r.ok) throw new Error()
      const d = (await r.json()) as MyComments
      // A deletion in between shifts the pages: never the same comment twice.
      setDocs((list) => [...list, ...d.docs.filter((x) => !list.some((y) => y.id === x.id))])
      setPage(d.page)
      setHasMore(d.hasMore)
    } catch {
      setFailed(true)
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
      <ul className="divide-y divide-zinc-800 border-y border-zinc-800">
        {docs.map((c) => (
          <Item key={c.id} c={c} onDeleted={() => setDocs((list) => list.filter((x) => x.id !== c.id))} />
        ))}
      </ul>
      {more && hasMore && (
        <div className="mt-6 text-center">
          <button
            type="button"
            onClick={loadMore}
            disabled={loading}
            className="rounded-md border border-zinc-700 px-4 py-2 text-sm font-semibold text-zinc-200 hover:border-zinc-500 hover:text-white disabled:opacity-60"
          >
            {loading ? t.comments.loading : t.account.loadMore}
          </button>
          {failed && <p className="mt-2 text-xs text-danger">{t.account.commentsUnavailable}</p>}
        </div>
      )}
    </>
  )
}
