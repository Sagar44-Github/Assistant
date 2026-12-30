ALTER TABLE "inbox_sources" ADD COLUMN "part" jsonb;--> statement-breakpoint
ALTER TABLE "inbox_sources" ADD COLUMN "skipped" integer DEFAULT 0 NOT NULL;