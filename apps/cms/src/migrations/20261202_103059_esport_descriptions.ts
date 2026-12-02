import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// 2026-12-02: a short description (English, French) on esport players,
// teams, competitions and editions, written by Haiku from the stored facts
// (src/esport/descriptions.ts), and the esportDescriptions job. Additive:
// four nullable columns per table, an index on description_at.

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TYPE "public"."enum_payload_jobs_log_task_slug" ADD VALUE IF NOT EXISTS 'esportDescriptions' BEFORE 'esportCompetitions';
  ALTER TYPE "public"."enum_payload_jobs_task_slug" ADD VALUE IF NOT EXISTS 'esportDescriptions' BEFORE 'esportCompetitions';
  ALTER TABLE "esport_leagues" ADD COLUMN "description" varchar;
  ALTER TABLE "esport_leagues" ADD COLUMN "description_fr" varchar;
  ALTER TABLE "esport_leagues" ADD COLUMN "description_key" varchar;
  ALTER TABLE "esport_leagues" ADD COLUMN "description_at" timestamp(3) with time zone;
  ALTER TABLE "esport_series" ADD COLUMN "description" varchar;
  ALTER TABLE "esport_series" ADD COLUMN "description_fr" varchar;
  ALTER TABLE "esport_series" ADD COLUMN "description_key" varchar;
  ALTER TABLE "esport_series" ADD COLUMN "description_at" timestamp(3) with time zone;
  ALTER TABLE "esport_teams" ADD COLUMN "description" varchar;
  ALTER TABLE "esport_teams" ADD COLUMN "description_fr" varchar;
  ALTER TABLE "esport_teams" ADD COLUMN "description_key" varchar;
  ALTER TABLE "esport_teams" ADD COLUMN "description_at" timestamp(3) with time zone;
  ALTER TABLE "esport_players" ADD COLUMN "description" varchar;
  ALTER TABLE "esport_players" ADD COLUMN "description_fr" varchar;
  ALTER TABLE "esport_players" ADD COLUMN "description_key" varchar;
  ALTER TABLE "esport_players" ADD COLUMN "description_at" timestamp(3) with time zone;
  CREATE INDEX "esport_leagues_description_at_idx" ON "esport_leagues" USING btree ("description_at");
  CREATE INDEX "esport_series_description_at_idx" ON "esport_series" USING btree ("description_at");
  CREATE INDEX "esport_teams_description_at_idx" ON "esport_teams" USING btree ("description_at");
  CREATE INDEX "esport_players_description_at_idx" ON "esport_players" USING btree ("description_at");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "payload_jobs_log" ALTER COLUMN "task_slug" SET DATA TYPE text;
  DROP TYPE "public"."enum_payload_jobs_log_task_slug";
  CREATE TYPE "public"."enum_payload_jobs_log_task_slug" AS ENUM('inline', 'translateArticle', 'translateTaxonomy', 'scoutTick', 'esportSync', 'esportCompetitions', 'scoutDraft', 'schedulePublish');
  ALTER TABLE "payload_jobs_log" ALTER COLUMN "task_slug" SET DATA TYPE "public"."enum_payload_jobs_log_task_slug" USING "task_slug"::"public"."enum_payload_jobs_log_task_slug";
  ALTER TABLE "payload_jobs" ALTER COLUMN "task_slug" SET DATA TYPE text;
  DROP TYPE "public"."enum_payload_jobs_task_slug";
  CREATE TYPE "public"."enum_payload_jobs_task_slug" AS ENUM('inline', 'translateArticle', 'translateTaxonomy', 'scoutTick', 'esportSync', 'esportCompetitions', 'scoutDraft', 'schedulePublish');
  ALTER TABLE "payload_jobs" ALTER COLUMN "task_slug" SET DATA TYPE "public"."enum_payload_jobs_task_slug" USING "task_slug"::"public"."enum_payload_jobs_task_slug";
  DROP INDEX IF EXISTS "esport_leagues_description_at_idx";
  DROP INDEX IF EXISTS "esport_series_description_at_idx";
  DROP INDEX IF EXISTS "esport_teams_description_at_idx";
  DROP INDEX IF EXISTS "esport_players_description_at_idx";
  ALTER TABLE "esport_leagues" DROP COLUMN IF EXISTS "description";
  ALTER TABLE "esport_leagues" DROP COLUMN IF EXISTS "description_fr";
  ALTER TABLE "esport_leagues" DROP COLUMN IF EXISTS "description_key";
  ALTER TABLE "esport_leagues" DROP COLUMN IF EXISTS "description_at";
  ALTER TABLE "esport_series" DROP COLUMN IF EXISTS "description";
  ALTER TABLE "esport_series" DROP COLUMN IF EXISTS "description_fr";
  ALTER TABLE "esport_series" DROP COLUMN IF EXISTS "description_key";
  ALTER TABLE "esport_series" DROP COLUMN IF EXISTS "description_at";
  ALTER TABLE "esport_teams" DROP COLUMN IF EXISTS "description";
  ALTER TABLE "esport_teams" DROP COLUMN IF EXISTS "description_fr";
  ALTER TABLE "esport_teams" DROP COLUMN IF EXISTS "description_key";
  ALTER TABLE "esport_teams" DROP COLUMN IF EXISTS "description_at";
  ALTER TABLE "esport_players" DROP COLUMN IF EXISTS "description";
  ALTER TABLE "esport_players" DROP COLUMN IF EXISTS "description_fr";
  ALTER TABLE "esport_players" DROP COLUMN IF EXISTS "description_key";
  ALTER TABLE "esport_players" DROP COLUMN IF EXISTS "description_at";`)
}
