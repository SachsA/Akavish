import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Data only, asked by Alex on 2026-12-31: a robot driving a real browser made
// about 30,000 views from Dec 25 until the site waited for a first gesture
// (8a3dc08, live at 11:41 UTC). Goes: a visit of one single page, on a
// computer, come directly, by a visitor id never seen elsewhere, with no
// search, no share, no article read to the end and no more than 31 s active
// (without a gesture, the tracker stops counting at 30 s).
// Then the days' totals, which the next nightly rollup makes again.
export async function up({ db, payload }: MigrateUpArgs): Promise<void> {
  const res = await db.execute(sql`
    WITH "robot" AS (
      SELECT "visitor" FROM "analytics_events"
      WHERE "visitor" IS NOT NULL AND "at" >= '2026-12-25T00:00:00Z'
      GROUP BY "visitor"
      HAVING MAX("at") < '2026-12-31T11:42:00Z'
        AND COUNT(DISTINCT "session") = 1
        AND COUNT(*) FILTER (WHERE "type" = 'view') = 1
        AND BOOL_AND("type" IN ('view', 'read'))
        AND BOOL_AND("type" <> 'view' OR (
          "device" = 'desktop' AND "entry" IS TRUE AND "new_visitor" IS TRUE
          AND COALESCE("ref", 'direct') = 'direct'))
        AND BOOL_AND("type" <> 'read' OR (
          "done" IS NOT TRUE AND COALESCE("active_ms", 0) <= 31000))
    )
    DELETE FROM "analytics_events" e USING "robot" r
    WHERE e."visitor" = r."visitor"
      AND e."at" >= '2026-12-25T00:00:00Z' AND e."at" < '2026-12-31T11:42:00Z'`)
  payload.logger.info({
    msg: '[analytics] robot views removed',
    events: (res as unknown as { rowCount?: number }).rowCount ?? null,
  })
  await db.execute(sql`
    DELETE FROM "analytics_daily" WHERE "day" >= '2026-12-25' AND "day" <= '2026-12-31'`)
  await db.execute(sql`DELETE FROM "payload_kv" WHERE "key" = 'analytics:rolledUntil'`)
}

// The rows are gone: only a database backup from before has them.
export async function down(_args: MigrateDownArgs): Promise<void> {}
