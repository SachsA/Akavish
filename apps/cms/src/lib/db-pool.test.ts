import { EventEmitter } from 'node:events'
import { describe, expect, it, vi } from 'vitest'
import { watchPool } from './db-pool'

describe('watchPool', () => {
  it('logs a dropped idle connection instead of throwing it', () => {
    const pool = new EventEmitter()
    const warn = vi.fn()
    expect(watchPool({ db: { pool }, logger: { warn } })).toBe(true)
    // Without a listener, emitting 'error' would throw.
    expect(() => pool.emit('error', new Error('Connection terminated unexpectedly'))).not.toThrow()
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({ error: 'Connection terminated unexpectedly' }),
    )
  })

  it('does nothing without a pool', () => {
    expect(watchPool({ db: {}, logger: { warn: vi.fn() } })).toBe(false)
    expect(watchPool({ db: null, logger: { warn: vi.fn() } })).toBe(false)
  })
})
