create table public.ch_push_security_attempts (
 id bigint generated always as identity primary key,
 action text not null, ip_hash text not null, succeeded boolean not null default false,
 created_at timestamptz not null default now());
create index on public.ch_push_security_attempts(action,ip_hash,created_at desc);
CREATE OR REPLACE FUNCTION public.check_push_rate_limit(
  p_action text,
  p_ip_hash text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_count integer;
  v_limit integer;
BEGIN
  IF p_action NOT IN (
    'subscribe',
    'test',
    'pwa_usage',
    'welcome_email',
    'access_email'
  ) THEN
    RETURN false;
  END IF;

  IF p_ip_hash IS NULL
     OR p_ip_hash !~ '^[a-f0-9]{64}$' THEN
    RETURN false;
  END IF;

  v_limit := CASE
    WHEN p_action = 'subscribe' THEN 5
    WHEN p_action = 'test' THEN 3
    WHEN p_action = 'pwa_usage' THEN 10
    WHEN p_action = 'welcome_email' THEN 3
    WHEN p_action = 'access_email' THEN 3
  END;

  PERFORM pg_advisory_xact_lock(
    hashtextextended(p_action || ':' || p_ip_hash, 0)
  );

  SELECT count(*)
  INTO v_count
  FROM public.ch_push_security_attempts
  WHERE action = p_action
    AND ip_hash = p_ip_hash
    AND created_at > now() - interval '10 minutes';

  IF v_count >= v_limit THEN
    RETURN false;
  END IF;

  INSERT INTO public.ch_push_security_attempts (
    action,
    ip_hash,
    succeeded
  )
  VALUES (
    p_action,
    p_ip_hash,
    false
  );

  RETURN true;
END;
$function$;
revoke all on function public.check_push_rate_limit(text,text) from public;
grant execute on function public.check_push_rate_limit(text,text) to service_role;
