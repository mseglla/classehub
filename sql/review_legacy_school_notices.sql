-- Read-only inventory. Works before or after adding ch_events.school_id.
begin transaction read only;

select e.id,
  e.title,
  e.start_date,
  e.start_time,
  to_jsonb(e)->>'created_at' as created_at,
  to_jsonb(e)->>'school_id' as current_school_id,
  e.start_date >= (current_timestamp at time zone 'Europe/Madrid')::date as today_or_future
from public.ch_events e
where e.event_type = 'escola' and e.class_id is null
order by e.start_date, e.id;

rollback;
