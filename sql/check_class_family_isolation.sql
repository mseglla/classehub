-- Catalog audit for an isolated Supabase clone. No application rows are read.
begin read only;

select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'public'
  and (tablename like 'ch_%' or tablename in ('families', 'poll_votes', 'organizations'))
order by tablename, policyname;

select c.relname, c.relkind, c.relrowsecurity, c.relforcerowsecurity, c.relacl,
  has_table_privilege('anon', c.oid, 'SELECT') as anon_select,
  has_any_column_privilege('anon', c.oid, 'SELECT') as anon_column_select,
  has_table_privilege('authenticated', c.oid, 'SELECT') as authenticated_select
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm')
  and (c.relname like 'ch_%' or c.relname in ('families', 'poll_votes', 'organizations'))
order by c.relname;

select p.oid::regprocedure as signature, pg_get_userbyid(p.proowner) as owner,
  owner.rolbypassrls as owner_bypasses_rls, p.prosecdef, p.proconfig, p.proacl,
  has_function_privilege('anon', p.oid, 'EXECUTE') as anon_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_execute,
  has_function_privilege('service_role', p.oid, 'EXECUTE') as server_execute,
  pg_get_functiondef(p.oid) as definition
from pg_proc p join pg_roles owner on owner.oid = p.proowner
where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'
  and (p.proname in ('self_register_family', 'change_family_access_pin',
    'get_family_by_pin', 'get_public_families_for_class', 'get_class_family_data',
    'get_public_signup_classes_for_class', 'check_push_rate_limit')
    or p.proname like '%_with_pin%'
    or (p.prosecdef and (has_function_privilege('anon', p.oid, 'EXECUTE')
      or has_function_privilege('authenticated', p.oid, 'EXECUTE'))
      and p.prosrc ~ 'ch_(families|family_contacts|events|checklist|poll|organization)'))
order by (p.oid::regprocedure)::text;

-- Catalog dependencies omit some PL/pgSQL and dynamic SQL calls. Review the
-- definitions above and these textual references as well.
select p.oid::regprocedure as caller, pg_get_userbyid(p.proowner) as owner,
  p.prosecdef, pg_get_functiondef(p.oid) as definition
from pg_proc p
where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'
  and p.prosrc ~ '(get_public_families_for_class|check_push_rate_limit)'
order by (p.oid::regprocedure)::text;

select pg_describe_object(d.classid, d.objid, d.objsubid) as dependent,
  pg_describe_object(d.refclassid, d.refobjid, d.refobjsubid) as referenced,
  d.deptype
from pg_depend d join pg_proc p on d.refclassid = 'pg_proc'::regclass and d.refobjid = p.oid
where p.pronamespace = 'public'::regnamespace
  and p.proname in ('get_public_families_for_class', 'check_push_rate_limit')
order by dependent, referenced;

-- Identify delegates' effective table grants and whether RPC owners would lose
-- privileges inherited solely through PUBLIC. Inspect only catalog metadata.
with rpc_owners as (
  select distinct pg_get_userbyid(p.proowner) as role_name
  from pg_proc p
  where p.pronamespace = 'public'::regnamespace
    and (p.proname in ('get_family_by_pin', 'self_register_family',
      'change_family_access_pin', 'get_public_signup_classes_for_class')
      or p.proname like '%_with_pin%')
), relevant_roles as (
  select role_name from rpc_owners
  union select unnest(array['anon', 'authenticated', 'service_role'])::name
)
select r.role_name, c.relname, pg_get_userbyid(c.relowner) as relation_owner,
  has_table_privilege(r.role_name, c.oid, 'SELECT') as can_select,
  has_table_privilege(r.role_name, c.oid, 'INSERT') as can_insert,
  has_table_privilege(r.role_name, c.oid, 'UPDATE') as can_update,
  has_table_privilege(r.role_name, c.oid, 'DELETE') as can_delete,
  has_any_column_privilege(r.role_name, c.oid, 'SELECT') as column_select,
  c.relacl
from relevant_roles r cross join pg_class c
where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
  and c.relname ~ '^ch_(classes|admin_class_permissions|families|family_contacts|events|checklist|poll|organization)'
order by r.role_name, c.relname;

rollback;
