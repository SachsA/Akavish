// ─── /mcp: the private MCP server's front door ───────────────────────────────
// OAuth 2.1 with Clerk as the authorization server (@clerk/mcp-tools): the
// client signs in on Akavish's Clerk (PKCE, consent screen) and sends an
// access token bound to this URL (its `aud`); Clerk's SDK checks signature,
// expiry, audience and scope. Then one more lock: the token must be the
// owner's (MCP_OWNER_CLERK_ID), since any reader can sign in to Clerk.
//
// Off unless CLERK_SECRET_KEY, CLERK_PUBLISHABLE_KEY and MCP_OWNER_CLERK_ID
// are all set (404). Nothing without a token, not even the tool list. No
// activity is reported to Clerk.

import { type ClerkEnv, clerkInstrumentHandler, isClerkAuthInfo } from '@clerk/mcp-tools/fetch'
import { type AuthInfo, createMcpHandler } from '@modelcontextprotocol/server'
import type { Payload } from 'payload'
import { makeContext } from '../scout/run'
import { createStudioServer, quote } from './studio'

export const MCP_PATH = '/mcp'
export const METADATA_PATH = `/.well-known/oauth-protected-resource${MCP_PATH}`
const MAX_BODY_BYTES = 256 * 1024
const RATE_MAX = 60
const RATE_WINDOW_MS = 60_000

export interface StudioConfig {
  resourceUrl: string
  serverUrl: string
  ownerId: string
  clerk: ClerkEnv
}

/** The config, or null when the private MCP is off. */
export function studioConfig(
  env: Record<string, string | undefined> = process.env,
): StudioConfig | null {
  const secretKey = env.CLERK_SECRET_KEY?.trim()
  const publishableKey = env.CLERK_PUBLISHABLE_KEY?.trim()
  const ownerId = env.MCP_OWNER_CLERK_ID?.trim()
  const serverUrl = (env.SERVER_URL || 'http://localhost:3001').replace(/\/+$/, '')
  if (!secretKey || !publishableKey || !ownerId) return null
  return {
    resourceUrl: env.MCP_RESOURCE_URL?.trim() || `${serverUrl}${MCP_PATH}`,
    serverUrl,
    ownerId,
    clerk: { CLERK_SECRET_KEY: secretKey, CLERK_PUBLISHABLE_KEY: publishableKey } as ClerkEnv,
  }
}

/** A sliding-window limit per key, in memory (one CMS instance). */
export function rateLimiter(max = RATE_MAX, windowMs = RATE_WINDOW_MS) {
  const hits = new Map<string, number[]>()
  return (key: string, now = Date.now()): boolean => {
    const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs)
    if (recent.length >= max) {
      hits.set(key, recent)
      return false
    }
    recent.push(now)
    hits.set(key, recent)
    return true
  }
}

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  })

/** What a Worker-style handler wants as its `ctx`; we're a long-running server. */
const serverCtx = {
  waitUntil: (p: Promise<unknown>) => void p.catch(() => undefined),
  passThroughOnException: () => undefined,
}

export type StudioEndpoint = (request: Request) => Promise<Response>

export function makeStudioEndpoint(
  config: StudioConfig,
  getPayload: () => Promise<Payload>,
): StudioEndpoint {
  const allow = rateLimiter()
  // One stranger's alert per 10 minutes at most on Discord.
  let lastStrangerAlert = 0

  const audit = async (payload: Payload, text: string) => {
    payload.logger.info({ msg: '[mcp] write', text })
    await makeContext(payload)
      .notify({ content: `🤖 **MCP** : ${text}` })
      .catch(() => undefined)
  }

  const mcp = createMcpHandler(
    async () => {
      const payload = await getPayload()
      return createStudioServer({
        payload,
        serverUrl: config.serverUrl,
        audit: (text) => audit(payload, text),
      })
    },
    { responseMode: 'json', keepAliveMs: 0, maxRequestBodySize: MAX_BODY_BYTES },
  )

  const owned = async (request: Request, { authInfo }: { authInfo: AuthInfo | undefined }) => {
    const userId = isClerkAuthInfo(authInfo) ? authInfo.extra.userId : null
    if (userId !== config.ownerId) {
      const payload = await getPayload()
      payload.logger.warn({ msg: '[mcp] token of another account refused' })
      if (Date.now() - lastStrangerAlert > 10 * 60_000) {
        lastStrangerAlert = Date.now()
        await makeContext(payload)
          .notify({
            content: `🚨 **MCP** : un autre compte Clerk${userId ? ` (${quote(userId, 40)})` : ''} a présenté un jeton valide. Refusé. Révoque son accès dans Clerk si ce n'est pas toi.`,
          })
          .catch(() => undefined)
      }
      return json({ error: 'forbidden', error_description: 'This MCP server is private.' }, 403)
    }
    if (!allow(userId)) return json({ error: 'rate_limited' }, 429)
    return mcp.fetch(request, { authInfo })
  }

  const authed = clerkInstrumentHandler<ClerkEnv>(owned, {
    resourceUrl: config.resourceUrl,
    requiredScopes: ['profile'],
    discoverable: false,
    reporting: false,
    onAuthFailure: (failure) => {
      void getPayload()
        .then((p) => p.logger.info({ msg: '[mcp] auth refused', reason: failure.reason }))
        .catch(() => undefined)
    },
  })

  return (request: Request) => authed(request, config.clerk, serverCtx)
}

let cached: { key: string; endpoint: StudioEndpoint } | null = null

/** The route's handler: 404 while the private MCP is off. */
export async function serveStudio(
  request: Request,
  getPayload: () => Promise<Payload>,
): Promise<Response> {
  const config = studioConfig()
  if (!config) return json({ error: 'not_found' }, 404)
  const key = `${config.resourceUrl}|${config.ownerId}|${config.clerk.CLERK_PUBLISHABLE_KEY}`
  if (!cached || cached.key !== key)
    cached = { key, endpoint: makeStudioEndpoint(config, getPayload) }
  return cached.endpoint(request)
}
