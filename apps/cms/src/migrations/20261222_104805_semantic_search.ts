import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Semantic search, step 1 (2026-12-22): the `semanticIndex` task, and the
// articles' passages with their vectors (src/search/semantic-index.ts).
// `article_chunks` is ours, outside Payload's schema (no collection): pgvector
// for the meaning, a tsvector for the keywords, pg_trgm on the headers for the
// typos. Neon and the CI / docker images (pgvector/pgvector) have both
// extensions. Deleting an article deletes its passages.
export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TYPE "public"."enum_payload_jobs_log_task_slug" ADD VALUE 'semanticIndex' BEFORE 'esportDescriptions';
  ALTER TYPE "public"."enum_payload_jobs_task_slug" ADD VALUE 'semanticIndex' BEFORE 'esportDescriptions';
  CREATE EXTENSION IF NOT EXISTS vector;
  CREATE EXTENSION IF NOT EXISTS pg_trgm;
  CREATE TABLE IF NOT EXISTS "article_chunks" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"article_id" integer NOT NULL REFERENCES "articles"("id") ON DELETE CASCADE,
  	"locale" varchar(2) NOT NULL,
  	"position" integer NOT NULL,
  	"text" text NOT NULL,
  	"fts" tsvector NOT NULL,
  	"embedding" vector(1024) NOT NULL,
  	"model" varchar(40) NOT NULL,
  	"source_hash" varchar(40) NOT NULL,
  	"checked_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	CONSTRAINT "article_chunks_article_locale_position" UNIQUE ("article_id", "locale", "position")
  );
  CREATE INDEX IF NOT EXISTS "article_chunks_embedding_idx" ON "article_chunks" USING hnsw ("embedding" vector_cosine_ops);
  CREATE INDEX IF NOT EXISTS "article_chunks_fts_idx" ON "article_chunks" USING gin ("fts");
  CREATE INDEX IF NOT EXISTS "article_chunks_header_trgm_idx" ON "article_chunks" USING gin ("text" gin_trgm_ops) WHERE "position" = 0;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE IF EXISTS "article_chunks";
  DELETE FROM "payload_jobs" WHERE "task_slug" = 'semanticIndex';
  DELETE FROM "payload_jobs_log" WHERE "task_slug" = 'semanticIndex';
  ALTER TABLE "payload_jobs_log" ALTER COLUMN "task_slug" SET DATA TYPE text;
  DROP TYPE "public"."enum_payload_jobs_log_task_slug";
  CREATE TYPE "public"."enum_payload_jobs_log_task_slug" AS ENUM('inline', 'hookArticle', 'translateArticle', 'translateTaxonomy', 'scoutTick', 'esportSync', 'gameReleaseAlerts', 'gameDetails', 'esportDescriptions', 'esportCompetitions', 'socialPost', 'scoutDraft', 'schedulePublish');
  ALTER TABLE "payload_jobs_log" ALTER COLUMN "task_slug" SET DATA TYPE "public"."enum_payload_jobs_log_task_slug" USING "task_slug"::"public"."enum_payload_jobs_log_task_slug";
  ALTER TABLE "payload_jobs" ALTER COLUMN "task_slug" SET DATA TYPE text;
  DROP TYPE "public"."enum_payload_jobs_task_slug";
  CREATE TYPE "public"."enum_payload_jobs_task_slug" AS ENUM('inline', 'hookArticle', 'translateArticle', 'translateTaxonomy', 'scoutTick', 'esportSync', 'gameReleaseAlerts', 'gameDetails', 'esportDescriptions', 'esportCompetitions', 'socialPost', 'scoutDraft', 'schedulePublish');
  ALTER TABLE "payload_jobs" ALTER COLUMN "task_slug" SET DATA TYPE "public"."enum_payload_jobs_task_slug" USING "task_slug"::"public"."enum_payload_jobs_task_slug";`)
}
