CREATE TABLE "day_changes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"change" jsonb NOT NULL,
	"until" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "day_changes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "items" DROP CONSTRAINT "items_shape";--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "kind" text;--> statement-breakpoint
ALTER TABLE "plan_entries" ADD COLUMN "pinned" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "plan_entries" ADD COLUMN "reason" text DEFAULT 'BALANCING' NOT NULL;--> statement-breakpoint
ALTER TABLE "user_runtime" ADD COLUMN "report" jsonb DEFAULT '{"risks":{},"notToday":[],"overload":null,"full":[],"missed":[]}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "day_changes" ADD CONSTRAINT "day_changes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "day_changes_user" ON "day_changes" USING btree ("user_id","until");--> statement-breakpoint
UPDATE items SET kind = 'deadline' WHERE type = 'work';--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_shape" CHECK (coalesce(case "items"."type"
    when 'work' then "items"."kind" in ('exam','deadline','task') and num_nonnulls("items"."day", "items"."due_at") = 1 and "items"."effort_min" > 0 and "items"."left_min" between 0 and "items"."effort_min"
    when 'event' then "items"."day" is not null
    when 'fixed' then "items"."start_at" < "items"."end_at" and "items"."end_at" is not null
    when 'goal' then true
    end, false));--> statement-breakpoint
CREATE POLICY "owner" ON "day_changes" AS PERMISSIVE FOR ALL TO "app" USING ("day_changes"."user_id" = (select nullif(current_setting('app.user_id', true), '')::uuid)) WITH CHECK ("day_changes"."user_id" = (select nullif(current_setting('app.user_id', true), '')::uuid));--> statement-breakpoint
-- Added by hand: what Drizzle cannot know
ALTER TABLE day_changes FORCE ROW LEVEL SECURITY;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON day_changes TO app;
