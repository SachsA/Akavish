import { afterEach, describe, expect, it, vi } from 'vitest'
import { GET } from './route'

afterEach(() => vi.unstubAllEnvs())

describe('/api/version', () => {
  it('gives the commit Vercel built, or null', async () => {
    vi.stubEnv('VERCEL_GIT_COMMIT_SHA', 'abc123')
    const res = GET()
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(await res.json()).toEqual({ sha: 'abc123' })
    vi.stubEnv('VERCEL_GIT_COMMIT_SHA', '')
    expect(await GET().json()).toEqual({ sha: null })
  })
})
