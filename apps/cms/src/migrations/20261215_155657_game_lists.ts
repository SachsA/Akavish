import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_readers_list_visibility_current" AS ENUM('public', 'followers', 'private');
  CREATE TYPE "public"."enum_readers_list_visibility_upcoming" AS ENUM('public', 'followers', 'private');
  CREATE TYPE "public"."enum_readers_list_visibility_history" AS ENUM('public', 'followers', 'private');
  CREATE TYPE "public"."enum_readers_list_visibility_reviews" AS ENUM('public', 'followers', 'private');
  CREATE TYPE "public"."enum_game_entries_status" AS ENUM('playing', 'next', 'backlog', 'wishlist', 'finished', 'abandoned');
  CREATE TYPE "public"."enum_game_entries_format" AS ENUM('physical', 'digital', 'subscription');
  CREATE TYPE "public"."enum_game_runs_outcome" AS ENUM('finished', 'abandoned');
  CREATE TYPE "public"."enum_game_runs_kind" AS ENUM('main', 'extras', 'complete');
  CREATE TYPE "public"."enum_game_runs_format" AS ENUM('physical', 'digital', 'subscription');
  CREATE TABLE "game_entries" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"reader_id" integer NOT NULL,
  	"game_id" integer NOT NULL,
  	"status" "enum_game_entries_status" NOT NULL,
  	"platform_id" integer,
  	"format" "enum_game_entries_format",
  	"position" numeric,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "game_runs" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"reader_id" integer NOT NULL,
  	"game_id" integer NOT NULL,
  	"outcome" "enum_game_runs_outcome" NOT NULL,
  	"kind" "enum_game_runs_kind",
  	"platform_id" integer NOT NULL,
  	"format" "enum_game_runs_format" NOT NULL,
  	"year" numeric NOT NULL,
  	"date" timestamp(3) with time zone,
  	"hours" numeric NOT NULL,
  	"rating" numeric NOT NULL,
  	"review" varchar,
  	"spoilers" boolean DEFAULT false,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "games" ADD COLUMN "added_by_id" integer;
  ALTER TABLE "readers" ADD COLUMN "list_visibility_current" "enum_readers_list_visibility_current" DEFAULT 'public';
  ALTER TABLE "readers" ADD COLUMN "list_visibility_upcoming" "enum_readers_list_visibility_upcoming" DEFAULT 'public';
  ALTER TABLE "readers" ADD COLUMN "list_visibility_history" "enum_readers_list_visibility_history" DEFAULT 'public';
  ALTER TABLE "readers" ADD COLUMN "list_visibility_reviews" "enum_readers_list_visibility_reviews" DEFAULT 'public';
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "game_entries_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "game_runs_id" integer;
  ALTER TABLE "game_entries" ADD CONSTRAINT "game_entries_reader_id_readers_id_fk" FOREIGN KEY ("reader_id") REFERENCES "public"."readers"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "game_entries" ADD CONSTRAINT "game_entries_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "game_entries" ADD CONSTRAINT "game_entries_platform_id_platforms_id_fk" FOREIGN KEY ("platform_id") REFERENCES "public"."platforms"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "game_runs" ADD CONSTRAINT "game_runs_reader_id_readers_id_fk" FOREIGN KEY ("reader_id") REFERENCES "public"."readers"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "game_runs" ADD CONSTRAINT "game_runs_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "game_runs" ADD CONSTRAINT "game_runs_platform_id_platforms_id_fk" FOREIGN KEY ("platform_id") REFERENCES "public"."platforms"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "game_entries_reader_idx" ON "game_entries" USING btree ("reader_id");
  CREATE INDEX "game_entries_game_idx" ON "game_entries" USING btree ("game_id");
  CREATE INDEX "game_entries_platform_idx" ON "game_entries" USING btree ("platform_id");
  CREATE INDEX "game_entries_updated_at_idx" ON "game_entries" USING btree ("updated_at");
  CREATE INDEX "game_entries_created_at_idx" ON "game_entries" USING btree ("created_at");
  CREATE UNIQUE INDEX "reader_game_1_idx" ON "game_entries" USING btree ("reader_id","game_id");
  CREATE INDEX "game_runs_reader_idx" ON "game_runs" USING btree ("reader_id");
  CREATE INDEX "game_runs_game_idx" ON "game_runs" USING btree ("game_id");
  CREATE INDEX "game_runs_platform_idx" ON "game_runs" USING btree ("platform_id");
  CREATE INDEX "game_runs_year_idx" ON "game_runs" USING btree ("year");
  CREATE INDEX "game_runs_updated_at_idx" ON "game_runs" USING btree ("updated_at");
  CREATE INDEX "game_runs_created_at_idx" ON "game_runs" USING btree ("created_at");
  ALTER TABLE "games" ADD CONSTRAINT "games_added_by_id_readers_id_fk" FOREIGN KEY ("added_by_id") REFERENCES "public"."readers"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_game_entries_fk" FOREIGN KEY ("game_entries_id") REFERENCES "public"."game_entries"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_game_runs_fk" FOREIGN KEY ("game_runs_id") REFERENCES "public"."game_runs"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "games_added_by_idx" ON "games" USING btree ("added_by_id");
  CREATE INDEX "payload_locked_documents_rels_game_entries_id_idx" ON "payload_locked_documents_rels" USING btree ("game_entries_id");
  CREATE INDEX "payload_locked_documents_rels_game_runs_id_idx" ON "payload_locked_documents_rels" USING btree ("game_runs_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "game_entries" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "game_runs" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "game_entries" CASCADE;
  DROP TABLE "game_runs" CASCADE;
  ALTER TABLE "games" DROP CONSTRAINT "games_added_by_id_readers_id_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_game_entries_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_game_runs_fk";
  
  DROP INDEX "games_added_by_idx";
  DROP INDEX "payload_locked_documents_rels_game_entries_id_idx";
  DROP INDEX "payload_locked_documents_rels_game_runs_id_idx";
  ALTER TABLE "games" DROP COLUMN "added_by_id";
  ALTER TABLE "readers" DROP COLUMN "list_visibility_current";
  ALTER TABLE "readers" DROP COLUMN "list_visibility_upcoming";
  ALTER TABLE "readers" DROP COLUMN "list_visibility_history";
  ALTER TABLE "readers" DROP COLUMN "list_visibility_reviews";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "game_entries_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "game_runs_id";
  DROP TYPE "public"."enum_readers_list_visibility_current";
  DROP TYPE "public"."enum_readers_list_visibility_upcoming";
  DROP TYPE "public"."enum_readers_list_visibility_history";
  DROP TYPE "public"."enum_readers_list_visibility_reviews";
  DROP TYPE "public"."enum_game_entries_status";
  DROP TYPE "public"."enum_game_entries_format";
  DROP TYPE "public"."enum_game_runs_outcome";
  DROP TYPE "public"."enum_game_runs_kind";
  DROP TYPE "public"."enum_game_runs_format";`)
}
