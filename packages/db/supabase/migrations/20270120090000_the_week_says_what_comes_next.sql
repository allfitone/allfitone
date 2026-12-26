-- The week says what comes next (Inicio of Allfit Space, five tabs).
--
-- Inicio read a programme that had not started as a free week: `read_week_plan` answers
-- the calendar week in progress and nothing past it, so a programme a gym assigned on a
-- Saturday to start on Monday showed «Semana libre» and never said what was coming. The
-- same gap left a rest day, and a session already done, with nothing to say about the
-- next one once it fell in another week.
--
-- `read_week_plan` now also answers `next_session`: the first session of the programme
-- in force after today, with its title, its day and the routine it is.
--
--   · From what is already planned when there is something: a programme with an end is
--     materialised whole, and so is the week in progress of one without an end. Today's
--     own session is not next, nor one finished ahead of its day, nor a cancelled one.
--   · From the composition otherwise: a programme without an end plants one week at a
--     time, so the answer is what the next planting will put first, and it carries no
--     planned session because there is none yet. Reading it plants nothing.
--   · Null when the programme asks for nothing more.
--
-- Each session of the week also answers `scheduled_on`, the day it falls on in its own
-- zone. Its `program_day` is not that day: the first week is moved forward to the day
-- the programme starts, and a coach can move a session inside its week. Inicio asks
-- «what is today's», and a client working it out from an instant would get the day
-- before whenever the phone is west of the zone the programme was taken in.
--
-- The return type changes, so the function is dropped and created again with the grants
-- it had. Its body is otherwise the one `20261105101100` left.

set lock_timeout = '5s';
set statement_timeout = '60s';

drop function planning.read_week_plan(uuid, text);

CREATE FUNCTION planning.read_week_plan(p_person_id uuid, p_timezone text)
 RETURNS TABLE(assignment_id uuid, program_version_id uuid, program_title text, program_week integer, week_starts_on date, sessions jsonb, next_session jsonb)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
