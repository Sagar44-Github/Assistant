ALTER TABLE "items" ADD COLUMN "spent_min" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "waiting" jsonb;