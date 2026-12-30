-- What was changed and how to take it back: 30 days (03, section 6.4). The last change stays, so it can still be undone.
CREATE OR REPLACE FUNCTION system.cleanup(at timestamptz) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  DELETE FROM public.notifications WHERE created_at < at - interval '14 days' AND status NOT IN ('pending', 'sending');
  DELETE FROM public.sessions WHERE LEAST(expires_at, COALESCE(revoked_at, expires_at)) < at - interval '7 days';
  DELETE FROM public.audit_log WHERE created_at < at - interval '1 year';
  DELETE FROM public.llm_calls WHERE created_at < at - interval '90 days';
  DELETE FROM public.inbox_sources WHERE done_at < at - interval '1 day' AND NOT keep;
  DELETE FROM public.folders WHERE gone_at < at - interval '7 days';
  DELETE FROM public.change_sets c WHERE c.created_at < at - interval '30 days' AND EXISTS (SELECT 1 FROM public.change_sets n WHERE n.user_id = c.user_id AND n.id > c.id AND n.status = 'applied');
$$;
