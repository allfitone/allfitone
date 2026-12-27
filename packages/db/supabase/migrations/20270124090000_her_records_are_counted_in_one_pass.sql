-- The month and the list count her records in one pass (OP-EXE-014, OP-EXE-022).
--
-- `execution.session_records` reads every set she ever did to say one session's records.
-- The list asked it once per session and the month twice, so a long history, such as an
-- imported one, took ten seconds and slowed every other request down with it.
--
-- `execution.record_counts` says how many records each of her sessions had, all at once.
-- The rule is the one of `session_records`, which still says a single session's in full;
-- T-EXE-PHY-03 compares the two session by session.
--
-- Bodies are the ones in force (20270117120100 and 20261103030100) with that count.

set lock_timeout = '5s';
set statement_timeout = '60s';

create function execution.record_counts(p_person_id uuid)
returns table (executed_session_id uuid, record_count integer)
language sql
stable
set search_path = pg_catalog
as $function$
  with
  -- Each movement's bests in each session, in kilograms. A unit that is not a mass leaves
  -- the load unknown rather than wrong.
  bests as (
    select sets.executed_session_id as session_id, sets.movement_id,
           executed.started_at as session_started,
           max(sets.load_value * unit.to_canonical_factor) as heaviest,
           max(sets.load_value * unit.to_canonical_factor * (1 + sets.achieved_reps / 30.0)) as e1rm,
           max(sets.load_value * unit.to_canonical_factor * sets.achieved_reps) as best_set,
           sum(sets.load_value * unit.to_canonical_factor * sets.achieved_reps) as session_volume
    from execution.strength_sets as sets
    join execution.executed_sessions as executed on executed.id = sets.executed_session_id
    left join catalog.units as unit
      on unit.code = sets.load_unit_code and unit.dimension = 'mass'
    where executed.person_id = p_person_id
      and executed.execution_status = 'completed'
      and executed.annulled_at is null
      and sets.kind <> 'warmup'
      and sets.movement_id is not null
    group by sets.executed_session_id, sets.movement_id, executed.started_at
  ),
  -- «Before» is strictly earlier: excluding the group leaves out a shared instant.
  compared as (
    select bests.*,
           max(bests.heaviest) over earlier as prior_heaviest,
           max(bests.e1rm) over earlier as prior_e1rm,
           max(bests.best_set) over earlier as prior_best_set,
           max(bests.session_volume) over earlier as prior_session_volume
    from bests
    window earlier as (partition by bests.movement_id order by bests.session_started
                       range between unbounded preceding and current row exclude group)
  )
  -- A first time has nothing to beat, and an equal is not a record.
  select compared.session_id,
         (count(*) filter (where compared.heaviest > compared.prior_heaviest)
          + count(*) filter (where compared.e1rm > compared.prior_e1rm)
          + count(*) filter (where compared.best_set > compared.prior_best_set)
          + count(*) filter (where compared.session_volume > compared.prior_session_volume))::integer
  from compared
  group by compared.session_id
$function$;

alter function execution.record_counts(uuid) owner to allfit_owner;
revoke all on function execution.record_counts(uuid) from public;

