-- Phase 2. FIRST deploy the rate-limited action API and its client.
-- Run check_class_family_isolation.sql and rehearse rollback on a private clone.
begin;
set local lock_timeout = '5s';
set local search_path = pg_catalog, public;

-- No IF NOT EXISTS: never reuse an old or user-controlled backup.
create schema ch_phase2_backup;
revoke all on schema ch_phase2_backup from public, anon, authenticated, service_role;
create table ch_phase2_backup.tables (
  relation regclass primary key, rls boolean, acl aclitem[], columns_acl jsonb, scoped boolean default false
);
create table ch_phase2_backup.routines as
select p.oid::regprocedure as signature, p.proname, p.proowner, p.proacl,
  pg_get_functiondef(p.oid) as definition
from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'
  and p.proname in ('ch_user_can_read_event','ch_user_can_manage_event','get_public_class_data_with_pin','get_public_families_for_class','vote_poll_with_pin',
    'get_family_by_pin','change_family_access_pin','vote_poll_with_pin_options',
    'register_organization_with_pin','respond_organization_with_pin',
    'get_checklist_item_status_with_pin','set_checklist_item_status_with_pin','check_push_rate_limit');
revoke all on all tables in schema ch_phase2_backup from public, anon, authenticated, service_role;

do $$
declare
  item record;
begin
  if not has_function_privilege('service_role', 'public.get_class_family_data(bigint,text)', 'EXECUTE')
    or has_function_privilege('anon', 'public.get_class_family_data(bigint,text)', 'EXECUTE')
    or has_function_privilege('authenticated', 'public.get_class_family_data(bigint,text)', 'EXECUTE')
  then raise exception 'Unexpected phase 1 grants'; end if;

  if not exists (select from pg_proc where oid='public.check_push_rate_limit(text,text)'::regprocedure
    and prosrc like '%classehub:class_family_data:%')
  then raise exception 'Install and validate the family limiter first'; end if;

  if not exists (select from pg_proc where pronamespace='public'::regnamespace
    and proname='self_register_family' and prosecdef and has_function_privilege('anon',oid,'EXECUTE'))
  then raise exception 'Review signup before enforcement'; end if;

  for item in select * from (values
    ('get_family_by_pin','p_class_id,p_access_pin'),
    ('change_family_access_pin','p_class_id,p_current_pin,p_new_pin'),
    ('vote_poll_with_pin_options','p_poll_id,p_option_ids,p_access_pin'),
    ('register_organization_with_pin','p_organization_id,p_access_pin,p_adults_count,p_children_count,p_under3_count,p_comment'),
    ('respond_organization_with_pin','p_organization_id,p_access_pin,p_response'),
    ('get_checklist_item_status_with_pin','p_class_id,p_access_pin'),
    ('set_checklist_item_status_with_pin','p_class_id,p_access_pin,p_checklist_item_id,p_is_done'),
    ('check_push_rate_limit','p_action,p_ip_hash')
  ) expected(rpc, args) loop
    if (select count(*) from ch_phase2_backup.routines where proname=item.rpc) <> 1
      or not exists (select from pg_proc p join ch_phase2_backup.routines r on p.oid=r.signature
        where r.proname=item.rpc and p.prosecdef and p.pronargs=cardinality(string_to_array(item.args,','))
        and p.proargnames[1:p.pronargs] @> string_to_array(item.args,','))
    then raise exception 'Review overloads, arguments or security mode for %', item.rpc; end if;
  end loop;

  if exists (select from public.ch_events e left join public.ch_classes c on c.id=e.class_id
    where (e.class_id is null and (e.event_type is distinct from 'escola' or e.school_id is null))
       or (e.class_id is not null and (c.id is null or e.event_type='escola'
         or (e.school_id is not null and e.school_id is distinct from c.school_id))))
  then raise exception 'Review inconsistent event scopes first'; end if;

  if exists (select from public.ch_push_subscriptions s where not exists
    (select from public.ch_families f where f.id=s.family_id and f.class_id=s.class_id))
    or exists (select from public.ch_family_pwa_usage u where not exists
    (select from public.ch_families f where f.id=u.family_id and f.class_id=u.class_id))
  then raise exception 'Review inconsistent family device scopes'; end if;

  if exists (select from public.ch_organizations o where o.event_id is not null and not exists (
    select from public.ch_events e join public.ch_classes c on c.id=o.class_id
    where e.id=o.event_id and (e.class_id=c.id or (e.class_id is null and e.event_type='escola'
      and e.school_id=c.school_id))))
  then raise exception 'Review organization event scopes first'; end if;

  if exists (select from pg_roles where rolname in ('anon','authenticated') and (rolsuper or rolbypassrls))
    or pg_has_role('anon','service_role','MEMBER') or pg_has_role('authenticated','service_role','MEMBER')
  then raise exception 'Unexpected browser role membership or RLS bypass'; end if;

  if exists (select from public.ch_families where is_active is not false and access_pin is not null
    group by class_id, btrim(access_pin) having count(*) > 1 or
    coalesce(btrim(access_pin),'') !~ '^[0-9]{4}$' or bool_or(access_pin<>btrim(access_pin)))
  then raise exception 'Resolve ambiguous or invalid active PINs first'; end if;
