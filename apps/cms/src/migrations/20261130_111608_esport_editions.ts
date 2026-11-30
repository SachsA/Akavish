import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

// Esport edition pages (2026-11-30): each edition's slug, path and the
// names that link to it, and an article's editions (articles_rels). Additive.

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "articles_rels" ADD COLUMN "esport_series_id" integer;
  ALTER TABLE "_articles_v_rels" ADD COLUMN "esport_series_id" integer;
  ALTER TABLE "esport_series" ADD COLUMN "edition_slug" varchar;
  ALTER TABLE "esport_series" ADD COLUMN "path" varchar;
  ALTER TABLE "esport_series" ADD COLUMN "link_names" jsonb;
  ALTER TABLE "articles_rels" ADD CONSTRAINT "articles_rels_esport_series_fk" FOREIGN KEY ("esport_series_id") REFERENCES "public"."esport_series"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "_articles_v_rels" ADD CONSTRAINT "_articles_v_rels_esport_series_fk" FOREIGN KEY ("esport_series_id") REFERENCES "public"."esport_series"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "articles_rels_esport_series_id_idx" ON "articles_rels" USING btree ("esport_series_id");
  CREATE INDEX "_articles_v_rels_esport_series_id_idx" ON "_articles_v_rels" USING btree ("esport_series_id");
  CREATE INDEX "esport_series_edition_slug_idx" ON "esport_series" USING btree ("edition_slug");
  CREATE INDEX "esport_series_path_idx" ON "esport_series" USING btree ("path");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "articles_rels" DROP CONSTRAINT IF EXISTS "articles_rels_esport_series_fk";
  
  ALTER TABLE "_articles_v_rels" DROP CONSTRAINT IF EXISTS "_articles_v_rels_esport_series_fk";
  
  DROP INDEX IF EXISTS "articles_rels_esport_series_id_idx";
  DROP INDEX IF EXISTS "_articles_v_rels_esport_series_id_idx";
  DROP INDEX IF EXISTS "esport_series_edition_slug_idx";
  DROP INDEX IF EXISTS "esport_series_path_idx";
  ALTER TABLE "articles_rels" DROP COLUMN IF EXISTS "esport_series_id";
  ALTER TABLE "_articles_v_rels" DROP COLUMN IF EXISTS "esport_series_id";
  ALTER TABLE "esport_series" DROP COLUMN IF EXISTS "edition_slug";
  ALTER TABLE "esport_series" DROP COLUMN IF EXISTS "path";
  ALTER TABLE "esport_series" DROP COLUMN IF EXISTS "link_names";`)
}
