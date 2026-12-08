// ─── Comment notifications, grouped (2026-12-08) ─────────────────────────────
// A reader is told in the bell (and by push if on) when someone replies to
// their comment or likes it, grouped the way Instagram and YouTube do:
//   likes: one notification per comment, "Lucas and 12 others liked your
//     comment", redone from the votes at each new like (and moved to the top,
//     unread again);
//   replies: one per comment while it's unread, "Lucas and 2 others replied
//     to your comment" with the latest reply; once read, the next reply starts
//     a new one.
// Never for one's own comment, a dislike, or a reader who turned it off
// (/account → Preferences, `notify.commentReplies` / `notify.commentLikes`).
// The site words them (apps/web NotificationBell); push text in web-push.ts.
// Best-effort: called without waiting by lib/comments.ts, never blocks a
// comment or a vote. Names are public names (the username, as under the
// comment); `actorIds` lets an account deletion take a name out
// (lib/comments.ts, removeReaderCommunityData).

import type { Payload, PayloadRequest, Where } from 'payload'
import { sendPush } from './web-push'

type Id = number | string
export type CommentNotifyKind = 'comment_reply' | 'comment_like'

const SNIPPET = 140

/** The start of a comment, on one line. Pure, tested. */
export function snippet(text: string | null | undefined, n = SNIPPET): string {
  const s = (text ?? '').replace(/\s+/g, ' ').trim()
  return s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s
}

const idOf = (v: unknown): Id | null =>
  v && typeof v === 'object' ? ((v as { id?: Id }).id ?? null) : ((v as Id | null) ?? null)

interface CommentLike {
  id: Id
  body?: string | null
  article: unknown
  reader?: unknown
}

export interface GroupData {
  commentId: number
  articleId: number
  title: string
  /** Likes: the reader's comment. Replies: the latest reply. */
  snippet: string
  /** The latest names first, two at most. */
  names: string[]
  /** How many people (likes) or replies (replies) in all. */
  count: number
  actorIds: number[]
  replyId?: number
}

/** "Lucas" / "Lucas and Marie" / "Lucas and 12 others": the site's wording, here for push. Pure, tested. */
export function whoText(names: string[], count: number, locale: 'en' | 'fr'): string {
  const [a, b] = names
  const fr = locale === 'fr'
  if (!a) return fr ? 'Quelqu’un' : 'Someone'
  if (count <= 1) return a
  if (count === 2 && b) return fr ? `${a} et ${b}` : `${a} and ${b}`
  const others = count - 1
  return fr
    ? `${a} et ${others} autre${others > 1 ? 's' : ''}`
    : `${a} and ${others} other${others > 1 ? 's' : ''}`
}

/** A new reply merged into the unread group, or a new group. Pure, tested. */
export function mergeReply(
  before: GroupData | null,
  reply: { id: number; body?: string | null; name: string; readerId: number },
  base: Pick<GroupData, 'commentId' | 'articleId' | 'title'>,
): GroupData {
  const names = [reply.name, ...(before?.names ?? []).filter((n) => n !== reply.name)].slice(0, 2)
  return {
    ...base,
    snippet: snippet(reply.body),
    names,
    count: (before?.count ?? 0) + 1,
    actorIds: [...new Set([reply.readerId, ...(before?.actorIds ?? [])])].slice(0, 50),
    replyId: reply.id,
  }
}

async function wants(payload: Payload, readerId: Id, kind: CommentNotifyKind): Promise<boolean> {
  const r = (await payload
    .findByID({ collection: 'readers', id: readerId, depth: 0, overrideAccess: true })
    .catch(() => null)) as {
    banned?: boolean | null
    notify?: { commentReplies?: boolean | null; commentLikes?: boolean | null } | null
  } | null
  if (!r || r.banned) return false
  const v = kind === 'comment_reply' ? r.notify?.commentReplies : r.notify?.commentLikes
  return v !== false
}

async function articleOf(payload: Payload, id: Id) {
  return (await payload
    .findByID({ collection: 'articles', id, depth: 0, overrideAccess: true })
    .catch(() => null)) as { id: number; slug: string; title: string } | null
}