end;
$$;

create function ch_phase2_backup.capture_table(t text) returns void language plpgsql
set search_path = pg_catalog as $$
begin
    insert into ch_phase2_backup.tables(relation,rls,acl,columns_acl)
    select c.oid, c.relrowsecurity, c.relacl, (select jsonb_agg(jsonb_build_object(
      'col',a.attname,'role',x.grantee,'priv',x.privilege_type,'opt',x.is_grantable))
      from pg_attribute a cross join lateral aclexplode(a.attacl) x where a.attrelid=c.oid
        and x.grantee in (0,'anon'::regrole,'authenticated'::regrole))
    from pg_class c where c.oid=format('public.%I',t)::regclass;
end;
$$;
revoke all on function ch_phase2_backup.capture_table(text) from public,anon,authenticated,service_role;

-- Restrictive policies narrow existing admin policies without granting access.
-- Use a definer so the lookup is independent of permission-table RLS.
create function public.ch_can_manage_class(p_class_id bigint)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.ch_admin_class_permissions p
    where p.user_id = auth.uid() and p.role in ('admin', 'delegate') and p.class_id = p_class_id
  );
$$;

create function public.ch_can_access_event(p_event public.ch_events, p_write boolean)
returns boolean language sql stable security definer set search_path = '' as $$
  select case when p_event.event_type = 'escola' and p_event.class_id is null then exists (
    select 1 from public.ch_admin_class_permissions p
    join public.ch_classes c on c.id = p.class_id
    where p.user_id = auth.uid() and p.role in ('admin', 'delegate') and c.school_id = p_event.school_id
      and (not p_write or p.role = 'admin')
  ) else p_event.event_type is distinct from 'escola' and public.ch_can_manage_class(p_event.class_id)
    and exists (select from public.ch_classes c where c.id=p_event.class_id
      and (p_event.school_id is null or p_event.school_id=c.school_id)) end;
$$;

revoke all on function public.ch_can_manage_class(bigint),
  public.ch_can_access_event(public.ch_events, boolean) from public, anon, authenticated;
grant execute on function public.ch_can_manage_class(bigint),
  public.ch_can_access_event(public.ch_events, boolean) to authenticated;

do $$
declare
  item record;
