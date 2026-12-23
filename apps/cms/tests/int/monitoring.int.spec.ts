/**
 * Monitoring (src/monitoring/) against the local/CI Postgres: a queued job
 * past its time, a social post stuck "processing", a scheduled task silent,
 * an article without its French or its passages, each found; a run says them
 * once in Discord, keeps quiet the next time, says they're back to normal,
 * and pings healthchecks.io. The other int specs run alongside, so only what
 * this file made is asserted.
 */
import { sql } from '@payloadcms/db-postgres'
import { getPayload, type Payload } from 'payload'
import config from '@/payload.config'
import {
  indexLate,
  okKey,
  queuesLate,
  socialStuck,
  spendDays,
  tasksSilent,
  translationsLate,
} from '@/monitoring/checks'
import { markOk, runMonitoring, STATE_KEY } from '@/monitoring/run'

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

let payload: Payload
const RUN = `mon${Date.now().toString(36)}`
const articles: number[] = []
const jobs: Array<number | string> = []
let authorId: number | string
const exec = (q: unknown) =>
  (
    payload.db as unknown as { drizzle: { execute: (q: unknown) => Promise<unknown> } }
  ).drizzle.execute(q)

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
        children: [
          {
            type: 'text',
            text: 'Body.',
            format: 0,
            version: 1,
            detail: 0,
            mode: 'normal',
            style: '',
          },
        ],
      },
    ],
  },
}

async function article(title: string, published: boolean) {
  const doc = await payload.create({
    collection: 'articles',
    data: {
      title: `${RUN} ${title}`,
      excerpt: 'An excerpt.',
      content,
      category: 'news',
      status: published ? 'published' : 'draft',
      ...(published ? { _status: 'published' } : {}),
      author: authorId,
    } as never,
    overrideAccess: true,
  })
  articles.push(Number(doc.id))
  return Number(doc.id)
}

beforeAll(async () => {
  payload = await getPayload({ config: await config })
  const a = await payload.create({
    collection: 'authors',
    data: { name: `${RUN} author` } as never,
    overrideAccess: true,
  })
  authorId = a.id
})

afterAll(async () => {
  for (const id of jobs)
    await payload.delete({ collection: 'payload-jobs', id, overrideAccess: true }).catch(() => {})
  await payload.delete({
    collection: 'social-posts' as never,
    where: { article: { in: articles } } as never,
    overrideAccess: true,
  })
  await payload
    .delete({
      collection: 'payload-jobs',
      where: { completedAt: { exists: false }, 'input.articleId': { in: articles } } as never,
      overrideAccess: true,
    })
    .catch(() => {})
  for (const id of articles)
    await payload.delete({ collection: 'articles', id, overrideAccess: true }).catch(() => {})
  await payload
    .delete({ collection: 'authors', id: authorId, overrideAccess: true })
    .catch(() => {})
  await payload.kv.delete(STATE_KEY)
  await payload.kv.delete(okKey('esportSync'))
})

