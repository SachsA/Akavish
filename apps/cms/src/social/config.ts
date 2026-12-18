// ─── Social networks: configuration (2026-12-08) ─────────────────────────────
// From environment variables (Railway). A network without its variables is
// simply skipped, so a fresh clone, CI and the tests never post anything.
// The switches (which networks are on, X's limits) are in /admin → Social
// settings; TikTok's tokens are kept there too, after "Connect TikTok".

export interface SocialConfig {
  /** Public Discord channel (announcements): a webhook URL. */
  discordWebhook?: string
  /** Facebook Page and its Instagram professional account. */
  meta?: {
    /** Found from the token when unset (the one Page its system user manages). */
    pageId?: string
    /** System user token of the business portfolio (pages_manage_posts, instagram_content_publish…). */
    token: string
    /** Found from the Page when unset. */
    instagramId?: string
    version: string
  }
  /**
   * `draft` (default since 2026-12-18): the card goes to the account's TikTok
   * inbox as a draft, the editor posts it from the TikTok app (TikTok refused
   * our app for Direct Post: a single account's own app is "internal use").
   * `direct`: Direct Post, needs an approved and audited app.
   */
  tiktok?: { clientKey: string; clientSecret: string; mode: 'draft' | 'direct' }
  /** Ready, off by default (Social settings → X). OAuth 1.0a user context. */
  x?: { apiKey: string; apiSecret: string; accessToken: string; accessSecret: string }
  /** Links: the site, and the CMS (card images, TikTok's redirect). */
  webUrl: string
  serverUrl: string
  /** Signs the card image URLs and TikTok's OAuth state. */
  secret: string
}

const trim = (v: string | undefined) => v?.trim() || undefined

export function socialConfig(env: Record<string, string | undefined> = process.env): SocialConfig {
  const pageId = trim(env.META_PAGE_ID)
  const metaToken = trim(env.META_SYSTEM_TOKEN)
  const tkKey = trim(env.TIKTOK_CLIENT_KEY)
  const tkSecret = trim(env.TIKTOK_CLIENT_SECRET)
  const x = [env.X_API_KEY, env.X_API_SECRET, env.X_ACCESS_TOKEN, env.X_ACCESS_SECRET].map(trim)
  return {
    discordWebhook: trim(env.SOCIAL_DISCORD_WEBHOOK_URL),
    ...(metaToken
      ? {
          meta: {
            ...(pageId ? { pageId } : {}),
            token: metaToken,
            instagramId: trim(env.INSTAGRAM_ACCOUNT_ID),
            version: trim(env.META_GRAPH_VERSION) ?? 'v24.0',
          },
        }
      : {}),
    ...(tkKey && tkSecret
      ? {
          tiktok: {
            clientKey: tkKey,
            clientSecret: tkSecret,
            mode: trim(env.TIKTOK_MODE) === 'direct' ? ('direct' as const) : ('draft' as const),
          },
        }
      : {}),
    ...(x.every(Boolean)
      ? { x: { apiKey: x[0]!, apiSecret: x[1]!, accessToken: x[2]!, accessSecret: x[3]! } }
      : {}),
    webUrl: (env.WEB_URL || 'http://localhost:3000').replace(/\/+$/, ''),
    serverUrl: (env.SERVER_URL || 'http://localhost:3001').replace(/\/+$/, ''),
    secret: env.PAYLOAD_SECRET || 'dev-secret',
  }
}

export type Network = 'discord' | 'facebook' | 'instagram' | 'tiktok' | 'x'
export const NETWORKS: Network[] = ['discord', 'facebook', 'instagram', 'tiktok', 'x']
