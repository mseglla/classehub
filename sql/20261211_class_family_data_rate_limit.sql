-- Add the class-family quota without replacing any legacy action logic.
-- Run the catalog preflight and validate this migration on an isolated clone first.
begin;
set local lock_timeout = '5s';

do $migration$
declare
  limiter record;
  definition text;
  original_body text;
  original_marker text;
  guarded_body text;
begin
  select p.oid, p.prosrc, p.proargnames, p.prorettype, p.provolatile, p.prosecdef, l.lanname
  into limiter
  from pg_proc p join pg_language l on l.oid = p.prolang
  where p.oid = to_regprocedure('public.check_push_rate_limit(text,text)');

  if not found or limiter.lanname <> 'plpgsql'
    or limiter.proargnames is distinct from array['p_action', 'p_ip_hash']
    or limiter.prorettype <> 'boolean'::regtype or limiter.provolatile <> 'v'
    or not limiter.prosecdef
    or not has_function_privilege('service_role', limiter.oid, 'EXECUTE')
    or limiter.prosrc like '%classehub:class_family_data:%'
  then
    raise exception 'Unexpected or already migrated rate limiter; review its catalog definition';
  end if;

  if (
    select count(*) from pg_attribute a
    where a.attrelid = 'public.ch_push_security_attempts'::regclass and not a.attisdropped
      and ((a.attname = 'action' and a.atttypid in ('text'::regtype, 'varchar'::regtype)
          and (a.atttypmod = -1 or a.atttypmod >= length('class_family_data') + 4))
        or (a.attname = 'ip_hash' and a.atttypid in ('text'::regtype, 'varchar'::regtype)
          and (a.atttypmod = -1 or a.atttypmod >= 68))
        or (a.attname = 'created_at' and a.atttypid = 'timestamptz'::regtype))
      and a.attgenerated = '' and a.attidentity = ''
  ) <> 3 or exists (
    select 1 from pg_attribute a
    where a.attrelid = 'public.ch_push_security_attempts'::regclass
      and a.attnum > 0 and not a.attisdropped
      and a.attname not in ('action', 'ip_hash', 'created_at')
      and a.attnotnull and not a.atthasdef and a.attidentity = ''
  ) then
    raise exception 'Unexpected ch_push_security_attempts columns; review the catalog preflight';
  end if;

  -- Production currently has only PRIMARY KEY (id). Stop if a new constraint
  -- or standalone unique index could restrict the action or its repeated rows.
  if not exists (
    select 1 from pg_constraint c
    where c.conrelid = 'public.ch_push_security_attempts'::regclass
      and c.contype = 'p' and pg_get_constraintdef(c.oid) = 'PRIMARY KEY (id)'
  ) or exists (
    select 1 from pg_constraint c
    where c.conrelid = 'public.ch_push_security_attempts'::regclass
      and c.contype not in ('p', 'n')
  ) or exists (
    select 1 from pg_index i
    where i.indrelid = 'public.ch_push_security_attempts'::regclass
      and i.indisunique and not i.indisprimary
  ) then
    raise exception 'Unexpected ch_push_security_attempts constraints; review the catalog preflight';
  end if;

  definition := pg_get_functiondef(limiter.oid);
  original_marker := '$function$' || limiter.prosrc || '$function$';
  if strpos(definition, original_marker) = 0 then
    raise exception 'Unexpected function definition format; review the catalog preflight';
  end if;
  original_body := regexp_replace(limiter.prosrc, '[[:space:]]+$', '');
  if right(original_body, 1) <> ';' then
    original_body := original_body || ';';
  end if;

  guarded_body := $body$
begin
  if $1 = 'class_family_data' then
    if not (
      current_setting('role', true) = 'service_role'
      or (current_setting('role', true) = 'none' and session_user = 'service_role')
    ) or $2 is null or $2 !~ '^[a-fA-F0-9]{64}$' then
      return false;
    end if;

    declare
      hashed_ip text := pg_catalog.lower($2);
      checked_at timestamptz;
      recent_attempts bigint;
    begin
      -- Calls for one IP share a lock, including concurrent requests for different classes.
      perform pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtextextended('classehub:class_family_data:' || hashed_ip, 0)
      );
      checked_at := pg_catalog.clock_timestamp();

      select count(*) into recent_attempts
      from (
        select 1
        from public.ch_push_security_attempts attempt
        where attempt.action = 'class_family_data' and attempt.ip_hash = hashed_ip
          and attempt.created_at > checked_at - interval '10 minutes'
        limit 120
      ) recent;
      if recent_attempts >= 120 then
        return false;
      end if;

      insert into public.ch_push_security_attempts (action, ip_hash, created_at)
      values ('class_family_data', hashed_ip, checked_at);
      return true;
    end;
  end if;
$body$ || E'\n' || original_body || E'\nend;\n';
  -- Keep the original OID, owner, ACL, attributes and legacy implementation.
  execute replace(definition, original_marker, '$function$' || guarded_body || '$function$');
end;
$migration$;

notify pgrst, 'reload schema';
commit;
