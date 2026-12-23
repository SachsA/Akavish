/**
 * Social networks (src/social/) end to end against the local/CI Postgres,
 * every network faked: the first publication queues the job; the job posts
 * once per network and never twice; TikTok only with a visibility picked on
 * the card; esport results stay off; the card image is served signed.
 */
import { sql } from '@payloadcms/db-postgres'
import { getPayload, type Payload } from 'payload'
import config from '@/payload.config'
import type { FetchLike } from '@/scout/anthropic'
import { socialConfig, type SocialConfig } from '@/social/config'
import { resetPageCache } from '@/social/networks'
import { cardSig, prepareTikTok, runSocialPost, type NetworkResult } from '@/social/post'
import { socialCardHandler, socialOgHandler } from '@/social/card-route'
import { handleTikTokInteraction } from '@/social/tiktok-interactions'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

let payload: Payload
const RUN = `so${Date.now().toString(36)}`
const created: Array<{ collection: 'articles' | 'authors' | 'scout-stories'; id: number }> = []
let authorId: number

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

const cfg: SocialConfig = {
  ...socialConfig({}),
  discordWebhook: 'https://discord.test/api/webhooks/1/abc',
  meta: { token: 'SYS', version: 'v24.0' },
  tiktok: { clientKey: 'ck', clientSecret: 'cs', mode: 'direct' },
  serverUrl: 'https://cms.test',
  webUrl: 'https://site.test',
  secret: 'test-secret',
}

const calls: Array<{ url: string; body: string }> = []
const tiktokStatus = 'PUBLISH_COMPLETE'
let lastTikTokMode = ''
const fake: FetchLike = async (url, init) => {
  const body = String(init.body ?? '')
  calls.push({ url, body })
  const u = new URL(url)
  if (u.host === 'discord.test')
    return Response.json({ id: 'd1', channel_id: 'c1', guild_id: 'g1' })
  if (u.host === 'graph.facebook.com') {
    if (u.pathname.endsWith('/me/accounts'))
      return Response.json({
        data: [
          {
            id: 'PAGE',
            name: 'Akavish',
            access_token: 'PAGE_TOKEN',
            instagram_business_account: { id: 'IG' },
          },
        ],
      })
    if (u.pathname.endsWith('/PAGE'))
      return Response.json({ access_token: 'PAGE_TOKEN', instagram_business_account: { id: 'IG' } })
    if (u.pathname.endsWith('/PAGE/feed')) return Response.json({ id: 'PAGE_123' })
    if (u.pathname.endsWith('/IG/media')) return Response.json({ id: 'CONTAINER' })
    if (u.pathname.endsWith('/CONTAINER')) return Response.json({ status_code: 'FINISHED' })
    if (u.pathname.endsWith('/IG/media_publish')) return Response.json({ id: 'MEDIA' })
    if (u.pathname.endsWith('/MEDIA'))
      return Response.json({ permalink: 'https://www.instagram.com/p/abc/' })
  }
  if (u.host === 'open.tiktokapis.com') {
    if (u.pathname === '/v2/post/publish/creator_info/query/')
      return Response.json({
        data: {
          creator_nickname: 'Akavish',
          creator_username: 'akavish.gg',
          privacy_level_options: ['PUBLIC_TO_EVERYONE', 'SELF_ONLY'],
          comment_disabled: false,
        },
        error: { code: 'ok' },
      })
    if (u.pathname === '/v2/post/publish/content/init/') {
      lastTikTokMode = (JSON.parse(body) as { post_mode?: string }).post_mode ?? ''
      return Response.json({ data: { publish_id: 'p_1' }, error: { code: 'ok' } })
    }
    if (u.pathname === '/v2/post/publish/status/fetch/')
      return Response.json({
        data: { status: lastTikTokMode === 'MEDIA_UPLOAD' ? 'SEND_TO_USER_INBOX' : tiktokStatus },
        error: { code: 'ok' },
      })
  }
  return new Response('unexpected', { status: 500 })
}
const noWait = async () => undefined
const reports: NetworkResult[][] = []
const deps = {
  cfg,
  fetch: fake,
  wait: noWait,
  report: async (r: NetworkResult[]) => void reports.push(r),
}

