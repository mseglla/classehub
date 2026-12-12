\set ON_ERROR_STOP on
-- Use a separate, disposable PostgreSQL cluster.
create role anon;
create role service_role;
create table public.ch_push_security_attempts (
  id bigint generated always as identity primary key,
  action text not null,
  ip_hash text not null,
  created_at timestamptz not null default now()
);

create index on public.ch_push_security_attempts (action, ip_hash, created_at desc);

-- Fixture only. Deliberately give each legacy action different behavior so
-- the test detects replacements, changes in dispatch, and quota sharing.
create function public.check_push_rate_limit(p_action text, p_ip_hash text)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  quota integer := case p_action when 'subscribe' then 5 when 'test' then 3
    when 'pwa_usage' then 10 when 'welcome_email' then 3 when 'access_email' then 3 end;
begin
  if quota is null or p_ip_hash is null or p_ip_hash !~ '^[a-fA-F0-9]{64}$' then return false; end if;
  if (select count(*) from public.ch_push_security_attempts
    where action = p_action and ip_hash = p_ip_hash and created_at > now() - interval '10 minutes') >= quota then
    return false;
  end if;
  insert into public.ch_push_security_attempts (action, ip_hash) values (p_action, p_ip_hash);
  return true;
end;
$$;
revoke all on function public.check_push_rate_limit(text, text) from public;
grant execute on function public.check_push_rate_limit(text, text) to service_role, anon;

create temporary table original_limiter as
select oid, proowner, proacl, proconfig, prosecdef, provolatile
from pg_proc where oid = 'public.check_push_rate_limit(text,text)'::regprocedure;

\ir ../../sql/20261211_class_family_data_rate_limit.sql

do $$
begin
  assert exists (
    select 1 from pg_proc p join original_limiter original using (oid)
    where p.proowner = original.proowner and p.proacl = original.proacl
      and p.proconfig = original.proconfig and p.prosecdef = original.prosecdef
      and p.provolatile = original.provolatile
  );
  assert not exists (select 1 from ch_push_security_attempts);
end;
$$;

set role anon;
do $$
begin
  assert not public.check_push_rate_limit('class_family_data', repeat('a', 64));
end;
$$;
reset role;

set role service_role;
do $$
declare
  shared_ip text := repeat('a', 64);
  other_ip text := repeat('b', 64);
  action text;
  quotas integer[] := array[5, 3, 10, 3, 3];
  action_index integer := 0;
  attempt integer;
begin
  -- Two families, in separate classes, share the same hashed IP.
  for attempt in 1..60 loop
    assert public.check_push_rate_limit('class_family_data', shared_ip);
    assert public.check_push_rate_limit('class_family_data', shared_ip);
  end loop;
  assert not public.check_push_rate_limit('class_family_data', shared_ip);
  assert public.check_push_rate_limit('class_family_data', other_ip);
  assert not public.check_push_rate_limit('class_family_data', null);
  assert not public.check_push_rate_limit('class_family_data', 'not-an-ip-hash');
  assert not public.check_push_rate_limit('other_action', shared_ip);

  foreach action in array array['subscribe', 'test', 'pwa_usage', 'welcome_email', 'access_email']
  loop
    action_index := action_index + 1;
    for attempt in 1..quotas[action_index] loop
      assert public.check_push_rate_limit(action, shared_ip);
    end loop;
    assert not public.check_push_rate_limit(action, shared_ip);
  end loop;
end;
$$;
reset role;

update ch_push_security_attempts set created_at = clock_timestamp() - interval '11 minutes'
where action = 'class_family_data' and ip_hash = repeat('a', 64);
set role service_role;
do $$
begin
  assert public.check_push_rate_limit('class_family_data', repeat('a', 64));
end;
$$;
reset role;

-- Simulate loss of the backing store. The function must never return true.
alter table ch_push_security_attempts rename to unavailable_attempts;
set role service_role;
do $$
begin
  begin
    perform public.check_push_rate_limit('class_family_data', repeat('a', 64));
    raise exception 'Unexpected successful limiter call';
  exception when undefined_table then null;
  end;
end;
$$;
reset role;
alter table unavailable_attempts rename to ch_push_security_attempts;
