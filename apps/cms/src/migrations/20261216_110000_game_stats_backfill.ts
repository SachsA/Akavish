import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'
import { recomputeGameStats } from '../lib/game-reviews'

// The players' stats (game-stats, lib/game-reviews.ts) of the games that had
// playthroughs before the V2 hooks existed (2026-12-16). Data only: the next
// playthrough of a game would have done it, this does it for all at once.
export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  const res = await db.execute(
    sql`SELECT DISTINCT "game_id" FROM "game_runs" WHERE "game_id" IS NOT NULL`,
  )
  const rows = (res as unknown as { rows: Array<{ game_id: number }> }).rows ?? []
  for (const r of rows) await recomputeGameStats(payload, r.game_id, req)
}

export async function down({ db }: MigrateDownArgs): Promise<void> {
  // Nothing to undo: the stats are rewritten by the next playthrough anyway.
  void db
}
