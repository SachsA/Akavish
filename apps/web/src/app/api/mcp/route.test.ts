import { beforeEach, describe, expect, it } from 'vitest'
import { NextRequest } from 'next/server'
import { resetRateLimits } from '@/lib/rate-limit'
import { DELETE, GET, OPTIONS, POST } from './route'

function mcpPost(body: unknown, ip = '203.0.113.10') {
  return new NextRequest('http://localhost:3000/api/mcp', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      'x-real-ip': ip,
    },
    body: JSON.stringify(body),
  })
}

describe('/api/mcp route', () => {
  beforeEach(() => {
    resetRateLimits()
  })

  it('handles OPTIONS preflight and rejects GET/DELETE in stateless mode', async () => {
    const preflight = await OPTIONS()
    expect(preflight.status).toBe(204)
    expect(preflight.headers.get('access-control-allow-origin')).toBe('*')

    const getRes = await GET()
    expect(getRes.status).toBe(405)
    expect(getRes.headers.get('allow')).toContain('POST')

    const deleteRes = await DELETE()
    expect(deleteRes.status).toBe(405)
  })

  it('responds with JSON to initialize and tools/list requests', async () => {
    const initRes = await POST(
      mcpPost({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-03-26',
          capabilities: {},
          clientInfo: { name: 'vitest', version: '1.0.0' },
        },
      })
    )

    expect(initRes.status).toBe(200)
    expect(initRes.headers.get('content-type')).toContain('application/json')
    const initJson = (await initRes.json()) as { result: { serverInfo: { name: string } } }
    expect(initJson.result.serverInfo.name).toBe('akavish')

    const listRes = await POST(
      mcpPost({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/list',
        params: {},
      })
    )
    expect(listRes.status).toBe(200)
    const listJson = (await listRes.json()) as { result: { tools: Array<{ name: string }> } }
    expect(listJson.result.tools.map((t) => t.name).sort()).toEqual([
      'get_article',
      'get_game',
      'list_esport_matches',
      'list_events',
      'list_latest_articles',
      'list_upcoming_releases',
      'search_articles',
      'search_games',
    ])
  })

  it('rate limits requests per IP', async () => {
    let lastStatus = 200
    let retryAfter: string | null = null
    for (let i = 0; i < 61; i++) {
      const res = await POST(
        mcpPost(
          {
            jsonrpc: '2.0',
            id: i,
            method: 'tools/list',
            params: {},
          },
          '198.51.100.7'
        )
      )
      lastStatus = res.status
      retryAfter = res.headers.get('retry-after')
    }
    expect(lastStatus).toBe(429)
    expect(retryAfter).toBeTruthy()
  })
})
