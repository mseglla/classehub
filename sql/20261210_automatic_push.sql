-- Phase 1. Compatible with the previous application version.
begin;

-- Reuse the type and the referenced school key from the existing class schema.
-- An absent or ambiguous school FK requires an explicit schema decision.
do $$
declare
  class_school pg_attribute;
  event_school pg_attribute;
  school_fk pg_constraint;
  school_key name;
begin
  select * into strict class_school from pg_attribute
  where attrelid = 'public.ch_classes'::regclass
    and attname = 'school_id' and not attisdropped;

  select * into strict school_fk from pg_constraint
  where conrelid = class_school.attrelid and contype = 'f' and convalidated
    and conkey = array[class_school.attnum];

  select attname into strict school_key from pg_attribute
  where attrelid = school_fk.confrelid and attnum = school_fk.confkey[1] and not attisdropped;

  execute format('alter table public.ch_events add column if not exists school_id %s',
    format_type(class_school.atttypid, class_school.atttypmod));

  select * into strict event_school from pg_attribute
  where attrelid = 'public.ch_events'::regclass
    and attname = 'school_id' and not attisdropped;
  if event_school.atttypid <> class_school.atttypid
      or event_school.atttypmod <> class_school.atttypmod
      or event_school.attnotnull or event_school.atthasdef then
    raise exception 'ch_events.school_id must be nullable, have no default and match ch_classes.school_id';
  end if;

  if exists (
    select 1 from pg_constraint c
    where c.conrelid = event_school.attrelid and c.contype = 'f'
      and c.conkey = array[event_school.attnum]
      and (c.confrelid <> school_fk.confrelid or c.confkey <> school_fk.confkey or not c.convalidated)
  ) then
    raise exception 'Existing ch_events.school_id foreign key must be validated and match ch_classes.school_id';
  end if;

  if not exists (
    select 1 from pg_constraint c
    where c.conrelid = event_school.attrelid and c.contype = 'f'
      and c.conkey = array[event_school.attnum]
  ) then
    execute format('alter table public.ch_events add constraint ch_events_push_school_fkey
      foreign key (school_id) references %s (%I) on delete restrict',
      school_fk.confrelid::regclass, school_key);
  end if;
end;
$$;

-- ClasseHub's administrator confirmed these 32 notices for Escola Costa i Llobera.
do $$
declare
  verified_school_1_ids constant bigint[] := array[
    96, 68, 82, 66, 74, 72, 80, 76, 88, 65, 73, 86, 91, 85, 97, 87,
    110, 79, 111, 83, 70, 69, 89, 93, 75, 84, 105, 64, 71, 44, 43, 42
  ]::bigint[];
  school_1 public.ch_classes.school_id%type;
  matched integer;
  original_fields jsonb;
  final_fields jsonb;
begin
  select distinct c.school_id into strict school_1
  from public.ch_classes c
  where c.school_id::text = '1';

  select count(*), jsonb_object_agg(e.id, to_jsonb(e) - 'school_id')
    into matched, original_fields
  from public.ch_events e
  where e.id = any(verified_school_1_ids)
    and e.event_type = 'escola' and e.class_id is null
    and (e.school_id is null or e.school_id = school_1);

  if cardinality(verified_school_1_ids) <> 32 or matched <> 32 then
    raise exception 'Expected 32 distinct confirmed general notices with no school or school 1';
  end if;

  if exists (
    select 1 from public.ch_events e
    where e.event_type = 'escola' and e.class_id is null and e.school_id is null
      and not (e.id = any(verified_school_1_ids))
  ) then
    raise exception 'Unverified general school notices remain; resolve their school before deploying';
  end if;

  update public.ch_events e
  set school_id = school_1
  where e.id = any(verified_school_1_ids) and e.school_id is null;

  select jsonb_object_agg(e.id, to_jsonb(e) - 'school_id') into final_fields
  from public.ch_events e
  where e.id = any(verified_school_1_ids) and e.school_id = school_1;

  if final_fields is distinct from original_fields then
    raise exception 'School assignment changed another event field or failed to assign all confirmed notices';
  end if;
end;
$$;

create index ch_events_school_reminder_idx on public.ch_events (school_id, start_date)
  where class_id is null and event_type = 'escola' and school_id is not null;

alter table public.ch_classes
  add column push_new_events boolean not null default false,
  add column push_day_before boolean not null default false;

create table public.ch_push_jobs (
  id bigint generated always as identity primary key,
  class_id bigint not null references public.ch_classes(id) on delete cascade,
  event_id bigint references public.ch_events(id) on delete cascade,
  reminder_date date,
  expires_at timestamptz not null,
  check (num_nonnulls(event_id, reminder_date) = 1),
  unique (class_id, event_id),
  unique (class_id, reminder_date)
);

create index ch_push_jobs_expiry on public.ch_push_jobs (expires_at);

create table public.ch_push_deliveries (
  job_id bigint not null references public.ch_push_jobs(id) on delete cascade,
  subscription_id text not null,
  status text not null default 'pending'
    check (status in ('pending', 'sending', 'sent', 'expired', 'failed', 'indeterminate', 'skipped')),
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  result_code integer,
  primary key (job_id, subscription_id)
);

