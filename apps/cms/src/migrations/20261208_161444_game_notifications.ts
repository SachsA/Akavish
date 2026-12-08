import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TYPE "public"."enum_reader_notifications_kind" ADD VALUE 'game_article';
  ALTER TABLE "readers" ADD COLUMN "notify_games" boolean DEFAULT true;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "reader_notifications" ALTER COLUMN "kind" SET DATA TYPE text;
  DROP TYPE "public"."enum_reader_notifications_kind";
  CREATE TYPE "public"."enum_reader_notifications_kind" AS ENUM('match_start', 'match_end', 'article', 'comment_reply', 'comment_like');
  ALTER TABLE "reader_notifications" ALTER COLUMN "kind" SET DATA TYPE "public"."enum_reader_notifications_kind" USING "kind"::"public"."enum_reader_notifications_kind";
  ALTER TABLE "readers" DROP COLUMN "notify_games";`)
}
