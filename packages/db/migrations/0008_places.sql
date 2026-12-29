ALTER TABLE "items" DROP CONSTRAINT "items_shape";--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "area" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "areas" jsonb;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "limits" jsonb;--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_shape" CHECK (coalesce(case "items"."type"
    when 'work' then "items"."kind" in ('exam','deadline','task') and num_nonnulls("items"."day", "items"."due_at") = 1 and "items"."effort_min" > 0 and "items"."left_min" between 0 and "items"."effort_min"
    when 'event' then "items"."day" is not null
    when 'fixed' then "items"."start_at" < "items"."end_at" and "items"."end_at" is not null
    when 'goal' then true
    when 'later' then true
    end, false));