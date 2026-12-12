-- Emergency only: restores legacy public privileges. Use the same migration owner,
-- with no intervening schema/grant changes, after inspecting the private snapshot.
begin;
set local lock_timeout='5s';
set local search_path=pg_catalog,public;

drop trigger fixed_family_scope on public.ch_families;
drop trigger fixed_poll_scope on public.ch_polls;
drop trigger fixed_option_scope on public.ch_poll_options;
drop trigger fixed_organization_scope on public.ch_organizations;
drop trigger fixed_event_scope on public.ch_events;
drop trigger fixed_item_scope on public.ch_checklist_items;
drop function public.ch_fixed_activity_scope();
drop index public.ch_phase2_active_pin;

drop trigger guard_family_contribution_scope on public.ch_organization_contributions;
drop trigger guard_family_subscription_scope on public.ch_push_subscriptions;
drop trigger guard_family_usage_scope on public.ch_family_pwa_usage;
drop trigger guard_family_event_scope on public.ch_organizations;
drop trigger guard_family_vote_scope on public.ch_poll_votes;
drop trigger guard_family_checklist_scope on public.ch_checklist_item_status;
drop trigger guard_family_registration_scope on public.ch_organization_registrations;
drop trigger guard_family_response_scope on public.ch_organization_responses;
drop trigger guard_family_participation_scope on public.ch_organization_participants;
drop function public.ch_guard_family_activity_scope();

drop policy family_scope_admin_event_insert on public.ch_events;
drop policy family_scope_admin_event_update on public.ch_events;
drop policy family_scope_admin_event_delete on public.ch_events;
drop policy family_scope_item_insert on public.ch_checklist_items;
drop policy family_scope_item_update on public.ch_checklist_items;
drop policy family_scope_item_delete on public.ch_checklist_items;
drop policy family_scope_feedback on public.ch_feedback;
drop policy family_scope_feedback_update on public.ch_feedback;
drop policy family_scope_feedback_insert on public.ch_feedback;
drop policy family_scope_permissions on public.ch_admin_class_permissions;

do $$
declare
  t record;
  rpc record;
  x record;
begin
  for t in select * from ch_phase2_backup.tables loop
    if t.scoped then
      execute format('drop policy family_scope_admin on %s', t.relation);
      execute format('drop policy family_scope_anon on %s', t.relation);
    end if;
    if not t.rls then execute format('alter table %s disable row level security',t.relation); end if;
    -- The forward migration only removes table privileges.
    for x in
      select grantee,privilege_type,is_grantable,null::text as col from aclexplode(t.acl)
      where grantee in (0,'anon'::regrole,'authenticated'::regrole)
      union all
      select role,priv,opt,col from jsonb_to_recordset(t.columns_acl)
        as a(role oid,priv text,opt boolean,col text)
    loop
      execute format('grant %s%s on table %s to %s%s',x.privilege_type,
        case when x.col is null then '' else format(' (%I)',x.col) end,t.relation,
        case when x.grantee=0 then 'public' else quote_ident(pg_get_userbyid(x.grantee)) end,
        case when x.is_grantable then ' with grant option' else '' end);
    end loop;
  end loop;

  for x in select seq,g.* from ch_phase2_backup.sequences cross join lateral aclexplode(acl) g
    where grantee in (0,'anon'::regrole,'authenticated'::regrole) loop
    execute format('grant %s on sequence %s to %s%s',x.privilege_type,x.seq,
      case when x.grantee=0 then 'public' else quote_ident(pg_get_userbyid(x.grantee)) end,
      case when x.is_grantable then ' with grant option' else '' end);
  end loop;
  for rpc in select * from ch_phase2_backup.routines loop
    if not exists (select from pg_proc where oid=rpc.signature and proowner=rpc.proowner)
      then raise exception 'Changed RPC owner or signature: %',rpc.signature; end if;
    if rpc.proname in ('ch_user_can_manage_event','ch_user_can_read_event','set_checklist_item_status_with_pin','get_checklist_item_status_with_pin') then
      execute rpc.definition;
    end if;
    execute format('revoke execute on function %s from public,anon,authenticated,service_role',rpc.signature);
    for x in select * from aclexplode(coalesce(rpc.proacl,acldefault('f',rpc.proowner)))
      where grantee in (0,'anon'::regrole,'authenticated'::regrole,'service_role'::regrole)
    loop
      execute format('grant execute on function %s to %s%s',rpc.signature,
        case when x.grantee=0 then 'public' else quote_ident(pg_get_userbyid(x.grantee)) end,
        case when x.is_grantable then ' with grant option' else '' end);
    end loop;
  end loop;
end;
$$;
drop function public.ch_can_access_event(public.ch_events,boolean);
drop function public.ch_can_manage_class(bigint);
drop function ch_phase2_backup.capture_table(text);
drop table ch_phase2_backup.sequences,ch_phase2_backup.tables, ch_phase2_backup.routines;
drop schema ch_phase2_backup;
notify pgrst,'reload schema';
commit;