begin
  for item in select * from (values
    ('ch_tasks', 'public.ch_can_manage_class(class_id) and (event_id is null or exists
      (select from public.ch_events e join public.ch_classes c on c.id=ch_tasks.class_id
       where e.id=ch_tasks.event_id and (e.class_id=c.id or (e.class_id is null and e.school_id=c.school_id))))'),
    ('ch_organization_targets', 'exists (select from public.ch_organizations o where o.id=organization_id)'),
    ('ch_organization_contributions', 'exists (select from public.ch_organizations o
      join public.ch_families f on f.class_id=o.class_id where o.id=organization_id and f.id=family_id)'),
    ('ch_families', 'public.ch_can_manage_class(class_id)'),
    ('ch_family_contacts', 'exists (select 1 from public.ch_families f where f.id = family_id)'),
    ('ch_events', 'public.ch_can_access_event(ch_events, false)'),
    ('ch_checklist_items', 'exists (select 1 from public.ch_events e where e.id = event_id)'),
    ('ch_checklist_item_status', 'exists (select from public.ch_families f
      join public.ch_classes c on c.id=f.class_id
      join public.ch_events e on (e.class_id=c.id or (e.class_id is null and e.event_type=''escola'' and e.school_id=c.school_id))
      join public.ch_checklist_items i on i.event_id=e.id
      where f.id=ch_checklist_item_status.family_id and i.id=ch_checklist_item_status.checklist_item_id)'),
    ('ch_polls', 'public.ch_can_manage_class(class_id)'),
    ('ch_poll_options', 'exists (select 1 from public.ch_polls p where p.id = poll_id)'),
    ('ch_poll_votes', 'exists (select 1 from public.ch_polls p join public.ch_families f
      on f.class_id = p.class_id join public.ch_poll_options opt on opt.poll_id=p.id
      where p.id = ch_poll_votes.poll_id and f.id = ch_poll_votes.family_id and opt.id=ch_poll_votes.option_id)'),
    ('ch_organizations', 'public.ch_can_manage_class(class_id)'),
    ('ch_organization_participants', 'exists (select 1 from public.ch_organizations o
      join public.ch_families f on f.class_id = o.class_id where o.id = organization_id and f.id = family_id)'),
    ('ch_organization_responses', 'exists (select 1 from public.ch_organizations o
      join public.ch_families f on f.class_id = o.class_id where o.id = organization_id and f.id = family_id)'),
    ('ch_organization_registrations', 'exists (select 1 from public.ch_organizations o
      join public.ch_families f on f.class_id = o.class_id where o.id = organization_id and f.id = family_id)')
  ) as scope(table_name, predicate)
  loop
    perform ch_phase2_backup.capture_table(item.table_name);
    update ch_phase2_backup.tables set scoped=true where relation=format('public.%I',item.table_name)::regclass;
    execute format('revoke all on table public.%I from public, anon', item.table_name);
    if current_setting('server_version_num')::integer >= 170000 then
      execute format('revoke maintain on table public.%I from authenticated',item.table_name);
    end if;
    execute format('revoke truncate, references, trigger on table public.%I from authenticated', item.table_name);
    if has_table_privilege('authenticated',format('public.%I',item.table_name),'TRUNCATE,TRIGGER,REFERENCES')
      or has_table_privilege('anon',format('public.%I',item.table_name),'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER,REFERENCES')
    then raise exception 'Review inherited table privileges on %',item.table_name; end if;
    if item.table_name='ch_checklist_item_status' then
      revoke insert,update,delete on public.ch_checklist_item_status from authenticated;
    end if;
    execute format('alter table public.%I enable row level security', item.table_name);
    execute format('create policy family_scope_anon on public.%I as restrictive for all to anon using (false)',
      item.table_name);
    execute format('create policy family_scope_admin on public.%I as restrictive for all to authenticated using (%s)',
      item.table_name, item.predicate);
  end loop;

  execute 'create policy family_scope_admin_event_insert on public.ch_events as restrictive
    for insert to authenticated with check (public.ch_can_access_event(ch_events, true))';
  execute 'create policy family_scope_admin_event_update on public.ch_events as restrictive
    for update to authenticated using (public.ch_can_access_event(ch_events, true))';
  execute 'create policy family_scope_admin_event_delete on public.ch_events as restrictive
    for delete to authenticated using (public.ch_can_access_event(ch_events, true))';

  for item in select unnest(array['insert','update','delete']) as cmd loop
    execute format('create policy family_scope_item_%s on public.ch_checklist_items as restrictive
      for %s to authenticated %s (exists (select from public.ch_events e
        where e.id=ch_checklist_items.event_id and public.ch_can_access_event(e,true)))',
      item.cmd,item.cmd,case when item.cmd='insert' then 'with check' else 'using' end);
  end loop;
