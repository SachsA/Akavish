import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_social_posts_network" AS ENUM('discord', 'facebook', 'instagram', 'tiktok', 'x');
  CREATE TYPE "public"."enum_social_posts_status" AS ENUM('offered', 'queued', 'processing', 'posted', 'skipped', 'failed');
  ALTER TYPE "public"."enum_payload_jobs_log_task_slug" ADD VALUE 'socialPost' BEFORE 'scoutDraft';
  ALTER TYPE "public"."enum_payload_jobs_task_slug" ADD VALUE 'socialPost' BEFORE 'scoutDraft';
  CREATE TABLE "social_posts" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"article_id" integer NOT NULL,
  	"network" "enum_social_posts_network" NOT NULL,
  	"status" "enum_social_posts_status" NOT NULL,
  	"url" varchar,
  	"external_id" varchar,
  	"error" varchar,
  	"posted_at" timestamp(3) with time zone,
  	"options" jsonb,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "social_settings" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"networks_discord" boolean DEFAULT true,
  	"networks_facebook" boolean DEFAULT true,
  	"networks_instagram" boolean DEFAULT true,
  	"networks_tiktok" boolean DEFAULT true,
  	"networks_x" boolean DEFAULT false,
  	"x_min_score" numeric DEFAULT 80,
  	"x_monthly_cap_usd" numeric DEFAULT 20,
  	"tiktok_connected_as" varchar,
  	"tiktok_connected_at" timestamp(3) with time zone,
  	"tiktok_open_id" varchar,
  	"tiktok_access_token" varchar,
  	"tiktok_refresh_token" varchar,
  	"tiktok_expires_at" timestamp(3) with time zone,
  	"tiktok_refresh_expires_at" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "social_posts_id" integer;
  ALTER TABLE "social_posts" ADD CONSTRAINT "social_posts_article_id_articles_id_fk" FOREIGN KEY ("article_id") REFERENCES "public"."articles"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "social_posts_article_idx" ON "social_posts" USING btree ("article_id");
  CREATE INDEX "social_posts_updated_at_idx" ON "social_posts" USING btree ("updated_at");
  CREATE INDEX "social_posts_created_at_idx" ON "social_posts" USING btree ("created_at");
  CREATE UNIQUE INDEX "article_network_idx" ON "social_posts" USING btree ("article_id","network");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_social_posts_fk" FOREIGN KEY ("social_posts_id") REFERENCES "public"."social_posts"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_social_posts_id_idx" ON "payload_locked_documents_rels" USING btree ("social_posts_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "social_posts" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "social_settings" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "social_posts" CASCADE;
  DROP TABLE "social_settings" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_social_posts_fk";
  
  ALTER TABLE "payload_jobs_log" ALTER COLUMN "task_slug" SET DATA TYPE text;
  DROP TYPE "public"."enum_payload_jobs_log_task_slug";
  CREATE TYPE "public"."enum_payload_jobs_log_task_slug" AS ENUM('inline', 'translateArticle', 'translateTaxonomy', 'scoutTick', 'esportSync', 'esportDescriptions', 'esportCompetitions', 'scoutDraft', 'schedulePublish');
  ALTER TABLE "payload_jobs_log" ALTER COLUMN "task_slug" SET DATA TYPE "public"."enum_payload_jobs_log_task_slug" USING "task_slug"::"public"."enum_payload_jobs_log_task_slug";
  ALTER TABLE "payload_jobs" ALTER COLUMN "task_slug" SET DATA TYPE text;
  DROP TYPE "public"."enum_payload_jobs_task_slug";
  CREATE TYPE "public"."enum_payload_jobs_task_slug" AS ENUM('inline', 'translateArticle', 'translateTaxonomy', 'scoutTick', 'esportSync', 'esportDescriptions', 'esportCompetitions', 'scoutDraft', 'schedulePublish');
  ALTER TABLE "payload_jobs" ALTER COLUMN "task_slug" SET DATA TYPE "public"."enum_payload_jobs_task_slug" USING "task_slug"::"public"."enum_payload_jobs_task_slug";
  DROP INDEX "payload_locked_documents_rels_social_posts_id_idx";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "social_posts_id";
  DROP TYPE "public"."enum_social_posts_network";
  DROP TYPE "public"."enum_social_posts_status";`)
}