async function newArticle(title: string, extra: Record<string, unknown> = {}) {
  const doc = await payload.create({
    collection: 'articles',
    data: {
      title: `${RUN} ${title}`,
      excerpt: 'An excerpt.',
      content,
      category: 'news',
      status: 'draft',
      author: authorId,
      ...extra,
    } as never,
    overrideAccess: true,
  })
  created.push({ collection: 'articles', id: Number(doc.id) })
  return Number(doc.id)
}
const publish = (id: number) =>
  payload.update({
    collection: 'articles',
    id,
    data: { status: 'published', _status: 'published' } as never,
    overrideAccess: true,
  })

async function rows(articleId: number) {
  const { docs } = await payload.find({
    collection: 'social-posts' as never,
    where: { article: { equals: articleId } },
    depth: 0,
    limit: 10,
    overrideAccess: true,
  })
  return Object.fromEntries(
    (
      docs as unknown as Array<{
        network: string
        status: string
        url?: string
        options?: Record<string, unknown>
      }>
    ).map((d) => [d.network, d]),
  )
}

beforeAll(async () => {
  payload = await getPayload({ config })
  const author = await payload.create({
    collection: 'authors',
    data: { name: `${RUN} Author` } as never,
  })
  authorId = Number(author.id)
  created.push({ collection: 'authors', id: authorId })
  resetPageCache()
  // A TikTok account "connected" (Social settings).
  const later = new Date(Date.now() + 86_400_000).toISOString()
  await payload.updateGlobal({
    slug: 'social-settings' as never,
    data: {
      tiktok: {
        accessToken: 'act',
        expiresAt: later,
        refreshToken: 'rft',
        refreshExpiresAt: later,
      },
    } as never,
    overrideAccess: true,
  })
})

afterAll(async () => {
  for (const c of created.reverse())
    await payload
      .delete({ collection: c.collection, id: c.id, overrideAccess: true })
      .catch(() => {})
  await payload.delete({
    collection: 'payload-jobs',
    where: { taskSlug: { equals: 'socialPost' } },
    overrideAccess: true,
  })
  await payload.updateGlobal({
    slug: 'social-settings' as never,
    data: {
      tiktok: { accessToken: null, expiresAt: null, refreshToken: null, refreshExpiresAt: null },
    } as never,
    overrideAccess: true,
  })
})

