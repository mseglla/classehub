-- Production preflight. Single exportable row. Definitions may be confidential.
-- No calls to application functions, no writes, no family identifiers or PINs in output.
begin transaction read only;
set local statement_timeout = '20s';
set local search_path = pg_catalog, public;

with roles as (
  select oid,rolname,rolbypassrls,rolsuper,rolinherit from pg_roles
  where rolname in ('anon','authenticated','service_role','authenticator')
), relations as (
  select c.oid,c.oid::regclass as relation,c.relkind,c.relowner::regrole as owner,
    c.relrowsecurity,c.relforcerowsecurity,c.relacl,c.reloptions,
    case when c.relkind in ('v','m') then pg_get_viewdef(c.oid) end as view_definition
  from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where c.relkind in ('r','p','v','m','f','S') and (n.nspname='public' or
    (n.nspname !~ '^pg_' and n.nspname <> 'information_schema' and c.relkind in ('v','m')
     and pg_get_viewdef(c.oid) ~* 'ch_(famil|admin_class|events|poll|checklist|organization|push|feedback)'))
), routines as (
  select p.oid,p.oid::regprocedure as signature,p.proowner::regrole as owner,
    o.rolbypassrls,p.prosecdef,p.proconfig,p.proacl,
    has_function_privilege('anon',p.oid,'EXECUTE') anon_execute,
    has_function_privilege('authenticated',p.oid,'EXECUTE') authenticated_execute,
    has_function_privilege('service_role',p.oid,'EXECUTE') service_execute,
    pg_get_functiondef(p.oid) as definition
  from pg_proc p join pg_roles o on o.oid=p.proowner
  where p.prokind in ('f','p') and (p.pronamespace='public'::regnamespace
    or p.prosrc ~* '(ch_famil|ch_admin_class|ch_events|ch_checklist|ch_organization|ch_poll|family_by_pin|_with_pin|check_push_rate_limit)')
    and not exists (select from pg_depend d where d.classid='pg_proc'::regclass and d.objid=p.oid and d.deptype='e')
), checks as (
  select
    (select count(*) from (select 1 from public.ch_families where is_active is not false and access_pin is not null
      group by class_id,btrim(access_pin) having count(*)>1) d) as ambiguous_pin_groups,
    (select count(*) from public.ch_families where is_active is not false
      and access_pin !~ '^[0-9]{4}$') as invalid_active_pins,
    (select count(*) from public.ch_families where is_active is not false and needs_review) as active_pending,
    (select count(*) from public.ch_events e left join public.ch_classes c on c.id=e.class_id
      where (e.class_id is null and (e.event_type is distinct from 'escola' or e.school_id is null))
       or (e.class_id is not null and (c.id is null or e.event_type='escola'
         or (e.school_id is not null and e.school_id is distinct from c.school_id)))) as invalid_events,
    (select count(*) from public.ch_organizations o where o.event_id is not null and not exists (
      select from public.ch_events e join public.ch_classes c on c.id=o.class_id
      where e.id=o.event_id and (e.class_id=c.id or (e.class_id is null and e.event_type='escola'
        and e.school_id=c.school_id)))) as invalid_organization_events,
    (select count(*) from public.ch_checklist_item_status s where not exists (
      select from public.ch_checklist_items i join public.ch_events e on e.id=i.event_id
      join public.ch_families f on f.id=s.family_id join public.ch_classes c on c.id=f.class_id
      where i.id=s.checklist_item_id and ((e.class_id=c.id and e.event_type is distinct from 'escola')
        or (e.class_id is null and e.event_type='escola' and e.school_id=c.school_id)))) as invalid_checklist,
    (select count(*) from public.ch_poll_votes v where not exists (
      select from public.ch_polls p join public.ch_families f on f.class_id=p.class_id
      join public.ch_poll_options o on o.poll_id=p.id
      where p.id=v.poll_id and o.id=v.option_id and f.id=v.family_id)) as invalid_votes,
    (select count(*) from (
      select organization_id,family_id from public.ch_organization_contributions union all
      select organization_id,family_id from public.ch_organization_participants union all
      select organization_id,family_id from public.ch_organization_responses union all
      select organization_id,family_id from public.ch_organization_registrations
    ) a where not exists (select from public.ch_organizations o join public.ch_families f on f.class_id=o.class_id
      where o.id=a.organization_id and f.id=a.family_id)) as invalid_organization_links,
    (select count(*) from (
      select family_id,class_id from public.ch_push_subscriptions union all
      select family_id,class_id from public.ch_family_pwa_usage
    ) d where not exists (select from public.ch_families f
      where f.id=d.family_id and f.class_id=d.class_id)) as invalid_device_links
)
select jsonb_build_object(
  'version',current_setting('server_version'),
  'backup_present',to_regnamespace('ch_phase2_backup') is not null,
  'checks',(select to_jsonb(checks) from checks),
  'roles',(select jsonb_agg(roles) from roles),
  'memberships',(select jsonb_agg(jsonb_build_array(r.rolname,p.rolname)) from roles r
    cross join pg_roles p where pg_has_role(r.oid,p.oid,'MEMBER')),
  'schemas',(select jsonb_agg(jsonb_build_array(n.nspname,n.nspacl)) from pg_namespace n
    where n.nspname !~ '^pg_' and (has_schema_privilege('anon',n.oid,'USAGE') or has_schema_privilege('authenticated',n.oid,'USAGE'))),
  'defaults',(select jsonb_agg(a) from pg_default_acl a),
  'relations',(select jsonb_agg(relations) from relations),
  'effective',(select jsonb_agg(jsonb_build_array(r.rolname,c.relation,k)) from relations c
    cross join roles r cross join unnest(array['SELECT','UPDATE','INSERT','DELETE','TRUNCATE','REFERENCES','TRIGGER']) k
    where c.relkind<>'S' and has_table_privilege(r.oid,c.oid,k)),
  'sequence_privileges',(select jsonb_agg(jsonb_build_array(r.rolname,c.relation,k))
    from relations c cross join roles r cross join unnest(array['SELECT','UPDATE','USAGE']) k
    where case when c.relkind='S' then has_sequence_privilege(r.oid,c.oid,k) else false end),
  'public_default_owners',(select jsonb_agg(jsonb_build_array(a.defaclrole::regrole,a.defaclobjtype,a.defaclacl))
    from pg_default_acl a where a.defaclnamespace='public'::regnamespace),
  'columns',(select jsonb_agg(jsonb_build_array(c.relation,a.attname,format_type(a.atttypid,a.atttypmod),
    a.attnotnull,a.attidentity,a.attacl,pg_get_expr(d.adbin,d.adrelid)))
    from relations c join pg_attribute a on a.attrelid=c.oid left join pg_attrdef d on d.adrelid=c.oid and d.adnum=a.attnum
    where a.attnum>0 and not a.attisdropped),
  'policies',(select jsonb_agg(p) from pg_policies p where schemaname='public'),
  'constraints',(select jsonb_agg(jsonb_build_array(c.relation,k.conname,pg_get_constraintdef(k.oid),k.convalidated))
    from relations c join pg_constraint k on k.conrelid=c.oid),
  'indexes',(select jsonb_agg(i) from pg_indexes i where schemaname='public'),
  'triggers',(select jsonb_agg(jsonb_build_array(pg_get_triggerdef(t.oid),t.tgenabled))
    from pg_trigger t join relations c on c.oid=t.tgrelid where not t.tgisinternal),
  'routines',(select jsonb_agg(routines) from routines),
  'dependents',(select jsonb_agg(jsonb_build_array(p.signature,pg_describe_object(d.classid,d.objid,d.objsubid)))
    from routines p join pg_depend d on d.refclassid='pg_proc'::regclass and d.refobjid=p.oid),
  'publications',(select jsonb_agg(jsonb_build_array(pubname,tablename)) from pg_publication_tables where schemaname='public')
) as phase2_preflight;
rollback;
