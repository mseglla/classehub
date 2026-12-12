\set ON_ERROR_STOP on
-- Run only against an empty, disposable PostgreSQL database.
create role anon;
create role authenticated;
create role service_role bypassrls;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

create table ch_classes (id bigint primary key, school_id bigint, is_active boolean);
create table ch_families (
  id bigint primary key, class_id bigint, student_name text, child_birth_date date,
  grade_label text, is_active boolean, access_pin text
);
create table ch_family_contacts (family_id bigint, email text);
create table ch_admin_class_permissions (class_id bigint, user_id uuid, role text);
create table ch_events (id bigint primary key, class_id bigint, school_id bigint, event_type text, start_date date);
create table ch_checklist_items (id bigint primary key, event_id bigint, sort_order integer);
create table ch_polls (id bigint primary key, class_id bigint, is_active boolean, close_date date);
create table ch_poll_options (id bigint primary key, poll_id bigint);
create table ch_poll_votes (poll_id bigint, family_id bigint, option_id bigint);
create table ch_organizations (id bigint primary key, class_id bigint, is_active boolean, event_date date);
create table ch_organization_participants (organization_id bigint, family_id bigint);
create table ch_organization_responses (organization_id bigint, family_id bigint, response text);
create table ch_organization_registrations (
  id bigint primary key, organization_id bigint, family_id bigint, adults_count integer,
  children_count integer, under3_count integer, comment text
);

-- The catalog preflight checks the security mode, not the implementation, of
-- legacy RPCs. These placeholders are never used to assert their behavior.
do $$
declare
  name text;
begin
  foreach name in array array['get_family_by_pin', 'self_register_family', 'change_family_access_pin',
    'vote_poll_with_pin_options', 'register_organization_with_pin', 'respond_organization_with_pin']
  loop
    execute format('create function %I() returns boolean language sql security definer as %L',
      name, 'select false');
  end loop;
end;
$$;
create function get_public_families_for_class(bigint) returns boolean language sql as $$ select false $$;

\ir ../../sql/20260704_checklist_item_status.sql

-- Start with permissive access so the test observes the effect of hardening.
grant select, insert, update, delete on all tables in schema public to anon, authenticated, service_role;
do $$
declare
  name text;
begin
  for name in select tablename from pg_tables where schemaname = 'public'
  loop
    execute format('create policy legacy_access on %I using (true) with check (true)', name);
  end loop;
end;
$$;

insert into ch_classes values (1, 10, true), (2, 20, true);
insert into ch_families values
  (101, 1, 'Orenetes', '2020-01-01', 'A', true, '1111'),
  (102, 2, 'Senglars', '2020-02-01', 'B', true, '2222');
insert into ch_family_contacts values (101, 'a@example.test'), (102, 'b@example.test');
insert into ch_admin_class_permissions values (2, '00000000-0000-0000-0000-000000000002', 'delegate');
insert into ch_events values
  (201, 1, 10, 'classe', '2026-12-20'), (202, 2, 20, 'classe', '2026-12-20'),
  (203, null, 10, 'escola', '2026-12-21'), (204, null, 20, 'escola', '2026-12-21');
insert into ch_checklist_items values (301, 201, 1), (302, 202, 1), (303, 203, 1), (304, 204, 1);
insert into ch_polls values (401, 1, true, '2026-12-31'), (402, 2, true, '2026-12-31');
insert into ch_poll_options values (501, 401), (502, 402);
insert into ch_poll_votes values (401, 101, 501), (402, 102, 502), (402, 101, 502), (402, 102, 501);
insert into ch_organizations values (601, 1, true, '2026-12-25'), (602, 2, true, '2026-12-25');
insert into ch_organization_participants values (601, 101), (602, 102), (602, 101);
insert into ch_organization_responses values (601, 101, 'sí'), (602, 102, 'sí'), (602, 101, 'no');
insert into ch_organization_registrations values
  (701, 601, 101, 1, 1, 0, 'Orenetes'),
  (702, 602, 102, 2, 1, 0, 'Senglars'),
  (703, 602, 101, 9, 0, 0, 'Inconsistent legacy row');
insert into ch_checklist_item_status (checklist_item_id, family_id) values (303, 102);

-- Supabase can grant API roles EXECUTE by default for new functions.
alter default privileges grant execute on functions to anon, authenticated, service_role;
\ir ../../sql/20261211_class_family_isolation.sql

-- The old and new clients can read during phase 1.
alter table ch_events add column internal_note text default 'private metadata';
insert into ch_families values (103, 2, 'Company', '2020-03-01', 'B', true, '3333');
insert into ch_organization_registrations values (704, 602, 103, 1, 0, 0, 'private comment');
set role anon;
do $$
begin
  assert has_table_privilege('anon', 'ch_events', 'SELECT');
  assert has_function_privilege('anon', 'get_public_families_for_class(bigint)', 'EXECUTE');
  assert (select count(*) from ch_events) = 4;
  assert not has_function_privilege('anon', 'get_class_family_data(bigint,text)', 'EXECUTE');
  assert not has_function_privilege('authenticated', 'get_class_family_data(bigint,text)', 'EXECUTE');
end;
$$;
reset role;

set role service_role;
do $$
declare
  payload jsonb := public.get_class_family_data(2, '2222');
