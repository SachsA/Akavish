import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// 2026-12-07: the official YouTube channel of a company (and when it was
// looked for) and of a show (Events), where the scout takes the trailers of a
// showcase recap or live page (src/scout/youtube.ts). Additive: three
// nullable columns.

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "companies" ADD COLUMN "youtube_channel_id" varchar;
  ALTER TABLE "companies" ADD COLUMN "youtube_checked_at" timestamp(3) with time zone;
  ALTER TABLE "events" ADD COLUMN "youtube_channel_id" varchar;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "companies" DROP COLUMN "youtube_channel_id";
  ALTER TABLE "companies" DROP COLUMN "youtube_checked_at";
  ALTER TABLE "events" DROP COLUMN "youtube_channel_id";`)
}
