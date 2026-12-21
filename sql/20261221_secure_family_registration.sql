-- After class family isolation phase 2. Retire the RPC, including old signatures.
-- AdminPage inserts through authenticated RLS and never calls this function.
begin;
set local lock_timeout = '5s';
set local search_path = pg_catalog;

do $$
declare
  fn record;
  grantee_name name;
begin
  if to_regprocedure('public.ch_can_manage_class(bigint)') is null
    or to_regclass('public.ch_phase2_active_pin') is null
    or exists (
      select from (values ('public.ch_families'::regclass), ('public.ch_family_contacts'::regclass)) t(rel)
      where not exists (
        select from pg_policy p join pg_class c on c.oid=p.polrelid
        where c.oid=t.rel and c.relrowsecurity and not p.polpermissive
          and p.polname='family_scope_admin' and p.polcmd='*'
          and 'authenticated'::regrole=any(p.polroles)
      ) or has_any_column_privilege('anon',t.rel,'SELECT,INSERT,UPDATE')
        or not has_table_privilege('authenticated',t.rel,'INSERT')
    )
  then raise exception 'Review phase 2 family permissions before closing registration'; end if;

  for fn in
    select oid, oid::regprocedure as signature, proowner, proacl
    from pg_proc where pronamespace='public'::regnamespace and proname='self_register_family'
  loop
    if fn.proowner <> current_user::regrole or
       pg_has_role('anon',fn.proowner,'MEMBER') or pg_has_role('authenticated',fn.proowner,'MEMBER')
    then raise exception 'Unexpected owner for %', fn.signature; end if;

    -- Include implicit PUBLIC execute when proacl is null. Remove grants at their
    -- source (including group roles), without changing any role memberships.
    execute format('revoke execute on routine %s from public, anon, authenticated, service_role', fn.signature);
    for grantee_name in
      select distinct r.rolname from aclexplode(fn.proacl) a join pg_roles r on r.oid=a.grantee
      where a.grantee <> fn.proowner and r.rolname not in ('anon','authenticated','service_role')
    loop
      execute format('revoke execute on routine %s from %I', fn.signature, grantee_name);
    end loop;
  end loop;
  if not found then raise exception 'No self_register_family routine found in public'; end if;

  if exists (
    select from pg_proc p where p.pronamespace='public'::regnamespace and p.proname='self_register_family'
      and (has_function_privilege('anon',p.oid,'EXECUTE')
        or has_function_privilege('authenticated',p.oid,'EXECUTE')
        or has_function_privilege('service_role',p.oid,'EXECUTE')
        or exists (select from aclexplode(p.proacl) a where a.grantee <> p.proowner))
  ) then raise exception 'Registration privileges remain'; end if;
end $$;

notify pgrst, 'reload schema';
commit;