begin
  perform planning.plant_my_open_week(p_person_id, p_timezone);
  return query
  select assignment.id,
         version.id,
         version.title,
         (((clock_timestamp() at time zone p_timezone)::date
           - date_trunc('week', assignment.starts_on::timestamp)::date) / 7 + 1)::integer,
         date_trunc('week', (clock_timestamp() at time zone p_timezone))::date,
         coalesce(week.entries, '[]'::jsonb),
         coalesce(planted.entry, composed.entry)
  from planning.program_assignments as assignment
  join planning.program_versions as version on version.id = assignment.program_version_id
  left join lateral (
    select jsonb_agg(to_jsonb(entry) order by entry.scheduled_at) as entries
    from (
      select session.id as planned_session_id,
             -- Lo que la sesión apunta, no lo que el lateral unió: son la misma fila.
             session.template_version_id,
             template_version.title as title,
             template_version.discipline_code,
             session.status,
             -- Held while the gym that assigned it is suspended or her plan with it is
             -- paused, missed for a day that passed while it was; null otherwise.
             planning.session_hold_of(session.id) as hold,
             session.program_day,
             session.scheduled_at,
             -- The day it falls on, which the first week and a coach can move off its programme day.
             (session.scheduled_at at time zone session.timezone)::date as scheduled_on,
             (select count(*)::integer from planning.planned_steps as step
               where step.template_version_id = session.template_version_id) as exercise_count,
             -- The sets she will be asked for: the program's, with her coach's adjustments.
             (select coalesce(sum((planning.effective_target(
                        session.assignment_id, step.id,
                        jsonb_build_object('target_sets', target.target_sets)
                      ) ->> 'target_sets')::integer), 0)::integer
               from planning.planned_steps as step
               join planning.strength_targets as target on target.planned_step_id = step.id
               where step.template_version_id = session.template_version_id) as set_count,
             exists (
               select 1 from execution.planned_session_executions as attempt
               join execution.executed_sessions as executed on executed.id = attempt.executed_session_id
               where attempt.planned_session_id = session.id
                 and executed.execution_status = 'completed'
             ) as done,
             (
               select attempt.executed_session_id
               from execution.planned_session_executions as attempt
               join execution.executed_sessions as executed on executed.id = attempt.executed_session_id
               where attempt.planned_session_id = session.id
                 and executed.execution_status = 'in_progress'
               order by attempt.attempt_number desc
               limit 1
             ) as open_execution_id,
             -- Por plantilla y no por sesión planificada: la última vez que se hizo
             -- **esta rutina**, la haya pedido el programa el día que la haya pedido.
             (
               select jsonb_build_object(
                        'trained_on',
                        (executed.started_at at time zone trained.timezone)::date,
                        'seconds',
                        case
                          when executed.ended_at is null then null
                          else extract(epoch from executed.ended_at - executed.started_at)::integer
                        end,
                        'sets',
                        (select count(*)::integer
                           from execution.strength_sets as recorded
                          where recorded.executed_session_id = executed.id
                            and recorded.kind <> 'warmup'),
                        'tonnage_kg',
                        (
                          select case
                            -- Nada con carga: no es que pesara cero, es que no se pesa.
                            when count(*) filter (
                              where recorded.load_value is not null
                                and recorded.achieved_reps is not null) = 0 then null
                            -- Una unidad que no resuelve como masa anula el total: sumar
                            -- lo que sí resuelve daría un número más bajo que el real.
                            when count(*) filter (
                              where recorded.load_value is not null
                                and unit.to_canonical_factor is null) > 0 then null
                            else sum(recorded.achieved_reps * recorded.load_value
                                     * unit.to_canonical_factor)
                                 filter (where recorded.load_value is not null
                                           and recorded.achieved_reps is not null)
                          end
                          from execution.strength_sets as recorded
                          left join catalog.units as unit
                            on unit.code = recorded.load_unit_code
                           and unit.dimension = 'mass'
                          where recorded.executed_session_id = executed.id
                            and recorded.kind <> 'warmup'
                        )
                      )
               from execution.planned_session_executions as attempt
               join execution.executed_sessions as executed
                 on executed.id = attempt.executed_session_id
               join planning.planned_sessions as trained
                 on trained.id = attempt.planned_session_id
               join planning.session_template_versions as trained_version
                 on trained_version.id = trained.template_version_id
               where trained_version.template_id = template_version.template_id
                 and trained.person_id = p_person_id
                 and executed.execution_status = 'completed'
                 and executed.annulled_at is null
               order by executed.started_at desc
               limit 1
             ) as last_time
      from planning.planned_sessions as session
      join planning.session_template_versions as template_version
        on template_version.id = session.template_version_id
      where session.assignment_id = assignment.id
        and session.week_starts_on
            = date_trunc('week', (clock_timestamp() at time zone p_timezone))::date
    ) as entry
  ) as week on true
  -- What comes next among what is already on her calendar: after today, in the session's
  -- own zone, and not one she finished ahead of its day.
  left join lateral (
    select jsonb_build_object(
             'planned_session_id', session.id,
             'template_version_id', session.template_version_id,
             'title', template_version.title,
             'scheduled_on', (session.scheduled_at at time zone session.timezone)::date
           ) as entry
    from planning.planned_sessions as session
    join planning.session_template_versions as template_version
      on template_version.id = session.template_version_id
    where session.assignment_id = assignment.id
      and session.status <> 'cancelled'
      and (session.scheduled_at at time zone session.timezone)::date
          > (clock_timestamp() at time zone p_timezone)::date
      and not exists (
        select 1 from execution.planned_session_executions as attempt
        join execution.executed_sessions as executed on executed.id = attempt.executed_session_id
        where attempt.planned_session_id = session.id
          and executed.execution_status = 'completed'
      )
    -- Sessions moved to one day share an instant: the programme's own order decides.
    order by session.scheduled_at, session.program_day, session.id
    limit 1
  ) as planted on true
  -- A programme without an end plants one week at a time (`plant_my_open_week`), so past
  -- the planted week this reads the composition, one whole cycle ahead at most.
  left join lateral (
    select jsonb_build_object(
             'planned_session_id', null,
             'template_version_id', composed_session.template_version_id,
             'title', template_version.title,
             'scheduled_on', upcoming.week_starts_on + composed_session.day - 1
           ) as entry
    from (
      select max(any_session.week) as weeks
      from planning.program_version_sessions as any_session
      where any_session.program_version_id = version.id
    ) as cycle
    cross join lateral (
      select first_week.starts_on + ahead.weeks * 7 as week_starts_on,
             (first_week.starts_on + ahead.weeks * 7
               - date_trunc('week', assignment.starts_on::timestamp)::date) / 7 + 1 as program_week
      from (
        select greatest(
                 date_trunc('week', (clock_timestamp() at time zone p_timezone))::date + 7,
                 date_trunc('week', assignment.starts_on::timestamp)::date
               ) as starts_on
      ) as first_week
      cross join generate_series(0, cycle.weeks - 1) as ahead(weeks)
    ) as upcoming
    join planning.program_version_sessions as composed_session
      on composed_session.program_version_id = version.id
     and composed_session.week = ((upcoming.program_week - 1) % cycle.weeks) + 1
    join planning.session_template_versions as template_version
      on template_version.id = composed_session.template_version_id
    where version.repeats_forever
      and cycle.weeks >= 1
      and upcoming.week_starts_on + composed_session.day - 1 >= assignment.starts_on
    order by upcoming.week_starts_on, composed_session.day, composed_session.position
    limit 1
  ) as composed on true
  where assignment.person_id = p_person_id
    and assignment.lifecycle in ('personal', 'active')
    and access_control.actor_kind() = 'person'
    and access_control.person() = p_person_id
  order by assignment.display_order, assignment.assigned_at desc
  limit 1;
end
$function$;

alter function planning.read_week_plan(uuid, text) owner to allfit_owner;
revoke all on function planning.read_week_plan(uuid, text) from public;
grant execute on function planning.read_week_plan(uuid, text) to allfit_api;

comment on function planning.read_week_plan(uuid, text) is
  'OP-PLN-016. Plants the open week, then answers it. Each session carries how the last '
  'time went, counted per routine rather than per version so publishing does not erase '
  'the past, and with the load canonised to kilograms by catalog.units. It also names the '
  'session that comes next after today, without planting anything ahead.';