end;
$$;

-- Security metadata is not editable through browser roles. Preserve public class
-- discovery and the existing feedback submission policy (insert only).
do $$
declare
  t text;
begin
  foreach t in array array['families','category_limits','ch_reminder_logs','ch_schools','ch_classes','ch_admin_class_permissions','ch_feedback',
    'ch_push_security_attempts','ch_push_subscriptions','ch_family_pwa_usage']
  loop
    if to_regclass(format('public.%I',t)) is null then
      raise exception 'Missing required table %', t;
    end if;
    perform ch_phase2_backup.capture_table(t);
    if current_setting('server_version_num')::integer >= 170000 then
      execute format('revoke maintain on table public.%I from public,anon,authenticated',t);
    end if;
    if t='ch_classes' then
      execute format('revoke insert,update,delete,truncate,references,trigger on public.%I from public,anon,authenticated',t);
    elsif t='ch_admin_class_permissions' then
      revoke all on public.ch_admin_class_permissions from public, anon;
      revoke insert,update,delete,truncate,references,trigger on public.ch_admin_class_permissions from authenticated;
    elsif t='ch_feedback' then
      revoke select,update,delete,truncate,references,trigger on public.ch_feedback from public,anon;
      revoke truncate,references,trigger on public.ch_feedback from authenticated;
    else
      execute format('revoke all on public.%I from public,anon,authenticated',t);
    end if;
    if t='ch_feedback' and (has_any_column_privilege('anon','public.ch_feedback','SELECT,UPDATE,REFERENCES')
       or has_table_privilege('anon','public.ch_feedback','DELETE,TRUNCATE,TRIGGER')
       or has_table_privilege('authenticated','public.ch_feedback','TRUNCATE,TRIGGER,REFERENCES'))
    then raise exception 'Review inherited feedback privileges'; end if;
    if t <> 'ch_feedback' and exists (
      select from (values ('anon'),('authenticated')) r(role_name)
      where has_table_privilege(r.role_name, format('public.%I',t),'INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER,REFERENCES')
        or has_any_column_privilege(r.role_name,format('public.%I',t),'INSERT,UPDATE,REFERENCES')
        or (t <> 'ch_classes' and (t <> 'ch_admin_class_permissions' or r.role_name='anon')
            and has_any_column_privilege(r.role_name,format('public.%I',t),'SELECT'))
    ) then raise exception 'Unexpected inherited metadata grants on %',t; end if;
  end loop;
end;
$$;

alter table public.ch_admin_class_permissions enable row level security;
create policy family_scope_permissions on public.ch_admin_class_permissions as restrictive
  for all to authenticated using (user_id=auth.uid());

alter table public.ch_feedback enable row level security;
create policy family_scope_feedback on public.ch_feedback as restrictive for all to authenticated
  using (public.ch_can_manage_class(class_id) and (family_id is null or exists (
    select from public.ch_families f where f.id=ch_feedback.family_id and f.class_id=ch_feedback.class_id)))
  with check ((family_id is null and exists (select from public.ch_classes c
    where c.id=ch_feedback.class_id and c.is_active)) or
    (public.ch_can_manage_class(class_id) and exists (select from public.ch_families f
      where f.id=ch_feedback.family_id and f.class_id=ch_feedback.class_id)));
create policy family_scope_feedback_update on public.ch_feedback as restrictive for update to authenticated
  using (public.ch_can_manage_class(class_id)) with check (public.ch_can_manage_class(class_id));
create policy family_scope_feedback_insert on public.ch_feedback as restrictive for insert to anon
  with check (family_id is null and exists (select from public.ch_classes c
    where c.id=ch_feedback.class_id and c.is_active));

-- Protect the parent side of the relationships, even for users managing both classes.
create function public.ch_fixed_activity_scope() returns trigger
language plpgsql set search_path='' as $$
declare k text;
begin
  foreach k in array tg_argv loop
    if to_jsonb(old)->k is distinct from to_jsonb(new)->k then
      raise check_violation using message='Reassignment requires a reviewed data migration';
    end if;
  end loop;
  return new;
