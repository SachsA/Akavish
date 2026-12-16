import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "game_runs" ADD COLUMN "with_dlc" boolean DEFAULT false;
  ALTER TABLE "game_runs" ADD COLUMN "dlc_hours" numeric;
  ALTER TABLE "game_stats" ADD COLUMN "with_dlc" numeric;
  ALTER TABLE "game_stats" ADD COLUMN "with_dlc_runs" numeric DEFAULT 0;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "game_runs" DROP COLUMN "with_dlc";
  ALTER TABLE "game_runs" DROP COLUMN "dlc_hours";
  ALTER TABLE "game_stats" DROP COLUMN "with_dlc";
  ALTER TABLE "game_stats" DROP COLUMN "with_dlc_runs";`)
}
