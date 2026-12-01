import { describe, expect, it } from 'vitest'
import { staleBefore } from './stale'

const at = (hhmm: string) => new Date(`2026-12-01T${hhmm}:00Z`)

describe('staleBefore', () => {
  it('after a redeploy: a run older than the server is dead once it has been up 2 minutes', () => {
    // Run started 16:10 by the old server, new server up at 16:12.
    expect(staleBefore(at('16:15'), at('16:12'))).toEqual(at('16:12'))
  })
  it('right after boot: only the 20-minute rule (the old server may still be finishing)', () => {
    expect(staleBefore(at('16:13'), at('16:12'))).toEqual(at('15:53'))
  })
  it('a server up for long: the 20-minute rule', () => {
    expect(staleBefore(at('16:15'), at('09:00'))).toEqual(at('15:55'))
  })
})
