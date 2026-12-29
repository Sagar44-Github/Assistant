CREATE TABLE "inbox_sources" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"hash" text NOT NULL,
	"pages" jsonb NOT NULL,
	"status" text DEFAULT 'waiting' NOT NULL,
	"why" text,
	"again" timestamp with time zone,
	"found" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"done_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "inbox_sources" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "inbox_sources" ADD CONSTRAINT "inbox_sources_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "inbox_sources_user" ON "inbox_sources" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE POLICY "owner" ON "inbox_sources" AS PERMISSIVE FOR ALL TO "app" USING ("inbox_sources"."user_id" = (select nullif(current_setting('app.user_id', true), '')::uuid)) WITH CHECK ("inbox_sources"."user_id" = (select nullif(current_setting('app.user_id', true), '')::uuid));--> statement-breakpoint
-- By hand from here on: forced security, rights, what waits to be read over all users, and the cleanup
ALTER TABLE inbox_sources FORCE ROW LEVEL SECURITY;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON inbox_sources TO app;--> statement-breakpoint
CREATE FUNCTION system.letters_to_read(at timestamptz) RETURNS TABLE (user_id uuid, id uuid) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT s.user_id, s.id FROM public.inbox_sources s WHERE s.status = 'waiting' AND s.done_at IS NULL AND (s.again IS NULL OR s.again <= at) ORDER BY s.created_at LIMIT 20
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION system.letters_to_read(timestamptz) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION system.letters_to_read(timestamptz) TO app;--> statement-breakpoint
CREATE OR REPLACE FUNCTION system.cleanup(at timestamptz) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  DELETE FROM public.notifications WHERE created_at < at - interval '14 days' AND status NOT IN ('pending', 'sending');
  DELETE FROM public.sessions WHERE LEAST(expires_at, COALESCE(revoked_at, expires_at)) < at - interval '7 days';
  DELETE FROM public.audit_log WHERE created_at < at - interval '1 year';
  DELETE FROM public.llm_calls WHERE created_at < at - interval '90 days';
  DELETE FROM public.inbox_sources WHERE done_at < at - interval '1 day';
$$;
