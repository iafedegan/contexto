-- Bitácora de notas borradas: quién borró qué y cuándo (la ve solo un administrador).
-- Idempotente (en producción se pega a mano en el SQL Editor de Supabase). Las tablas nuevas nacen con RLS activo, como las demás.

CREATE TABLE IF NOT EXISTS "article_deletions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"article_id" uuid NOT NULL,
	"title" text NOT NULL,
	"slug" text NOT NULL,
	"categoria" text,
	"firma" text,
	"status" text NOT NULL,
	"published_at" timestamp with time zone,
	"views" integer DEFAULT 0 NOT NULL,
	"deleted_by" uuid,
	"deleted_by_name" text NOT NULL,
	"deleted_by_role" text NOT NULL,
	"deleted_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "article_deletions" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "article_deletions" DROP CONSTRAINT IF EXISTS "article_deletions_deleted_by_users_id_fk";--> statement-breakpoint
ALTER TABLE "article_deletions" ADD CONSTRAINT "article_deletions_deleted_by_users_id_fk" FOREIGN KEY ("deleted_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "article_deletions_at_idx" ON "article_deletions" USING btree ("deleted_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "article_deletions_by_idx" ON "article_deletions" USING btree ("deleted_by");