describe('social networks', () => {
  it('the first publication queues the job, 2 to 3 minutes later', async () => {
    const id = await newArticle('Queued')
    await publish(id)
    const { docs } = await payload.find({
      collection: 'payload-jobs',
      where: { taskSlug: { equals: 'socialPost' } },
      limit: 50,
      overrideAccess: true,
    })
    const job = docs.find((j) => (j.input as { articleId?: number }).articleId === id)
    expect(job).toBeTruthy()
    const delay = Date.parse(String(job!.waitUntil)) - Date.now()
    expect(delay).toBeGreaterThan(100_000)
    expect(delay).toBeLessThan(200_000)
  })

  // 2026-12-15: the same job ran twice in the same second; both runs read
  // "not posted yet" and the article went out twice everywhere.
  it('two runs at once still post once on each network', async () => {
    const id = await newArticle('Twice')
    await publish(id)
    calls.length = 0
    const [one, two] = await Promise.all([
      runSocialPost(
        payload,
        { articleId: id, networks: ['discord', 'facebook', 'instagram'] },
        deps,
      ),
      runSocialPost(
        payload,
        { articleId: id, networks: ['discord', 'facebook', 'instagram'] },
        deps,
      ),
    ])
    const posted = [...one, ...two].filter((r) => r.status === 'posted').map((r) => r.network)
    expect(posted.sort()).toEqual(['discord', 'facebook', 'instagram'])
    expect(calls.filter((c) => c.url.startsWith('https://discord.test/'))).toHaveLength(1)
    expect(calls.filter((c) => c.url.endsWith('/PAGE/feed'))).toHaveLength(1)
    expect(calls.filter((c) => c.url.endsWith('/IG/media'))).toHaveLength(1)
    const r = await rows(id)
    expect([r.discord.status, r.facebook.status, r.instagram.status]).toEqual([
      'posted',
      'posted',
      'posted',
    ])
    // Out of the way of the next tests' Instagram spacing.
    await payload.update({
      collection: 'social-posts' as never,
      where: { and: [{ article: { equals: id } }, { network: { equals: 'instagram' } }] },
      data: { postedAt: new Date(Date.now() - 86_400_000).toISOString() } as never,
      overrideAccess: true,
    })
  })

  it('a post cut mid-way stays taken, but a manual retry takes it back after 15 minutes', async () => {
    const id = await newArticle('Cut')
    await publish(id)
    await payload.create({
      collection: 'social-posts' as never,
      data: { article: id, network: 'facebook', status: 'processing' } as never,
      overrideAccess: true,
    })
    calls.length = 0
    expect(await runSocialPost(payload, { articleId: id, networks: ['facebook'] }, deps)).toEqual(
      [],
    )
    expect(
      await runSocialPost(
        payload,
        { articleId: id, networks: ['facebook'], retryFailed: true },
        deps,
      ),
    ).toEqual([])
    const db = payload.db as unknown as { drizzle: { execute: (q: unknown) => Promise<unknown> } }
    await db.drizzle.execute(
      sql`UPDATE "social_posts" SET "updated_at" = now() - interval '20 minutes' WHERE "article_id" = ${id}`,
    )
    expect(await runSocialPost(payload, { articleId: id, networks: ['facebook'] }, deps)).toEqual(
      [],
    )
    const retried = await runSocialPost(
      payload,
      { articleId: id, networks: ['facebook'], retryFailed: true },
      deps,
    )
    expect(retried.map((r) => `${r.network}:${r.status}`)).toEqual(['facebook:posted'])
    expect(calls.filter((c) => c.url.endsWith('/PAGE/feed'))).toHaveLength(1)
  })

  it('posts once on Discord, Facebook and Instagram; TikTok gets its own card', async () => {
    const id = await newArticle('Posted')
    await publish(id)
    calls.length = 0
    const results = await runSocialPost(payload, { articleId: id }, deps)
    expect(results.map((r) => `${r.network}:${r.status}`)).toEqual([
      'discord:posted',
      'facebook:posted',
      'instagram:posted',
      'tiktok:offered',
    ])
    const r = await rows(id)
    expect(r.discord.url).toBe('https://discord.com/channels/g1/c1/d1')
    expect(r.facebook.url).toBe('https://www.facebook.com/PAGE_123')
    expect(r.instagram.url).toBe('https://www.instagram.com/p/abc/')
    expect(r.tiktok.status).toBe('offered')
    const feed = calls.find((c) => c.url.endsWith('/PAGE/feed'))!
    expect(new URLSearchParams(feed.body).get('access_token')).toBe('PAGE_TOKEN')
    expect(new URLSearchParams(feed.body).get('link')).toMatch(/^https:\/\/site\.test\/article\//)
    const media = calls.find((c) => c.url.endsWith('/IG/media'))!
    expect(new URLSearchParams(media.body).get('image_url')).toContain(
      `https://cms.test/api/social/card/${id}/ig/${cardSig('test-secret', id, 'ig')}.jpg`,
    )
    expect(reports.length).toBeGreaterThan(0)

    // Never twice; TikTok's own card keeps waiting for its button.
    calls.length = 0
    expect(await runSocialPost(payload, { articleId: id }, deps)).toEqual([])
    expect(calls).toHaveLength(0)

    // Its button: no visibility, nothing; with one, TikTok is queued now.
    const press = async () =>
      (await (
        await handleTikTokInteraction(payload, {
          type: 3,
          data: { custom_id: `tt:post:${id}` },
          message: { embeds: [{ title: 'x' }], components: [] },
        })
      ).json()) as { type: number; data: { content?: string; components?: unknown[] } }
    expect((await press()).data.content).toMatch(/visibility first/)
    await handleTikTokInteraction(payload, {
      type: 3,
      data: { custom_id: `tt:priv:${id}`, values: ['PUBLIC_TO_EVERYONE'] },
      message: {},
    })
    const sent = await press()
    expect(sent.type).toBe(7)
    expect(sent.data.components).toEqual([])
    const { docs } = await payload.find({
      collection: 'payload-jobs',
      where: { taskSlug: { equals: 'socialPost' } },
      limit: 50,
      overrideAccess: true,
    })
    expect(
      docs.some(
        (j) =>
          (j.input as { articleId?: number; networks?: string }).articleId === id &&
          (j.input as { networks?: string }).networks === 'tiktok',
      ),
    ).toBe(true)
    const tt = await runSocialPost(payload, { articleId: id, networks: ['tiktok'] }, deps)
    expect(tt[0]).toMatchObject({ network: 'tiktok', status: 'posted', detail: 'Everyone' })
  })

  it('instagram: 5 minutes between two posts, the second one put off', async () => {
    const first = await newArticle('Burst one')
    const second = await newArticle('Burst two')
    await publish(first)
    await publish(second)
    await runSocialPost(payload, { articleId: first, networks: ['instagram'] }, deps)
    calls.length = 0
    const later = await runSocialPost(payload, { articleId: second, networks: ['instagram'] }, deps)
    expect(later[0]).toMatchObject({ network: 'instagram', status: 'queued' })
    expect(calls).toHaveLength(0)
    expect((await rows(second)).instagram.status).toBe('queued')
    const { docs } = await payload.find({
      collection: 'payload-jobs',
      where: { taskSlug: { equals: 'socialPost' } },
      limit: 100,
      overrideAccess: true,
    })
    const job = docs.find(
      (j) =>
        (j.input as { articleId?: number }).articleId === second &&
        (j.input as { networks?: string }).networks === 'instagram',
    )
    expect(job).toBeTruthy()
    const wait = Date.parse(String(job!.waitUntil)) - Date.now()
    expect(wait).toBeGreaterThan(4 * 60_000)
    expect(wait).toBeLessThanOrEqual(5 * 60_000)
    // Its slot has come: the queued row is posted.
    const now = await runSocialPost(
      payload,
      { articleId: second, networks: ['instagram'] },
      { ...deps, instagramGapMs: 0 },
    )
    expect(now[0]).toMatchObject({ network: 'instagram', status: 'posted' })
  })

  it('a failure is kept and retried only on request', async () => {
    const id = await newArticle('Failing')
    await publish(id)
    const broken: FetchLike = async (url, init) =>
      url.includes('/feed')
        ? Response.json({ error: { message: 'bad link' } }, { status: 400 })
        : fake(url, init)
    const results = await runSocialPost(
      payload,
      { articleId: id, networks: ['facebook'] },
      { ...deps, fetch: broken },
    )
    expect(results[0]).toMatchObject({ network: 'facebook', status: 'failed' })
    expect((await rows(id)).facebook).toMatchObject({
      status: 'failed',
      error: 'Facebook 400: bad link',
    })
    expect(await runSocialPost(payload, { articleId: id, networks: ['facebook'] }, deps)).toEqual(
      [],
    )
    const again = await runSocialPost(
      payload,
      { articleId: id, networks: ['facebook'], retryFailed: true },
      deps,
    )
    expect(again[0]).toMatchObject({ network: 'facebook', status: 'posted' })
  })

  it('TikTok: picked on the card, posted with those choices', async () => {
    const id = await newArticle('TikTok')
    const choice = await prepareTikTok(
      payload,
      { id, title: 'TikTok title', excerpt: 'Short.', category: 'news', game: null, url: '' },
      cfg,
      fake,
    )
    expect(choice?.privacy).toBeNull()
    expect(choice?.creator?.username).toBe('akavish.gg')

    const click = async (custom_id: string, values?: string[], type = 3) => {
      const res = await handleTikTokInteraction(payload, {
        type,
        data:
          type === 5
            ? {
                custom_id,
                components: [
                  { components: [{ custom_id: 'title', value: 'My title' }] },
                  { components: [{ custom_id: 'description', value: 'My text #gaming' }] },
                ],
              }
            : { custom_id, values },
        message: { embeds: [{ title: 'Draft', fields: [] }], components: [] },
      })
      return (await res.json()) as {
        type: number
        data: { embeds?: Array<{ fields?: Array<{ value: string }> }>; content?: string }
      }
    }
    const picked = await click(`tt:priv:${id}`, ['SELF_ONLY'])
    expect(picked.type).toBe(7)
    expect(picked.data.embeds![0].fields![0].value).toContain('Visibility: **Only me**')
    await click(`tt:opts:${id}`, ['comments', 'brand'])
    expect((await click(`tt:text:${id}`)).type).toBe(9)
    await click(`tt:textmodal:${id}`, undefined, 5)

    // A new draft version keeps the picks and the edited text.
    const again = await prepareTikTok(
      payload,
      { id, title: 'Other', excerpt: 'Other.', category: 'news', game: null, url: '' },
      cfg,
      fake,
    )
    expect(again).toMatchObject({
      privacy: 'SELF_ONLY',
      comments: true,
      yourBrand: true,
      title: 'My title',
      textEdited: true,
    })

    await publish(id)
    calls.length = 0
    const results = await runSocialPost(payload, { articleId: id, networks: ['tiktok'] }, deps)
    expect(results[0]).toMatchObject({ network: 'tiktok', status: 'posted', detail: 'Only me' })
    const init = JSON.parse(calls.find((c) => c.url.endsWith('/content/init/'))!.body)
    expect(init.post_info).toMatchObject({
      title: 'My title',
      description: 'My text #gaming',
      privacy_level: 'SELF_ONLY',
      disable_comment: false,
      brand_organic_toggle: true,
      brand_content_toggle: false,
    })
    expect(init.source_info.photo_images[0]).toContain(`/api/social/card/${id}/tt/`)
    expect((await rows(id)).tiktok.status).toBe('posted')
    const closed = await click(`tt:priv:${id}`, ['PUBLIC_TO_EVERYONE'])
    expect(closed.data.content).toMatch(/closed/)
  })

  it('TikTok: no visibility picked on the draft card, no TikTok', async () => {
    const id = await newArticle('No TikTok')
    await prepareTikTok(
      payload,
      { id, title: 'T', excerpt: '', category: 'news', game: null, url: '' },
      cfg,
      fake,
    )
    await publish(id)
    calls.length = 0
    const results = await runSocialPost(payload, { articleId: id, networks: ['tiktok'] }, deps)
    expect(results[0]).toMatchObject({ network: 'tiktok', status: 'skipped' })
    expect(calls.some((c) => c.url.includes('/content/init/'))).toBe(false)
  })

  it('TikTok draft mode: no block, the draft goes with the other networks', async () => {
    const draftCfg: SocialConfig = { ...cfg, tiktok: { ...cfg.tiktok!, mode: 'draft' } }
    const id = await newArticle('TikTok draft')
    // No block nor preview on the Discord card (Alex, 12-21).
    expect(
      await prepareTikTok(
        payload,
        { id, title: 'T', excerpt: 'E.', category: 'news', game: null, url: '' },
        draftCfg,
        fake,
      ),
    ).toBeNull()
    await publish(id)
    calls.length = 0
    const results = await runSocialPost(
      payload,
      { articleId: id, networks: ['tiktok'] },
      { ...deps, cfg: draftCfg, tiktokGapMs: 0 },
    )
    expect(results[0]).toMatchObject({ network: 'tiktok', status: 'posted' })
    expect(calls.some((c) => c.url.includes('/creator_info/'))).toBe(false)
    const init = JSON.parse(calls.find((c) => c.url.endsWith('/content/init/'))!.body)
    expect(init).toMatchObject({ post_mode: 'MEDIA_UPLOAD', media_type: 'PHOTO' })
    expect(init.post_info.title).toContain('TikTok draft')
    expect(init.post_info.privacy_level).toBeUndefined()
    expect((await rows(id)).tiktok.status).toBe('posted')
    // Once only.
    calls.length = 0
    await runSocialPost(
      payload,
      { articleId: id, networks: ['tiktok'] },
      { ...deps, cfg: draftCfg },
    )
    expect(calls.some((c) => c.url.includes('/content/init/'))).toBe(false)
  })

  it('TikTok draft mode: 5 minutes between two drafts, the second one put off', async () => {
    const draftCfg: SocialConfig = { ...cfg, tiktok: { ...cfg.tiktok!, mode: 'draft' } }
    const first = await newArticle('TikTok burst one')
    const second = await newArticle('TikTok burst two')
    await publish(first)
    await publish(second)
    const run = (id: number, gap?: number) =>
      runSocialPost(
        payload,
        { articleId: id, networks: ['tiktok'] },
        { ...deps, cfg: draftCfg, ...(gap === undefined ? {} : { tiktokGapMs: gap }) },
      )
    expect((await run(first, 0))[0]).toMatchObject({ network: 'tiktok', status: 'posted' })
    calls.length = 0
    const later = await run(second)
    expect(later[0]).toMatchObject({ network: 'tiktok', status: 'queued' })
    expect(later[0].detail).toMatch(/^dans [45] min$/)
    expect(calls.some((c) => c.url.includes('/content/init/'))).toBe(false)
    expect((await rows(second)).tiktok.status).toBe('queued')
    const { docs } = await payload.find({
      collection: 'payload-jobs',
      where: { taskSlug: { equals: 'socialPost' } },
      limit: 200,
      overrideAccess: true,
    })
    const job = docs.find(
      (j) =>
        (j.input as { articleId?: number }).articleId === second &&
        (j.input as { networks?: string }).networks === 'tiktok',
    )
    expect(job).toBeTruthy()
    const wait = Date.parse(String(job!.waitUntil)) - Date.now()
    expect(wait).toBeGreaterThan(4 * 60_000)
    expect(wait).toBeLessThanOrEqual(5 * 60_000)
    // Its slot has come: the queued draft goes.
    expect((await run(second, 0))[0]).toMatchObject({ network: 'tiktok', status: 'posted' })
  })

  it('esport results stay off', async () => {
    const id = await newArticle('Esport results', { category: 'esport' })
    const story = await payload.create({
      collection: 'scout-stories',
      data: {
        title: `${RUN} results`,
        category: 'esport',
        esportKind: 'result',
        status: 'drafted',
        score: 0,
        firstSeenAt: new Date().toISOString(),
        lastItemAt: new Date().toISOString(),
        article: id,
      } as never,
      overrideAccess: true,
    })
    created.push({ collection: 'scout-stories', id: Number(story.id) })
    await publish(id)
    expect(await runSocialPost(payload, { articleId: id }, deps)).toEqual([])
  })

  it('card image: signed, JPEG', async () => {
    const id = await newArticle('Card')
    const secret = socialConfig().secret
    const get = (sig: string, variant = 'ig') =>
      socialCardHandler({
        payload,
        routeParams: { id: String(id), variant, sig: `${sig}.jpg` },
      } as never)
    expect((await get('0'.repeat(24))).status).toBe(404)
    const res = await get(cardSig(secret, id, 'tt'), 'tt')
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('image/jpeg')
    const bytes = Buffer.from(await res.arrayBuffer())
    expect(bytes.subarray(0, 2).toString('hex')).toBe('ffd8')
  })

  it('share image (og:image): published articles only', async () => {
    const id = await newArticle('Share image')
    const get = (file: string) => socialOgHandler({ payload, routeParams: { file } } as never)
    expect((await get(`${id}.jpg`)).status).toBe(404)
    await publish(id)
    const res = await get(`${id}.jpg`)
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('image/jpeg')
    expect((await get(`${id}-fr.jpg`)).status).toBe(200)
    expect((await get(`${id}.png`)).status).toBe(404)
  })
})