end;
$$;
revoke all on function public.ch_fixed_activity_scope() from public,anon,authenticated,service_role;
create trigger fixed_family_scope before update of class_id on public.ch_families
for each row execute function public.ch_fixed_activity_scope('class_id');
create trigger fixed_poll_scope before update of class_id on public.ch_polls
for each row execute function public.ch_fixed_activity_scope('class_id');
create trigger fixed_organization_scope before update of class_id on public.ch_organizations
for each row execute function public.ch_fixed_activity_scope('class_id');
create trigger fixed_option_scope before update of poll_id on public.ch_poll_options
for each row execute function public.ch_fixed_activity_scope('poll_id');
create trigger fixed_item_scope before update of event_id on public.ch_checklist_items
for each row execute function public.ch_fixed_activity_scope('event_id');
create trigger fixed_event_scope before update of class_id,school_id on public.ch_events
for each row execute function public.ch_fixed_activity_scope('class_id','school_id');

-- A PIN identifies at most one active family per class, including concurrent signups.
create unique index ch_phase2_active_pin on public.ch_families (class_id,btrim(access_pin))
  where is_active is not false;

-- Reject new cross-class associations even when a write RPC bypasses RLS.
create function public.ch_guard_family_activity_scope()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name in ('ch_push_subscriptions','ch_family_pwa_usage') then
    if not exists (select from public.ch_families f where f.id=new.family_id and f.class_id=new.class_id)
    then raise check_violation using message='Device outside family scope'; end if;
  elsif tg_table_name = 'ch_organizations' then
    if new.event_id is not null and not exists (
      select from public.ch_events e join public.ch_classes c on c.id=new.class_id
      where e.id=new.event_id and (e.class_id=c.id or
        (e.class_id is null and e.event_type='escola' and e.school_id=c.school_id))
    ) then raise check_violation using message='Event outside organization scope'; end if;
  elsif tg_table_name = 'ch_checklist_item_status' then
    if not exists (
      select from public.ch_families f join public.ch_classes c on c.id=f.class_id
      join public.ch_events e on
        ((e.class_id=c.id and e.event_type is distinct from 'escola' and (e.school_id is null or e.school_id=c.school_id))
        or (e.class_id is null and e.event_type='escola' and e.school_id=c.school_id))
      join public.ch_checklist_items i on i.event_id=e.id
      where f.id=new.family_id and i.id=new.checklist_item_id
    ) then raise check_violation using message='Checklist outside family scope'; end if;
  elsif tg_table_name = 'ch_poll_votes' then
    if not exists (
      select 1 from public.ch_families f
      join public.ch_polls p on p.class_id = f.class_id
      join public.ch_poll_options o on o.poll_id = p.id
      where f.id = new.family_id and p.id = new.poll_id and o.id = new.option_id
    ) then
      raise check_violation using message = 'Vote must belong to the family class and poll';
    end if;
  elsif not exists (
    select 1 from public.ch_families f
    join public.ch_organizations o on o.class_id = f.class_id
    where f.id = new.family_id and o.id = new.organization_id
  ) then
    raise check_violation using message = 'Organization must belong to the family class';
  end if;
  return new;
end;
$$;

revoke all on function public.ch_guard_family_activity_scope() from public, anon, authenticated;

create trigger guard_family_subscription_scope
before insert or update of family_id,class_id on public.ch_push_subscriptions
for each row execute function public.ch_guard_family_activity_scope();
create trigger guard_family_usage_scope
before insert or update of family_id,class_id on public.ch_family_pwa_usage
for each row execute function public.ch_guard_family_activity_scope();

create trigger guard_family_event_scope
before insert or update of event_id, class_id on public.ch_organizations
for each row execute function public.ch_guard_family_activity_scope();

create trigger guard_family_checklist_scope
before insert or update on public.ch_checklist_item_status
for each row execute function public.ch_guard_family_activity_scope();

create trigger guard_family_contribution_scope
before insert or update of family_id, organization_id on public.ch_organization_contributions
for each row execute function public.ch_guard_family_activity_scope();

