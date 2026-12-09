/**
 * Followed games (src/lib/game-notify.ts): a new article about a followed
 * game in the reader's bell, grouped per game while unread; not for esport
 * results nor for a reader who turned it off. Local/CI Postgres.
 */
import { getPayload, type Payload } from 'payload'
import config from '@/payload.config'
import { findReader, upsertReader } from '@/lib/readers'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

let payload: Payload
const RUN = `gn${Date.now().toString(36)}`
const created: Array<{ collection: string; id: number }> = []
let authorId: number
let elden: number
let fable: number
let readerId: number

const content = {
  root: {
    type: 'root',
    format: '',
    indent: 0,
    version: 1,
    direction: 'ltr',
    children: [
      {
        type: 'paragraph',
        format: '',
        indent: 0,
        version: 1,
        direction: 'ltr',
        textFormat: 0,
        children: [
          {
            type: 'text',
            text: 'Body.',
            format: 0,
            style: '',
            mode: 'normal',
            detail: 0,
            version: 1,
          },
        ],
      },
    ],
  },
}

async function make(collection: string, data: Record<string, unknown>) {
  const doc = (await payload.create({
    collection: collection as never,
    data: data as never,
    overrideAccess: true,
  })) as unknown as { id: number }
  created.push({ collection, id: Number(doc.id) })
  return Number(doc.id)
}

async function publish(title: string, extra: Record<string, unknown>) {
  return make('articles', {
    title: `${RUN} ${title}`,
    excerpt: 'E',
    content,
    category: 'news',
    status: 'published',
    _status: 'published',
    author: authorId,
    ...extra,
  })
}

async function notes() {
  return (
    await payload.find({
      collection: 'reader-notifications' as never,
      where: { and: [{ reader: { equals: readerId } }, { kind: { equals: 'game_article' } }] },
      sort: '-createdAt',
      depth: 0,
      overrideAccess: true,
    })
  ).docs as unknown as Array<{ url: string; readAt?: string | null; data: Record<string, unknown> }>
}
const until = async (ok: (n: Awaited<ReturnType<typeof notes>>) => boolean) => {
  for (let i = 0; i < 50; i++) {
    const n = await notes()
    if (ok(n)) return n
    await new Promise((r) => setTimeout(r, 100))
  }
  return notes()
}
const quiet = () => new Promise((r) => setTimeout(r, 500))

beforeAll(async () => {
  payload = await getPayload({ config })
  authorId = await make('authors', { name: `${RUN} Author` })
  elden = await make('games', { name: `${RUN} Elden Ring`, slug: `${RUN}-elden-ring` })
  fable = await make('games', { name: `${RUN} Fable`, slug: `${RUN}-fable` })
  await upsertReader(payload, {
    clerkId: `user_${RUN}r0000`,
    username: `${RUN}r`,
    emailVerified: true,
    createdAt: '2026-01-01T00:00:00.000Z',
  })
  readerId = Number((await findReader(payload, `user_${RUN}r0000`))!.id)
  await make('game-follows', { reader: readerId, game: elden })
})

afterAll(async () => {
  await payload.delete({
    collection: 'readers',
    where: { id: { equals: readerId } },
    overrideAccess: true,
  })
  for (const c of created.reverse())
    await payload
      .delete({ collection: c.collection as never, id: c.id, overrideAccess: true })
      .catch(() => {})
  await payload.delete({
    collection: 'payload-jobs',
    where: { taskSlug: { equals: 'socialPost' } },
    overrideAccess: true,
  })
})

describe('followed games', () => {
  it('tells the reader, grouped per game while unread', async () => {
    const a1 = await publish('Elden Ring DLC dated', { game: elden })
    let n = await until((x) => x.length > 0)
    expect(n).toHaveLength(1)
    expect(n[0].data).toMatchObject({ game: `${RUN} Elden Ring`, count: 1, articleId: a1 })
    expect(n[0].url).toMatch(/^\/article\//)

    // In "Also covers" counts too; a game they don't follow doesn't.
    await publish('Showcase recap', { game: fable, relatedGames: [elden] })
    n = await until((x) => x[0]?.data.count === 2)
    expect(n).toHaveLength(1)
    expect(n[0].data).toMatchObject({ count: 2, title: `${RUN} Showcase recap` })
    expect(n[0].url).toBe(`/game/${RUN}-elden-ring`)
    await publish('Fable only', { game: fable })
    await quiet()
    expect((await notes())[0].data.count).toBe(2)

    // A draft doesn't count; its publication does.
    const draft = await make('articles', {
      title: `${RUN} Later`,
      excerpt: 'E',
      content,
      category: 'news',
      status: 'draft',
      author: authorId,
      game: elden,
    })
    await quiet()
    expect((await notes())[0].data.count).toBe(2)

    // Read: the next one starts a new line.
    await payload.update({
      collection: 'reader-notifications' as never,
      where: { reader: { equals: readerId } },
      data: { readAt: new Date().toISOString() } as never,
      overrideAccess: true,
    })
    await payload.update({
      collection: 'articles',
      id: draft,
      data: { status: 'published', _status: 'published' } as never,
      overrideAccess: true,
    })
    n = await until((x) => x.some((y) => !y.readAt))
    expect(n.filter((y) => !y.readAt)[0].data).toMatchObject({ count: 1, articleId: draft })
  })

  it('not the esport results, not when turned off', async () => {
    const before = (await notes()).length
    const results = await make('articles', {
      title: `${RUN} Esport results`,
      excerpt: 'E',
      content,
      category: 'esport',
      status: 'draft',
      author: authorId,
      game: elden,
    })
    await make('scout-stories', {
      title: `${RUN} results`,
      category: 'esport',
      esportKind: 'result',
      status: 'drafted',
      score: 0,
      firstSeenAt: new Date().toISOString(),
      lastItemAt: new Date().toISOString(),
      article: results,
    })
    await payload.update({
      collection: 'articles',
      id: results,
      data: { status: 'published', _status: 'published' } as never,
      overrideAccess: true,
    })
    await quiet()
    expect((await notes()).length).toBe(before)
    expect((await notes())[0].data.articleId).not.toBe(results)

    await payload.update({
      collection: 'readers',
      id: readerId,
      data: { notify: { games: false } } as never,
      overrideAccess: true,
    })
    const top = (await notes())[0].data
    await publish('Off', { game: elden })
    await quiet()
    expect((await notes())[0].data).toEqual(top)
  })
})
