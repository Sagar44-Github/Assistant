ALTER TABLE "items" ADD COLUMN "feed" jsonb;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "calendar" jsonb;--> statement-breakpoint
CREATE FUNCTION system.due_calendars(since timestamptz) RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT u.id FROM public.users u WHERE u.calendar IS NOT NULL AND u.calendar ->> 'state' = 'ok' AND (u.calendar ->> 'at')::timestamptz <= since
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION system.due_calendars(timestamptz) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION system.due_calendars(timestamptz) TO app;