/** Replace the reader's notification under this key: new, unread, at the top. Returns it. */
async function put(
  payload: Payload,
  readerId: Id,
  kind: CommentNotifyKind,
  key: string,
  data: GroupData,
  url: string,
) {
  await payload.delete({
    collection: 'reader-notifications' as never,
    where: { and: [{ reader: { equals: readerId } }, { dedupeKey: { equals: key } }] },
    overrideAccess: true,
  })
  await payload.create({
    collection: 'reader-notifications' as never,
    data: { reader: Number(readerId), kind, data, url, dedupeKey: key } as never,
    overrideAccess: true,
    depth: 0,
  })
  // Same tag: a browser replaces the previous one of this group.
  await sendPush(
    payload,
    Number(readerId),
    { kind, data: data as never, url, tag: key },
    false,
  ).catch((err) => payload.logger.warn({ msg: '[push] comment failed', error: String(err) }))
}

/** Someone replied to `target`: tell its author. */
export async function notifyReply(
  payload: Payload,
  reply: CommentLike,
  target: CommentLike,
  replier: { id: Id; username?: string | null },
): Promise<boolean> {
  const author = idOf(target.reader)
  if (!author || String(author) === String(replier.id)) return false
  if (!(await wants(payload, author, 'comment_reply'))) return false
  const article = await articleOf(payload, idOf(target.article) ?? 0)
  if (!article) return false
  const key = `reply:${target.id}`
  const { docs } = await payload.find({
    collection: 'reader-notifications' as never,
    where: {
      and: [
        { reader: { equals: author } },
        { dedupeKey: { equals: key } },
        { readAt: { exists: false } },
      ],
    },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const before = ((docs[0] as unknown as { data?: GroupData } | undefined)?.data ??
    null) as GroupData | null
  const data = mergeReply(
    before,
    {
      id: Number(reply.id),
      body: reply.body,
      name: replier.username || 'reader',
      readerId: Number(replier.id),
    },
    { commentId: Number(target.id), articleId: article.id, title: article.title },
  )
  await put(
    payload,
    author,
    'comment_reply',
    key,
    data,
    `/article/${article.slug}#comment-${reply.id}`,
  )
  return true
}

/** Someone liked `comment`: its author's notification, redone from the likes. */
export async function notifyLike(
  payload: Payload,
  comment: CommentLike,
  liker: { id: Id },
): Promise<boolean> {
  const author = idOf(comment.reader)
  if (!author || String(author) === String(liker.id)) return false
  if (!(await wants(payload, author, 'comment_like'))) return false
  const article = await articleOf(payload, idOf(comment.article) ?? 0)
  if (!article) return false
  const where: Where = { and: [{ comment: { equals: comment.id } }, { value: { equals: 1 } }] }
  const [{ totalDocs: count }, latest] = await Promise.all([
    payload.count({ collection: 'comment-votes', where, overrideAccess: true }),
    payload.find({
      collection: 'comment-votes',
      where,
      sort: '-updatedAt',
      limit: 2,
      depth: 1,
      overrideAccess: true,
    }),
  ])
  if (!count) return false
  const voters = latest.docs as unknown as Array<{
    reader?: { id: number; username?: string | null } | number
  }>
  const people = voters
    .map((v) => (v.reader && typeof v.reader === 'object' ? v.reader : null))
    .filter((r): r is { id: number; username?: string | null } => r !== null)
  const data: GroupData = {
    commentId: Number(comment.id),
    articleId: article.id,
    title: article.title,
    snippet: snippet(comment.body),
    names: people.map((p) => p.username || 'reader'),
    count,
    actorIds: people.map((p) => p.id),
  }
  await put(
    payload,
    author,
    'comment_like',
    `like:${comment.id}`,
    data,
    `/article/${article.slug}#comment-${comment.id}`,
  )
  return true
}

/** An account deleted: the comment notifications of others that name it go. */
export async function forgetActor(payload: Payload, readerId: Id, req?: PayloadRequest) {
  const { docs } = await payload.find({
    collection: 'reader-notifications' as never,
    where: { kind: { in: ['comment_reply', 'comment_like'] } },
    limit: 5000,
    depth: 0,
    pagination: false,
    overrideAccess: true,
    req,
  })
  const me = Number(readerId)
  for (const n of docs as unknown as Array<{ id: number; data?: GroupData }>) {
    if (!n.data?.actorIds?.includes(me)) continue
    await payload.delete({
      collection: 'reader-notifications' as never,
      id: n.id,
      overrideAccess: true,
      req,
    })
  }
}
