import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TYPE "public"."enum_payload_jobs_log_task_slug" ADD VALUE 'hookArticle' BEFORE 'translateArticle';
  ALTER TYPE "public"."enum_payload_jobs_task_slug" ADD VALUE 'hookArticle' BEFORE 'translateArticle';
  ALTER TABLE "articles" ADD COLUMN "hook" varchar;
  ALTER TABLE "articles" ADD COLUMN "fr_hook" varchar;
  ALTER TABLE "_articles_v" ADD COLUMN "version_hook" varchar;
  ALTER TABLE "_articles_v" ADD COLUMN "version_fr_hook" varchar;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "payload_jobs_log" ALTER COLUMN "task_slug" SET DATA TYPE text;
  DROP TYPE "public"."enum_payload_jobs_log_task_slug";
  CREATE TYPE "public"."enum_payload_jobs_log_task_slug" AS ENUM('inline', 'translateArticle', 'translateTaxonomy', 'scoutTick', 'esportSync', 'esportDescriptions', 'esportCompetitions', 'socialPost', 'scoutDraft', 'schedulePublish');
  ALTER TABLE "payload_jobs_log" ALTER COLUMN "task_slug" SET DATA TYPE "public"."enum_payload_jobs_log_task_slug" USING "task_slug"::"public"."enum_payload_jobs_log_task_slug";
  ALTER TABLE "payload_jobs" ALTER COLUMN "task_slug" SET DATA TYPE text;
  DROP TYPE "public"."enum_payload_jobs_task_slug";
  CREATE TYPE "public"."enum_payload_jobs_task_slug" AS ENUM('inline', 'translateArticle', 'translateTaxonomy', 'scoutTick', 'esportSync', 'esportDescriptions', 'esportCompetitions', 'socialPost', 'scoutDraft', 'schedulePublish');
  ALTER TABLE "payload_jobs" ALTER COLUMN "task_slug" SET DATA TYPE "public"."enum_payload_jobs_task_slug" USING "task_slug"::"public"."enum_payload_jobs_task_slug";
  ALTER TABLE "articles" DROP COLUMN "hook";
  ALTER TABLE "articles" DROP COLUMN "fr_hook";
  ALTER TABLE "_articles_v" DROP COLUMN "version_hook";
  ALTER TABLE "_articles_v" DROP COLUMN "version_fr_hook";`)
}