create index ch_push_deliveries_pending
  on public.ch_push_deliveries (next_attempt_at, job_id) where status = 'pending';

create table public.ch_event_publications (
  user_id uuid not null,
  request_id uuid not null,
  request_fingerprint text not null,
  event_id bigint references public.ch_events(id) on delete set null,
  primary key (user_id, request_id)
);

alter table public.ch_push_jobs enable row level security;
alter table public.ch_push_deliveries enable row level security;
alter table public.ch_event_publications enable row level security;
revoke all on public.ch_push_jobs, public.ch_push_deliveries, public.ch_event_publications
  from public, anon, authenticated, service_role;
grant select, update on public.ch_push_deliveries to service_role;
grant select on public.ch_push_jobs to service_role;
revoke all on sequence public.ch_push_jobs_id_seq from public, anon, authenticated, service_role;

-- Until phase 2 is committed, no automatic jobs can be enqueued or claimed.
create function public.ch_push_schema_ready()
returns boolean language sql stable set search_path = '' as $$
  select exists (
    select 1 from pg_catalog.pg_constraint
    where conrelid = 'public.ch_events'::regclass
      and conname = 'ch_events_general_notice_has_school'
      and contype = 'c' and convalidated
  );
$$;

revoke execute on function public.ch_push_schema_ready() from public, anon, authenticated, service_role;

create function public.ch_set_push_preference(
  p_user_id uuid, p_class_id bigint, p_preference text, p_enabled boolean
)
returns boolean language sql security definer set search_path = '' as $$
  with changed as (
    update public.ch_classes c
    set push_new_events = case when p_preference = 'push_new_events' then p_enabled else c.push_new_events end,
        push_day_before = case when p_preference = 'push_day_before' then p_enabled else c.push_day_before end
    where c.id = p_class_id and c.is_active
      and p_preference in ('push_new_events', 'push_day_before')
      and exists (select 1 from public.ch_admin_class_permissions p
        where p.user_id = p_user_id and p.class_id = c.id)
    returning 1
  )
  select exists (select 1 from changed);
$$;

create function public.ch_publish_event(
  p_user_id uuid, p_request_id uuid, p_class_id bigint,
  p_event jsonb, p_publication_type text, p_close_date date,
  p_family_ids bigint[], p_enqueue boolean
)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  v_event_id bigint;
  v_existing_fingerprint text;
  v_participants bigint[];
  v_participant_count integer;
  v_fingerprint text := encode(sha256(convert_to(jsonb_build_array(
    p_class_id, p_event, p_publication_type, p_close_date,
    array(select distinct id from unnest(p_family_ids) as f(id) order by id)
  )::text, 'UTF8')), 'hex');
  v_organization_id bigint;
  v_organization_type public.ch_organizations.organization_type%type;
  v_event public.ch_events;
  v_school_id public.ch_classes.school_id%type;
  v_school boolean := p_event->>'event_type' = 'escola';
  v_today date := (now() at time zone 'Europe/Madrid')::date;
begin
  select c.school_id into v_school_id
  from public.ch_classes c
  where c.id = p_class_id and c.is_active and exists (
    select 1 from public.ch_admin_class_permissions p
    where p.user_id = p_user_id and p.class_id = c.id
      and (not v_school or p.role = 'admin')
  )
  for share of c;
  if not found then
    raise insufficient_privilege;
  end if;
  if v_school and v_school_id is null then
    raise invalid_parameter_value using message = 'Publishing class has no school';
  end if;

  if p_event->>'event_type' is null or p_event->>'event_type' not in ('classe', 'escola')
      or p_publication_type is null or p_publication_type not in ('info', 'attendance', 'registration')
      or (v_school and p_publication_type <> 'info') then
    raise invalid_parameter_value;
  end if;

  insert into public.ch_event_publications (user_id, request_id, request_fingerprint)
  values (p_user_id, p_request_id, v_fingerprint) on conflict do nothing;
  if not found then
    select event_id, request_fingerprint into v_event_id, v_existing_fingerprint
    from public.ch_event_publications
    where user_id = p_user_id and request_id = p_request_id;
    if v_existing_fingerprint is distinct from v_fingerprint then
      raise unique_violation using message = 'Publication request reused with different content';
    end if;
    return v_event_id;
  end if;

  v_event := jsonb_populate_record(null::public.ch_events, p_event - 'school_id');
  insert into public.ch_events (class_id, school_id, title, event_type, start_date, start_time, location, summary, details)
  values (case when v_school then null else p_class_id end,
    case when v_school then v_school_id else null end, v_event.title, v_event.event_type,
    v_event.start_date, v_event.start_time, v_event.location, v_event.summary, v_event.details)
  returning id into v_event_id;

  if p_publication_type <> 'info' then
    v_organization_type := p_publication_type;
    insert into public.ch_organizations (
      class_id, title, description, event_date, location, is_active, is_important,
      organization_type, question, close_date, event_id
    ) values (
      p_class_id, v_event.title || case p_publication_type when 'registration' then ' - Inscripció' else ' - Confirmació' end,
      nullif(v_event.summary, ''), v_event.start_date, nullif(v_event.location, ''), true, false,
      v_organization_type, case p_publication_type when 'registration' then 'Qui s''hi apunta?' else 'Confirmes assistència?' end,
      p_close_date, v_event_id
    ) returning id into v_organization_id;

    v_participants := array(select distinct id from unnest(p_family_ids) as f(id));
    insert into public.ch_organization_participants (organization_id, family_id)
    select v_organization_id, f.id from public.ch_families f
    where f.class_id = p_class_id and f.is_active is not false and f.id = any(v_participants);
    get diagnostics v_participant_count = row_count;
    if v_participant_count = 0 or v_participant_count <> cardinality(v_participants) then
      raise invalid_parameter_value using message = 'Participant list changed or contains invalid families';
    end if;
  end if;

  update public.ch_event_publications set event_id = v_event_id
  where user_id = p_user_id and request_id = p_request_id;

  if p_enqueue and public.ch_push_schema_ready() and v_event.start_date >= v_today then
    with jobs as (
      insert into public.ch_push_jobs (class_id, event_id, expires_at)
      select c.id, v_event_id, now() + interval '6 hours' from public.ch_classes c
      where c.is_active and c.push_new_events and ((v_school and c.school_id = v_school_id) or (not v_school and c.id = p_class_id))
      returning id, class_id
    )
    insert into public.ch_push_deliveries (job_id, subscription_id)
    select j.id, s.id::text from jobs j
    join public.ch_push_subscriptions s on s.class_id = j.class_id and s.is_active;
  end if;
  return v_event_id;
