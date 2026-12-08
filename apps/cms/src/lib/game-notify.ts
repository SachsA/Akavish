// ─── Followed games: their new articles in the bell (2026-12-08) ─────────────
// A reader following a game (Follow on its page, collection game-follows) is
// told when an article about it is first published: its main game or one of
// the others it covers. One line per game while it's unread ("3 new articles
// about Elden Ring", the latest named); once read, the next starts a new one.
// One notification per reader and article: an article covering several of
// their games counts for the first (the main game first). Not for esport
// results (the morning round-up), nor for a reader the esport follows already
// told about this article, nor one who turned it off (Preferences,
// `notify.games`). In the bell and by push (lib/web-push.ts); a result article
// leaves its title out of the push when the reader's anti-spoil hides it.

import type { Payload } from 'payload'
import { pushSpoilers } from './esport-follows'
import { sendPush } from './web-push'

type Id = number | string

export interface GameGroup {
  gameId: number
  game: string
  gameSlug: string
  count: number
  /** The latest article. */
  articleId: number
  title: string
  slug: string
  spoiler: boolean
}

const idOf = (v: unknown): number | null => {
  const raw = v && typeof v === 'object' ? (v as { id?: unknown }).id : v
  const n = Number(raw)
  return Number.isFinite(n) && n > 0 ? n : null
}

/** The article's games, main one first, no repeats. Pure, tested. */
export function articleGames(article: {
  game?: unknown
  relatedGames?: unknown[] | null
}): number[] {
  const ids = [idOf(article.game), ...(article.relatedGames ?? []).map(idOf)]
  return [...new Set(ids.filter((x): x is number => x !== null))]
}

/** For each reader, the first of the article's games they follow. Pure, tested. */
export function firstFollowed(
  games: number[],
  follows: Array<{ reader: unknown; game: unknown }>,
): Map<number, number> {
  const rank = new Map(games.map((g, i) => [g, i]))
  const out = new Map<number, number>()
  for (const f of follows) {
    const reader = idOf(f.reader)
    const game = idOf(f.game)
    if (reader === null || game === null || !rank.has(game)) continue
    const had = out.get(reader)
    if (had === undefined || rank.get(game)! < rank.get(had)!) out.set(reader, game)
  }
  return out
}

/** The group after a new article: the count goes up while unread. Pure, tested. */
export function mergeGame(before: GameGroup | null, next: Omit<GameGroup, 'count'>): GameGroup {
  return { ...next, count: (before?.count ?? 0) + 1 }
}

/** Where the line leads: the article, or the game's page once there are several. Pure, tested. */
export const gameUrl = (g: GameGroup) =>
  g.count > 1 ? `/game/${g.gameSlug}` : `/article/${g.slug}`

interface ArticleDoc {
  id: Id
  slug: string
  title: string
  spoiler?: boolean | null
  game?: unknown
  relatedGames?: unknown[] | null
}

/** A newly published article: tell the readers who follow one of its games. */
export async function notifyGameFollowers(payload: Payload, article: ArticleDoc): Promise<number> {
  const games = articleGames(article)
  if (!games.length) return 0
  const articleId = Number(article.id)
  // The morning esport results stay out, like on the social networks.
  const { totalDocs: results } = await payload.count({
    collection: 'scout-stories',
    where: { and: [{ article: { equals: articleId } }, { esportKind: { equals: 'result' } }] },
    overrideAccess: true,
  })
  if (results) return 0

  const { docs: follows } = await payload.find({
    collection: 'game-follows',
    where: { game: { in: games } },
    limit: 10000,
    depth: 0,
    pagination: false,
    overrideAccess: true,
  })
  const byReader = firstFollowed(
    games,
    follows as unknown as Array<{ reader: unknown; game: unknown }>,
  )
  if (!byReader.size) return 0

  // Already told by a followed team (lib/esport-follows.ts): not twice.
  const { docs: told } = await payload.find({
    collection: 'reader-notifications' as never,
    where: { dedupeKey: { equals: `article:${articleId}` } },
    limit: 10000,
    depth: 0,
    pagination: false,
    overrideAccess: true,
  })
  for (const n of told as unknown as Array<{ reader: unknown }>)
    byReader.delete(idOf(n.reader) ?? 0)

  const readers = [...byReader.keys()]
  const { docs: readerDocs } = await payload.find({
    collection: 'readers',
    where: { id: { in: readers.length ? readers : [0] } },
    limit: readers.length || 1,
    depth: 0,
    pagination: false,
    overrideAccess: true,
  })
  const settings = new Map(
    (
      readerDocs as unknown as Array<{
        id: number
        banned?: boolean | null
        notify?: {
          games?: boolean | null
          hideScores?: boolean | null
          spoilerPrefs?: unknown
        } | null
      }>
    ).map((r) => [Number(r.id), r]),
  )
  const { docs: gameDocs } = await payload.find({
    collection: 'games',
    where: { id: { in: [...new Set(byReader.values())] } },
    limit: games.length,
    depth: 0,
    pagination: false,
    overrideAccess: true,
  })
  const gameOf = new Map(
    (gameDocs as unknown as Array<{ id: number; name: string; slug: string }>).map((g) => [
      Number(g.id),
      g,
    ]),
  )

  let made = 0
  for (const [reader, gameId] of byReader) {
    const r = settings.get(reader)
    const g = gameOf.get(gameId)
    if (!r || r.banned || r.notify?.games === false || !g) continue
    const key = `game:${gameId}`
    const { docs } = await payload.find({
      collection: 'reader-notifications' as never,
      where: {
        and: [
          { reader: { equals: reader } },
          { dedupeKey: { equals: key } },
          { readAt: { exists: false } },
        ],
      },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
    const before = ((docs[0] as unknown as { data?: GameGroup } | undefined)?.data ??
      null) as GameGroup | null
    if (before?.articleId === articleId) continue
    const data = mergeGame(before, {
      gameId,
      game: g.name,
      gameSlug: g.slug,
      articleId,
      title: article.title,
      slug: article.slug,
      spoiler: article.spoiler === true,
    })
    await payload.delete({
      collection: 'reader-notifications' as never,
      where: { and: [{ reader: { equals: reader } }, { dedupeKey: { equals: key } }] },
      overrideAccess: true,
    })
    await payload.create({
      collection: 'reader-notifications' as never,
      data: { reader, kind: 'game_article', data, url: gameUrl(data), dedupeKey: key } as never,
      overrideAccess: true,
      depth: 0,
    })
    made++
    // A result the reader hides: the push leaves the title out.
    const hide =
      data.spoiler &&
      r.notify?.hideScores === true &&
      pushSpoilers(r.notify?.spoilerPrefs).articles !== 'show'
    await sendPush(
      payload,
      reader,
      { kind: 'game_article', data: data as never, url: gameUrl(data), tag: key },
      hide,
    ).catch((err) => payload.logger.warn({ msg: '[push] game failed', error: String(err) }))
  }
  return made
}
