/**
 * The site's analytics (src/analytics/) against the local/CI Postgres: the
 * ingest endpoint keeps clean events and drops staff's; the nightly rollup
 * makes daily totals and drops raw events past 90 days; the stats count
 * visitors, returning readers, reads to the end, sources, empty searches and
 * the MCP's tools; the Monday summary gets its audience lines. This file owns
 * the analytics tables: it empties them first.
 */
import { sql } from '@payloadcms/db-postgres'
import { getPayload, type Payload } from 'payload'
import config from '@/payload.config'
import {
  analyticsIngestHandler,
  eventsSince,
  insertEvents,
  type EventRow,
} from '@/analytics/ingest'
import { ROLLED_KEY, runAnalyticsRollup } from '@/analytics/rollup'
import { siteStats } from '@/analytics/stats'
import { weeklySummary } from '@/monitoring/summary'

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

let payload: Payload
const RUN = `an${Date.now().toString(36)}`
const A = '0f8fad5b-d9cb-469f-a165-70867728950e'
const B = '7c9e6679-7425-40de-944b-e07fc1f90ae7'
const created: Array<{ collection: 'articles' | 'authors' | 'readers'; id: number | string }> = []
let articleId: number
const DAY = 86_400_000
const exec = (q: unknown) =>
  (
    payload.db as unknown as { drizzle: { execute: (q: unknown) => Promise<unknown> } }
  ).drizzle.execute(q)

const row = (over: Partial<EventRow>): EventRow => ({
  type: 'view',
  visitor: A,
  session: 's1aaaaaaaa',
  path: '/',
  kind: 'home',
  articleId: null,
  lang: 'en',
  ref: null,
  via: null,
  device: 'desktop',
  newVisitor: false,
  entry: false,
  depth: null,
  activeMs: null,
  done: null,
  query: null,
  results: null,
  network: null,
  tool: null,
  ...over,
})

const ingest = (body: unknown) =>
  analyticsIngestHandler({
    payload,
    headers: new Headers({ authorization: 'Bearer test-secret' }),
    json: async () => body,
  } as never) as Promise<Response>

beforeAll(async () => {
  payload = await getPayload({ config: await config })
  vi.stubEnv('READER_API_SECRET', 'test-secret')
  await exec(sql`DELETE FROM "analytics_events"`)
  await exec(sql`DELETE FROM "analytics_daily"`)
  await payload.kv.delete(ROLLED_KEY)
  const author = await payload.create({
    collection: 'authors',
    data: { name: `${RUN} author` } as never,
    overrideAccess: true,
  })
  created.push({ collection: 'authors', id: author.id })
  const art = await payload.create({
    collection: 'articles',
    data: {
      title: `${RUN} Most read`,
      excerpt: 'An excerpt.',
      category: 'news',
      status: 'published',
      _status: 'published',
      author: author.id,
      content: {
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
      },
    } as never,
    overrideAccess: true,
  })
  articleId = Number(art.id)
  created.push({ collection: 'articles', id: art.id })
})

afterAll(async () => {
  vi.unstubAllEnvs()
  await exec(sql`DELETE FROM "analytics_events"`)
  await exec(sql`DELETE FROM "analytics_daily"`)
  await payload.kv.delete(ROLLED_KEY)
  for (const c of created.reverse())
    await payload
      .delete({ collection: c.collection, id: c.id, overrideAccess: true })
      .catch(() => undefined)
})

