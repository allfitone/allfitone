-- Her Fitness ID adds up all her training (OP-EXE-033; HU-SP-137).
--
-- How many sessions, since when, how often lately, and where each exercise began and has
-- got to. Nothing said it before: the history answers a month at a time, and the periods
-- compare twelve at most.
--
-- **No plan shortens it.** `training_history_months` decides how far back a session can be
-- opened in the history, and that stays as it was. This is the sum of her own data, and
-- controlling it is never sold (DT-018, E-SP-15), so the function never asks for a cutoff.
--
-- What counts is what the history counts: finished, not annulled. An exercise brought from
-- another app and matched to no movement speaks through the name its source gave it; only
-- she reads this, and the name is hers.

set lock_timeout = '5s';
set statement_timeout = '60s';

create function execution.read_training_summary(p_person_id uuid, p_timezone text)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog
as $function$
declare
  today date := (clock_timestamp() at time zone p_timezone)::date;
  result jsonb;
begin
  -- `is distinct from`: with no actor at all a plain comparison is null, and lets it pass.
  if access_control.actor_kind() is distinct from 'person'
     or access_control.person() is distinct from p_person_id then
    raise exception 'the training summary is read only by its own person' using errcode = '42501';
  end if;

  with
  finished as materialized (
    select executed.id, executed.started_at,
           (executed.started_at at time zone p_timezone)::date as trained_on,
           executed.capture_source = 'import' as is_imported
    from execution.executed_sessions as executed
    where executed.person_id = p_person_id
      and executed.execution_status = 'completed'
      and executed.annulled_at is null
      and executed.ended_at is not null
  ),
  -- Her sets, read once: everything below is worked out from here.
  sets as materialized (
    select finished.id as session_id, finished.started_at, sets.movement_id,
           sets.session_exercise_id, sets.kind,
           sets.load_value * unit.to_canonical_factor as load_kg
    from finished
    join execution.strength_sets as sets on sets.executed_session_id = finished.id
    left join catalog.units as unit
      on unit.code = sets.load_unit_code and unit.dimension = 'mass'
  ),
  -- The heaviest work set of each exercise in each session. Nothing weighed is not zero.
  -- Grouped before the names are read: there are as many as exercises, not as sets.
  heaviest as materialized (
    select sets.session_id, sets.started_at, sets.movement_id,
           case when sets.movement_id is null then sets.session_exercise_id end as unmatched_id,
           max(sets.load_kg) as load_kg
    from sets
    where sets.kind <> 'warmup'
      and sets.load_kg > 0
    group by 1, 2, 3, 4
  ),
  named as (
    select origin.session_exercise_id, origin.source_name,
           execution.external_name_key(origin.source_name) as source_key
    from execution.imported_exercises as origin
    where origin.session_exercise_id in (select heaviest.unmatched_id from heaviest)
  ),
  bests as (
    select heaviest.session_id, heaviest.started_at, heaviest.movement_id, named.source_key,
           max(named.source_name collate "C") as source_name,
           max(heaviest.load_kg) as load_kg
    from heaviest
    left join named on named.session_exercise_id = heaviest.unmatched_id
    where heaviest.movement_id is not null or named.source_name is not null
    group by heaviest.session_id, heaviest.started_at, heaviest.movement_id, named.source_key
  ),
  marks as (
    select bests.movement_id,
           (array_agg(bests.source_name order by bests.started_at desc, bests.session_id desc))[1]
             as source_name,
           (array_agg(bests.load_kg order by bests.started_at, bests.session_id))[1] as first_kg,
           max(bests.load_kg) as best_kg,
           count(*)::integer as sessions
    from bests
    group by bests.movement_id, bests.source_key
  ),
  totals as (
    select count(*)::integer as total,
           count(*) filter (where finished.is_imported)::integer as imported,
           min(finished.trained_on) as training_since,
           count(*) filter (where finished.trained_on > today - 56)::integer as lately
    from finished
  )
  select jsonb_build_object(
    'sessions', jsonb_build_object(
      'total', totals.total,
      'imported', totals.imported,
      'recorded', totals.total - totals.imported),
    'training_since', totals.training_since,
    -- The last eight weeks, or the ones there have been since her first session.
    -- `least` skips a null, so a person with no session would read a zero: say nothing.
    'sessions_per_week', case when totals.total > 0 then round(
      totals.lately / least(8, ceil((today - totals.training_since + 1) / 7.0)), 1) end,
    'sets', (select count(*)::integer from sets),
    'marks', coalesce((
      select jsonb_agg(jsonb_build_object(
          'movement_id', marks.movement_id,
          'name', coalesce(movement.name, marks.source_name),
          'first_kg', round(marks.first_kg, 2),
          'best_kg', round(marks.best_kg, 2),
          'sessions', marks.sessions)
        order by marks.best_kg desc, coalesce(movement.name, marks.source_name))
      from marks
      left join catalog.movements as movement on movement.id = marks.movement_id), '[]'::jsonb))
  into result
  from totals;

  return result;
end
$function$;

alter function execution.read_training_summary(uuid, text) owner to allfit_owner;

revoke all on function execution.read_training_summary(uuid, text) from public;

grant execute on function execution.read_training_summary(uuid, text) to allfit_api;
