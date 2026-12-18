// ─── TikTok: connection, creator info, photo posts (2026-12-08) ──────────────
// Login Kit (user.info.basic) connects the Akavish account once: the editor
// opens /api/social/tiktok/connect while logged into /admin, TikTok sends
// them back to /api/social/tiktok/callback, and the tokens are kept in
// Social settings (an access token lasts a day and is refreshed here, the
// refresh token about 6 months). Content Posting API (video.publish): Direct Post of
// the card image (card.tsx, served by /api/social/card/…, on akavish.gg's
// verified domain), with the options the editor picked on the Discord card
// (tiktok-block.ts). Until TikTok's audit passes, posts can only be private.
// Since 2026-12-18 (TikTok refused the app for production: "internal use"),
// `draft` mode by default (TIKTOK_MODE): the same card is uploaded to the
// account's TikTok inbox (MEDIA_UPLOAD, scope video.upload, from the sandbox
// app), the editor gets a TikTok notification and posts it from the app,
// choosing visibility, music and comments there.

import { createHmac, timingSafeEqual } from 'node:crypto'
import type { Payload, PayloadHandler } from 'payload'
import type { FetchLike } from '../scout/anthropic'
import { isEditorUser } from '../access/roles'
import { socialConfig, type SocialConfig } from './config'

const API = 'https://open.tiktokapis.com'
export const SCOPES = ['user.info.basic', 'video.publish']
export const DRAFT_SCOPES = ['user.info.basic', 'video.upload']
const TIMEOUT = 30_000

/** `DRAFT`: draft mode's only "visibility": sent to the TikTok inbox, chosen in the app. */
export type Privacy =
  'PUBLIC_TO_EVERYONE' | 'MUTUAL_FOLLOW_FRIENDS' | 'FOLLOWER_OF_CREATOR' | 'SELF_ONLY' | 'DRAFT'

export interface CreatorInfo {
  nickname: string
  username: string
  avatarUrl?: string
  privacyOptions: Privacy[]
  commentDisabled: boolean
}

export const redirectUri = (cfg: Pick<SocialConfig, 'serverUrl'>) =>
  `${cfg.serverUrl}/api/social/tiktok/callback`

// ─── OAuth state (signed, 15 minutes) ────────────────────────────────────────

export function signState(secret: string, now = Date.now()): string {
  const ts = String(now)
  const sig = createHmac('sha256', secret).update(`tiktok:${ts}`).digest('hex').slice(0, 32)
  return `${ts}.${sig}`
}

export function checkState(secret: string, state: string | null, now = Date.now()): boolean {
  const [ts, sig] = (state ?? '').split('.')
  if (!ts || !sig || !/^\d+$/.test(ts) || now - Number(ts) > 15 * 60_000) return false
  const want = signState(secret, Number(ts)).split('.')[1]
  return sig.length === want.length && timingSafeEqual(Buffer.from(sig), Buffer.from(want))
}

export function authorizeUrl(cfg: SocialConfig, state: string): string {
  const u = new URL('https://www.tiktok.com/v2/auth/authorize/')
  u.searchParams.set('client_key', cfg.tiktok!.clientKey)
  u.searchParams.set('scope', (cfg.tiktok!.mode === 'direct' ? SCOPES : DRAFT_SCOPES).join(','))
  u.searchParams.set('response_type', 'code')
  u.searchParams.set('redirect_uri', redirectUri(cfg))
  u.searchParams.set('state', state)
  return u.toString()
}

// ─── Calls ───────────────────────────────────────────────────────────────────

async function tiktokJson(res: Response, what: string) {
  const text = await res.text().catch(() => '')
  let body: Record<string, unknown> = {}
  try {
    body = text ? (JSON.parse(text) as Record<string, unknown>) : {}
  } catch {
    // not JSON
  }
  const err = body.error as { code?: string; message?: string } | string | undefined
  // The OAuth endpoints answer {error, error_description}; the others {error: {code, message}}.
  if (typeof err === 'string' && err)
    throw new Error(`TikTok ${what}: ${(body.error_description as string) || err}`)
  if (!res.ok || (err && typeof err === 'object' && err.code && err.code !== 'ok')) {
    const e = err && typeof err === 'object' ? err : {}
    throw new Error(
      `TikTok ${what} ${res.status}: ${e.code ?? ''} ${e.message ?? text.slice(0, 200)}`.trim(),
    )
  }
  return body
}

interface Tokens {
  openId: string
  accessToken: string
  refreshToken: string
  expiresAt: string
  refreshExpiresAt: string
}