describe('analytics', () => {
  it('the endpoint keeps clean events, drops junk, and leaves staff out', async () => {
    const res = await ingest({
      events: [
        {
          t: 'view',
          vid: A,
          sid: 's1aaaaaaaa',
          path: '/',
          kind: 'home',
          lang: 'en',
          entry: true,
          ref: 'google',
        },
        { t: 'view', vid: 'nope', path: '/' },
        { t: 'teleport', vid: A },
      ],
    })
    expect(await res.json()).toEqual({ stored: 1 })
    const reader = await payload.create({
      collection: 'readers',
      data: { clerkId: `${RUN}_staff`, username: `${RUN}staff`, role: 'author' } as never,
      overrideAccess: true,
    })
    created.push({ collection: 'readers', id: reader.id })
    const staff = await ingest({
      events: [{ t: 'view', vid: B, path: '/' }],
      clerkId: `${RUN}_staff`,
    })
    expect(await staff.json()).toEqual({ staff: true, stored: 0 })
    const unauthorized = await analyticsIngestHandler({
      payload,
      headers: new Headers({ authorization: 'Bearer wrong' }),
      json: async () => ({ events: [] }),
    } as never)
    expect(unauthorized.status).toBe(401)
    const kept = await eventsSince(payload, new Date(Date.now() - 60_000))
    expect(kept.map((e) => e.visitor)).toEqual([A])
  })

  it('the stats: visitors, returning readers, reads to the end, sources, searches, the MCP', async () => {
    await exec(sql`DELETE FROM "analytics_events"`)
    const now = new Date()
    const yesterday = new Date(now.getTime() - DAY)
    // A: arrives from Discord yesterday, comes back today from the home page, reads the article to the end.
    await insertEvents(payload, [row({ entry: true, ref: 'discord', newVisitor: true })], yesterday)
    await insertEvents(payload, [
      row({ session: 's2aaaaaaaa', entry: true, ref: 'direct' }),
      row({ session: 's2aaaaaaaa', path: '/article/x', kind: 'article', articleId, via: 'home' }),
      row({
        type: 'read',
        session: 's2aaaaaaaa',
        articleId,
        depth: 60,
        activeMs: 20_000,
        done: false,
      }),
      row({
        type: 'read',
        session: 's2aaaaaaaa',
        articleId,
        depth: 100,
        activeMs: 90_000,
        done: true,
      }),
      // B: from Google, opens the article and leaves.
      row({
        visitor: B,
        session: 's3bbbbbbbb',
        path: '/article/x',
        kind: 'article',
        articleId,
        entry: true,
        ref: 'google',
        newVisitor: true,
      }),
      row({
        type: 'read',
        visitor: B,
        session: 's3bbbbbbbb',
        articleId,
        depth: 10,
        activeMs: 4_000,
        done: false,
      }),
      row({ type: 'search', visitor: B, session: 's3bbbbbbbb', query: 'zelda 2', results: 0 }),
      row({ type: 'search', visitor: B, session: 's3bbbbbbbb', query: 'gta', results: 12 }),
      row({ type: 'mcp', visitor: null, session: null, path: null, kind: null, tool: 'get_game' }),
    ])
    const s = await siteStats(payload, 7, now)
    expect(s.totals).toMatchObject({
      views: 4,
      visitors: 2,
      sessions: 3,
      newVisitors: 2,
      returningVisitors: 1,
      articleViews: 2,
      reads: 1,
      readRate: 0.5,
      searches: 2,
      emptySearches: 1,
      mcpCalls: 1,
    })
    // A read counts its session's longest time: (90 + 4) / 2 s.
    expect(s.totals.avgActiveSec).toBe(47)
    expect(s.refs).toEqual(
      expect.arrayContaining([
        { ref: 'discord', views: 1 },
        { ref: 'google', views: 1 },
        { ref: 'direct', views: 1 },
      ]),
    )
    expect(s.via).toEqual([{ via: 'home', views: 1 }])
    expect(s.topArticles[0]).toMatchObject({
      id: articleId,
      title: `${RUN} Most read`,
      views: 2,
      viewers: 2,
      reads: 1,
      readRate: 0.5,
      scoutScore: null,
    })
    expect(s.searches.empty).toEqual([{ q: 'zelda 2', n: 1 }])
    expect(s.mcp).toEqual([{ tool: 'get_game', n: 1 }])
    expect(s.series).toHaveLength(7)
    expect(s.series[6].views).toBe(3)
    expect(s.scout.otherArticles.articles).toBeGreaterThanOrEqual(1)

    const text = await weeklySummary(payload, { open: {} }, now)
    expect(text).toMatch(
      /📈 Audience : 2 visiteurs, 4 pages vues, 1 fidèles, articles lus jusqu'au bout 50 %/,
    )
    expect(text).toContain(`🏆 Le plus lu : « ${RUN} Most read » (2 vues, lu à 50 %)`)
  })

  it('the nightly rollup: daily totals for the finished days, raw events past 90 days gone', async () => {
    const now = new Date()
    await insertEvents(
      payload,
      [row({ session: 'oldsession1' })],
      new Date(now.getTime() - 100 * DAY),
    )
    await payload.kv.set(ROLLED_KEY, new Date(now.getTime() - 3 * DAY).toISOString().slice(0, 10))
    const run = await runAnalyticsRollup(payload, now)
    expect(run.rolled).toHaveLength(2)
    expect(run.purged).toBe(1)
    const yesterday = new Date(now.getTime() - DAY).toISOString().slice(0, 10)
    const rows = (await exec(
      sql`SELECT "metric", "dim", "value" FROM "analytics_daily" WHERE "day" = ${yesterday}::date ORDER BY 1, 2`,
    )) as { rows: Array<{ metric: string; dim: string; value: string }> }
    expect(rows.rows.map((r) => `${r.metric}:${r.dim}=${r.value}`)).toEqual(
      expect.arrayContaining(['views:*=1', 'visitors:*=1', 'new_visitors:*=1', 'ref:discord=1']),
    )
    // Done once: nothing left to roll.
    expect((await runAnalyticsRollup(payload, now)).rolled).toEqual([])
  })
})
