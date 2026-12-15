// ─── The database pool's own errors (AKAVISH-CMS-3, 2026-12-15) ─────────────
// An idle connection dropped by the server or the network ("Connection
// terminated unexpectedly") is an 'error' event on node-postgres' pool. With no
// listener, Node throws it as an uncaught exception, which can take the whole
// CMS down; the pool already replaces the connection by itself, so a log line
// is all it needs. Set up in payload.config.ts → onInit.

type Pool = { on?: (event: 'error', listener: (err: Error) => void) => unknown }

/** Log the pool's errors instead of letting them crash the process. Returns whether a pool was found. */
export function watchPool(payload: {
  db: unknown
  logger: { warn: (o: object) => void }
}): boolean {
  const pool = (payload.db as { pool?: Pool } | null)?.pool
  if (typeof pool?.on !== 'function') return false
  pool.on('error', (err) =>
    payload.logger.warn({
      msg: '[db] idle connection lost, the pool replaces it',
      error: err.message,
    }),
  )
  return true
}
