CREATE TABLE "folders" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"up_id" uuid,
	"name" text NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	"page" jsonb,
	"away" boolean DEFAULT false NOT NULL,
	"used_at" timestamp with time zone DEFAULT now() NOT NULL,
	"gone_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "folders" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "papers" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"folder_id" uuid,
	"letter_id" uuid,
	"kind" text DEFAULT 'other' NOT NULL,
	"form" text NOT NULL,
	"name" text NOT NULL,
	"url" text,
	"stored" text,
	"size" integer DEFAULT 0 NOT NULL,
	"words" text,
	"used" text,
	"gone_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "papers_form" CHECK (("papers"."form" = 'link') = ("papers"."url" is not null))
);
--> statement-breakpoint
ALTER TABLE "papers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "items" ADD COLUMN "folder_id" uuid;--> statement-breakpoint
ALTER TABLE "folders" ADD CONSTRAINT "folders_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "folders" ADD CONSTRAINT "folders_up_id_folders_id_fk" FOREIGN KEY ("up_id") REFERENCES "public"."folders"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "papers" ADD CONSTRAINT "papers_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "papers" ADD CONSTRAINT "papers_folder_id_folders_id_fk" FOREIGN KEY ("folder_id") REFERENCES "public"."folders"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "folders_user" ON "folders" USING btree ("user_id","up_id","sort");--> statement-breakpoint
CREATE INDEX "papers_user" ON "papers" USING btree ("user_id","folder_id");--> statement-breakpoint
CREATE INDEX "papers_letter" ON "papers" USING btree ("user_id","letter_id");--> statement-breakpoint
ALTER TABLE "items" ADD CONSTRAINT "items_folder_id_folders_id_fk" FOREIGN KEY ("folder_id") REFERENCES "public"."folders"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "items_folder" ON "items" USING btree ("user_id","folder_id");--> statement-breakpoint
CREATE POLICY "owner" ON "folders" AS PERMISSIVE FOR ALL TO "app" USING ("folders"."user_id" = (select nullif(current_setting('app.user_id', true), '')::uuid)) WITH CHECK ("folders"."user_id" = (select nullif(current_setting('app.user_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "owner" ON "papers" AS PERMISSIVE FOR ALL TO "app" USING ("papers"."user_id" = (select nullif(current_setting('app.user_id', true), '')::uuid)) WITH CHECK ("papers"."user_id" = (select nullif(current_setting('app.user_id', true), '')::uuid));--> statement-breakpoint
-- By hand from here on: forced security, rights, the time of the last change, which papers go for real, and the cleanup
ALTER TABLE folders FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE papers FORCE ROW LEVEL SECURITY;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON folders, papers TO app;--> statement-breakpoint
CREATE TRIGGER touch BEFORE UPDATE ON folders FOR EACH ROW EXECUTE FUNCTION public.touch();--> statement-breakpoint
CREATE FUNCTION system.papers_to_throw(at timestamptz) RETURNS TABLE (user_id uuid, id uuid, stored text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT p.user_id, p.id, p.stored FROM public.papers p WHERE p.gone_at < at - interval '7 days'
    OR (p.folder_id IS NULL AND p.gone_at IS NULL AND p.created_at < at - interval '1 day' AND NOT EXISTS (SELECT 1 FROM public.inbox_sources s WHERE s.id = p.letter_id)) LIMIT 200
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION system.papers_to_throw(timestamptz) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION system.papers_to_throw(timestamptz) TO app;--> statement-breakpoint
CREATE OR REPLACE FUNCTION system.cleanup(at timestamptz) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  DELETE FROM public.notifications WHERE created_at < at - interval '14 days' AND status NOT IN ('pending', 'sending');
  DELETE FROM public.sessions WHERE LEAST(expires_at, COALESCE(revoked_at, expires_at)) < at - interval '7 days';
  DELETE FROM public.audit_log WHERE created_at < at - interval '1 year';
  DELETE FROM public.llm_calls WHERE created_at < at - interval '90 days';
  DELETE FROM public.inbox_sources WHERE done_at < at - interval '1 day' AND NOT keep;
  DELETE FROM public.folders WHERE gone_at < at - interval '7 days';
$$;
