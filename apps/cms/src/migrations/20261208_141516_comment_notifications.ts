import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TYPE "public"."enum_reader_notifications_kind" ADD VALUE 'comment_reply';
  ALTER TYPE "public"."enum_reader_notifications_kind" ADD VALUE 'comment_like';
  ALTER TABLE "readers" ADD COLUMN "notify_comment_replies" boolean DEFAULT true;
  ALTER TABLE "readers" ADD COLUMN "notify_comment_likes" boolean DEFAULT true;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "reader_notifications" ALTER COLUMN "kind" SET DATA TYPE text;
  DROP TYPE "public"."enum_reader_notifications_kind";
  CREATE TYPE "public"."enum_reader_notifications_kind" AS ENUM('match_start', 'match_end', 'article');
  ALTER TABLE "reader_notifications" ALTER COLUMN "kind" SET DATA TYPE "public"."enum_reader_notifications_kind" USING "kind"::"public"."enum_reader_notifications_kind";
  ALTER TABLE "readers" DROP COLUMN "notify_comment_replies";
  ALTER TABLE "readers" DROP COLUMN "notify_comment_likes";`)
}
