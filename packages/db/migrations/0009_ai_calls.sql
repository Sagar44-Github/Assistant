CREATE TABLE "llm_calls" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"prompt" text NOT NULL,
	"model" text NOT NULL,
	"status" smallint NOT NULL,
	"tokens_in" integer NOT NULL,
	"tokens_out" integer NOT NULL,
	"ms" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "llm_calls" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "llm_calls" ADD CONSTRAINT "llm_calls_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "llm_calls_user" ON "llm_calls" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "llm_calls_model" ON "llm_calls" USING btree ("model","created_at");--> statement-breakpoint
CREATE POLICY "owner" ON "llm_calls" AS PERMISSIVE FOR ALL TO "app" USING ("llm_calls"."user_id" = (select nullif(current_setting('app.user_id', true), '')::uuid)) WITH CHECK ("llm_calls"."user_id" = (select nullif(current_setting('app.user_id', true), '')::uuid));--> statement-breakpoint
-- By hand from here on: forced security, rights, the count over all users, and the cleanup
ALTER TABLE llm_calls FORCE ROW LEVEL SECURITY;--> statement-breakpoint
GRANT SELECT, INSERT ON llm_calls TO app;--> statement-breakpoint
CREATE FUNCTION system.llm_used(which text, since timestamptz) RETURNS TABLE (requests int, tokens int) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT count(*)::int, COALESCE(sum(c.tokens_in + c.tokens_out), 0)::int FROM public.llm_calls c WHERE c.model = which AND c.created_at > since
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION system.llm_used(text, timestamptz) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION system.llm_used(text, timestamptz) TO app;--> statement-breakpoint
CREATE OR REPLACE FUNCTION system.cleanup(at timestamptz) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  DELETE FROM public.notifications WHERE created_at < at - interval '14 days' AND status NOT IN ('pending', 'sending');
  DELETE FROM public.sessions WHERE LEAST(expires_at, COALESCE(revoked_at, expires_at)) < at - interval '7 days';
  DELETE FROM public.audit_log WHERE created_at < at - interval '1 year';
  DELETE FROM public.llm_calls WHERE created_at < at - interval '90 days';
$$;
