import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Monitoring (2026-12-23): the `monitoring` task (src/monitoring/run.ts).

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TYPE "public"."enum_payload_jobs_log_task_slug" ADD VALUE 'monitoring' BEFORE 'schedulePublish';
  ALTER TYPE "public"."enum_payload_jobs_task_slug" ADD VALUE 'monitoring' BEFORE 'schedulePublish';`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "payload_jobs_log" ALTER COLUMN "task_slug" SET DATA TYPE text;
  DROP TYPE "public"."enum_payload_jobs_log_task_slug";
  CREATE TYPE "public"."enum_payload_jobs_log_task_slug" AS ENUM('inline', 'hookArticle', 'translateArticle', 'translateTaxonomy', 'scoutTick', 'esportSync', 'gameReleaseAlerts', 'gameDetails', 'semanticIndex', 'esportDescriptions', 'esportCompetitions', 'socialPost', 'scoutDraft', 'schedulePublish');
  ALTER TABLE "payload_jobs_log" ALTER COLUMN "task_slug" SET DATA TYPE "public"."enum_payload_jobs_log_task_slug" USING "task_slug"::"public"."enum_payload_jobs_log_task_slug";
  ALTER TABLE "payload_jobs" ALTER COLUMN "task_slug" SET DATA TYPE text;
  DROP TYPE "public"."enum_payload_jobs_task_slug";
  CREATE TYPE "public"."enum_payload_jobs_task_slug" AS ENUM('inline', 'hookArticle', 'translateArticle', 'translateTaxonomy', 'scoutTick', 'esportSync', 'gameReleaseAlerts', 'gameDetails', 'semanticIndex', 'esportDescriptions', 'esportCompetitions', 'socialPost', 'scoutDraft', 'schedulePublish');
  ALTER TABLE "payload_jobs" ALTER COLUMN "task_slug" SET DATA TYPE "public"."enum_payload_jobs_task_slug" USING "task_slug"::"public"."enum_payload_jobs_task_slug";`)
}