begin
  assert jsonb_array_length(payload->'families') = 2;
  assert (select bool_and(not (entry ?| array['access_pin', 'email', 'phone', 'child_birth_date']))
    from jsonb_array_elements(payload->'families') as entry);
  assert exists (select 1 from jsonb_array_elements(payload->'families') as entry
    where entry->>'birthday_month_day' = '02-01');
  assert not (payload->'events'->0 ? 'internal_note');
  assert exists (select 1 from jsonb_array_elements(payload->'registrations') as entry
    where entry->>'id' = '704' and entry->>'comment' is null);
  assert exists (select 1 from jsonb_array_elements(payload->'registrations') as entry
    where entry->>'id' = '702' and entry->>'comment' = 'Senglars');
end;
$$;
reset role;
delete from ch_organization_registrations where id = 704;
delete from ch_families where id = 103;

\ir ../../sql/20261211_class_family_isolation_enforce.sql

set role service_role;
do $$
declare
  scope bigint;
  payload jsonb;
  pin text;
begin
  for scope in 1..2 loop
    pin := case scope when 1 then '1111' else '2222' end;
    payload := public.get_class_family_data(scope, pin);
    assert jsonb_array_length(payload->'families') = 1;
    assert (payload->'families'->0->>'id')::bigint = 100 + scope;
    assert not (payload->'families'->0 ? 'access_pin');
    assert jsonb_array_length(payload->'events') = 2;
    assert (payload->'events'->0->>'id')::bigint = 200 + scope;
    assert (payload->'events'->1->>'id')::bigint = 202 + scope;
    assert jsonb_array_length(payload->'checklist') = 2;
    assert (payload->'polls'->0->'ch_poll_options'->0->>'id')::bigint = 500 + scope;
    assert jsonb_array_length(payload->'votes') = 1;
    assert (payload->'votes'->0->>'family_id')::bigint = 100 + scope;
    assert jsonb_array_length(payload->'participants') = 1;
    assert jsonb_array_length(payload->'responses') = 1;
    assert jsonb_array_length(payload->'registrations') = 1;
    assert (payload->'registrations'->0->>'id')::bigint = 700 + scope;
    begin
      perform public.get_class_family_data(3 - scope, pin);
      raise exception 'Unexpected data access with a PIN from a different class';
    exception when insufficient_privilege then null;
    end;
  end loop;

end;
$$;
reset role;

set role anon;
do $$
declare
  relation text;
begin
  assert not has_function_privilege('anon', 'get_class_family_data(bigint,text)', 'EXECUTE');
  foreach relation in array array['ch_families', 'ch_family_contacts', 'ch_events',
    'ch_checklist_items', 'ch_polls', 'ch_poll_options', 'ch_poll_votes',
    'ch_organizations', 'ch_organization_participants', 'ch_organization_responses',
    'ch_organization_registrations']
  loop
    assert not has_table_privilege('anon', relation, 'SELECT');
  end loop;
  assert not has_function_privilege('anon', 'get_public_families_for_class(bigint)', 'EXECUTE');
  perform public.get_family_by_pin();
  perform public.self_register_family();
  perform public.change_family_access_pin();
  perform public.vote_poll_with_pin_options();
  perform public.register_organization_with_pin();
  perform public.respond_organization_with_pin();

  perform public.set_checklist_item_status_with_pin(2, '2222', 304, true);
  assert (select array_agg(checklist_item_id) from public.get_checklist_item_status_with_pin(2, '2222'))
    = array[304::bigint];
  begin
    perform public.set_checklist_item_status_with_pin(2, '2222', 303, true);
    raise exception 'Unexpected checklist write outside the current school';
  exception when raise_exception then
    if sqlerrm <> 'Invalid checklist item' then raise; end if;
  end;
end;
$$;
reset role;

set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000002';
do $$
begin
  assert (select array_agg(id) from ch_families) = array[102::bigint];
  assert (select array_agg(id order by id) from ch_events) = array[202::bigint, 204::bigint];
  assert (select array_agg(id) from ch_organization_registrations) = array[702::bigint];
  update ch_families set student_name = 'Senglars actualitzat' where id = 102;
  assert found;
  update ch_families set student_name = 'Fora de classe' where id = 101;
  assert not found;
  insert into ch_family_contacts values (102, 'delegate@example.test');
  update ch_events set start_date = '2026-12-22' where id = 202;
  assert found;
  update ch_events set start_date = '2026-12-22' where id = 204;
  assert not found;
  update ch_checklist_items set sort_order = 2 where id = 302;
  assert found;
  update ch_polls set close_date = '2027-01-01' where id = 402;
  assert found;
  update ch_organizations set event_date = '2026-12-26' where id = 602;
  assert found;
end;
$$;
reset role;

set role service_role;
do $$
begin
  assert (select count(*) from ch_family_contacts) = 3;
  insert into ch_poll_votes values (402, 102, 502);
  insert into ch_organization_responses values (602, 102, 'sí');
  begin
    insert into ch_poll_votes values (401, 102, 501);
    raise exception 'Unexpected cross-class vote write';
  exception when check_violation then null;
  end;
  begin
    insert into ch_poll_votes values (402, 102, 501);
    raise exception 'Unexpected vote with an option from another poll';
  exception when check_violation then null;
  end;
  begin
    insert into ch_organization_registrations values (704, 601, 102, 1, 0, 0, 'Invalid');
    raise exception 'Unexpected cross-class registration write';
  exception when check_violation then null;
  end;
end;
$$;
reset role;
