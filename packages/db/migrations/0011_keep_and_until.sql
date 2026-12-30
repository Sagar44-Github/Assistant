ALTER TABLE "inbox_sources" ADD COLUMN "keep" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "until" date;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "every" smallint;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "keep_letters" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- By hand from here on: a letter the user keeps is never cleaned up
CREATE OR REPLACE FUNCTION system.cleanup(at timestamptz) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  DELETE FROM public.notifications WHERE created_at < at - interval '14 days' AND status NOT IN ('pending', 'sending');
  DELETE FROM public.sessions WHERE LEAST(expires_at, COALESCE(revoked_at, expires_at)) < at - interval '7 days';
  DELETE FROM public.audit_log WHERE created_at < at - interval '1 year';
  DELETE FROM public.llm_calls WHERE created_at < at - interval '90 days';
  DELETE FROM public.inbox_sources WHERE done_at < at - interval '1 day' AND NOT keep;
$$;
