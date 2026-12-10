-- Phase 2. Run only after the new publication API is live and validated.
begin;

-- Serialize the preflight with the legacy writer. The validated CHECK below
-- remains the definitive guard once the transaction commits.
lock table public.ch_events in access exclusive mode;

do $$
begin
  if exists (
    select 1 from public.ch_events
    where event_type = 'escola' and class_id is null and school_id is null
  ) then
    raise exception 'Unverified general school notices remain; reconcile the transition-period notices first';
  end if;
end;
$$;

alter table public.ch_events add constraint ch_events_general_notice_has_school
  check (event_type is distinct from 'escola' or class_id is not null or school_id is not null);

-- Ordinary application writes cannot assign or move the scope of school notices.
create function public.ch_guard_event_school_scope()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('anon', 'authenticated') then
    if tg_op = 'INSERT' then
      if new.event_type = 'escola' and new.school_id is not null then
        raise insufficient_privilege;
      end if;
    elsif old.event_type = 'escola' or new.event_type = 'escola' then
      if new.school_id is distinct from old.school_id
          or (new.school_id is not null and (
            new.class_id is distinct from old.class_id
            or new.event_type is distinct from old.event_type
          )) then
        raise insufficient_privilege;
      end if;
    end if;
  end if;
  return new;
end;
$$;

create trigger ch_guard_event_school_scope
after insert or update on public.ch_events
for each row execute function public.ch_guard_event_school_scope();

revoke execute on function public.ch_guard_event_school_scope() from public, anon, authenticated, service_role;

-- The application API controls preferences; school affiliation is managed separately by privileged roles.
create function public.ch_guard_push_preferences()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('anon', 'authenticated') then
    if tg_op = 'INSERT' then
      if new.push_new_events or new.push_day_before then
        raise insufficient_privilege;
      end if;
    elsif new.push_new_events is distinct from old.push_new_events
       or new.push_day_before is distinct from old.push_day_before
       or new.school_id is distinct from old.school_id then
      raise insufficient_privilege;
    end if;
  end if;
  return new;
end;
$$;

create trigger ch_guard_push_preferences
after insert or update on public.ch_classes
for each row execute function public.ch_guard_push_preferences();

revoke execute on function public.ch_guard_push_preferences() from public, anon, authenticated, service_role;

commit;