async function tokenCall(
  cfg: SocialConfig,
  params: Record<string, string>,
  fetchImpl: FetchLike,
  now = Date.now(),
): Promise<Tokens> {
  const body = await tiktokJson(
    await fetchImpl(`${API}/v2/oauth/token/`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_key: cfg.tiktok!.clientKey,
        client_secret: cfg.tiktok!.clientSecret,
        ...params,
      }).toString(),
      signal: AbortSignal.timeout(TIMEOUT),
    }),
    'token',
  )
  return {
    openId: String(body.open_id ?? ''),
    accessToken: String(body.access_token ?? ''),
    refreshToken: String(body.refresh_token ?? ''),
    expiresAt: new Date(now + Number(body.expires_in ?? 0) * 1000).toISOString(),
    refreshExpiresAt: new Date(now + Number(body.refresh_expires_in ?? 0) * 1000).toISOString(),
  }
}

type TikTokSettings = Partial<Tokens> & { connectedAs?: string | null }

async function readTokens(payload: Payload): Promise<TikTokSettings> {
  const s = (await payload.findGlobal({
    slug: 'social-settings' as never,
    overrideAccess: true,
  })) as unknown as { tiktok?: TikTokSettings }
  return s.tiktok ?? {}
}

async function saveTokens(payload: Payload, tiktok: TikTokSettings) {
  const current = await readTokens(payload)
  await payload.updateGlobal({
    slug: 'social-settings' as never,
    data: { tiktok: { ...current, ...tiktok } } as never,
    overrideAccess: true,
  })
}

/** Whether an account is connected (its refresh token still valid). */
export async function tiktokConnected(payload: Payload, now = Date.now()): Promise<boolean> {
  const t = await readTokens(payload)
  return Boolean(t.refreshToken && t.refreshExpiresAt && Date.parse(t.refreshExpiresAt) > now)
}

/** A valid access token, refreshed when it has less than 10 minutes left. */
export async function accessToken(
  payload: Payload,
  cfg: SocialConfig = socialConfig(),
  fetchImpl: FetchLike = fetch,
  now = Date.now(),
): Promise<string> {
  if (!cfg.tiktok) throw new Error('TikTok: TIKTOK_CLIENT_KEY / TIKTOK_CLIENT_SECRET missing')
  const t = await readTokens(payload)
  if (!t.refreshToken) throw new Error('TikTok: no account connected (/api/social/tiktok/connect)')
  if (t.accessToken && t.expiresAt && Date.parse(t.expiresAt) - now > 10 * 60_000)
    return t.accessToken
  const fresh = await tokenCall(
    cfg,
    { grant_type: 'refresh_token', refresh_token: t.refreshToken },
    fetchImpl,
    now,
  )
  await saveTokens(payload, fresh)
  return fresh.accessToken
}

