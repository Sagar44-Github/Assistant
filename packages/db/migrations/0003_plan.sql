CREATE TABLE "change_sets" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"proposed_by" text NOT NULL,
	"status" text DEFAULT 'applied' NOT NULL,
	"idempotency_key" uuid NOT NULL,
	"ops" jsonb NOT NULL,
	"inverse_ops" jsonb NOT NULL,
	"summary" text NOT NULL,
	"plan_before" jsonb,
	"plan_seq_after" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"undone_at" timestamp with time zone,
	CONSTRAINT "change_sets_status" CHECK ("change_sets"."status" in ('applied','undone'))
);
--> statement-breakpoint
ALTER TABLE "change_sets" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "items" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"type" text NOT NULL,
	"title" text NOT NULL,
	"scene" text DEFAULT 'desk' NOT NULL,
	"day" date,
	"due_at" timestamp with time zone,
	"start_at" timestamp with time zone,
	"end_at" timestamp with time zone,
	"effort_min" integer,
	"left_min" integer,
	"status" text DEFAULT 'open' NOT NULL,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "items_status" CHECK ("items"."status" in ('open','done','archived')),
	CONSTRAINT "items_shape" CHECK (coalesce(case "items"."type"
    when 'work' then num_nonnulls("items"."day", "items"."due_at") = 1 and "items"."effort_min" > 0 and "items"."left_min" between 0 and "items"."effort_min"
    when 'event' then "items"."day" is not null
    when 'fixed' then "items"."start_at" < "items"."end_at" and "items"."end_at" is not null
    end, false))
);
--> statement-breakpoint
ALTER TABLE "items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "plan_entries" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"plan_date" date NOT NULL,
	"kind" text DEFAULT 'work' NOT NULL,
	"slice_idx" integer NOT NULL,
	"planned_min" integer NOT NULL,
	"finish_by" timestamp with time zone,
	"status" text DEFAULT 'planned' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plan_entries_status" CHECK ("plan_entries"."status" in ('planned','done','missed'))
);
--> statement-breakpoint
ALTER TABLE "plan_entries" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "user_runtime" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"plan_seq" integer NOT NULL,
	"plan_day" date NOT NULL,
	"capacity_min" integer NOT NULL,
	"overflow" jsonb NOT NULL,
	"next_rollover_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "user_runtime" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "change_sets" ADD CONSTRAINT "change_sets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_entries" ADD CONSTRAINT "plan_entries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_entries" ADD CONSTRAINT "plan_entries_item_id_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_runtime" ADD CONSTRAINT "user_runtime_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "change_sets_key" ON "change_sets" USING btree ("user_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "change_sets_user" ON "change_sets" USING btree ("user_id","status","id");--> statement-breakpoint
CREATE INDEX "items_user" ON "items" USING btree ("user_id","status","type");--> statement-breakpoint
CREATE UNIQUE INDEX "plan_entries_slice" ON "plan_entries" USING btree ("user_id","item_id","plan_date","kind","slice_idx");--> statement-breakpoint
CREATE INDEX "plan_entries_day" ON "plan_entries" USING btree ("user_id","plan_date");--> statement-breakpoint
CREATE INDEX "user_runtime_rollover" ON "user_runtime" USING btree ("next_rollover_at");--> statement-breakpoint
CREATE POLICY "owner" ON "change_sets" AS PERMISSIVE FOR ALL TO "app" USING ("change_sets"."user_id" = (select nullif(current_setting('app.user_id', true), '')::uuid)) WITH CHECK ("change_sets"."user_id" = (select nullif(current_setting('app.user_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "owner" ON "items" AS PERMISSIVE FOR ALL TO "app" USING ("items"."user_id" = (select nullif(current_setting('app.user_id', true), '')::uuid)) WITH CHECK ("items"."user_id" = (select nullif(current_setting('app.user_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "owner" ON "plan_entries" AS PERMISSIVE FOR ALL TO "app" USING ("plan_entries"."user_id" = (select nullif(current_setting('app.user_id', true), '')::uuid)) WITH CHECK ("plan_entries"."user_id" = (select nullif(current_setting('app.user_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "owner" ON "user_runtime" AS PERMISSIVE FOR ALL TO "app" USING ("user_runtime"."user_id" = (select nullif(current_setting('app.user_id', true), '')::uuid)) WITH CHECK ("user_runtime"."user_id" = (select nullif(current_setting('app.user_id', true), '')::uuid));--> statement-breakpoint
-- Added by hand: what Drizzle cannot know
ALTER TABLE items FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE plan_entries FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE user_runtime FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE change_sets FORCE ROW LEVEL SECURITY;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON items, plan_entries, user_runtime, change_sets TO app;--> statement-breakpoint
CREATE TRIGGER touch BEFORE UPDATE ON items FOR EACH ROW EXECUTE FUNCTION public.touch();--> statement-breakpoint
CREATE FUNCTION system.due_rollovers(at timestamptz) RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT r.user_id FROM public.user_runtime r WHERE r.next_rollover_at <= at
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION system.due_rollovers(timestamptz) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION system.due_rollovers(timestamptz) TO app;