create trigger guard_family_vote_scope
before insert or update of family_id, poll_id, option_id on public.ch_poll_votes
for each row execute function public.ch_guard_family_activity_scope();

create trigger guard_family_participation_scope
before insert or update of family_id, organization_id on public.ch_organization_participants
for each row execute function public.ch_guard_family_activity_scope();

create trigger guard_family_response_scope
before insert or update of family_id, organization_id on public.ch_organization_responses
for each row execute function public.ch_guard_family_activity_scope();

create trigger guard_family_registration_scope
before insert or update of family_id, organization_id on public.ch_organization_registrations
for each row execute function public.ch_guard_family_activity_scope();

-- Keep checklist authorization in sync with the agenda's school scope.
create or replace function public.set_checklist_item_status_with_pin(
  p_class_id bigint,
  p_access_pin text,
  p_checklist_item_id bigint,
  p_is_done boolean
)
returns table(
  checklist_item_id bigint,
  family_id bigint,
  is_done boolean
)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_family_id bigint;
  v_item_exists boolean;
begin
  select min(f.id)
  into v_family_id
  from public.ch_families f
  join public.ch_classes c on c.id = f.class_id and c.is_active
  where f.class_id = p_class_id
    and f.is_active is not false
    and trim(f.access_pin) = trim(p_access_pin)
  having count(*)=1;

  if v_family_id is null then
    raise exception 'Invalid family PIN';
  end if;

  select exists (
    select 1
    from public.ch_checklist_items ci
    join public.ch_events e on e.id = ci.event_id
    where ci.id = p_checklist_item_id
      and (
        (e.class_id = p_class_id and e.event_type is distinct from 'escola')
        or (e.event_type = 'escola' and e.class_id is null and exists (
          select 1 from public.ch_classes c
          where c.id = p_class_id and c.is_active and c.school_id = e.school_id
        ))
      )
  )
  into v_item_exists;

  if not v_item_exists then
    raise exception 'Invalid checklist item';
  end if;

  if p_is_done then
    insert into public.ch_checklist_item_status as status (
      checklist_item_id,
      family_id,
      is_done,
      updated_at
    )
    values (
      p_checklist_item_id,
      v_family_id,
      true,
      now()
    )
    on conflict on constraint ch_checklist_item_status_checklist_item_id_family_id_key
    do update set
      is_done = true,
      updated_at = now();
  else
    delete from public.ch_checklist_item_status status
    where status.checklist_item_id = p_checklist_item_id
      and status.family_id = v_family_id;
  end if;

  return query
  select
    p_checklist_item_id as checklist_item_id,
    v_family_id as family_id,
    p_is_done as is_done;
end;
$function$;

create or replace function public.get_checklist_item_status_with_pin(
  p_class_id bigint,
  p_access_pin text
)
returns table(
  checklist_item_id bigint,
  family_id bigint,
  is_done boolean
)
language sql
security definer
set search_path = ''
as $function$
  select
    s.checklist_item_id,
    s.family_id,
    s.is_done
  from public.ch_checklist_item_status s
  join public.ch_families f on f.id = s.family_id
  join public.ch_classes c on c.id = f.class_id and c.is_active
  join public.ch_checklist_items i on i.id = s.checklist_item_id
  join public.ch_events e on e.id = i.event_id
  where ((e.class_id = c.id and e.event_type is distinct from 'escola')
    or (e.class_id is null and e.event_type = 'escola' and e.school_id = c.school_id))
    and f.class_id = p_class_id
    and f.is_active is not false
    and trim(f.access_pin) = trim(p_access_pin)
    and s.is_done = true;
$function$;