async function bearer(
  token: string,
  path: string,
  body: unknown,
  what: string,
  fetchImpl: FetchLike,
  method = 'POST',
) {
  return tiktokJson(
    await fetchImpl(`${API}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json; charset=UTF-8',
      },
      ...(method === 'POST' ? { body: JSON.stringify(body ?? {}) } : {}),
      signal: AbortSignal.timeout(TIMEOUT),
    }),
    what,
  )
}

/** Who will receive the post and what they may choose (asked fresh before each card and post). */
export async function creatorInfo(
  token: string,
  fetchImpl: FetchLike = fetch,
): Promise<CreatorInfo> {
  const body = await bearer(
    token,
    '/v2/post/publish/creator_info/query/',
    {},
    'creator info',
    fetchImpl,
  )
  const d = (body.data ?? {}) as Record<string, unknown>
  return {
    nickname: String(d.creator_nickname ?? ''),
    username: String(d.creator_username ?? ''),
    ...(d.creator_avatar_url ? { avatarUrl: String(d.creator_avatar_url) } : {}),
    privacyOptions: (Array.isArray(d.privacy_level_options)
      ? d.privacy_level_options
      : []) as Privacy[],
    commentDisabled: d.comment_disabled === true,
  }
}

export interface TikTokPost {
  title: string
  description: string
  privacy: Privacy
  allowComments: boolean
  autoMusic: boolean
  /** Commercial content disclosure: promoting your own brand / a paid partnership. */
  yourBrand: boolean
  brandedContent: boolean
  imageUrl: string
}

/** The request body of a Direct Post photo, or of a draft (pure, tested). */
export function photoBody(p: TikTokPost) {
  if (p.privacy === 'DRAFT')
    return {
      media_type: 'PHOTO',
      post_mode: 'MEDIA_UPLOAD',
      post_info: { title: p.title, description: p.description },
      source_info: { source: 'PULL_FROM_URL', photo_cover_index: 0, photo_images: [p.imageUrl] },
    }
  return {
    media_type: 'PHOTO',
    post_mode: 'DIRECT_POST',
    post_info: {
      title: p.title,
      description: p.description,
      privacy_level: p.privacy,
      disable_comment: !p.allowComments,
      auto_add_music: p.autoMusic,
      brand_content_toggle: p.brandedContent,
      brand_organic_toggle: p.yourBrand,
    },
    source_info: { source: 'PULL_FROM_URL', photo_cover_index: 0, photo_images: [p.imageUrl] },
  }
}

export async function postPhoto(token: string, p: TikTokPost, fetchImpl: FetchLike = fetch) {
  const body = await bearer(
    token,
    '/v2/post/publish/content/init/',
    photoBody(p),
    'post',
    fetchImpl,
  )
  return String((body.data as { publish_id?: string } | undefined)?.publish_id ?? '')
}

export interface PostStatus {
  status: string
  failReason?: string
  postId?: string
}

export async function postStatus(
  token: string,
  publishId: string,
  fetchImpl: FetchLike = fetch,
): Promise<PostStatus> {
  const body = await bearer(
    token,
    '/v2/post/publish/status/fetch/',
    { publish_id: publishId },
    'status',
    fetchImpl,
  )
  const d = (body.data ?? {}) as Record<string, unknown>
  const ids = (d.publicaly_available_post_id ?? d.publicly_available_post_id) as unknown
  return {
    status: String(d.status ?? ''),
    ...(d.fail_reason ? { failReason: String(d.fail_reason) } : {}),
    ...(Array.isArray(ids) && ids.length ? { postId: String(ids[0]) } : {}),
  }
}

// ─── Endpoints ───────────────────────────────────────────────────────────────

const page = (title: string, text: string, status = 200) =>
  new Response(
    `<!doctype html><meta charset="utf-8"><title>${title}</title><body style="font:16px system-ui;max-width:36rem;margin:4rem auto;padding:0 1rem"><h1 style="font-size:1.4rem">${title}</h1><p>${text}</p><p><a href="/admin/globals/social-settings">Social settings</a></p>`,
    {
      status,
      headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
    },
  )

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  )

/** GET /api/social/tiktok/connect: editors only, sends them to TikTok's consent page. */
export const tiktokConnectHandler: PayloadHandler = async (req) => {
  if (!isEditorUser(req.user))
    return page('Log in first', 'Log into /admin, then open this page again.', 401)
  const cfg = socialConfig()
  if (!cfg.tiktok)
    return page(
      'TikTok is not set up',
      'TIKTOK_CLIENT_KEY and TIKTOK_CLIENT_SECRET are missing on the server.',
      503,
    )
  return new Response(null, {
    status: 302,
    headers: { location: authorizeUrl(cfg, signState(cfg.secret)), 'cache-control': 'no-store' },
  })
}

/** GET /api/social/tiktok/callback: TikTok's redirect URI. Keeps the tokens. */
export const tiktokCallbackHandler: PayloadHandler = async (req) => {
  const cfg = socialConfig()
  const q = req.searchParams
  if (!cfg.tiktok) return page('TikTok is not set up', 'Server variables missing.', 503)
  if (q.get('error'))
    return page(
      'TikTok connection cancelled',
      esc(q.get('error_description') || q.get('error') || ''),
      400,
    )
  if (!checkState(cfg.secret, q.get('state')))
    return page('Link expired', 'Start again from /api/social/tiktok/connect.', 400)
  const code = q.get('code')
  if (!code) return page('No code', 'TikTok sent no authorization code.', 400)
  try {
    const tokens = await tokenCall(
      cfg,
      { code, grant_type: 'authorization_code', redirect_uri: redirectUri(cfg) },
      fetch,
    )
    const user = await bearer(
      tokens.accessToken,
      '/v2/user/info/?fields=open_id,display_name,avatar_url',
      null,
      'user info',
      fetch,
      'GET',
    ).catch(() => ({}) as Record<string, unknown>)
    const name =
      ((user.data as { user?: { display_name?: string } } | undefined)?.user?.display_name as
        string | undefined) ?? tokens.openId
    await saveTokens(req.payload, {
      ...tokens,
      connectedAs: name,
      connectedAt: new Date().toISOString(),
    } as TikTokSettings)
    return page('TikTok connected', `Posts will go to <b>${esc(name)}</b>.`)
  } catch (err) {
    req.payload.logger.error({ msg: '[social] tiktok connect failed', error: String(err) })
    return page(
      'TikTok connection failed',
      esc(err instanceof Error ? err.message : String(err)),
      502,
    )
  }
}