CREATE OR REPLACE FUNCTION execution.read_history_month(p_person_id uuid, p_timezone text, p_month date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare
  first_day date := date_trunc('month', p_month)::date;
  last_day date := (date_trunc('month', p_month) + interval '1 month - 1 day')::date;
  result jsonb;
  cutoff timestamptz := payments.history_cutoff(p_person_id, 'training_history_months', p_timezone);
begin
  if access_control.actor_kind() <> 'person' or access_control.person() <> p_person_id then
    return jsonb_build_object('month', first_day, 'sessions', 0, 'trained_seconds', 0,
      'work_sets', 0, 'total_volume_kg', null, 'records', 0, 'weeks', '[]'::jsonb,
      'days', '[]'::jsonb, 'months_available', '[]'::jsonb, 'disciplines', '[]'::jsonb);
  end if;

  with
  finished as (
    select executed.id, executed.started_at, executed.ended_at, activity.discipline_code,
           (executed.started_at at time zone p_timezone)::date as trained_on,
           attempt.executed_session_id is null as is_free,
           attempt.planned_session_id
    from execution.executed_sessions as executed
    join catalog.activity_types as activity on activity.id = executed.activity_type_id
    left join execution.planned_session_executions as attempt
      on attempt.executed_session_id = executed.id
    where executed.person_id = p_person_id
      and executed.execution_status = 'completed'
      and executed.annulled_at is null
      and executed.ended_at is not null
      and (cutoff is null or executed.started_at >= cutoff)
  ),
  in_month as (
    select * from finished where finished.trained_on between first_day and last_day
  ),
  sets as (
    select sets.executed_session_id,
           sets.load_value * unit.to_canonical_factor * sets.achieved_reps as volume
    from execution.strength_sets as sets
    join in_month on in_month.id = sets.executed_session_id
    left join catalog.units as unit
      on unit.code = sets.load_unit_code and unit.dimension = 'mass'
    where sets.kind <> 'warmup'
  ),
  -- One pass over her history, asked once: a count per session would read it all each time.
  records as materialized (
    select in_month.id, in_month.trained_on, counted.record_count
    from execution.record_counts(p_person_id) as counted
    join in_month on in_month.id = counted.executed_session_id
  ),
  -- Every ISO week that touches the month, even one with nothing in it.
  weeks as (
    select generate_series(date_trunc('week', first_day)::date, last_day, interval '7 days')::date as week
  ),
  days as (
    select in_month.trained_on,
           count(*)::integer as sessions,
           sum(extract(epoch from (in_month.ended_at - in_month.started_at)))::integer as trained_seconds,
           coalesce(sum((select count(*) from sets where sets.executed_session_id = in_month.id)), 0)::integer as work_sets,
           (select round(sum(sets.volume), 2) from sets
            join in_month as same on same.id = sets.executed_session_id
            where same.trained_on = in_month.trained_on) as volume_kg,
           coalesce((select sum(records.record_count) from records
                     where records.trained_on = in_month.trained_on), 0)::integer as records
    from in_month
    group by in_month.trained_on
  ),
  -- What was on the calendar and not called off, over whole weeks: a week across two
  -- months says the same from either.
  planned as (
    select session.id,
           date_trunc('week', session.scheduled_at at time zone p_timezone)::date as week
    from planning.planned_sessions as session
    where session.person_id = p_person_id
      and session.status not in ('cancelled', 'paused')
      and (session.scheduled_at at time zone p_timezone)::date
          between date_trunc('week', first_day)::date and last_day + 6
  )
  select jsonb_build_object(
    'month', first_day,
    'visible_from', (cutoff at time zone p_timezone)::date,
    'sessions', (select count(*)::integer from in_month),
    'trained_seconds', coalesce((select sum(extract(epoch from (in_month.ended_at - in_month.started_at)))::integer
                                 from in_month), 0),
    'work_sets', (select count(*)::integer from sets),
    'total_volume_kg', (select round(sum(sets.volume), 2) from sets),
    'records', coalesce((select sum(records.record_count)::integer from records), 0),
    'weeks', (select jsonb_agg(jsonb_build_object(
                'week_starts_on', weeks.week,
                'completed', (select count(*)::integer from finished
                              where date_trunc('week', finished.trained_on)::date = weeks.week),
                'planned', (select count(*)::integer from planned where planned.week = weeks.week),
                -- Each planned session once, however many times it was done that week.
                'fulfilled', (select count(*)::integer from planned
                              where planned.week = weeks.week
                                and exists (select 1 from finished
                                            where finished.planned_session_id = planned.id
                                              and date_trunc('week', finished.trained_on)::date = weeks.week)))
                order by weeks.week) from weeks),
    -- The month card's calendar: only the days something was finished on.
    'days', coalesce((select jsonb_agg(to_jsonb(days) order by days.trained_on) from days), '[]'::jsonb),
    'months_available', coalesce((select jsonb_agg(month order by month desc)
                                   from (select distinct date_trunc('month', finished.trained_on)::date as month
                                         from finished) as months), '[]'::jsonb),
    -- With the catalogue's name, so the filter says «Fuerza» without the app keeping a copy.
    'disciplines', coalesce((select jsonb_agg(jsonb_build_object('code', discipline.code,
                                                                 'name', discipline.name)
                                              order by discipline.code)
                             from catalog.disciplines as discipline
                             where discipline.code in (select in_month.discipline_code from in_month)),
                            '[]'::jsonb))
  into result;

  return result;
end
$function$;

CREATE OR REPLACE FUNCTION execution.list_my_executions(p_person_id uuid, p_timezone text, p_month date, p_discipline text, p_with_record boolean, p_free boolean, p_query text, p_cursor text, p_limit integer, p_day date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare
  size integer := least(greatest(coalesce(p_limit, 20), 1), 50);
  folded text := execution.fold_text(p_query);
  start record;
  result jsonb;
  cutoff timestamptz := payments.history_cutoff(p_person_id, 'training_history_months', p_timezone);
begin
  if access_control.actor_kind() <> 'person' or access_control.person() <> p_person_id then
    return jsonb_build_object('data', '[]'::jsonb,
      'page', jsonb_build_object('next_cursor', null, 'has_more', false));
  end if;

  select * into start from execution.history_cursor_parts(p_cursor);

  with
  finished as (
    select executed.id, executed.started_at, executed.ended_at, activity.discipline_code,
           coalesce(version.title, imported.source_title) as title,
           imported.source,
           attempt.executed_session_id is null as is_free
    from execution.executed_sessions as executed
    join catalog.activity_types as activity on activity.id = executed.activity_type_id
    left join execution.planned_session_executions as attempt
      on attempt.executed_session_id = executed.id
    left join planning.planned_sessions as planned on planned.id = attempt.planned_session_id
    left join planning.session_template_versions as version on version.id = planned.template_version_id
    left join execution.imported_sessions as imported on imported.executed_session_id = executed.id
    where executed.person_id = p_person_id
      and executed.execution_status = 'completed'
      and executed.annulled_at is null
      and executed.ended_at is not null
      and (cutoff is null or executed.started_at >= cutoff)
      and (p_month is null
           or date_trunc('month', executed.started_at at time zone p_timezone)::date
              = date_trunc('month', p_month)::date)
      and (p_day is null or (executed.started_at at time zone p_timezone)::date = p_day)
      and (p_discipline is null or activity.discipline_code = p_discipline)
      and (p_free is null or (attempt.executed_session_id is null) = p_free)
      and (start.sort_id is null
           or (executed.started_at, executed.id) < (start.sort_started, start.sort_id))
  ),
  -- One pass over her history, asked once: a count per session would read it all each time.
  records as materialized (
    select counted.executed_session_id, counted.record_count
    from execution.record_counts(p_person_id) as counted
  ),
  matched as (
    select finished.*, coalesce(records.record_count, 0) as record_count
    from finished
    left join records on records.executed_session_id = finished.id
    where folded = ''
       or execution.fold_text(finished.title) like '%' || folded || '%'
       or exists (
         select 1
         from execution.session_exercises as item
         join catalog.movements as movement on movement.id = item.movement_id
         where item.executed_session_id = finished.id
           and execution.fold_text(movement.name) like '%' || folded || '%')
  ),
  chosen as (
    select * from matched
    where p_with_record is null or (matched.record_count > 0) = p_with_record
    order by matched.started_at desc, matched.id desc
    limit size + 1
  ),
  page as (
    select * from chosen order by chosen.started_at desc, chosen.id desc limit size
  ),
  rows as (
    select page.*,
           (select count(*)::integer from execution.strength_sets as sets
            where sets.executed_session_id = page.id and sets.kind <> 'warmup') as work_sets,
           -- Nothing weighed is not zero lifted.
           (select sum(sets.load_value * unit.to_canonical_factor * sets.achieved_reps)
            from execution.strength_sets as sets
            left join catalog.units as unit
              on unit.code = sets.load_unit_code and unit.dimension = 'mass'
            where sets.executed_session_id = page.id and sets.kind <> 'warmup') as total_volume_kg,
           -- The routine's cover, the same photograph Hoy and the share card show.
           execution.session_cover(p_person_id, page.id) as thumbnail_object_key
    from page
  )
  select jsonb_build_object(
    'data', coalesce((select jsonb_agg(jsonb_build_object(
        'executed_session_id', rows.id,
        'status', 'completed',
        'started_at', rows.started_at,
        'trained_on', (rows.started_at at time zone p_timezone)::date,
        'title', rows.title,
        'is_free', rows.is_free,
        'source', rows.source,
        'discipline_code', rows.discipline_code,
        'duration_seconds', extract(epoch from (rows.ended_at - rows.started_at))::integer,
        'work_sets', rows.work_sets,
        'total_volume_kg', round(rows.total_volume_kg, 2),
        'record_count', rows.record_count,
        'thumbnail_object_key', rows.thumbnail_object_key)
        order by rows.started_at desc, rows.id desc) from rows), '[]'::jsonb),
    -- Where the visible history starts, and whether anything older is kept behind it.
    'window', jsonb_build_object(
      'visible_from', (cutoff at time zone p_timezone)::date,
      'has_hidden', cutoff is not null and exists (
        select 1 from execution.executed_sessions as older
        where older.person_id = p_person_id and older.execution_status = 'completed'
          and older.annulled_at is null and older.started_at < cutoff)),
    'page', jsonb_build_object(
      'next_cursor', (
        select execution.history_cursor(last.started_at, last.id)
        from (select page.started_at, page.id from page
              order by page.started_at asc, page.id asc limit 1) as last
        where (select count(*) from chosen) > size),
      'has_more', (select count(*) from chosen) > size))
  into result;

  return result;
end
$function$;