end;
$$;

create function public.ch_enqueue_push_reminders(p_scheduled_at timestamptz)
returns void language sql security definer set search_path = '' as $$
  with scheduled as (
    select (p_scheduled_at at time zone 'Europe/Madrid')::date + 1 as event_date
  ), jobs as (
    insert into public.ch_push_jobs (class_id, reminder_date, expires_at)
    select c.id, d.event_date, (d.event_date + 1)::timestamp at time zone 'Europe/Madrid'
    from public.ch_classes c cross join scheduled d
    where (select public.ch_push_schema_ready()) and c.is_active and c.push_day_before
      and p_scheduled_at <= now()
      and now() < (d.event_date + 1)::timestamp at time zone 'Europe/Madrid'
      and exists (
        select 1 from public.ch_events e where e.start_date = d.event_date
        and (
          (e.class_id = c.id and e.event_type is distinct from 'escola')
          or (e.class_id is null and e.event_type = 'escola' and e.school_id = c.school_id)
        )
      )
    on conflict (class_id, reminder_date) do nothing
    returning id, class_id
  )
  insert into public.ch_push_deliveries (job_id, subscription_id)
  select j.id, s.id::text from jobs j
  join public.ch_push_subscriptions s on s.class_id = j.class_id and s.is_active;
$$;

create function public.ch_claim_push_deliveries(p_event_id bigint, p_limit integer)
returns setof public.ch_push_deliveries language sql security definer set search_path = '' as $$
  with batch as (
    select d.job_id, d.subscription_id
    from public.ch_push_deliveries d
    join public.ch_push_jobs j on j.id = d.job_id
    where (select public.ch_push_schema_ready())
      and d.status = 'pending' and d.next_attempt_at <= now() and j.expires_at > now()
      and (p_event_id is null or j.event_id = p_event_id)
    order by d.next_attempt_at, d.job_id, d.subscription_id
    limit least(p_limit, 50)
    for update of d skip locked
  )
  update public.ch_push_deliveries d
  set status = 'sending', attempts = d.attempts + 1, updated_at = now()
  from batch b
  where d.job_id = b.job_id and d.subscription_id = b.subscription_id
  returning d.*;
$$;

create function public.ch_maintain_push_deliveries()
returns void language sql security definer set search_path = '' as $$
  update public.ch_push_deliveries set status = 'indeterminate', updated_at = now()
  where status = 'sending' and updated_at < now() - interval '20 minutes';

  update public.ch_push_deliveries d set status = 'skipped', updated_at = now()
  from public.ch_push_jobs j where d.job_id = j.id and d.status = 'pending' and j.expires_at <= now();

  -- Keep job keys for deduplication and discard older delivery details.
  delete from public.ch_push_deliveries where updated_at < now() - interval '30 days';
$$;

revoke execute on function public.ch_set_push_preference(uuid, bigint, text, boolean),
  public.ch_publish_event(uuid, uuid, bigint, jsonb, text, date, bigint[], boolean),
  public.ch_enqueue_push_reminders(timestamptz), public.ch_claim_push_deliveries(bigint, integer),
  public.ch_maintain_push_deliveries() from public, anon, authenticated;
grant execute on function public.ch_set_push_preference(uuid, bigint, text, boolean),
  public.ch_publish_event(uuid, uuid, bigint, jsonb, text, date, bigint[], boolean),
  public.ch_enqueue_push_reminders(timestamptz), public.ch_claim_push_deliveries(bigint, integer),
  public.ch_maintain_push_deliveries() to service_role;

commit;
