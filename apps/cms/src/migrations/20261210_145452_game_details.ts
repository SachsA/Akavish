import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TYPE "public"."enum_payload_jobs_log_task_slug" ADD VALUE 'gameDetails' BEFORE 'esportDescriptions';
  ALTER TYPE "public"."enum_payload_jobs_task_slug" ADD VALUE 'gameDetails' BEFORE 'esportDescriptions';
  CREATE TABLE "game_achievements" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"game_id" integer,
  	"app_id" numeric,
  	"count" numeric,
  	"items" jsonb,
  	"checked_at" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "games" ADD COLUMN "description" varchar;
  ALTER TABLE "games" ADD COLUMN "description_fr" varchar;
  ALTER TABLE "games" ADD COLUMN "description_locked" boolean;
  ALTER TABLE "games" ADD COLUMN "description_key" varchar;
  ALTER TABLE "games" ADD COLUMN "time_to_beat_main" numeric;
  ALTER TABLE "games" ADD COLUMN "time_to_beat_extras" numeric;
  ALTER TABLE "games" ADD COLUMN "time_to_beat_complete" numeric;
  ALTER TABLE "games" ADD COLUMN "time_to_beat_count" numeric;
  ALTER TABLE "games" ADD COLUMN "igdb_id" numeric;
  ALTER TABLE "games" ADD COLUMN "steam_app_id" numeric;
  ALTER TABLE "games" ADD COLUMN "details_checked_at" timestamp(3) with time zone;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "game_achievements_id" integer;
  ALTER TABLE "game_achievements" ADD CONSTRAINT "game_achievements_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE set null ON UPDATE no action;
  CREATE UNIQUE INDEX "game_achievements_game_idx" ON "game_achievements" USING btree ("game_id");
  CREATE INDEX "game_achievements_updated_at_idx" ON "game_achievements" USING btree ("updated_at");
  CREATE INDEX "game_achievements_created_at_idx" ON "game_achievements" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_game_achievements_fk" FOREIGN KEY ("game_achievements_id") REFERENCES "public"."game_achievements"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_game_achievements_id_idx" ON "payload_locked_documents_rels" USING btree ("game_achievements_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "game_achievements" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "game_achievements" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_game_achievements_fk";
  
  ALTER TABLE "payload_jobs_log" ALTER COLUMN "task_slug" SET DATA TYPE text;
  DROP TYPE "public"."enum_payload_jobs_log_task_slug";
  CREATE TYPE "public"."enum_payload_jobs_log_task_slug" AS ENUM('inline', 'hookArticle', 'translateArticle', 'translateTaxonomy', 'scoutTick', 'esportSync', 'esportDescriptions', 'esportCompetitions', 'socialPost', 'scoutDraft', 'schedulePublish');
  ALTER TABLE "payload_jobs_log" ALTER COLUMN "task_slug" SET DATA TYPE "public"."enum_payload_jobs_log_task_slug" USING "task_slug"::"public"."enum_payload_jobs_log_task_slug";
  ALTER TABLE "payload_jobs" ALTER COLUMN "task_slug" SET DATA TYPE text;
  DROP TYPE "public"."enum_payload_jobs_task_slug";
  CREATE TYPE "public"."enum_payload_jobs_task_slug" AS ENUM('inline', 'hookArticle', 'translateArticle', 'translateTaxonomy', 'scoutTick', 'esportSync', 'esportDescriptions', 'esportCompetitions', 'socialPost', 'scoutDraft', 'schedulePublish');
  ALTER TABLE "payload_jobs" ALTER COLUMN "task_slug" SET DATA TYPE "public"."enum_payload_jobs_task_slug" USING "task_slug"::"public"."enum_payload_jobs_task_slug";
  DROP INDEX "payload_locked_documents_rels_game_achievements_id_idx";
  ALTER TABLE "games" DROP COLUMN "description";
  ALTER TABLE "games" DROP COLUMN "description_fr";
  ALTER TABLE "games" DROP COLUMN "description_locked";
  ALTER TABLE "games" DROP COLUMN "description_key";
  ALTER TABLE "games" DROP COLUMN "time_to_beat_main";
  ALTER TABLE "games" DROP COLUMN "time_to_beat_extras";
  ALTER TABLE "games" DROP COLUMN "time_to_beat_complete";
  ALTER TABLE "games" DROP COLUMN "time_to_beat_count";
  ALTER TABLE "games" DROP COLUMN "igdb_id";
  ALTER TABLE "games" DROP COLUMN "steam_app_id";
  ALTER TABLE "games" DROP COLUMN "details_checked_at";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "game_achievements_id";`)
}
