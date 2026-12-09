// ─── Discord, Facebook, Instagram, X: the API calls (2026-12-08) ─────────────
// Thin and testable: every function takes the fetch to use. Each returns the
// post's id and, when there is one, its public URL; or throws with the
// network's own error message.

import { createHmac, randomBytes } from 'node:crypto'
import type { FetchLike } from '../scout/anthropic'
import type { SocialConfig } from './config'

export interface Posted {
  id: string
  url?: string
}

const TIMEOUT = 30_000

async function readJson(res: Response, what: string): Promise<Record<string, unknown>> {
  const text = await res.text().catch(() => '')
  let body: Record<string, unknown> = {}
  try {
    body = text ? (JSON.parse(text) as Record<string, unknown>) : {}
  } catch {
    // not JSON
  }
  if (!res.ok) {
    const err = body.error as { message?: string } | string | undefined
    const detail =
      (typeof err === 'object' && err?.message) ||
      (typeof err === 'string' && err) ||
      (body.detail as string | undefined) ||
      (body.message as string | undefined) ||
      text.slice(0, 200)
    throw new Error(`${what} ${res.status}: ${detail}`)
  }
  return body
}

// ─── Discord (public channel, webhook) ───────────────────────────────────────

export async function postDiscord(
  webhook: string,
  message: Record<string, unknown>,
  fetchImpl: FetchLike = fetch,
): Promise<Posted> {
  const url = new URL(webhook)
  url.searchParams.set('wait', 'true')
  const res = await fetchImpl(url.toString(), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(message),
    signal: AbortSignal.timeout(TIMEOUT),
  })
  const body = await readJson(res, 'Discord')
  const guild = body.guild_id as string | undefined
  return {
    id: String(body.id ?? ''),
    ...(guild && body.channel_id
      ? { url: `https://discord.com/channels/${guild}/${body.channel_id}/${body.id}` }
      : {}),
  }
}

// ─── Meta (Facebook Page, Instagram) ─────────────────────────────────────────

type Meta = NonNullable<SocialConfig['meta']>
const graph = (meta: Meta, path: string) => `https://graph.facebook.com/${meta.version}/${path}`

let pageCache: {
  key: string
  pageId: string
  token: string
  instagramId?: string
  at: number
} | null = null

interface PageInfo {
  id?: string
  name?: string
  access_token?: string
  instagram_business_account?: { id?: string }
}

/**
 * The Page's own token (and its Instagram account), from the system user
 * token. Without META_PAGE_ID, the Page the system user manages (the one
 * called Akavish if there are several). Kept an hour.
 */
export async function pageAccess(
  meta: Meta,
  fetchImpl: FetchLike = fetch,
): Promise<{ pageId: string; token: string; instagramId?: string }> {
  const key = `${meta.pageId ?? ''}:${meta.token.slice(-8)}`
  if (pageCache && pageCache.key === key && Date.now() - pageCache.at < 3600_000) return pageCache
  const fields = 'id,name,access_token,instagram_business_account'
  const url = new URL(graph(meta, meta.pageId ?? 'me/accounts'))
  url.searchParams.set('fields', fields)
  url.searchParams.set('access_token', meta.token)
  const body = await readJson(
    await fetchImpl(url.toString(), { method: 'GET', signal: AbortSignal.timeout(TIMEOUT) }),
    'Facebook Page',
  )
  let page: PageInfo | undefined
  if (meta.pageId) page = body as PageInfo
  else {
    const pages = (Array.isArray(body.data) ? body.data : []) as PageInfo[]
    page =
      pages.length === 1 ? pages[0] : pages.find((p) => p.name?.trim().toLowerCase() === 'akavish')
    if (!page)
      throw new Error(
        pages.length
          ? `Facebook: several Pages (${pages.map((p) => p.name).join(', ')}), set META_PAGE_ID`
          : 'Facebook: the system user manages no Page (assign it the Page in the business portfolio)',
      )
  }
  const token = page.access_token
  const pageId = page.id ?? meta.pageId
  if (!token || !pageId)
    throw new Error('Facebook Page: no Page token (is the system user assigned to the Page?)')
  pageCache = {
    key,
    pageId,
    token,
    instagramId: meta.instagramId ?? page.instagram_business_account?.id,
    at: Date.now(),
  }
  return pageCache
}

export function resetPageCache() {
  pageCache = null
}

async function graphPost(
  meta: Meta,
  path: string,
  params: Record<string, string>,
  what: string,
  fetchImpl: FetchLike,
) {
  return readJson(
    await fetchImpl(graph(meta, path), {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(params).toString(),
      signal: AbortSignal.timeout(TIMEOUT),
    }),
    what,
  )
}

