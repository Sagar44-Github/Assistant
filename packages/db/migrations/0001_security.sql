-- Written by hand. What Drizzle cannot know: forced row-level security, rights, and the lookups that happen before the user is known.

ALTER TABLE users FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE auth_identities FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE sessions FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE devices FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE notifications FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE audit_log FORCE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE heartbeats FORCE ROW LEVEL SECURITY;--> statement-breakpoint

-- Rights are given table by table. A new table without this line cannot be used by the app at all.
GRANT USAGE ON SCHEMA public TO app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON users, auth_identities, sessions, devices, notifications TO app;--> statement-breakpoint
GRANT SELECT, INSERT ON audit_log TO app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON heartbeats TO app;--> statement-breakpoint

-- A forgotten transaction or a slow query must not block the one small server.
ALTER ROLE app SET statement_timeout = '15s';--> statement-breakpoint
ALTER ROLE app SET idle_in_transaction_session_timeout = '30s';--> statement-breakpoint

CREATE FUNCTION public.touch() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW.updated_at := pg_catalog.now();
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER touch BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION public.touch();--> statement-breakpoint
CREATE TRIGGER touch BEFORE UPDATE ON devices FOR EACH ROW EXECUTE FUNCTION public.touch();--> statement-breakpoint

-- These run with the rights of the owner and see all users. Each one answers a single question and gives back ids only.
CREATE SCHEMA system;--> statement-breakpoint
GRANT USAGE ON SCHEMA system TO app;--> statement-breakpoint
CREATE FUNCTION system.session_user(hash bytea, at timestamptz) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT s.user_id FROM public.sessions s WHERE s.token_hash = hash AND s.revoked_at IS NULL AND s.expires_at > at
$$;--> statement-breakpoint
CREATE FUNCTION system.identity_user(p text, s text) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT i.user_id FROM public.auth_identities i WHERE i.provider = p AND i.subject = s
$$;--> statement-breakpoint
CREATE FUNCTION system.due_users(at timestamptz) RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT DISTINCT n.user_id FROM public.notifications n WHERE n.status IN ('pending', 'sending') AND n.scheduled_for <= at
$$;--> statement-breakpoint
-- What may be thrown away: 14 days for reminders, 1 year for the audit log, sessions 7 days after their end.
CREATE FUNCTION system.cleanup(at timestamptz) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  DELETE FROM public.notifications WHERE created_at < at - interval '14 days' AND status NOT IN ('pending', 'sending');
  DELETE FROM public.sessions WHERE LEAST(expires_at, COALESCE(revoked_at, expires_at)) < at - interval '7 days';
  DELETE FROM public.audit_log WHERE created_at < at - interval '1 year';
$$;--> statement-breakpoint
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA system FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA system TO app;
