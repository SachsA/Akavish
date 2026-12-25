import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Analytics (2026-12-25): the `analyticsRollup` task, and our own tables
// outside Payload's schema (src/analytics/): `analytics_events`, each event
// the site sends (kept 90 days, no IP, a random visitor id), and
// `analytics_daily`, one row per day, metric and dimension (kept 25 months).

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TYPE "public"."enum_payload_jobs_log_task_slug" ADD VALUE 'analyticsRollup' BEFORE 'monitoring';
  ALTER TYPE "public"."enum_payload_jobs_task_slug" ADD VALUE 'analyticsRollup' BEFORE 'monitoring';
  CREATE TABLE IF NOT EXISTS "analytics_events" (
    "id" bigserial PRIMARY KEY,
    "at" timestamptz NOT NULL DEFAULT now(),
    "type" varchar(16) NOT NULL,
    "visitor" uuid,
    "session" varchar(32),
    "path" varchar(300),
    "kind" varchar(40),
    "article_id" integer,
    "lang" varchar(2),
    "ref" varchar(40),
    "via" varchar(40),
    "device" varchar(8),
    "new_visitor" boolean,
    "entry" boolean,
    "depth" smallint,
    "active_ms" integer,
    "done" boolean,
    "query" varchar(100),
    "results" integer,
    "network" varchar(40),
    "tool" varchar(40)
  );
  CREATE INDEX IF NOT EXISTS "analytics_events_at_idx" ON "analytics_events" ("at");
  CREATE INDEX IF NOT EXISTS "analytics_events_type_at_idx" ON "analytics_events" ("type", "at");
  CREATE INDEX IF NOT EXISTS "analytics_events_article_idx" ON "analytics_events" ("article_id", "at") WHERE "article_id" IS NOT NULL;
  CREATE TABLE IF NOT EXISTS "analytics_daily" (
    "day" date NOT NULL,
    "metric" varchar(40) NOT NULL,
    "dim" varchar(120) NOT NULL,
    "value" bigint NOT NULL,
    PRIMARY KEY ("day", "metric", "dim")
  );`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE IF EXISTS "analytics_daily";
  DROP TABLE IF EXISTS "analytics_events";
   ALTER TABLE "payload_jobs_log" ALTER COLUMN "task_slug" SET DATA TYPE text;
  DROP TYPE "public"."enum_payload_jobs_log_task_slug";
  CREATE TYPE "public"."enum_payload_jobs_log_task_slug" AS ENUM('inline', 'hookArticle', 'translateArticle', 'translateTaxonomy', 'scoutTick', 'esportSync', 'gameReleaseAlerts', 'gameDetails', 'semanticIndex', 'esportDescriptions', 'esportCompetitions', 'socialPost', 'scoutDraft', 'monitoring', 'schedulePublish');
  ALTER TABLE "payload_jobs_log" ALTER COLUMN "task_slug" SET DATA TYPE "public"."enum_payload_jobs_log_task_slug" USING "task_slug"::"public"."enum_payload_jobs_log_task_slug";
  ALTER TABLE "payload_jobs" ALTER COLUMN "task_slug" SET DATA TYPE text;
  DROP TYPE "public"."enum_payload_jobs_task_slug";
  CREATE TYPE "public"."enum_payload_jobs_task_slug" AS ENUM('inline', 'hookArticle', 'translateArticle', 'translateTaxonomy', 'scoutTick', 'esportSync', 'gameReleaseAlerts', 'gameDetails', 'semanticIndex', 'esportDescriptions', 'esportCompetitions', 'socialPost', 'scoutDraft', 'monitoring', 'schedulePublish');
  ALTER TABLE "payload_jobs" ALTER COLUMN "task_slug" SET DATA TYPE "public"."enum_payload_jobs_task_slug" USING "task_slug"::"public"."enum_payload_jobs_task_slug";`)
}
