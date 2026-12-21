-- Run as the intended migration role before/after closure and after rollback.
-- Fail rather than report partial counts when the executor is subject to RLS.
begin read only;
set local search_path = pg_catalog;
set local row_security = off;

with routines as (
  select p.oid, p.proowner, p.proacl,
    p.proowner = current_user::regrole as owner_is_executor,
    pg_has_role('anon',p.proowner,'MEMBER')
      or pg_has_role('authenticated',p.proowner,'MEMBER') as browser_in_owner
  from pg_proc p
  where p.pronamespace='public'::regnamespace and p.proname='self_register_family'
), grants as (
  -- A null ACL includes the default PUBLIC grant. USAGE follows actual inheritance.
  select r.oid, a.grantee, a.is_grantable, a.grantor <> r.proowner as delegated
  from routines r
  cross join lateral aclexplode(coalesce(r.proacl,acldefault('f',r.proowner))) a
  where a.grantee <> r.proowner and a.privilege_type='EXECUTE'
), registration as (
  select r.oid::regprocedure::text as signature,
    case when r.proowner='postgres'::regrole then 'postgres' else 'other' end as owner,
    r.owner_is_executor, r.browser_in_owner,
    has_function_privilege('anon',r.oid,'EXECUTE') as anon,
    has_function_privilege('authenticated',r.oid,'EXECUTE') as authenticated,
    has_function_privilege('service_role',r.oid,'EXECUTE') as service_role,
    count(g.grantee) as other_grants,
    count(*) filter (where g.grantee=0) as public_grants,
    count(*) filter (where g.grantee='anon'::regrole) as anon_direct,
    count(*) filter (where g.grantee='authenticated'::regrole) as authenticated_direct,
    count(*) filter (where g.grantee='service_role'::regrole) as service_direct,
    count(*) filter (where g.grantee not in (0,'anon'::regrole)
      and pg_has_role('anon',nullif(g.grantee,0),'USAGE')) as anon_inherited,
    count(*) filter (where g.grantee not in (0,'authenticated'::regrole)
      and pg_has_role('authenticated',nullif(g.grantee,0),'USAGE')) as authenticated_inherited,
    count(*) filter (where g.grantee not in (0,'service_role'::regrole)
      and pg_has_role('service_role',nullif(g.grantee,0),'USAGE')) as service_inherited,
    count(*) filter (where g.delegated or g.is_grantable) as delegated_or_grantable
  from routines r left join grants g on g.oid=r.oid
  group by r.oid,r.proowner,r.owner_is_executor,r.browser_in_owner
), family_tables as (
  select c.oid,c.relname,c.relrowsecurity as rls,
    has_any_column_privilege('anon',c.oid,'SELECT,INSERT,UPDATE') as anon_access,
    has_table_privilege('authenticated',c.oid,'INSERT') as authenticated_insert,
    has_table_privilege('authenticated',c.oid,'SELECT') as authenticated_select,
    has_table_privilege('authenticated',c.oid,'UPDATE') as authenticated_update
  from pg_class c where c.oid in ('public.ch_families'::regclass,'public.ch_family_contacts'::regclass)
), policies as (
  select p.* from pg_policy p join family_tables t on t.oid=p.polrelid
  where exists (select from unnest(p.polroles) role_id
    where role_id=0 or pg_has_role('authenticated',nullif(role_id,0),'USAGE'))
), table_checks as (
  select t.relname,t.rls,t.anon_access,t.authenticated_insert,t.authenticated_select,t.authenticated_update,
    exists (select from policies p where p.polrelid=t.oid and not p.polpermissive
      and p.polname='family_scope_admin' and p.polcmd='*' and 'authenticated'::regrole=any(p.polroles)
      and p.polqual is not null) as restricted,
    (select count(*) from policies p where p.polrelid=t.oid and not p.polpermissive) as restrictive_count,
    (select count(*) from policies p where p.polrelid=t.oid and p.polpermissive) as permissive_count,
    not exists (
      select from (values ('r'),('a'),('w')) required(cmd)
      where not exists (select from policies p where p.polrelid=t.oid and p.polpermissive
        and p.polcmd::text in ('*',required.cmd))
    ) as permissive_read_insert_update
  from family_tables t
), phase2 as (
  select
    exists (select from pg_proc p where p.oid=to_regprocedure('public.ch_can_manage_class(bigint)')
      and p.prosecdef and p.prorettype='boolean'::regtype
      and has_function_privilege('authenticated',p.oid,'EXECUTE')
      and not has_function_privilege('anon',p.oid,'EXECUTE')) as class_guard,
    exists (select from pg_index i where i.indexrelid=to_regclass('public.ch_phase2_active_pin')
      and i.indrelid='public.ch_families'::regclass and i.indisunique and i.indisvalid
      and i.indisready and i.indpred is not null) as active_pin_index,
    exists (select from pg_policy p join pg_class c on c.oid=p.polrelid
      where c.oid='public.ch_admin_class_permissions'::regclass and c.relrowsecurity
        and p.polname='family_scope_permissions' and not p.polpermissive and p.polcmd='*'
        and 'authenticated'::regrole=any(p.polroles) and p.polqual is not null) as permissions_restricted,
    not exists (select from (values ('anon'),('authenticated')) u(role_name)
      where has_any_column_privilege(u.role_name,'public.ch_admin_class_permissions','INSERT,UPDATE')
         or has_table_privilege(u.role_name,'public.ch_admin_class_permissions','DELETE,TRUNCATE,TRIGGER'))
      as permissions_protected,
    not exists (select from pg_roles where rolname in ('anon','authenticated')
      and (rolsuper or rolbypassrls or pg_has_role(oid,'service_role','MEMBER'))) as browser_roles_safe,
    coalesce(has_sequence_privilege('authenticated',
      to_regclass('public.ch_family_contacts_id_seq'),'USAGE'),false) as contact_sequence,
    (select count(*)=2 and bool_and(rls and restricted and not anon_access and authenticated_insert
      and authenticated_select and authenticated_update and permissive_read_insert_update)
      from table_checks) as family_access_structure
)
select jsonb_build_object(
  'registration_count',(select count(*) from registration),
  'registration',coalesce((select jsonb_agg(r order by r.signature) from registration r),'[]'),
  'phase2',(select to_jsonb(p) from phase2 p),
  'tables',(select jsonb_object_agg(t.relname,to_jsonb(t)-'relname') from table_checks t),
  -- Heuristic only. Review callable routines and exposed schemas separately.
  'review_rpcs', (
    select coalesce(jsonb_agg(p.oid::regprocedure::text order by p.oid),'[]')
    from pg_proc p where p.pronamespace='public'::regnamespace and p.proname<>'self_register_family'
      and (has_function_privilege('anon',p.oid,'EXECUTE') or has_function_privilege('authenticated',p.oid,'EXECUTE'))
      and p.prosrc ~* '(self_register_family|access_pin|insert\s+into\s+(public\.)?ch_famil)'
  ),
  'families', (select count(*) from public.ch_families),
  'active', (select count(*) from public.ch_families where is_active),
  'active_pending', (select count(*) from public.ch_families where is_active and needs_review),
  'contacts', (select count(*) from public.ch_family_contacts),
  'pins', (select count(access_pin) from public.ch_families),
  'class_permissions', (select count(*) from public.ch_admin_class_permissions),
  'votes', (select count(*) from public.ch_poll_votes),
  'responses', (select count(*) from public.ch_organization_responses),
  'registrations', (select count(*) from public.ch_organization_registrations),
  'checklist_status', (select count(*) from public.ch_checklist_item_status)
);
commit;
