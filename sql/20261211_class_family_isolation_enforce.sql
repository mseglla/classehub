-- Phase 2. Apply after the new client is deployed and legacy clients have been refreshed.
-- Review the dependent RPC bodies and test delegates on an isolated clone first.
begin;

do $$
begin
  if not has_function_privilege('service_role', 'public.get_class_family_data(bigint,text)', 'EXECUTE')
    or has_function_privilege('anon', 'public.get_class_family_data(bigint,text)', 'EXECUTE')
    or has_function_privilege('authenticated', 'public.get_class_family_data(bigint,text)', 'EXECUTE')
  then
    raise exception 'The class-family read RPC must be restricted to the server before enforcement';
  end if;
end;
$$;

-- The existing family RPCs must keep working after table grants are removed.
do $$
declare
  rpc_name text;
begin
  foreach rpc_name in array array['get_family_by_pin', 'self_register_family',
    'change_family_access_pin', 'vote_poll_with_pin_options',
    'register_organization_with_pin', 'respond_organization_with_pin']
  loop
    if not exists (
      select 1 from pg_proc p
      where p.pronamespace = 'public'::regnamespace and p.proname = rpc_name
        and p.prosecdef and has_function_privilege('anon', p.oid, 'EXECUTE')
    ) or exists (
      select 1 from pg_proc p
      where p.pronamespace = 'public'::regnamespace and p.proname = rpc_name
        and not p.prosecdef and has_function_privilege('anon', p.oid, 'EXECUTE')
    ) then
      raise exception 'Review the anonymous RPC signature and security mode for %', rpc_name;
    end if;
  end loop;
end;
$$;

create temporary table family_rpc_grants_before on commit drop as
select p.oid,
  has_function_privilege('anon', p.oid, 'EXECUTE') as anon_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_execute
from pg_proc p
where p.pronamespace = 'public'::regnamespace
  and p.proname in ('get_family_by_pin', 'self_register_family', 'change_family_access_pin',
    'vote_poll_with_pin_options', 'register_organization_with_pin', 'respond_organization_with_pin',
    'get_public_signup_classes_for_class');

-- Restrictive policies narrow existing admin policies without granting access.
-- Use a definer so the lookup is independent of permission-table RLS.
create function public.ch_can_manage_class(p_class_id bigint)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.ch_admin_class_permissions p
    where p.user_id = auth.uid() and p.class_id = p_class_id
  );
$$;

create function public.ch_can_access_event(p_event public.ch_events, p_write boolean)
returns boolean language sql stable security definer set search_path = '' as $$
  select case when p_event.event_type = 'escola' and p_event.class_id is null then exists (
    select 1 from public.ch_admin_class_permissions p
    join public.ch_classes c on c.id = p.class_id
    where p.user_id = auth.uid() and c.school_id = p_event.school_id
      and (not p_write or p.role = 'admin')
  ) else public.ch_can_manage_class(p_event.class_id) end;
$$;

revoke all on function public.ch_can_manage_class(bigint),
  public.ch_can_access_event(public.ch_events, boolean) from public;
grant execute on function public.ch_can_manage_class(bigint),
  public.ch_can_access_event(public.ch_events, boolean) to authenticated;

do $$
declare
  item record;
  rpc record;
begin
  for item in select * from (values
    ('ch_families', 'public.ch_can_manage_class(class_id)'),
    ('ch_family_contacts', 'exists (select 1 from public.ch_families f where f.id = family_id)'),
    ('ch_events', 'public.ch_can_access_event(ch_events, false)'),
    ('ch_checklist_items', 'exists (select 1 from public.ch_events e where e.id = event_id)'),
    ('ch_checklist_item_status', 'exists (select 1 from public.ch_families f where f.id = family_id)'),
    ('ch_polls', 'public.ch_can_manage_class(class_id)'),
    ('ch_poll_options', 'exists (select 1 from public.ch_polls p where p.id = poll_id)'),
    ('ch_poll_votes', 'exists (select 1 from public.ch_polls p join public.ch_families f
      on f.class_id = p.class_id where p.id = poll_id and f.id = family_id)'),
    ('ch_organizations', 'public.ch_can_manage_class(class_id)'),
    ('ch_organization_participants', 'exists (select 1 from public.ch_organizations o
      join public.ch_families f on f.class_id = o.class_id where o.id = organization_id and f.id = family_id)'),
    ('ch_organization_responses', 'exists (select 1 from public.ch_organizations o
      join public.ch_families f on f.class_id = o.class_id where o.id = organization_id and f.id = family_id)'),
    ('ch_organization_registrations', 'exists (select 1 from public.ch_organizations o
      join public.ch_families f on f.class_id = o.class_id where o.id = organization_id and f.id = family_id)')
  ) as scope(table_name, predicate)
  loop
    execute format('revoke all on table public.%I from public, anon', item.table_name);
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

  for rpc in select p.oid::regprocedure as signature from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname = 'get_public_families_for_class'
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', rpc.signature);
  end loop;
end;
$$;

-- Reject new cross-class associations even when a write RPC bypasses RLS.
create function public.ch_guard_family_activity_scope()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'ch_poll_votes' then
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
  select f.id
  into v_family_id
  from public.ch_families f
  join public.ch_classes c on c.id = f.class_id and c.is_active
  where f.class_id = p_class_id
    and f.is_active is not false
    and trim(f.access_pin) = trim(p_access_pin)
  limit 1;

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

revoke execute on function public.set_checklist_item_status_with_pin(bigint, text, bigint, boolean),
  public.get_checklist_item_status_with_pin(bigint, text) from public;
grant execute on function public.set_checklist_item_status_with_pin(bigint, text, bigint, boolean),
  public.get_checklist_item_status_with_pin(bigint, text) to anon, authenticated;

do $$
begin
  if exists (
    select 1 from family_rpc_grants_before p
    where p.anon_execute <> has_function_privilege('anon', p.oid, 'EXECUTE')
      or p.authenticated_execute <> has_function_privilege('authenticated', p.oid, 'EXECUTE')
  ) then
    raise exception 'Unexpected change to existing family RPC execute grants';
  end if;
end;
$$;

notify pgrst, 'reload schema';
commit;
