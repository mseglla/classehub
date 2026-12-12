-- Read-only preflight. Returns catalog definitions, never attempt rows.
begin read only;

select p.oid::regprocedure as signature, l.lanname as language,
  pg_get_userbyid(p.proowner) as owner, p.prosecdef, p.proconfig,
  has_function_privilege('service_role', p.oid, 'EXECUTE') as server_execute,
  pg_get_functiondef(p.oid) as definition
from pg_proc p join pg_language l on l.oid = p.prolang
where p.pronamespace = 'public'::regnamespace and p.proname = 'check_push_rate_limit';

select a.attname, format_type(a.atttypid, a.atttypmod) as data_type,
  a.attnotnull, a.attidentity, a.attgenerated, pg_get_expr(d.adbin, d.adrelid) as default_expression
from pg_attribute a
left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
where a.attrelid = to_regclass('public.ch_push_security_attempts')
  and a.attnum > 0 and not a.attisdropped
order by a.attnum;

select c.conname, c.contype, c.convalidated, pg_get_constraintdef(c.oid) as definition
from pg_constraint c
where c.conrelid = to_regclass('public.ch_push_security_attempts')
order by c.conname;

select indexdef from pg_indexes
where schemaname = 'public' and tablename = 'ch_push_security_attempts';

select tgname, pg_get_triggerdef(oid) as definition from pg_trigger
where tgrelid = to_regclass('public.ch_push_security_attempts') and not tgisinternal;

rollback;
