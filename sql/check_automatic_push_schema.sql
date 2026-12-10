-- Read-only catalog report. No family, event, subscription, or secret values are selected.
begin transaction read only;

with expected(name) as (
  values ('ch_classes'), ('ch_events'), ('ch_admin_class_permissions'),
    ('ch_organizations'), ('ch_organization_participants'), ('ch_families'),
    ('ch_push_subscriptions'), ('ch_push_jobs'), ('ch_push_deliveries'),
    ('ch_event_publications'), ('ch_push_jobs_id_seq')
), relations as (
  select e.name, c.*
  from expected e
  left join pg_catalog.pg_class c
    on c.relname = e.name and c.relnamespace = 'public'::regnamespace
)
select r.name, r.relkind, pg_get_userbyid(r.relowner) as owner,
  r.relrowsecurity as rls, r.relforcerowsecurity as forced_rls, r.relacl as acl,
  (select jsonb_object_agg(role_name, case when r.relkind = 'S' then jsonb_build_object(
      'usage', has_sequence_privilege(role_name, r.oid, 'USAGE'),
      'select', has_sequence_privilege(role_name, r.oid, 'SELECT'),
      'update', has_sequence_privilege(role_name, r.oid, 'UPDATE')
    ) else jsonb_build_object(
      'select', has_table_privilege(role_name, r.oid, 'SELECT'),
      'insert', has_table_privilege(role_name, r.oid, 'INSERT'),
      'update', has_table_privilege(role_name, r.oid, 'UPDATE'),
      'delete', has_table_privilege(role_name, r.oid, 'DELETE')
    ) end)
    from unnest(array['anon', 'authenticated', 'service_role']) as roles(role_name)
    where r.oid is not null
  ) as effective_privileges,
  coalesce((
    select jsonb_agg(jsonb_build_object(
      'name', a.attname, 'type', format_type(a.atttypid, a.atttypmod),
      'not_null', a.attnotnull, 'identity', a.attidentity,
      'default', pg_get_expr(d.adbin, d.adrelid),
      'enum_values', (select jsonb_agg(e.enumlabel order by e.enumsortorder)
        from pg_enum e where e.enumtypid = a.atttypid)
    ) order by a.attnum)
    from pg_attribute a left join pg_attrdef d
      on d.adrelid = a.attrelid and d.adnum = a.attnum
    where a.attrelid = r.oid and a.attnum > 0 and not a.attisdropped
      and r.relkind in ('r', 'p', 'v', 'm', 'f')
  ), '[]') as columns,
  coalesce((
    select jsonb_agg(jsonb_build_object('name', c.conname,
      'definition', pg_get_constraintdef(c.oid), 'validated', c.convalidated) order by c.conname)
    from pg_constraint c
    where c.conrelid = r.oid or (c.contype = 'f' and c.confrelid = r.oid)
  ), '[]') as constraints,
  coalesce((
    select jsonb_agg(pg_get_indexdef(i.indexrelid) order by i.indexrelid)
    from pg_index i where i.indrelid = r.oid
  ), '[]') as indexes,
  coalesce((
    select jsonb_agg(to_jsonb(p) - 'tablename' - 'schemaname' order by p.policyname)
    from pg_policies p where p.schemaname = 'public' and p.tablename = r.name
  ), '[]') as policies,
  coalesce((
    select jsonb_agg(pg_get_triggerdef(t.oid) order by t.tgname)
    from pg_trigger t where t.tgrelid = r.oid and not t.tgisinternal
  ), '[]') as triggers
from relations r
order by r.name;

-- Report the actual school target even if it is in another schema or named differently.
select source.relname as source_table, c.conname, c.convalidated,
  pg_get_constraintdef(c.oid) as foreign_key,
  format('%I.%I', ns.nspname, target.relname) as school_target,
  target.relrowsecurity as target_rls, target.relforcerowsecurity as target_forced_rls,
  target.relacl as target_acl,
  coalesce((select jsonb_agg(to_jsonb(p) order by p.policyname)
    from pg_policies p where p.schemaname = ns.nspname and p.tablename = target.relname), '[]') as target_policies,
  coalesce((select jsonb_agg(pg_get_triggerdef(t.oid) order by t.tgname)
    from pg_trigger t where t.tgrelid = target.oid and not t.tgisinternal), '[]') as target_triggers,
  coalesce((select jsonb_agg(pg_get_constraintdef(k.oid) order by k.conname)
    from pg_constraint k where k.conrelid = target.oid), '[]') as target_constraints
from pg_constraint c
join pg_class source on source.oid = c.conrelid
join pg_attribute a on a.attrelid = source.oid and a.attnum = any(c.conkey)
join pg_class target on target.oid = c.confrelid
join pg_namespace ns on ns.oid = target.relnamespace
where source.oid in ('public.ch_classes'::regclass, 'public.ch_events'::regclass)
  and c.contype = 'f' and a.attname = 'school_id'
order by source.relname, c.conname;

select p.proname, pg_get_function_identity_arguments(p.oid) as arguments,
  pg_get_function_result(p.oid) as result, pg_get_userbyid(p.proowner) as owner,
  p.prosecdef as security_definer, p.proconfig as configuration,
  has_function_privilege('anon', p.oid, 'EXECUTE') as anon_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_execute,
  has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role_execute
from pg_proc p
where p.pronamespace = 'public'::regnamespace
  and p.proname in ('check_push_rate_limit', 'get_family_by_pin',
    'ch_guard_event_school_scope', 'ch_guard_push_preferences', 'ch_push_schema_ready', 'ch_set_push_preference', 'ch_publish_event',
    'ch_enqueue_push_reminders', 'ch_claim_push_deliveries', 'ch_maintain_push_deliveries',
    'set_checklist_item_status_with_pin', 'get_checklist_item_status_with_pin')
order by p.proname, arguments;

select r.rolname, r.rolbypassrls,
  has_schema_privilege(r.oid, 'public', 'USAGE') as public_usage,
  has_schema_privilege(r.oid, 'public', 'CREATE') as public_create
from pg_roles r
where r.rolname in ('anon', 'authenticated', 'service_role')
order by r.rolname;

select pg_get_userbyid(d.defaclrole) as creator,
  coalesce(n.nspname, '(global)') as schema_name, d.defaclobjtype, d.defaclacl
from pg_default_acl d left join pg_namespace n on n.oid = d.defaclnamespace
where d.defaclnamespace = 0 or n.nspname = 'public'
order by creator, schema_name, d.defaclobjtype;

rollback;
