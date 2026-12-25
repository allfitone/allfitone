-- TECH-421 — every session a person left open can be found again.
--
-- The week plan answers the sessions of this week and of the current program, and
-- `read_open_free_session` the ones with no routine behind them. A session left open
-- anywhere else was on no screen: repeating a workout of another week, turning the week
-- with one open, or changing program. It could not be resumed, finished or left, and
-- `repeat_execution` refused every repeat because of it.
--
-- `read_open_sessions` answers all of them, the last one started first. The statuses are
-- the ones `repeat_execution` counts as open, so whatever holds a repeat back is on it.
-- The title is the routine's; a free session has none.
--
-- Only a function is added. `read_open_free_session` stays while an API that calls it is
-- running.

set lock_timeout = '5s';
set statement_timeout = '60s';

create function execution.read_open_sessions(p_person_id uuid)
returns table (id uuid, title text, started_at timestamptz)
language plpgsql
stable
security definer
set search_path = pg_catalog
as $function$
begin
  if access_control.actor_kind() <> 'person' or access_control.person() <> p_person_id then
    raise exception 'execution person does not match the authenticated actor' using errcode = '42501';
  end if;

  return query
    select executed.id, routine.title, executed.started_at
    from execution.executed_sessions as executed
    left join execution.planned_session_executions as attempt
      on attempt.executed_session_id = executed.id
    left join planning.planned_sessions as planned on planned.id = attempt.planned_session_id
    left join planning.session_template_versions as routine
      on routine.id = planned.template_version_id
    where executed.person_id = p_person_id
      and executed.execution_status in ('in_progress', 'paused')
    order by executed.started_at desc, executed.id desc;
end
$function$;

alter function execution.read_open_sessions(uuid) owner to allfit_owner;
revoke all on function execution.read_open_sessions(uuid) from public;
grant execute on function execution.read_open_sessions(uuid) to allfit_api;
