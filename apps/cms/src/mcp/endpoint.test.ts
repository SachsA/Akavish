import type { Payload } from 'payload'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { rateLimiter, serveStudio, studioConfig } from './endpoint'
import { adminUrl, quote } from './studio'

// A well-formed (fake) Clerk publishable key: its frontend API is mcp-test.clerk.accounts.dev.
const PK = `pk_test_${Buffer.from('mcp-test.clerk.accounts.dev$').toString('base64')}`
const ENV = {
  CLERK_SECRET_KEY: 'sk_test_fake',
  CLERK_PUBLISHABLE_KEY: PK,
  MCP_OWNER_CLERK_ID: 'user_owner',
}
const logs: unknown[] = []
const fakePayload = async () =>
  ({
    logger: { info: (m: unknown) => logs.push(m), warn: () => {}, error: () => {} },
  }) as unknown as Payload

const rpc = (method: string) =>
  JSON.stringify({
    jsonrpc: '2.0',
    id: 1,
    method,
    params:
      method === 'initialize'
        ? {
            protocolVersion: '2025-06-18',
            capabilities: {},
            clientInfo: { name: 't', version: '1' },
          }
        : {},
  })

afterEach(() => vi.unstubAllEnvs())

describe('studioConfig', () => {
  it('is off unless both Clerk keys and the owner are set', () => {
    expect(studioConfig({})).toBeNull()
    expect(studioConfig({ ...ENV, MCP_OWNER_CLERK_ID: ' ' })).toBeNull()
    expect(studioConfig({ ...ENV, CLERK_SECRET_KEY: '' })).toBeNull()
    expect(studioConfig({ ...ENV, SERVER_URL: 'https://cms.akavish.gg/' })).toMatchObject({
      resourceUrl: 'https://cms.akavish.gg/mcp',
      serverUrl: 'https://cms.akavish.gg',
      ownerId: 'user_owner',
    })
    expect(studioConfig({ ...ENV, MCP_RESOURCE_URL: 'https://x.test/mcp' })?.resourceUrl).toBe(
      'https://x.test/mcp',
    )
  })
})

describe('rateLimiter', () => {
  it('lets N calls through per window, per key', () => {
    const allow = rateLimiter(2, 1000)
    expect([allow('a', 0), allow('a', 10), allow('a', 20), allow('b', 20)]).toEqual([
      true,
      true,
      false,
      true,
    ])
    expect(allow('a', 1011)).toBe(true)
  })
})

describe('serveStudio', () => {
  const post = (body: string, headers: Record<string, string> = {}) =>
    new Request('https://cms.test/mcp', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        ...headers,
      },
      body,
    })

  it('is a 404 while off', async () => {
    vi.stubEnv('CLERK_SECRET_KEY', '')
    vi.stubEnv('MCP_OWNER_CLERK_ID', '')
    expect((await serveStudio(post(rpc('initialize')), fakePayload)).status).toBe(404)
  })

  describe('when on', () => {
    const on = () => {
      for (const [k, v] of Object.entries(ENV)) vi.stubEnv(k, v)
      vi.stubEnv('SERVER_URL', 'https://cms.test')
    }

    it('asks for a token for everything, even the tool list, and points to its metadata', async () => {
      on()
      for (const method of ['initialize', 'tools/list']) {
        const res = await serveStudio(post(rpc(method)), fakePayload)
        expect(res.status).toBe(401)
        expect(res.headers.get('www-authenticate')).toContain(
          'resource_metadata="https://cms.test/.well-known/oauth-protected-resource/mcp"',
        )
      }
      const bad = await serveStudio(
        post(rpc('tools/list'), { authorization: 'Bearer nope' }),
        fakePayload,
      )
      expect(bad.status).toBe(401)
    })

    it('serves the protected resource metadata: this URL, Clerk as the authorization server', async () => {
      on()
      const res = await serveStudio(
        new Request('https://cms.test/.well-known/oauth-protected-resource/mcp'),
        fakePayload,
      )
      expect(res.status).toBe(200)
      const meta = (await res.json()) as { resource: string; authorization_servers: string[] }
      expect(meta.resource).toBe('https://cms.test/mcp')
      expect(meta.authorization_servers).toEqual(['https://mcp-test.clerk.accounts.dev'])
    })
  })
})

describe('helpers', () => {
  it('builds admin links and flattens outside text for Discord', () => {
    expect(adminUrl('https://cms.test/', 12)).toBe('https://cms.test/admin/collections/articles/12')
    expect(quote('  **Big**\n news @everyone <x> ')).toBe('Big news everyone x')
    expect(quote('a'.repeat(100), 10)).toBe(`${'a'.repeat(9)}…`)
  })
})
