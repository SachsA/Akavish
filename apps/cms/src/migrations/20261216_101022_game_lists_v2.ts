import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_review_reports_reason" AS ENUM('spam', 'harassment', 'illegal', 'other');
  CREATE TYPE "public"."enum_review_reports_status" AS ENUM('open', 'resolved');
  ALTER TYPE "public"."enum_reader_notifications_kind" ADD VALUE 'game_release';
  ALTER TYPE "public"."enum_reader_notifications_kind" ADD VALUE 'game_date';
  ALTER TYPE "public"."enum_payload_jobs_log_task_slug" ADD VALUE 'gameReleaseAlerts' BEFORE 'gameDetails';
  ALTER TYPE "public"."enum_payload_jobs_task_slug" ADD VALUE 'gameReleaseAlerts' BEFORE 'gameDetails';
  CREATE TABLE "game_stats" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"game_id" integer NOT NULL,
  	"rating_avg" numeric,
  	"rating_count" numeric DEFAULT 0,
  	"main" numeric,
  	"main_runs" numeric DEFAULT 0,
  	"extras" numeric,
  	"extras_runs" numeric DEFAULT 0,
  	"complete" numeric,
  	"complete_runs" numeric DEFAULT 0,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "review_reports" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"run_id" integer NOT NULL,
  	"reader_id" integer NOT NULL,
  	"reason" "enum_review_reports_reason" NOT NULL,
  	"note" varchar,
  	"status" "enum_review_reports_status" DEFAULT 'open' NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "games" ADD COLUMN "parent_game_id" integer;
  ALTER TABLE "readers" ADD COLUMN "notify_wishlist_release" boolean DEFAULT true;
  ALTER TABLE "readers" ADD COLUMN "notify_release_dates" boolean DEFAULT true;
  ALTER TABLE "game_runs" ADD COLUMN "hidden" boolean DEFAULT false;
  ALTER TABLE "game_runs" ADD COLUMN "auto_hidden" boolean DEFAULT false;
  ALTER TABLE "game_runs" ADD COLUMN "report_count" numeric DEFAULT 0;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "game_stats_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "review_reports_id" integer;
  ALTER TABLE "game_stats" ADD CONSTRAINT "game_stats_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "review_reports" ADD CONSTRAINT "review_reports_run_id_game_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."game_runs"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "review_reports" ADD CONSTRAINT "review_reports_reader_id_readers_id_fk" FOREIGN KEY ("reader_id") REFERENCES "public"."readers"("id") ON DELETE set null ON UPDATE no action;
  CREATE UNIQUE INDEX "game_stats_game_idx" ON "game_stats" USING btree ("game_id");
  CREATE INDEX "game_stats_updated_at_idx" ON "game_stats" USING btree ("updated_at");
  CREATE INDEX "game_stats_created_at_idx" ON "game_stats" USING btree ("created_at");
  CREATE INDEX "review_reports_run_idx" ON "review_reports" USING btree ("run_id");
  CREATE INDEX "review_reports_reader_idx" ON "review_reports" USING btree ("reader_id");
  CREATE INDEX "review_reports_status_idx" ON "review_reports" USING btree ("status");
  CREATE INDEX "review_reports_updated_at_idx" ON "review_reports" USING btree ("updated_at");
  CREATE INDEX "review_reports_created_at_idx" ON "review_reports" USING btree ("created_at");
  CREATE UNIQUE INDEX "reader_run_idx" ON "review_reports" USING btree ("reader_id","run_id");
  ALTER TABLE "games" ADD CONSTRAINT "games_parent_game_id_games_id_fk" FOREIGN KEY ("parent_game_id") REFERENCES "public"."games"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_game_stats_fk" FOREIGN KEY ("game_stats_id") REFERENCES "public"."game_stats"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_review_reports_fk" FOREIGN KEY ("review_reports_id") REFERENCES "public"."review_reports"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "games_parent_game_idx" ON "games" USING btree ("parent_game_id");
  CREATE INDEX "game_runs_hidden_idx" ON "game_runs" USING btree ("hidden");
  CREATE INDEX "payload_locked_documents_rels_game_stats_id_idx" ON "payload_locked_documents_rels" USING btree ("game_stats_id");
  CREATE INDEX "payload_locked_documents_rels_review_reports_id_idx" ON "payload_locked_documents_rels" USING btree ("review_reports_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "game_stats" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "review_reports" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "game_stats" CASCADE;
  DROP TABLE "review_reports" CASCADE;
  ALTER TABLE "games" DROP CONSTRAINT "games_parent_game_id_games_id_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_game_stats_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_review_reports_fk";
  
  ALTER TABLE "reader_notifications" ALTER COLUMN "kind" SET DATA TYPE text;
  DROP TYPE "public"."enum_reader_notifications_kind";
  CREATE TYPE "public"."enum_reader_notifications_kind" AS ENUM('match_start', 'match_end', 'article', 'comment_reply', 'comment_like', 'game_article');
  ALTER TABLE "reader_notifications" ALTER COLUMN "kind" SET DATA TYPE "public"."enum_reader_notifications_kind" USING "kind"::"public"."enum_reader_notifications_kind";
  ALTER TABLE "payload_jobs_log" ALTER COLUMN "task_slug" SET DATA TYPE text;
  DROP TYPE "public"."enum_payload_jobs_log_task_slug";
  CREATE TYPE "public"."enum_payload_jobs_log_task_slug" AS ENUM('inline', 'hookArticle', 'translateArticle', 'translateTaxonomy', 'scoutTick', 'esportSync', 'gameDetails', 'esportDescriptions', 'esportCompetitions', 'socialPost', 'scoutDraft', 'schedulePublish');
  ALTER TABLE "payload_jobs_log" ALTER COLUMN "task_slug" SET DATA TYPE "public"."enum_payload_jobs_log_task_slug" USING "task_slug"::"public"."enum_payload_jobs_log_task_slug";
  ALTER TABLE "payload_jobs" ALTER COLUMN "task_slug" SET DATA TYPE text;
  DROP TYPE "public"."enum_payload_jobs_task_slug";
  CREATE TYPE "public"."enum_payload_jobs_task_slug" AS ENUM('inline', 'hookArticle', 'translateArticle', 'translateTaxonomy', 'scoutTick', 'esportSync', 'gameDetails', 'esportDescriptions', 'esportCompetitions', 'socialPost', 'scoutDraft', 'schedulePublish');
  ALTER TABLE "payload_jobs" ALTER COLUMN "task_slug" SET DATA TYPE "public"."enum_payload_jobs_task_slug" USING "task_slug"::"public"."enum_payload_jobs_task_slug";
  DROP INDEX "games_parent_game_idx";
  DROP INDEX "game_runs_hidden_idx";
  DROP INDEX "payload_locked_documents_rels_game_stats_id_idx";
  DROP INDEX "payload_locked_documents_rels_review_reports_id_idx";
  ALTER TABLE "games" DROP COLUMN "parent_game_id";
  ALTER TABLE "readers" DROP COLUMN "notify_wishlist_release";
  ALTER TABLE "readers" DROP COLUMN "notify_release_dates";
  ALTER TABLE "game_runs" DROP COLUMN "hidden";
  ALTER TABLE "game_runs" DROP COLUMN "auto_hidden";
  ALTER TABLE "game_runs" DROP COLUMN "report_count";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "game_stats_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "review_reports_id";
  DROP TYPE "public"."enum_review_reports_reason";
  DROP TYPE "public"."enum_review_reports_status";`)
}