-- Keep the existing permissive policies and their direct helpers school-scoped.
do $$
declare r record;
begin
  for r in select * from ch_phase2_backup.routines
    where proname in ('ch_user_can_read_event','ch_user_can_manage_event') loop
    if r.signature <> format('public.%I(bigint)',r.proname)::regprocedure then
      raise exception 'Unexpected event helper overload';
    end if;
    execute format('create or replace function public.%I(p_event_id bigint)
      returns boolean language sql stable security definer set search_path=''''
      as $body$ select exists (select from public.ch_events e where e.id=p_event_id
        and public.ch_can_access_event(e,%L)) $body$',r.proname,r.proname='ch_user_can_manage_event');
    execute format('revoke execute on function %s from public,anon',r.signature);
  end loop;
end $$;

-- Snapshot only sequences owned by the affected public tables. Identity inserts
-- do not require USAGE. The contacts serial column does need it for delegates.
create table ch_phase2_backup.sequences as
select c.oid::regclass as seq, c.relacl as acl
from pg_class c join pg_depend dep on dep.classid='pg_class'::regclass and dep.objid=c.oid
  and dep.refclassid='pg_class'::regclass and dep.deptype in ('a','i')
join ch_phase2_backup.tables t on t.relation=dep.refobjid
where c.relkind='S' and c.relnamespace='public'::regnamespace;
revoke all on ch_phase2_backup.sequences from public,anon,authenticated,service_role;
do $$
declare r record;
begin
  for r in select * from ch_phase2_backup.sequences loop
    execute format('revoke all on sequence %s from public,anon,authenticated',r.seq);
    if r.seq=to_regclass('public.ch_family_contacts_id_seq') and exists (
      select from aclexplode(r.acl) where grantee='authenticated'::regrole and privilege_type='USAGE'
    ) then execute format('grant usage on sequence %s to authenticated',r.seq); end if;
    if has_sequence_privilege('anon',r.seq,'SELECT,UPDATE,USAGE')
       or has_sequence_privilege('authenticated',r.seq,'SELECT,UPDATE')
    then raise exception 'Inherited sequence privileges on %', r.seq; end if;
  end loop;
  if exists (select from pg_class c cross join (values ('anon'),('authenticated')) u(browser_role)
    where c.relnamespace='public'::regnamespace and c.relkind in ('r','p')
      and has_table_privilege(u.browser_role,c.oid,'TRUNCATE'))
  then raise exception 'Unexpected TRUNCATE grant on public table'; end if;
end $$;

-- Close every overload, including legacy reads. Never grant new service access to retired reads.
do $$
declare
  rpc record;
begin
  for rpc in select * from ch_phase2_backup.routines
    where proname not in ('ch_user_can_read_event','ch_user_can_manage_event') loop
    execute format('revoke execute on function %s from public, anon, authenticated', rpc.signature);
    if rpc.proname not in ('get_public_class_data_with_pin','get_public_families_for_class','vote_poll_with_pin') then
      execute format('grant execute on function %s to service_role', rpc.signature);
    end if;
    if has_function_privilege('anon',rpc.signature,'EXECUTE')
       or has_function_privilege('authenticated',rpc.signature,'EXECUTE') then
      raise exception 'Inherited execution remains on %', rpc.signature;
    end if;
  end loop;
  if exists (select from pg_proc p where p.pronamespace='public'::regnamespace
    and p.prokind='f' and (has_function_privilege('anon',p.oid,'EXECUTE')
      or has_function_privilege('authenticated',p.oid,'EXECUTE'))
    and ((p.prosrc ~* 'access_pin' and p.proname <> 'self_register_family') or p.proname ~* '(^|_)pin(_|$)' or array_to_string(p.proargnames[1:p.pronargs],',') ~* 'pin(,|$)'
      or p.prosrc ~* '(get_public_class_data_with_pin|get_public_families_for_class|get_family_by_pin|_with_pin|change_family_access_pin)'))
  then raise exception 'Review unclassified PIN functions or dependent RPCs'; end if;
  if exists (select from pg_class v where v.relnamespace='public'::regnamespace
    and v.relkind in ('v','m') and (has_any_column_privilege('anon',v.oid,'SELECT')
      or has_any_column_privilege('authenticated',v.oid,'SELECT'))
    and pg_get_viewdef(v.oid) ~* 'ch_(famil|admin_class|events|poll|checklist|organization|push|feedback)')
  then raise exception 'Review exposed views before applying phase 2'; end if;
end;
$$;

notify pgrst, 'reload schema';
commit;
