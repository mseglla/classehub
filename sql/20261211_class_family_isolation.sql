-- Phase 1. Add the new read RPC while old clients retain their existing access.
begin;

create function public.get_class_family_data(p_class_id bigint, p_access_pin text)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  class_school public.ch_classes.school_id%type;
  viewer_family_id bigint;
begin
  select c.school_id, case when count(*) over () = 1 then f.id end
    into class_school, viewer_family_id
  from public.ch_classes c
  join public.ch_families f on f.class_id = c.id
  where c.id = p_class_id and c.is_active and f.is_active is not false
    and nullif(btrim(p_access_pin), '') is not null
    and btrim(f.access_pin) = btrim(p_access_pin)
  order by f.id
  limit 1;

  if not found then
    raise insufficient_privilege using message = 'Invalid family access';
  end if;

  return (
    with families as (
      select id, student_name, to_char(child_birth_date, 'MM-DD') as birthday_month_day,
        to_jsonb(f)->>'grade_label' as grade_label
      from public.ch_families f
      where class_id = p_class_id and is_active is not false
    ), events as (
      select e.* from public.ch_events e
      where (e.class_id = p_class_id and e.event_type is distinct from 'escola')
        or (e.class_id is null and e.event_type = 'escola' and e.school_id = class_school)
    ), checklist as (
      select i.* from public.ch_checklist_items i join events e on e.id = i.event_id
    ), polls as (
      select p.* from public.ch_polls p where p.class_id = p_class_id and p.is_active
    ), organizations as (
      select o.* from public.ch_organizations o where o.class_id = p_class_id and o.is_active
    ), votes as (
      select v.poll_id, v.family_id, v.option_id from public.ch_poll_votes v
      join polls p on p.id = v.poll_id
      join families f on f.id = v.family_id
      join public.ch_poll_options po on po.id = v.option_id and po.poll_id = p.id
    ), participants as (
      select r.organization_id, r.family_id from public.ch_organization_participants r
      join organizations o on o.id = r.organization_id join families f on f.id = r.family_id
    ), responses as (
      select r.organization_id, r.family_id, r.response from public.ch_organization_responses r
      join organizations o on o.id = r.organization_id join families f on f.id = r.family_id
    ), registrations as (
      select r.id, r.organization_id, r.family_id, r.adults_count, r.children_count,
        r.under3_count, case when r.family_id = viewer_family_id then r.comment end as comment
      from public.ch_organization_registrations r
      join organizations o on o.id = r.organization_id join families f on f.id = r.family_id
    )
    select jsonb_build_object(
      'families', coalesce((select jsonb_agg(f order by f.student_name) from families f), '[]'::jsonb),
      'events', coalesce((select jsonb_agg(jsonb_build_object(
        'id', to_jsonb(e)->'id', 'title', to_jsonb(e)->'title',
        'event_type', to_jsonb(e)->'event_type', 'start_date', to_jsonb(e)->'start_date',
        'start_time', to_jsonb(e)->'start_time', 'location', to_jsonb(e)->'location',
        'summary', to_jsonb(e)->'summary', 'details', to_jsonb(e)->'details',
        'description', to_jsonb(e)->'description'
      ) order by e.start_date) from events e), '[]'::jsonb),
      'checklist', coalesce((select jsonb_agg(jsonb_build_object(
        'id', to_jsonb(i)->'id', 'event_id', to_jsonb(i)->'event_id',
        'text', to_jsonb(i)->'text', 'sort_order', to_jsonb(i)->'sort_order',
        'target_groups', to_jsonb(i)->'target_groups'
      ) order by i.event_id, i.sort_order, i.id)
        from checklist i), '[]'::jsonb),
      'polls', coalesce((select jsonb_agg(jsonb_build_object(
        'id', to_jsonb(p)->'id', 'question', to_jsonb(p)->'question',
        'description', to_jsonb(p)->'description', 'close_date', to_jsonb(p)->'close_date',
        'allows_multiple_votes', to_jsonb(p)->'allows_multiple_votes'
      ) || jsonb_build_object(
        'ch_poll_options', coalesce((select jsonb_agg(jsonb_build_object(
        'id', to_jsonb(po)->'id', 'text', to_jsonb(po)->'text',
        'sort_order', to_jsonb(po)->'sort_order'
      ) order by po.id)
          from public.ch_poll_options po where po.poll_id = p.id), '[]'::jsonb)
        ) order by p.close_date) from polls p), '[]'::jsonb),
      'organizations', coalesce((select jsonb_agg(jsonb_build_object(
        'id', to_jsonb(o)->'id', 'event_id', to_jsonb(o)->'event_id',
        'organization_type', to_jsonb(o)->'organization_type', 'title', to_jsonb(o)->'title',
        'description', to_jsonb(o)->'description', 'question', to_jsonb(o)->'question',
        'event_date', to_jsonb(o)->'event_date', 'close_date', to_jsonb(o)->'close_date',
        'location', to_jsonb(o)->'location', 'external_url', to_jsonb(o)->'external_url'
      ) order by o.event_date) from organizations o), '[]'::jsonb),
      'votes', coalesce((select jsonb_agg(v) from votes v), '[]'::jsonb),
      'participants', coalesce((select jsonb_agg(r) from participants r), '[]'::jsonb),
      'responses', coalesce((select jsonb_agg(r) from responses r), '[]'::jsonb),
      'registrations', coalesce((select jsonb_agg(r) from registrations r), '[]'::jsonb)
    )
  );
end;
$$;

revoke all on function public.get_class_family_data(bigint, text) from public, anon, authenticated;
grant execute on function public.get_class_family_data(bigint, text) to service_role;

do $$
begin
  if not has_function_privilege('service_role', 'public.get_class_family_data(bigint,text)', 'EXECUTE')
    or has_function_privilege('anon', 'public.get_class_family_data(bigint,text)', 'EXECUTE')
    or has_function_privilege('authenticated', 'public.get_class_family_data(bigint,text)', 'EXECUTE')
    or exists (
      select 1
      from pg_proc p
      cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) acl
      where p.oid = 'public.get_class_family_data(bigint,text)'::regprocedure
        and acl.privilege_type = 'EXECUTE'
        and acl.grantee not in (p.proowner, 'service_role'::regrole)
    )
  then
    raise exception 'Unexpected effective privileges on the class-family read RPC';
  end if;
end;
$$;

notify pgrst, 'reload schema';
commit;
