-- Run in the exporting read-only snapshot with search_path=pg_catalog.
WITH RECURSIVE
objects(classid,objid) AS (
  SELECT 'pg_class'::regclass,oid FROM pg_class WHERE relnamespace='public'::regnamespace
  UNION SELECT 'pg_proc'::regclass,oid FROM pg_proc WHERE pronamespace='public'::regnamespace
  UNION SELECT 'pg_constraint'::regclass,oid FROM pg_constraint WHERE connamespace='public'::regnamespace
  UNION SELECT 'pg_policy'::regclass,oid FROM pg_policy WHERE polrelid IN
    (SELECT oid FROM pg_class WHERE relnamespace='public'::regnamespace)
  UNION SELECT 'pg_trigger'::regclass,oid FROM pg_trigger WHERE tgrelid IN
    (SELECT oid FROM pg_class WHERE relnamespace='public'::regnamespace)
  UNION SELECT 'pg_attrdef'::regclass,oid FROM pg_attrdef WHERE adrelid IN
    (SELECT oid FROM pg_class WHERE relnamespace='public'::regnamespace)
  UNION SELECT 'pg_default_acl'::regclass,oid FROM pg_default_acl WHERE defaclnamespace='public'::regnamespace
  UNION SELECT 'pg_namespace'::regclass,oid FROM pg_namespace WHERE nspname IN ('auth','public')
  UNION SELECT 'pg_class'::regclass,'auth.users'::regclass
  UNION SELECT 'pg_proc'::regclass,'auth.uid()'::regprocedure
  UNION SELECT 'pg_rewrite'::regclass,oid FROM pg_rewrite WHERE ev_class IN
    (SELECT oid FROM pg_class WHERE relnamespace='public'::regnamespace)
  UNION SELECT 'pg_type'::regclass,oid FROM pg_type WHERE typnamespace='public'::regnamespace
  UNION SELECT 'pg_attrdef'::regclass,oid FROM pg_attrdef WHERE adrelid='auth.users'::regclass
  UNION SELECT 'pg_trigger'::regclass,oid FROM pg_trigger WHERE tgrelid='auth.users'::regclass AND NOT tgisinternal
  UNION SELECT 'pg_constraint'::regclass,oid FROM pg_constraint WHERE conrelid='auth.users'::regclass
), deps(classid,objid) AS (
  SELECT * FROM objects
  UNION SELECT d.refclassid,d.refobjid FROM deps o JOIN pg_depend d USING(classid,objid)
), needed(id) AS (
  SELECT refobjid FROM deps JOIN pg_shdepend USING(classid,objid)
    WHERE refclassid='pg_authid'::regclass AND dbid=(SELECT oid FROM pg_database WHERE datname=current_database())
  UNION SELECT datdba FROM pg_database WHERE datname=current_database()
  UNION SELECT nspowner FROM pg_namespace WHERE nspname='extensions' AND oid IN
    (SELECT extnamespace FROM pg_extension WHERE oid IN
      (SELECT objid FROM deps WHERE classid='pg_extension'::regclass))
  UNION SELECT oid FROM pg_roles WHERE rolname IN
    ('anon','authenticated','service_role','supabase_admin','postgres','supabase_auth_admin','authenticator')
), roles(id) AS (
  SELECT id FROM needed
  UNION SELECT m.roleid FROM roles JOIN pg_auth_members m ON m.member=roles.id
), principals AS (
  SELECT oid,rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,rolcanlogin,rolreplication,rolbypassrls
  FROM pg_roles WHERE oid IN (SELECT id FROM roles) AND rolname !~ '^pg_'
), access(kind,ownerid,acl) AS (
  SELECT 'SCHEMA auth',nspowner,nspacl FROM pg_namespace WHERE nspname='auth'
  UNION ALL SELECT 'SCHEMA extensions',nspowner,nspacl FROM pg_namespace WHERE nspname='extensions'
    AND oid IN (SELECT extnamespace FROM pg_extension WHERE oid IN
      (SELECT objid FROM deps WHERE classid='pg_extension'::regclass))
  UNION ALL SELECT 'FUNCTION auth.uid()',proowner,proacl FROM pg_proc WHERE oid='auth.uid()'::regprocedure
)
SELECT json_build_object(
 'server',current_setting('server_version_num'),
 'database_owner',(SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname=current_database()),
 'readonly',current_setting('transaction_read_only'),
 'captured',transaction_timestamp(),
 'roles',(SELECT json_agg(json_build_array(rolname,rolsuper,rolinherit,rolcreaterole,rolcreatedb,
   rolcanlogin,rolreplication,rolbypassrls) ORDER BY rolname) FROM principals),
 'memberships',(SELECT json_agg(json_build_array(a.rolname,b.rolname,m.admin_option,m.inherit_option,m.set_option)
    ORDER BY a.rolname,b.rolname) FROM pg_auth_members m JOIN principals b ON b.oid=m.member
    JOIN pg_roles a ON a.oid=m.roleid),
 'extensions',(SELECT json_agg(json_build_array(extname,extversion,nspname,pg_get_userbyid(extowner),pg_get_userbyid(nspowner)) ORDER BY extname)
    FROM pg_extension JOIN pg_namespace ON pg_namespace.oid=extnamespace
    WHERE pg_extension.oid IN (SELECT objid FROM deps WHERE classid='pg_extension'::regclass)),
 'external',(SELECT json_agg(DISTINCT pg_describe_object(classid,objid,0)) FROM deps
    WHERE classid IN ('pg_proc'::regclass,'pg_class'::regclass,'pg_type'::regclass)
    AND (pg_identify_object(classid,objid,0)).schema NOT IN ('public','pg_catalog')),
 'unsupported_fk',EXISTS(SELECT FROM pg_constraint WHERE contype='f'
    AND connamespace='public'::regnamespace AND confrelid NOT IN
      (SELECT oid FROM pg_class WHERE relnamespace='public'::regnamespace)
    AND NOT (confrelid='auth.users'::regclass AND conrelid='public.ch_admin_class_permissions'::regclass
       AND pg_get_constraintdef(oid) LIKE 'FOREIGN KEY (user_id) REFERENCES auth.users(id)%')),
 'foreign_keys',(SELECT json_agg(pg_get_constraintdef(oid) ORDER BY conname) FROM pg_constraint
    WHERE connamespace='public'::regnamespace AND contype='f'),
 'owners',(SELECT json_agg(json_build_array(kind,pg_get_userbyid(ownerid)) ORDER BY kind) FROM access),
 'grants',(SELECT json_agg(json_build_array(kind,CASE WHEN grantee<>0 THEN pg_get_userbyid(grantee) END,
    privilege_type,is_grantable,pg_get_userbyid(grantor)) ORDER BY kind,grantee,privilege_type)
    FROM access CROSS JOIN LATERAL aclexplode(acl)),
 'explicit_acl',(SELECT json_agg(kind ORDER BY kind) FROM access WHERE acl IS NOT NULL),
 'uid',pg_get_functiondef('auth.uid()'::regprocedure),
 'ids',(SELECT json_agg(u.id ORDER BY u.id) FROM auth.users u WHERE EXISTS
    (SELECT FROM public.ch_admin_class_permissions p WHERE p.user_id=u.id)),
 'required',(SELECT count(DISTINCT user_id) FROM public.ch_admin_class_permissions),
 'objects',(SELECT json_object_agg(kind,n) FROM
   (SELECT classid::regclass::text kind,count(*) n FROM objects GROUP BY classid) s),
 'public_usage',EXISTS(SELECT FROM pg_namespace CROSS JOIN LATERAL aclexplode(nspacl) WHERE nspname='public' AND grantee=0 AND privilege_type='USAGE'),
 'policies',(SELECT count(*) FROM pg_policy WHERE polrelid IN
    (SELECT oid FROM pg_class WHERE relnamespace='public'::regnamespace)),
 'default_acls',(SELECT count(*) FROM pg_default_acl WHERE defaclnamespace='public'::regnamespace)
)
