import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// The scout's announced events (2026-12-01): scout_stories.event_facts, the
// draft's upcoming showcase or expo, added to the events calendar on
// Publish (src/scout/event-facts.ts). Additive.

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "scout_stories" ADD COLUMN "event_facts" jsonb;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "scout_stories" DROP COLUMN IF EXISTS "event_facts";`)
}