/** A link post on the Page. */
export async function postFacebook(
  meta: Meta,
  post: { message: string; link: string },
  fetchImpl: FetchLike = fetch,
): Promise<Posted> {
  const { token, pageId } = await pageAccess(meta, fetchImpl)
  // Facebook keeps what it read of a link: a page it read while its share
  // image failed would show without a picture. Read it again first
  // (best-effort: the post goes anyway).
  await graphPost(
    meta,
    '',
    { id: post.link, scrape: 'true', access_token: token },
    'Facebook scrape',
    fetchImpl,
  ).catch(() => undefined)
  const body = await graphPost(
    meta,
    `${pageId}/feed`,
    { message: post.message, link: post.link, access_token: token },
    'Facebook',
    fetchImpl,
  )
  const id = String(body.id ?? '')
  return { id, url: `https://www.facebook.com/${id}` }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * One image on Instagram: a container, wait until Instagram has the image,
 * publish it, then its permalink. `wait` is for the tests.
 */
export async function postInstagram(
  meta: Meta,
  post: { imageUrl: string; caption: string },
  fetchImpl: FetchLike = fetch,
  wait: (ms: number) => Promise<unknown> = sleep,
): Promise<Posted> {
  const { token, instagramId } = await pageAccess(meta, fetchImpl)
  if (!instagramId) throw new Error('Instagram: no account linked to the Facebook Page')
  const container = await graphPost(
    meta,
    `${instagramId}/media`,
    { image_url: post.imageUrl, caption: post.caption, access_token: token },
    'Instagram',
    fetchImpl,
  )
  const creationId = String(container.id ?? '')
  // Usually ready at once for an image; up to a minute otherwise.
  for (let i = 0; i < 12; i++) {
    const url = new URL(graph(meta, creationId))
    url.searchParams.set('fields', 'status_code')
    url.searchParams.set('access_token', token)
    const s = await readJson(
      await fetchImpl(url.toString(), { method: 'GET', signal: AbortSignal.timeout(TIMEOUT) }),
      'Instagram status',
    )
    if (s.status_code === 'FINISHED') break
    if (s.status_code === 'ERROR' || s.status_code === 'EXPIRED')
      throw new Error(`Instagram: the image was refused (${String(s.status_code)})`)
    await wait(5000)
  }
  const published = await graphPost(
    meta,
    `${instagramId}/media_publish`,
    { creation_id: creationId, access_token: token },
    'Instagram publish',
    fetchImpl,
  )
  const id = String(published.id ?? '')
  let url: string | undefined
  try {
    const p = new URL(graph(meta, id))
    p.searchParams.set('fields', 'permalink')
    p.searchParams.set('access_token', token)
    const link = await readJson(
      await fetchImpl(p.toString(), { method: 'GET', signal: AbortSignal.timeout(TIMEOUT) }),
      'Instagram permalink',
    )
    url = link.permalink as string | undefined
  } catch {
    // The post is up; only its link is missing.
  }
  return { id, ...(url ? { url } : {}) }
}

// ─── X (OAuth 1.0a user context) ─────────────────────────────────────────────

type XKeys = NonNullable<SocialConfig['x']>

const pct = (s: string) =>
  encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)

/** The OAuth 1.0a Authorization header (RFC 5849, HMAC-SHA1). JSON bodies aren't signed. */
export function oauthHeader(
  keys: XKeys,
  method: string,
  url: string,
  nonce = randomBytes(16).toString('hex'),
  timestamp = Math.floor(Date.now() / 1000).toString(),
  /** Form-encoded body parameters, signed too (our JSON bodies have none). */
  form: Record<string, string> = {},
): string {
  const params: Record<string, string> = {
    oauth_consumer_key: keys.apiKey,
    oauth_nonce: nonce,
    oauth_signature_method: 'HMAC-SHA1',
    oauth_timestamp: timestamp,
    oauth_token: keys.accessToken,
    oauth_version: '1.0',
  }
  const u = new URL(url)
  const all: Array<[string, string]> = [
    ...Object.entries(params),
    ...u.searchParams.entries(),
    ...Object.entries(form),
  ]
  const paramString = all
    .map(([k, v]) => [pct(k), pct(v)])
    .sort(([a, x], [b, y]) => (a === b ? (x < y ? -1 : 1) : a < b ? -1 : 1))
    .map(([k, v]) => `${k}=${v}`)
    .join('&')
  const base = [method.toUpperCase(), pct(`${u.origin}${u.pathname}`), pct(paramString)].join('&')
  const signature = createHmac('sha1', `${pct(keys.apiSecret)}&${pct(keys.accessSecret)}`)
    .update(base)
    .digest('base64')
  return `OAuth ${Object.entries({ ...params, oauth_signature: signature })
    .map(([k, v]) => `${pct(k)}="${pct(v)}"`)
    .join(', ')}`
}

export async function postX(
  keys: XKeys,
  text: string,
  fetchImpl: FetchLike = fetch,
): Promise<Posted> {
  const url = 'https://api.x.com/2/tweets'
  const body = await readJson(
    await fetchImpl(url, {
      method: 'POST',
      headers: {
        authorization: oauthHeader(keys, 'POST', url),
        'content-type': 'application/json',
      },
      body: JSON.stringify({ text }),
      signal: AbortSignal.timeout(TIMEOUT),
    }),
    'X',
  )
  const id = String((body.data as { id?: string } | undefined)?.id ?? '')
  return { id, url: `https://x.com/i/web/status/${id}` }
}
