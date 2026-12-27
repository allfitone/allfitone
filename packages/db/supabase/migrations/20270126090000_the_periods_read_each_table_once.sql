-- The periods read each table once (OP-EXE-026; HU-SP-061).
--
-- Comparing six weeks read her sessions, her agenda and the muscles of her movements again
-- for each week and each programme. Every one of those reads carries the policies of its
-- table, so planning and running them took more than three seconds in production.
--
-- Now `done` and `agenda` hold what the tables say, and the periods are worked out from
-- them. What is counted does not change. Body as 20261103030500 otherwise.

set lock_timeout = '5s';
set statement_timeout = '60s';

create or replace function execution.compare_my_periods(
  p_person_id uuid, p_timezone text, p_period text, p_count integer, p_program text default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog
as $function$
declare
  step interval;
  current_start date;
  first_start date;
  result jsonb;
  chosen uuid;
begin
  if access_control.actor_kind() <> 'person' or access_control.person() <> p_person_id then
    raise exception 'periods are read only by their own person' using errcode = '42501';
  end if;
  if p_period not in ('week', 'month') or p_count is null or p_count not between 2 and 12 then
    raise exception 'periods are 2 to 12 weeks or months' using errcode = '22023';
  end if;
  perform payments.require_feature(p_person_id, 'period_analysis');
  if p_program is not null and p_program <> 'free' then
    chosen := p_program::uuid;
  end if;

  step := case p_period when 'week' then interval '1 week' else interval '1 month' end;
  current_start := date_trunc(p_period, clock_timestamp() at time zone p_timezone)::date;
  first_start := (current_start - step * (p_count - 1))::date;

  with
  periods as (
    select series.index, (current_start - step * (p_count - 1 - series.index))::date as starts_on
    from generate_series(0, p_count - 1) as series(index)
  ),
  bounded as (
    select periods.index, periods.starts_on, (periods.starts_on + step)::date as ends_before
    from periods
  ),
  -- What the periods read from the tables, each once: a read inside a period repeats its
  -- policies in every one of them.
  done as materialized (
    select executed.id, executed.started_at, executed.ended_at,
           (executed.started_at at time zone p_timezone)::date as trained_on,
           attempt.planned_session_id, attempt.executed_session_id is null as is_free
    from execution.executed_sessions as executed
    left join execution.planned_session_executions as attempt on attempt.executed_session_id = executed.id
    where executed.person_id = p_person_id
      and executed.execution_status = 'completed'
      and executed.annulled_at is null
  ),
  agenda as materialized (
    select session.id, session.assignment_id,
           (session.scheduled_at at time zone p_timezone)::date as planned_on,
           session.status not in ('cancelled', 'paused') as stands
    from planning.planned_sessions as session
    where session.person_id = p_person_id
  ),
  finished as materialized (
    select done.id, done.started_at, done.ended_at, done.trained_on, done.planned_session_id
    from done
    where done.ended_at is not null
      and done.trained_on >= first_start
      and (
        p_program is null
        or (p_program = 'free' and done.planned_session_id is null)
        or exists (
          select 1 from agenda as owner
          where owner.id = done.planned_session_id and owner.assignment_id = chosen
        )
      )
  ),
  -- Sessions with no plan behind them, never filtered: the choice «Libres» depends on it.
  unplanned as (
    select done.trained_on
    from done
    where done.is_free and done.ended_at is not null and done.trained_on >= first_start
  ),
  work as materialized (
    select finished.id, finished.trained_on, sets.movement_id,
           sets.load_value * unit.to_canonical_factor as load_kg, sets.achieved_reps
    from finished
    join execution.strength_sets as sets on sets.executed_session_id = finished.id
    left join catalog.units as unit on unit.code = sets.load_unit_code and unit.dimension = 'mass'
    where sets.kind <> 'warmup'
  ),
  -- The primary muscle, and the lowest display order when a movement has more than one.
  loading as (
    select distinct on (link.movement_id) link.movement_id, muscle.code, muscle.name
    from catalog.movement_muscles as link
    join catalog.muscles as muscle on muscle.id = link.muscle_id
    where muscle.status = 'published'
      and link.movement_id in (select work.movement_id from work)
    order by link.movement_id, link.is_primary desc, muscle.display_order
  ),
  -- Every programme with sessions in the window, planned and kept per period.
  programmes as (
    select assignment.id, assignment.display_order, version.title,
           assignment.origin_relationship_id is not null as from_gym
    from planning.program_assignments as assignment
    join planning.program_versions as version on version.id = assignment.program_version_id
    where assignment.person_id = p_person_id
      and exists (
        select 1 from agenda
        where agenda.assignment_id = assignment.id and agenda.stands and agenda.planned_on >= first_start
      )
  ),
  muscles as materialized (
    select bounded.index, loading.code, loading.name, count(*)::integer as sets
    from work
    join bounded on work.trained_on >= bounded.starts_on and work.trained_on < bounded.ends_before
    join loading on loading.movement_id = work.movement_id
    group by bounded.index, loading.code, loading.name
  ),
  per_period as (
    select bounded.index, bounded.starts_on,
           (select count(*)::integer from finished
            where finished.trained_on >= bounded.starts_on and finished.trained_on < bounded.ends_before) as sessions,
           (select count(distinct finished.trained_on)::integer from finished
            where finished.trained_on >= bounded.starts_on and finished.trained_on < bounded.ends_before) as active_days,
           coalesce((select sum(extract(epoch from (finished.ended_at - finished.started_at)))::integer from finished
                     where finished.trained_on >= bounded.starts_on and finished.trained_on < bounded.ends_before), 0)
             as trained_seconds,
           (select count(*)::integer from work
            where work.trained_on >= bounded.starts_on and work.trained_on < bounded.ends_before) as work_sets,
           (select round(sum(work.load_kg * work.achieved_reps), 2) from work
            where work.trained_on >= bounded.starts_on and work.trained_on < bounded.ends_before) as volume_kg,
           (select count(*)::integer from agenda
            where p_program is distinct from 'free'
              and (chosen is null or agenda.assignment_id = chosen)
              and agenda.stands
              and agenda.planned_on >= bounded.starts_on and agenda.planned_on < bounded.ends_before) as planned,
           (select count(distinct finished.planned_session_id)::integer from finished
            join agenda on agenda.id = finished.planned_session_id
            where agenda.planned_on >= bounded.starts_on and agenda.planned_on < bounded.ends_before) as fulfilled
    from bounded
  ),
  best as (
    select work.movement_id, bounded.index, max(work.load_kg) as best_kg
    from work
    join bounded on work.trained_on >= bounded.starts_on and work.trained_on < bounded.ends_before
    where work.load_kg is not null and work.achieved_reps > 0
    group by work.movement_id, bounded.index
  ),
  -- Each movement's latest period, against the last period before it in which it was trained.
  compared as (
    select latest.movement_id, latest.best_kg,
           (select earlier.best_kg from best as earlier
            where earlier.movement_id = latest.movement_id and earlier.index < latest.index
            order by earlier.index desc limit 1) as previous_best_kg
    from best as latest
    where latest.index = (select max(other.index) from best as other where other.movement_id = latest.movement_id)
  )
  select jsonb_build_object(
    'period', p_period,
    'periods', (select jsonb_agg(jsonb_build_object(
        'starts_on', per_period.starts_on,
        'sessions', per_period.sessions,
        'active_days', per_period.active_days,
        'trained_seconds', per_period.trained_seconds,
        'work_sets', per_period.work_sets,
        'volume_kg', per_period.volume_kg,
        'planned', per_period.planned,
        'fulfilled', per_period.fulfilled,
        'unplanned', (select count(*)::integer from unplanned
          where unplanned.trained_on >= per_period.starts_on
            and unplanned.trained_on < (select bounded.ends_before from bounded
                                        where bounded.index = per_period.index)),
        'days', coalesce((select jsonb_agg(jsonb_build_object(
            'trained_on', daily.trained_on, 'volume_kg', daily.volume_kg) order by daily.trained_on)
          from (
            select finished.trained_on,
                   (select round(sum(work.load_kg * work.achieved_reps), 2) from work
                    where work.id in (select same.id from finished as same
                                      where same.trained_on = finished.trained_on)) as volume_kg
            from finished
            where finished.trained_on >= per_period.starts_on
              and finished.trained_on < (select bounded.ends_before from bounded
                                         where bounded.index = per_period.index)
            group by finished.trained_on
          ) as daily), '[]'::jsonb),
        'muscles', coalesce((select jsonb_agg(jsonb_build_object(
            'code', muscles.code, 'name', muscles.name, 'sets', muscles.sets)
            order by muscles.sets desc, muscles.name)
          from muscles where muscles.index = per_period.index), '[]'::jsonb))
        order by per_period.index) from per_period),
    'programs', coalesce((select jsonb_agg(jsonb_build_object(
        'assignment_id', programmes.id,
        'title', programmes.title,
        'from_gym', programmes.from_gym,
        'planned', (select jsonb_agg((
            select count(*) from agenda
            where agenda.assignment_id = programmes.id and agenda.stands
              and agenda.planned_on >= bounded.starts_on and agenda.planned_on < bounded.ends_before)
            order by bounded.index) from bounded),
        'fulfilled', (select jsonb_agg((
            select count(distinct done.planned_session_id)
            from done
            join agenda on agenda.id = done.planned_session_id
            where agenda.assignment_id = programmes.id
              and agenda.planned_on >= bounded.starts_on and agenda.planned_on < bounded.ends_before)
            order by bounded.index) from bounded))
        order by programmes.display_order, programmes.title) from programmes), '[]'::jsonb),
    'movements', coalesce((select jsonb_agg(jsonb_build_object(
        'movement_id', compared.movement_id,
        'name', movement.name,
        'best_kg', round(compared.best_kg, 2),
        'previous_best_kg', round(compared.previous_best_kg, 2),
        'change_kg', round(compared.best_kg - compared.previous_best_kg, 2),
        'bests', (select jsonb_agg(round(each_best.best_kg, 2) order by bounded.index)
          from bounded
          left join best as each_best
            on each_best.movement_id = compared.movement_id and each_best.index = bounded.index))
        order by compared.best_kg desc, movement.name)
      from compared
      join catalog.movements as movement on movement.id = compared.movement_id), '[]'::jsonb))
  into result;

  return result;
end
$function$;
