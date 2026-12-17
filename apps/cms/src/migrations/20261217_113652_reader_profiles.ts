import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'
import { handleOf } from '../lib/reader-social'

// Game lists V3 (2026-12-17): readers' public profiles and follows.
// "followers" becomes "friends" in the four visibility enums (renamed in
// place: the generated drop and recreate would have failed on a reader who
// had picked it), then every reader gets a handle (/u/<handle>).
export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TYPE "public"."enum_reader_notifications_kind" ADD VALUE 'reader_follow';
  ALTER TYPE "public"."enum_reader_notifications_kind" ADD VALUE 'reader_friend';
  CREATE TABLE "reader_follows" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"follower_id" integer NOT NULL,
  	"followed_id" integer NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TYPE "public"."enum_readers_list_visibility_current" RENAME VALUE 'followers' TO 'friends';
  ALTER TYPE "public"."enum_readers_list_visibility_upcoming" RENAME VALUE 'followers' TO 'friends';
  ALTER TYPE "public"."enum_readers_list_visibility_history" RENAME VALUE 'followers' TO 'friends';
  ALTER TYPE "public"."enum_readers_list_visibility_reviews" RENAME VALUE 'followers' TO 'friends';
  ALTER TABLE "readers" ADD COLUMN "handle" varchar;
  ALTER TABLE "readers" ADD COLUMN "notify_followers" boolean DEFAULT true;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "reader_follows_id" integer;
  ALTER TABLE "reader_follows" ADD CONSTRAINT "reader_follows_follower_id_readers_id_fk" FOREIGN KEY ("follower_id") REFERENCES "public"."readers"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "reader_follows" ADD CONSTRAINT "reader_follows_followed_id_readers_id_fk" FOREIGN KEY ("followed_id") REFERENCES "public"."readers"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "reader_follows_follower_idx" ON "reader_follows" USING btree ("follower_id");
  CREATE INDEX "reader_follows_followed_idx" ON "reader_follows" USING btree ("followed_id");
  CREATE INDEX "reader_follows_updated_at_idx" ON "reader_follows" USING btree ("updated_at");
  CREATE INDEX "reader_follows_created_at_idx" ON "reader_follows" USING btree ("created_at");
  CREATE UNIQUE INDEX "follower_followed_idx" ON "reader_follows" USING btree ("follower_id","followed_id");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_reader_follows_fk" FOREIGN KEY ("reader_follows_id") REFERENCES "public"."reader_follows"("id") ON DELETE cascade ON UPDATE no action;
  CREATE UNIQUE INDEX "readers_handle_idx" ON "readers" USING btree ("handle");
  CREATE INDEX "payload_locked_documents_rels_reader_follows_id_idx" ON "payload_locked_documents_rels" USING btree ("reader_follows_id");`)

  // Every reader with a public name gets their profile's address now (the
  // Readers hook does it for the new ones and on a name change).
  const { rows } = (await db.execute(
    sql`SELECT id, username FROM readers WHERE username IS NOT NULL ORDER BY id`,
  )) as unknown as { rows: Array<{ id: number; username: string }> }
  const taken = new Set<string>()
  for (const r of rows) {
    const base = handleOf(r.username)
    let handle = base
    for (let i = 2; taken.has(handle); i++) handle = `${base}-${i}`
    taken.add(handle)
    await db.execute(sql`UPDATE readers SET handle = ${handle} WHERE id = ${r.id}`)
  }
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DELETE FROM "reader_notifications" WHERE "kind" IN ('reader_follow', 'reader_friend');
  ALTER TABLE "reader_follows" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "reader_follows" CASCADE;
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_reader_follows_fk";
  
  ALTER TYPE "public"."enum_readers_list_visibility_current" RENAME VALUE 'friends' TO 'followers';
  ALTER TYPE "public"."enum_readers_list_visibility_upcoming" RENAME VALUE 'friends' TO 'followers';
  ALTER TYPE "public"."enum_readers_list_visibility_history" RENAME VALUE 'friends' TO 'followers';
  ALTER TYPE "public"."enum_readers_list_visibility_reviews" RENAME VALUE 'friends' TO 'followers';
  ALTER TABLE "reader_notifications" ALTER COLUMN "kind" SET DATA TYPE text;
  DROP TYPE "public"."enum_reader_notifications_kind";
  CREATE TYPE "public"."enum_reader_notifications_kind" AS ENUM('match_start', 'match_end', 'article', 'comment_reply', 'comment_like', 'game_article', 'game_release', 'game_date');
  ALTER TABLE "reader_notifications" ALTER COLUMN "kind" SET DATA TYPE "public"."enum_reader_notifications_kind" USING "kind"::"public"."enum_reader_notifications_kind";
  DROP INDEX "readers_handle_idx";
  DROP INDEX "payload_locked_documents_rels_reader_follows_id_idx";
  ALTER TABLE "readers" DROP COLUMN "handle";
  ALTER TABLE "readers" DROP COLUMN "notify_followers";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "reader_follows_id";`)
}
