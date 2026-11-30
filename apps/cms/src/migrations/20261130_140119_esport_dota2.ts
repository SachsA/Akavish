import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Dota 2 (2026-11-30): a sixth esport game, 'dota2' in every esport game
// enum. Additive. Down deletes the Dota 2 rows first (the enum is rebuilt
// without the value).

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TYPE "public"."enum_esport_tournaments_game" ADD VALUE IF NOT EXISTS 'dota2';
  ALTER TYPE "public"."enum_esport_matches_game" ADD VALUE IF NOT EXISTS 'dota2';
  ALTER TYPE "public"."enum_esport_leagues_game" ADD VALUE IF NOT EXISTS 'dota2';
  ALTER TYPE "public"."enum_esport_series_game" ADD VALUE IF NOT EXISTS 'dota2';
  ALTER TYPE "public"."enum_esport_teams_game" ADD VALUE IF NOT EXISTS 'dota2';
  ALTER TYPE "public"."enum_esport_lineups_game" ADD VALUE IF NOT EXISTS 'dota2';
  ALTER TYPE "public"."enum_esport_players_game" ADD VALUE IF NOT EXISTS 'dota2';`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
  DELETE FROM "esport_lineups" WHERE "game" = 'dota2';
  DELETE FROM "esport_players" WHERE "game" = 'dota2';
  DELETE FROM "esport_matches" WHERE "game" = 'dota2';
  DELETE FROM "esport_tournaments" WHERE "game" = 'dota2';
  DELETE FROM "esport_series" WHERE "game" = 'dota2';
  DELETE FROM "esport_teams" WHERE "game" = 'dota2';
  DELETE FROM "esport_leagues" WHERE "game" = 'dota2';
   ALTER TABLE "esport_tournaments" ALTER COLUMN "game" SET DATA TYPE text;
  DROP TYPE IF EXISTS "public"."enum_esport_tournaments_game";
  CREATE TYPE "public"."enum_esport_tournaments_game" AS ENUM('cs2', 'valorant', 'lol', 'r6', 'rl');
  ALTER TABLE "esport_tournaments" ALTER COLUMN "game" SET DATA TYPE "public"."enum_esport_tournaments_game" USING "game"::"public"."enum_esport_tournaments_game";
  ALTER TABLE "esport_matches" ALTER COLUMN "game" SET DATA TYPE text;
  DROP TYPE IF EXISTS "public"."enum_esport_matches_game";
  CREATE TYPE "public"."enum_esport_matches_game" AS ENUM('cs2', 'valorant', 'lol', 'r6', 'rl');
  ALTER TABLE "esport_matches" ALTER COLUMN "game" SET DATA TYPE "public"."enum_esport_matches_game" USING "game"::"public"."enum_esport_matches_game";
  ALTER TABLE "esport_leagues" ALTER COLUMN "game" SET DATA TYPE text;
  DROP TYPE IF EXISTS "public"."enum_esport_leagues_game";
  CREATE TYPE "public"."enum_esport_leagues_game" AS ENUM('cs2', 'valorant', 'lol', 'r6', 'rl');
  ALTER TABLE "esport_leagues" ALTER COLUMN "game" SET DATA TYPE "public"."enum_esport_leagues_game" USING "game"::"public"."enum_esport_leagues_game";
  ALTER TABLE "esport_series" ALTER COLUMN "game" SET DATA TYPE text;
  DROP TYPE IF EXISTS "public"."enum_esport_series_game";
  CREATE TYPE "public"."enum_esport_series_game" AS ENUM('cs2', 'valorant', 'lol', 'r6', 'rl');
  ALTER TABLE "esport_series" ALTER COLUMN "game" SET DATA TYPE "public"."enum_esport_series_game" USING "game"::"public"."enum_esport_series_game";
  ALTER TABLE "esport_teams" ALTER COLUMN "game" SET DATA TYPE text;
  DROP TYPE IF EXISTS "public"."enum_esport_teams_game";
  CREATE TYPE "public"."enum_esport_teams_game" AS ENUM('cs2', 'valorant', 'lol', 'r6', 'rl');
  ALTER TABLE "esport_teams" ALTER COLUMN "game" SET DATA TYPE "public"."enum_esport_teams_game" USING "game"::"public"."enum_esport_teams_game";
  ALTER TABLE "esport_lineups" ALTER COLUMN "game" SET DATA TYPE text;
  DROP TYPE IF EXISTS "public"."enum_esport_lineups_game";
  CREATE TYPE "public"."enum_esport_lineups_game" AS ENUM('cs2', 'valorant', 'lol', 'r6', 'rl');
  ALTER TABLE "esport_lineups" ALTER COLUMN "game" SET DATA TYPE "public"."enum_esport_lineups_game" USING "game"::"public"."enum_esport_lineups_game";
  ALTER TABLE "esport_players" ALTER COLUMN "game" SET DATA TYPE text;
  DROP TYPE IF EXISTS "public"."enum_esport_players_game";
  CREATE TYPE "public"."enum_esport_players_game" AS ENUM('cs2', 'valorant', 'lol', 'r6', 'rl');
  ALTER TABLE "esport_players" ALTER COLUMN "game" SET DATA TYPE "public"."enum_esport_players_game" USING "game"::"public"."enum_esport_players_game";`)
}
