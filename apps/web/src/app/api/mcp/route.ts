// Public, read-only, stateless MCP server endpoint (Streamable HTTP, JSON responses).
// No session store, no SSE stream, no Redis, and no server secrets.
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import { NextResponse, type NextRequest } from 'next/server'
import { log } from '@/lib/log'
import { createMcpServer } from '@/lib/mcp/server'
import { clientIp, rateLimit, tooManyRequests } from '@/lib/rate-limit'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const RATE_LIMIT_MAX = 60
const RATE_LIMIT_WINDOW_MS = 60_000
const MAX_REQUEST_BODY_BYTES = 64 * 1024

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept, Mcp-Session-Id, MCP-Protocol-Version',
  'Access-Control-Expose-Headers': 'Mcp-Session-Id, MCP-Protocol-Version',
} as const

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

  const server = createMcpServer()
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
    maxRequestBodySize: MAX_REQUEST_BODY_BYTES,
  })

  try {
    await server.connect(transport)
    const response = await transport.handleRequest(req)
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
  } finally {
    await transport.close().catch(() => undefined)
    await server.close().catch(() => undefined)
  }
}
