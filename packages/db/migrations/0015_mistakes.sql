CREATE TABLE "mistakes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"at" text NOT NULL,
	"why" text NOT NULL,
	"data" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "mistakes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "mistakes" ADD CONSTRAINT "mistakes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "mistakes_user" ON "mistakes" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE POLICY "owner" ON "mistakes" AS PERMISSIVE FOR ALL TO "app" USING ("mistakes"."user_id" = (select nullif(current_setting('app.user_id', true), '')::uuid)) WITH CHECK ("mistakes"."user_id" = (select nullif(current_setting('app.user_id', true), '')::uuid));--> statement-breakpoint
-- By hand from here on: forced security, rights, and what goes by itself
ALTER TABLE mistakes FORCE ROW LEVEL SECURITY;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON mistakes TO app;--> statement-breakpoint
CREATE OR REPLACE FUNCTION system.cleanup(at timestamptz) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  DELETE FROM public.notifications WHERE created_at < at - interval '14 days' AND status NOT IN ('pending', 'sending');
  DELETE FROM public.sessions WHERE LEAST(expires_at, COALESCE(revoked_at, expires_at)) < at - interval '7 days';
  DELETE FROM public.audit_log WHERE created_at < at - interval '1 year';
  DELETE FROM public.llm_calls WHERE created_at < at - interval '90 days';
  DELETE FROM public.inbox_sources WHERE done_at < at - interval '1 day' AND NOT keep;
  DELETE FROM public.mistakes WHERE created_at < cleanup.at - interval '90 days'; -- this table has a column with the same name
  DELETE FROM public.folders WHERE gone_at < at - interval '7 days';
  DELETE FROM public.change_sets c WHERE c.created_at < at - interval '30 days' AND EXISTS (SELECT 1 FROM public.change_sets n WHERE n.user_id = c.user_id AND n.id > c.id AND n.status = 'applied');
$$;
