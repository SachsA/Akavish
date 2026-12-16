import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_game_entries_list_before" AS ENUM('playing', 'next', 'backlog', 'wishlist');
  ALTER TABLE "game_entries" ADD COLUMN "list_before" "enum_game_entries_list_before";`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "game_entries" DROP COLUMN "list_before";
  DROP TYPE "public"."enum_game_entries_list_before";`)
}