describe('monitoring checks', () => {
  it('a queued job 15 minutes past its time, in a queue of its own', async () => {
    const now = new Date()
    const job = await payload.jobs.queue({
      task: 'hookArticle',
      input: { articleId: 0 } as never,
      queue: `${RUN}-q`,
      waitUntil: new Date(now.getTime() - 20 * 60_000),
    })
    jobs.push(job.id)
    const r = await queuesLate(payload, now)
    expect(r!.findings.find((f) => f.key === 'hookArticle')?.text).toMatch(
      /^File bloquée : \d+ job\(s\) hookArticle en attente depuis/,
    )
    // Not yet late 10 minutes earlier.
    const early = await queuesLate(payload, new Date(now.getTime() - 10 * 60_000))
    expect(early!.findings.find((f) => f.key === 'hookArticle')).toBeUndefined()
  })

  it('a social post stuck "processing" for 20 minutes', async () => {
    const id = await article('Stuck post', false)
    const row = (await payload.create({
      collection: 'social-posts' as never,
      data: { article: id, network: 'instagram', status: 'processing' } as never,
      overrideAccess: true,
    })) as unknown as { id: number }
    await exec(
      sql`UPDATE "social_posts" SET "updated_at" = now() - interval '25 minutes' WHERE "id" = ${row.id}`,
    )
    const r = await socialStuck(payload, new Date())
    expect(r!.findings).toContainEqual({
      key: `${id}:instagram`,
      text: `Réseaux : instagram bloqué en « processing » depuis 25 min pour « ${RUN} Stuck post »`,
    })
  })

  it('a scheduled task silent past its limit', async () => {
    const now = new Date()
    await payload.kv.set(okKey('esportSync'), new Date(now.getTime() - 2 * 3600_000).toISOString())
    expect((await tasksSilent(payload, now))!.findings).toContainEqual({
      key: 'esportSync',
      text: 'Tâche esportSync muette : pas de passage réussi depuis 2 h',
    })
    await markOk('esportSync')({ req: { payload } })
    expect((await tasksSilent(payload, new Date()))!.findings.map((f) => f.key)).not.toContain(
      'esportSync',
    )
  })

  it('a published article without its French after 30 minutes, without its passages after 15', async () => {
    const id = await article('No French', true)
    await exec(
      sql`UPDATE "articles" SET "published_at" = now() - interval '1 hour', "updated_at" = now() - interval '1 hour', "fr_status" = 'failed' WHERE "id" = ${id}`,
    )
    const tr = await translationsLate(payload, new Date())
    expect(tr!.findings[0]?.text).toMatch(
      /^Traduction FR en retard : \d+ article\(s\), dont \d+ en échec/,
    )

    vi.stubEnv('VOYAGE_API_KEY', 'test')
    try {
      const ix = await indexLate(payload, new Date())
      expect(ix!.findings[0]?.text).toMatch(/^Recherche sémantique en retard : /)
    } finally {
      vi.unstubAllEnvs()
    }
    expect((await indexLate(payload, new Date()))!.findings).toEqual([]) // no key, no index to wait for
  })

  it('the spend per day, oldest first', async () => {
    const days = await spendDays(payload, new Date())
    expect(days).toHaveLength(8)
    expect(days.every((d) => typeof d === 'number' && d >= 0)).toBe(true)
  })
})

describe('runMonitoring', () => {
  it('says each problem once, then that it is fixed, and pings healthchecks.io', async () => {
    await payload.kv.delete(STATE_KEY)
    const sent: string[] = []
    const pings: string[] = []
    const deps = {
      send: async (t: string) => void sent.push(t),
      env: { HEALTHCHECK_JOBS_URL: 'https://hc.test/ping/abc' },
      fetch: (async (url: string) => {
        pings.push(url)
        return new Response('OK')
      }) as never,
    }
    const job = await payload.jobs.queue({
      task: 'hookArticle',
      input: { articleId: 0 } as never,
      queue: `${RUN}-r`,
      waitUntil: new Date(Date.now() - 30 * 60_000),
    })
    jobs.push(job.id)

    const first = await runMonitoring(payload, deps)
    expect(first.failed).toEqual([])
    expect(sent.join('\n')).toMatch(/🔴 File bloquée : \d+ job\(s\) hookArticle/)
    expect(pings).toEqual(['https://hc.test/ping/abc'])
    const state = await payload.kv.get<{ open: Record<string, unknown> }>(STATE_KEY)
    expect(state!.open['queue:hookArticle']).toBeTruthy()

    sent.length = 0
    await runMonitoring(payload, deps)
    expect(sent.join('\n')).not.toMatch(/hookArticle/)

    // This file's late jobs gone (the only ones that late): back to normal.
    for (const id of jobs.splice(0))
      await payload.delete({ collection: 'payload-jobs', id, overrideAccess: true })
    sent.length = 0
    await runMonitoring(payload, deps)
    expect(sent.join('\n')).toMatch(
      /✅ Rétabli \(après \d+ min\) : File bloquée : \d+ job\(s\) hookArticle/,
    )
  })
})
