// Public, read-only, stateless MCP server endpoint (Streamable HTTP, JSON responses).
// No session store, no SSE stream, no Redis, and no server secrets.
// SDK v2 (2026-12-22): both eras of the protocol. The 2026-07-28 spec (no
// handshake, the version on every request) goes to the SDK's handler; a
// 2025-era request (initialize first) to a stateless transport of our own, so
// that it answers in JSON too. Each request gets a fresh server.
import {
  createMcpHandler,
  isLegacyRequest,
  WebStandardStreamableHTTPServerTransport,
} from '@modelcontextprotocol/server'
import { after, NextResponse, type NextRequest } from 'next/server'
import { mcpToolsCalled } from '@/lib/analytics-shared'
import { log } from '@/lib/log'
import { createMcpServer } from '@/lib/mcp/server'
import { clientIp, rateLimit, tooManyRequests } from '@/lib/rate-limit'
import { readersConfigured, sendAnalytics } from '@/lib/readers'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const RATE_LIMIT_MAX = 60
const RATE_LIMIT_WINDOW_MS = 60_000
const MAX_REQUEST_BODY_BYTES = 64 * 1024

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept, Mcp-Session-Id, MCP-Protocol-Version, Mcp-Method, Mcp-Name',
  'Access-Control-Expose-Headers': 'Mcp-Session-Id, MCP-Protocol-Version',
} as const

// The 2026-07-28 leg. JSON answers, no keep-alive: nothing streams on a
// serverless function.
const modern = createMcpHandler(() => createMcpServer(), {
  legacy: 'reject',
  responseMode: 'json',
  keepAliveMs: 0,
  maxRequestBodySize: MAX_REQUEST_BODY_BYTES,
  // A rejected request (an unknown protocol version, a bad body) is the
  // client's: a warning, not an error for Sentry (AKAVISH-WEB-9).
  onerror: (error) => log.warn('MCP request rejected', { route: '/api/mcp', error: error.message }),
})

/** A 2025-era request: a fresh server on a stateless transport, JSON answers. */
async function legacy(req: Request, parsedBody: unknown): Promise<Response> {
  const server = createMcpServer()
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
    maxRequestBodySize: MAX_REQUEST_BODY_BYTES,
  })
  try {
    await server.connect(transport)
    return await transport.handleRequest(req, { parsedBody })
  } finally {
    await transport.close().catch(() => undefined)
    await server.close().catch(() => undefined)
  }
}

/** The body as JSON, or undefined when it isn't (the SDK then answers the error). */
function parseBody(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

/**
 * The SDK refuses (406) a client whose Accept doesn't name both
 * application/json and text/event-stream, as the spec asks. We only answer
 * JSON: a client that takes JSON (or anything, or says nothing) is served
 * (AKAVISH-WEB-A, 2026-12-23: a client sent Accept without the stream type).
 */
function acceptBoth(headers: Headers): Headers {
  const accept = (headers.get('accept') ?? '').toLowerCase()
  const takesJson = !accept || accept.includes('application/json') || accept.includes('*/*')
  if (!takesJson || accept.includes('text/event-stream')) return headers
  const out = new Headers(headers)
  out.set('accept', 'application/json, text/event-stream')
  return out
}

/** `subscriptions/listen` holds a stream open: not on a serverless function (our tools never change). */
function isListen(req: Request): boolean {
  return (req.headers.get('mcp-method') ?? '').toLowerCase() === 'subscriptions/listen'
}

function withCors(response: Response): Response {
  const headers = new Headers(response.headers)
  for (const [key, value] of Object.entries(CORS_HEADERS)) {
    headers.set(key, value)
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  })
}

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS })
}

export async function GET() {
  return NextResponse.json(
    {
      jsonrpc: '2.0',
      error: { code: -32000, message: 'Method not allowed. Use POST for stateless Streamable HTTP MCP requests.' },
      id: null,
    },
    { status: 405, headers: { Allow: 'POST, OPTIONS', ...CORS_HEADERS } }
  )
}

export async function DELETE() {
  return GET()
}

export async function POST(req: NextRequest) {
  const limited = rateLimit(`mcp:${clientIp(req)}`, RATE_LIMIT_MAX, RATE_LIMIT_WINDOW_MS)
  if (!limited.ok) {
    log.warn('rate limited', { route: '/api/mcp' }) // no IP in logs: personal data
    return withCors(tooManyRequests(limited.retryAfter))
  }

  if (isListen(req)) {
    return NextResponse.json(
      { jsonrpc: '2.0', error: { code: -32601, message: 'subscriptions/listen is not supported here' }, id: null },
      { headers: CORS_HEADERS }
    )
  }

  try {
    const text = await req.text()
    if (new TextEncoder().encode(text).length > MAX_REQUEST_BODY_BYTES) {
      return NextResponse.json(
        { jsonrpc: '2.0', error: { code: -32600, message: 'Request body too large' }, id: null },
        { status: 413, headers: CORS_HEADERS }
      )
    }
    const parsedBody = parseBody(text)
    // Which tools the assistants call (the CMS's analytics, no visitor, no IP).
    const tools = mcpToolsCalled(parsedBody)
    if (tools.length && readersConfigured()) {
      const send = () => sendAnalytics(tools.map((tool) => ({ t: 'mcp', tool })), null).catch(() => undefined)
      try {
        after(send) // after the answer, on Vercel
      } catch {
        void send() // outside a request (tests)
      }
    }
    // The body is read: each leg gets a copy of the request and the parsed JSON.
    const headers = acceptBoth(req.headers)
    const copy = () => new Request(req.url, { method: 'POST', headers, body: text })
    const response = (await isLegacyRequest(copy(), parsedBody, { maxRequestBodySize: MAX_REQUEST_BODY_BYTES }))
      ? await legacy(copy(), parsedBody)
      : await modern.fetch(copy(), parsedBody === undefined ? undefined : { parsedBody })
    return withCors(response)
  } catch (error) {
    log.error('MCP request failed', { route: '/api/mcp', error })
    return NextResponse.json(
      {
        jsonrpc: '2.0',
        error: { code: -32603, message: 'Internal server error' },
        id: null,
      },
      { status: 500, headers: { 'Cache-Control': 'no-store', ...CORS_HEADERS } }
    )
  }
}
