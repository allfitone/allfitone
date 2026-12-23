-- Six rules say what is worth telling, and a census counts how often (ADR-057, decision 3;
-- TECH-346).
--
-- A signal is a SQL rule with thresholds that a person's data met. No model takes part.
--
--   · **One reading.** `intelligence.signals_of` answers what holds for a person at an
--     instant. The census uses it here, and what opens a signal will use the same one, so
--     what is counted is what will be opened.
--   · **Thresholds are data.** `intelligence.signal_rules` keeps them by kind and version, one
--     row per number; the newest version counts. Tuning one is a row, not a deploy.
--   · **Due and done is Studio's rule.** What Studio's home counts as due and as logged moves
--     out to `execution.due_sessions` and both read it there. A session is due when its week
--     closes, where its program runs (ADR-032).
--   · **It writes nothing over a plan.** A program that repeats forever is planted when the
--     person opens the app. Whoever does not open it is not training, and «days without
--     training» already says so; the clock plants no week for her.
--   · **The census keeps sums.** Once a day it applies the rules to the people with Allfit Pro
--     and adds up. It reads one person at a time, through a scope that shows that one alone,
--     and no row of it is about anybody. As the platform's metrics, it leaves no line in
--     access logs: nobody learns anything about a person from it.
--   · **It can look back.** The rules take the instant as a parameter, so a day that was not
--     counted is counted later, up to fourteen. What was corrected since reads as corrected.
--
-- The census does not look at the exposure level: it tells nobody anything, and it is what
-- has to run before the level moves. Signals by person arrive next. Additive.

set lock_timeout = '5s';
set statement_timeout = '60s';

-- ---------------------------------------------------------------------------
-- The thresholds
-- ---------------------------------------------------------------------------

create table intelligence.signal_rules (
  kind text not null,
  version smallint not null,
  parameter text not null,
  value numeric not null,
  published_at timestamptz not null default clock_timestamp(),
  constraint pk_signal_rules primary key (kind, version, parameter),
  constraint ck_signal_rules_kind check (kind in (
    'missed-sessions', 'stalled-progress', 'performance-drop', 'progress', 'nutrition-gap', 'plan-ending')),
  constraint ck_signal_rules_version check (version > 0),
  constraint ck_signal_rules_parameter check (parameter ~ '^[a-z][a-z_]{1,40}$'),
  constraint ck_signal_rules_value check (value >= 0)
);

comment on table intelligence.signal_rules is
  'Thresholds of each signal, one number per row. A version is published whole; the newest counts.';

insert into intelligence.signal_rules (kind, version, parameter, value) values
  ('missed-sessions', 1, 'sessions_in_a_row', 2),
  ('missed-sessions', 1, 'idle_days', 7),
  -- Past this she left, and another day away is not news.
  ('missed-sessions', 1, 'idle_days_most', 28),
  ('stalled-progress', 1, 'weeks', 3),
  ('stalled-progress', 1, 'compared_weeks', 8),
  ('stalled-progress', 1, 'tolerance', 0),
  ('performance-drop', 1, 'drop', 0.10),
  ('performance-drop', 1, 'window_weeks', 6),
  ('performance-drop', 1, 'trained_weeks', 4),
  ('performance-drop', 1, 'abandoned_in_a_row', 2),
  ('performance-drop', 1, 'abandoned_days_most', 14),
  ('progress', 1, 'record_days', 7),
  ('progress', 1, 'kept_weeks', 4),
  ('progress', 1, 'goal_days', 6),
  ('nutrition-gap', 1, 'days_not_logged', 3),
  -- Whoever never wrote her meals down did not stop doing it.
  ('nutrition-gap', 1, 'habit_days', 4),
  ('nutrition-gap', 1, 'days_not_logged_most', 14),
  ('nutrition-gap', 1, 'days_away', 4),
  ('nutrition-gap', 1, 'tolerance', 0.15),
  ('plan-ending', 1, 'days_left', 7);

alter table intelligence.signal_rules owner to allfit_owner;
alter table intelligence.signal_rules enable row level security;
alter table intelligence.signal_rules force row level security;
revoke all on intelligence.signal_rules from public, allfit_api;
create policy signal_rules_select_owner on intelligence.signal_rules
  for select to allfit_owner using (true);

create function intelligence.rule_value(p_kind text, p_parameter text)
returns numeric
language sql
stable
set search_path = pg_catalog
as $function$
  select rule.value
  from intelligence.signal_rules as rule
  where rule.kind = p_kind and rule.parameter = p_parameter
    and rule.version = (select max(newest.version) from intelligence.signal_rules as newest
                        where newest.kind = p_kind)
$function$;

-- ---------------------------------------------------------------------------
-- What the rules may read: one person, while her scope is open
-- ---------------------------------------------------------------------------

create policy executed_sessions_select_signals on execution.executed_sessions
  for select to allfit_owner
  using (person_id = (select access_control.contract_scope('assistant_signals')::uuid));
create policy planned_session_executions_select_signals on execution.planned_session_executions
  for select to allfit_owner
  using (person_id = (select access_control.contract_scope('assistant_signals')::uuid));
create policy planned_sessions_select_signals on planning.planned_sessions
  for select to allfit_owner
  using (person_id = (select access_control.contract_scope('assistant_signals')::uuid));
create policy program_assignments_select_signals on planning.program_assignments
  for select to allfit_owner
  using (person_id = (select access_control.contract_scope('assistant_signals')::uuid));
create policy program_versions_select_signals on planning.program_versions
  for select to allfit_owner
  using (exists (
    select 1 from planning.program_assignments as assignment
    where assignment.program_version_id = program_versions.id
      and assignment.person_id = (select access_control.contract_scope('assistant_signals')::uuid)));
create policy meals_select_signals on nutrition.meals
  for select to allfit_owner
  using (person_id = (select access_control.contract_scope('assistant_signals')::uuid));
create policy meal_nutrient_values_select_signals on nutrition.meal_nutrient_values
  for select to allfit_owner
  using (person_id = (select access_control.contract_scope('assistant_signals')::uuid));
create policy goal_versions_select_signals on nutrition.goal_versions
  for select to allfit_owner
  using (person_id = (select access_control.contract_scope('assistant_signals')::uuid));
create policy goal_targets_select_signals on nutrition.goal_targets
  for select to allfit_owner
  using ((select access_control.contract_scope('assistant_signals')) is not null
         and nutrition.goal_version_visible(goal_version_id));
-- Whether a gym gives her Allfit Pro.
create policy service_relationships_select_signals on relationships.service_relationships
  for select to allfit_owner
  using (person_id = (select access_control.contract_scope('assistant_signals')::uuid));

-- ---------------------------------------------------------------------------
-- Due and done, for Studio and for the rules
-- ---------------------------------------------------------------------------

/*
 * Her planned sessions of the last `p_weeks` weeks, each with whether it was due by `p_now`
 * and whether it was logged. `closes` is the Monday of the last week closed where its
 * program runs. The caller's row policies decide which sessions and which logs exist.
 */
create function execution.due_sessions(p_person_id uuid, p_now timestamptz, p_weeks integer)
returns table (
  planned_session_id uuid,
  assignment_id uuid,
  week date,
  program_day smallint,
  timezone text,
  closes date,
  due boolean,
  logged boolean
)
language sql
stable
set search_path = pg_catalog
as $function$
  select planned_session.id, planned_session.assignment_id, planned_session.week_starts_on,
         planned_session.program_day, planned_session.timezone, closed.week_start,
         planned_session.status not in ('cancelled', 'paused')
           and planned_session.week_starts_on <= closed.week_start,
         exists (
           select 1
           from execution.planned_session_executions as attempt
           join execution.executed_sessions as session on session.id = attempt.executed_session_id
           where attempt.planned_session_id = planned_session.id
             and session.execution_status = 'completed'
             and session.validation_status <> 'annulled'
             and session.annulled_at is null
             and session.started_at <= p_now
         )
  from planning.planned_sessions as planned_session
  cross join lateral (
    select (date_trunc('week', p_now at time zone planned_session.timezone))::date - 7 as week_start
  ) as closed
  where planned_session.person_id = p_person_id
    -- An index range only: whether a week has closed is decided per session, in its timezone.
    and planned_session.week_starts_on
        between (p_now at time zone 'UTC')::date - 7 * p_weeks and (p_now at time zone 'UTC')::date
$function$;

create or replace function relationships.today_training(p_organization_id uuid, p_now timestamptz)
returns table (
  person_id uuid,
  display_name text,
  relationship_id uuid,
  week_starts_on date,
  planned integer,
  not_logged integer,
  recent_count integer,
  last_ended_at timestamptz,
  closed_through date,
  weeks jsonb
)
language plpgsql
volatile
set search_path = pg_catalog
as $function$
declare
  attended record;
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
begin
  for attended in
    select relationship.id, relationship.person_id, person.display_name,
           shared.grant_id, definition.version_number
    from relationships.service_relationships as relationship
    join identity.people as person on person.id = relationship.person_id
    cross join lateral access_control.grant_of(relationship.id, 'relationship_training') as shared
    join privacy.scope_definitions as definition on definition.id = shared.scope_definition_id
    where relationship.organization_id = p_organization_id
      and relationship.status = 'active'
      and access_control.can_access(relationship.id, 'relationship_training', 'read')
    order by relationship.id
  loop
    perform privacy.log_access_event(
      attended.person_id, null, attended.id, attended.grant_id, null,
      'relationship_training', attended.version_number, 'live', 'relationships.studio_today', 'allowed'
    );
    perform access_control.open_contract_scope('session_screening', attended.id);

    -- Ten weeks back covers eight closed ones wherever the program runs.
    with scanned as materialized (
      select session.week, session.closes, session.due, session.logged
      from execution.due_sessions(attended.person_id, p_now, 10) as session
      join planning.assignment_management_periods as period
        on period.assignment_id = session.assignment_id
       and period.relationship_id = attended.id
       and period.ended_at is null
    )
    select min(scanned.closes),
           min(scanned.closes) filter (where scanned.due and scanned.week = scanned.closes),
           (count(*) filter (where scanned.due and scanned.week = scanned.closes))::integer,
           (count(*) filter (where scanned.due and scanned.week = scanned.closes and not scanned.logged))::integer,
           coalesce((
             select jsonb_agg(jsonb_build_object(
                      'week_starts_on', by_week.week, 'planned', by_week.sessions, 'logged', by_week.done))
             from (
               select session.week, count(*) as sessions, count(*) filter (where session.logged) as done
               from scanned as session
               where session.due
               group by session.week
             ) as by_week
           ), '[]'::jsonb)
      into closed_through, week_starts_on, planned, not_logged, weeks
    from scanned;

    select count(*)::integer, max(session.ended_at)
      into recent_count, last_ended_at
    from execution.executed_sessions as session
    where session.person_id = attended.person_id
      and session.context_relationship_id = attended.id
      and not session.is_autonomous
      and session.execution_status = 'completed'
      and session.validation_status <> 'annulled'
      and session.annulled_at is null
      and session.ended_at > p_now - interval '48 hours'
      and session.ended_at <= p_now;

    perform access_control.close_contract_scope();

    person_id := attended.person_id;
    display_name := attended.display_name;
    relationship_id := attended.id;
    return next;
  end loop;

  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
end
$function$;

-- ---------------------------------------------------------------------------
-- What the rules share
-- ---------------------------------------------------------------------------

-- No timezone is kept for a person: hers is the one of the last thing she wrote down.
create function intelligence.person_timezone(p_person_id uuid, p_now timestamptz)
returns text
language sql
stable
set search_path = pg_catalog
as $function$
  select coalesce((
    select seen.timezone
    from (
      (select session.timezone, session.started_at as moment
       from execution.executed_sessions as session
       where session.person_id = p_person_id and session.started_at <= p_now
       order by session.started_at desc limit 1)
      union all
      (select meal.timezone, meal.occurred_at
       from nutrition.meals as meal
       where meal.person_id = p_person_id and meal.occurred_at <= p_now
       order by meal.occurred_at desc limit 1)
      union all
      (select assignment.timezone, assignment.assigned_at
       from planning.program_assignments as assignment
       where assignment.person_id = p_person_id and assignment.assigned_at <= p_now
       order by assignment.assigned_at desc limit 1)
    ) as seen
    order by seen.moment desc limit 1
  ), 'UTC')
$function$;

/*
 * Her best estimated 1RM (Epley) of each movement and week, in kilograms, over the weeks
 * asked, this one included. `planned` says a set of that week came from a step of her plan.
 */
create function intelligence.weekly_bests(p_person_id uuid, p_now timestamptz, p_weeks integer)
returns table (movement_id uuid, week date, this_week date, e1rm numeric, planned boolean)
language sql
stable
set search_path = pg_catalog
as $function$
  with today as (
    select (date_trunc('week', p_now at time zone intelligence.person_timezone(p_person_id, p_now)))::date as monday
  ),
  lifted as (
    select sets.movement_id,
           (date_trunc('week', session.started_at at time zone session.timezone))::date as week,
           sets.load_value * unit.to_canonical_factor * (1 + sets.achieved_reps / 30.0) as e1rm,
           sets.planned_step_id is not null as planned
    from execution.executed_sessions as session
    join execution.strength_sets as sets on sets.executed_session_id = session.id
    join catalog.units as unit on unit.code = sets.load_unit_code and unit.dimension = 'mass'
    where session.person_id = p_person_id
      and session.execution_status = 'completed'
      and session.validation_status <> 'annulled'
      and session.annulled_at is null
      and session.started_at <= p_now
      and session.started_at >= p_now - make_interval(weeks => p_weeks + 1)
      and sets.movement_id is not null
      and sets.kind <> 'warmup'
      and sets.load_value > 0
      -- Past twelve repetitions the estimate says little about strength.
      and sets.achieved_reps between 1 and 12
  )
  select lifted.movement_id, lifted.week, today.monday, round(max(lifted.e1rm), 2), bool_or(lifted.planned)
  from lifted cross join today
  where lifted.week > today.monday - 7 * p_weeks
  group by lifted.movement_id, lifted.week, today.monday
$function$;

/*
 * Her last `p_days` closed days, newest first. `away` compares what she wrote with the goal
 * in force that day: energy when the goal has it, any other target when it does not. It is
 * null when there is nothing to compare: no goal, no meal, or a nutrient nobody wrote.
 */
create function intelligence.nutrition_days(
  p_person_id uuid, p_now timestamptz, p_days integer, p_tolerance numeric
)
returns table (day date, logged boolean, away boolean)
language sql
stable
set search_path = pg_catalog
as $function$
  with zone as (
    select intelligence.person_timezone(p_person_id, p_now) as name
  ),
  days as (
    select (p_now at time zone zone.name)::date - back as day
    from zone cross join generate_series(1, p_days) as back
  ),
  target as (
    select goal.nutrient_definition_id,
           (version.activated_at at time zone zone.name)::date as since,
           coalesce(goal.minimum_value, goal.exact_value) * (1 - p_tolerance) as least,
           coalesce(goal.maximum_value, goal.exact_value) * (1 + p_tolerance) as most
    from nutrition.goal_versions as version
    cross join zone
    join nutrition.goal_targets as goal on goal.goal_version_id = version.id
    join nutrition.nutrient_definitions as nutrient
      on nutrient.id = goal.nutrient_definition_id and nutrient.canonical_unit_code = goal.unit_code
    where version.person_id = p_person_id and version.status = 'active' and version.activated_at <= p_now
      and (nutrient.code = 'energy' or not exists (
        select 1 from nutrition.goal_targets as other
        join nutrition.nutrient_definitions as energy
          on energy.id = other.nutrient_definition_id and energy.code = 'energy'
        where other.goal_version_id = version.id))
  ),
  eaten as (
    select meal.local_date, value.nutrient_definition_id, sum(value.value_numeric) as total
    from nutrition.meals as meal
    join nutrition.meal_nutrient_values as value on value.meal_id = meal.id
    where meal.person_id = p_person_id and meal.local_date in (select days.day from days)
    group by meal.local_date, value.nutrient_definition_id
  )
  select days.day,
         exists (select 1 from nutrition.meals as meal
                 where meal.person_id = p_person_id and meal.local_date = days.day),
         (select bool_or(coalesce(eaten.total < target.least, false) or coalesce(eaten.total > target.most, false))
          from target
          join eaten on eaten.nutrient_definition_id = target.nutrient_definition_id
          where eaten.local_date = days.day and target.since <= days.day)
  from days
  order by days.day desc
$function$;

-- ---------------------------------------------------------------------------
-- The six rules. Each answers what holds for her at `p_now`, about what, and with what numbers
-- ---------------------------------------------------------------------------

-- Two due in a row not done and nothing since, or a week without training.
create function intelligence.detect_missed_sessions(p_person_id uuid, p_now timestamptz)
returns table (subject_kind text, subject_id uuid, evidence jsonb)
language sql
stable
set search_path = pg_catalog
as $function$
  with trained as (
    select max(session.started_at) as last_at
    from execution.executed_sessions as session
    where session.person_id = p_person_id
      and session.execution_status = 'completed'
      and session.validation_status <> 'annulled'
      and session.annulled_at is null
      and session.started_at <= p_now
  ),
  due as (
    select session.week, session.closes, session.timezone, session.logged,
           row_number() over (order by session.week desc, session.program_day desc, session.planned_session_id desc) as back
    from execution.due_sessions(p_person_id, p_now, 10) as session
    where session.due
  ),
  missed as (
    select coalesce(min(due.back) filter (where due.logged) - 1, count(*))::integer as in_a_row,
           -- The last one due is of the week that just closed, or this is an old story.
           coalesce(bool_or(due.back = 1 and due.week = due.closes), false) as recent,
           max((due.closes + 7)::timestamp at time zone due.timezone) filter (where due.back = 1) as closed_at
    from due
  ),
  measured as (
    select missed.in_a_row, missed.recent, missed.closed_at, trained.last_at,
           floor(extract(epoch from p_now - trained.last_at) / 86400)::integer as idle_days
    from missed cross join trained
  )
  select 'training', null::uuid, jsonb_build_object(
    'missed_in_a_row', case when measured.recent then measured.in_a_row else 0 end,
    'days_without_training', measured.idle_days)
  from measured
  where (measured.recent
         and measured.in_a_row >= intelligence.rule_value('missed-sessions', 'sessions_in_a_row')
         and (measured.last_at is null or measured.last_at < measured.closed_at))
     or measured.idle_days between intelligence.rule_value('missed-sessions', 'idle_days')
                               and intelligence.rule_value('missed-sessions', 'idle_days_most')
$function$;

-- Weeks in a row training a movement, and none better than the best before it.
create function intelligence.detect_stalled_progress(p_person_id uuid, p_now timestamptz)
returns table (subject_kind text, subject_id uuid, evidence jsonb)
language sql
stable
set search_path = pg_catalog
as $function$
  with rule as (
    select intelligence.rule_value('stalled-progress', 'weeks')::integer as weeks,
           intelligence.rule_value('stalled-progress', 'compared_weeks')::integer as compared_weeks,
           intelligence.rule_value('stalled-progress', 'tolerance') as tolerance
  ),
  compared as (
    select best.movement_id, best.week, best.this_week, best.e1rm,
           max(best.e1rm) over (partition by best.movement_id order by best.week
             rows between unbounded preceding and 1 preceding) as best_before,
           max(best.week) over (partition by best.movement_id) as last_week
    from rule cross join lateral intelligence.weekly_bests(p_person_id, p_now, rule.compared_weeks) as best
  )
  select 'movement', compared.movement_id, jsonb_build_object(
    'best_e1rm_kg', jsonb_agg(jsonb_build_object('week_starts_on', compared.week, 'value', compared.e1rm)
                              order by compared.week),
    'to_beat_kg', min(compared.best_before))
  from compared cross join rule
  where compared.week > compared.last_week - 7 * rule.weeks
    -- On a Monday nobody has trained this week yet: the last one still speaks.
    and compared.last_week >= compared.this_week - 7
  group by compared.movement_id, rule.weeks, rule.tolerance
  having count(*) = rule.weeks
    and bool_and(coalesce(compared.e1rm <= compared.best_before * (1 + rule.tolerance), false))
$function$;

-- A main lift well under its best, or sessions in a row left half done.
create function intelligence.detect_performance_drop(p_person_id uuid, p_now timestamptz)
returns table (subject_kind text, subject_id uuid, evidence jsonb)
language sql
stable
set search_path = pg_catalog
as $function$
  with rule as (
    select intelligence.rule_value('performance-drop', 'drop') as fall,
           intelligence.rule_value('performance-drop', 'window_weeks')::integer as window_weeks,
           intelligence.rule_value('performance-drop', 'trained_weeks')::integer as trained_weeks,
           intelligence.rule_value('performance-drop', 'abandoned_in_a_row')::integer as abandoned,
           intelligence.rule_value('performance-drop', 'abandoned_days_most')::integer as abandoned_days
  ),
  best as (
    select lift.*, max(lift.week) over (partition by lift.movement_id) as last_week
    from rule cross join lateral intelligence.weekly_bests(p_person_id, p_now, rule.window_weeks) as lift
  ),
  lift as (
    select best.movement_id,
           count(*) as weeks,
           -- A main lift carries a load in her plan; nothing in the data calls it that.
           bool_or(best.planned) as planned,
           max(best.e1rm) filter (where best.week = best.last_week) as latest,
           max(best.e1rm) filter (where best.week < best.last_week) as earlier
    from best
    where best.last_week >= best.this_week - 7
    group by best.movement_id
  ),
  attempt as (
    select session.execution_status, session.started_at
    from execution.executed_sessions as session
    where session.person_id = p_person_id
      and session.execution_status in ('completed', 'abandoned')
      and session.validation_status <> 'annulled'
      and session.annulled_at is null
      and session.started_at <= p_now
    order by session.started_at desc
    limit (select rule.abandoned from rule)
  )
  select 'movement', lift.movement_id, jsonb_build_object(
    'latest_e1rm_kg', lift.latest, 'best_e1rm_kg', lift.earlier,
    'drop', round(1 - lift.latest / lift.earlier, 3))
  from lift cross join rule
  where lift.planned and lift.weeks >= rule.trained_weeks
    and lift.latest <= lift.earlier * (1 - rule.fall)
  union all
  select 'training', null::uuid, jsonb_build_object('abandoned_in_a_row', count(*))
  from attempt cross join rule
  group by rule.abandoned, rule.abandoned_days
  having count(*) = rule.abandoned
    and bool_and(attempt.execution_status = 'abandoned')
    and max(attempt.started_at) > p_now - make_interval(days => rule.abandoned_days)
$function$;

-- A record, weeks keeping the plan, or a week on her nutrition goal.
create function intelligence.detect_progress(p_person_id uuid, p_now timestamptz)
returns table (subject_kind text, subject_id uuid, evidence jsonb)
language sql
stable
set search_path = pg_catalog
as $function$
  with rule as (
    select intelligence.rule_value('progress', 'record_days')::integer as record_days,
           intelligence.rule_value('progress', 'kept_weeks')::integer as kept_weeks,
           intelligence.rule_value('progress', 'goal_days')::integer as goal_days,
           intelligence.rule_value('nutrition-gap', 'tolerance') as tolerance
  ),
  record as (
    select distinct on (beaten.movement_id) beaten.movement_id, beaten.value, beaten.previous_value
    from rule
    join execution.executed_sessions as session
      on session.person_id = p_person_id
     and session.execution_status = 'completed'
     and session.validation_status <> 'annulled'
     and session.annulled_at is null
     and session.started_at <= p_now
     and session.started_at > p_now - make_interval(days => rule.record_days)
    cross join lateral execution.session_records(p_person_id, session.id) as beaten
    -- The volume of a session is beaten by adding a set: it is no news.
    where beaten.kind = 'e1rm'
    order by beaten.movement_id, beaten.value desc
  ),
  week as (
    select session.week, bool_and(session.logged) as kept
    from rule cross join lateral execution.due_sessions(p_person_id, p_now, rule.kept_weeks + 2) as session
    where session.due and session.week > session.closes - 7 * rule.kept_weeks
    group by session.week
  ),
  goal as (
    select count(*) filter (where not eaten.away) as met
    from rule cross join lateral intelligence.nutrition_days(p_person_id, p_now, 7, rule.tolerance) as eaten
  )
  select 'movement', record.movement_id, jsonb_build_object(
    'e1rm_kg', round(record.value, 2), 'previous_e1rm_kg', round(record.previous_value, 2))
  from record
  union all
  select 'training', null::uuid, jsonb_build_object('weeks_kept', count(*))
  from week cross join rule
  group by rule.kept_weeks
  having count(*) = rule.kept_weeks and bool_and(week.kept)
  union all
  select 'nutrition', null::uuid, jsonb_build_object('days_on_goal', goal.met, 'of_days', 7)
  from goal cross join rule
  where goal.met >= rule.goal_days
$function$;

-- She stopped writing her meals down, or most of the week was away from her goal.
create function intelligence.detect_nutrition_gap(p_person_id uuid, p_now timestamptz)
returns table (subject_kind text, subject_id uuid, evidence jsonb)
language sql
stable
set search_path = pg_catalog
as $function$
  with rule as (
    select intelligence.rule_value('nutrition-gap', 'days_not_logged')::integer as days_not_logged,
           intelligence.rule_value('nutrition-gap', 'days_not_logged_most')::integer as days_not_logged_most,
           intelligence.rule_value('nutrition-gap', 'habit_days')::integer as habit_days,
           intelligence.rule_value('nutrition-gap', 'days_away')::integer as days_away,
           intelligence.rule_value('nutrition-gap', 'tolerance') as tolerance
  ),
  days as materialized (
    select eaten.day, eaten.logged, eaten.away, row_number() over (order by eaten.day desc) as back
    from rule cross join lateral intelligence.nutrition_days(
      p_person_id, p_now, rule.days_not_logged_most + 7, rule.tolerance) as eaten
  ),
  silence as (
    select (min(days.back) filter (where days.logged) - 1)::integer as lasted from days
  ),
  measured as (
    select silence.lasted,
           (select count(*) from days
            where days.logged and days.back between silence.lasted + 1 and silence.lasted + 7) as habit,
           (select count(*) from days where days.away and days.back <= 7) as away
    from silence
  )
  select 'nutrition', null::uuid, jsonb_build_object(
    'days_not_logged', measured.lasted, 'days_away', measured.away, 'of_days', 7)
  from measured cross join rule
  where (measured.lasted between rule.days_not_logged and rule.days_not_logged_most
         and measured.habit >= rule.habit_days)
     or measured.away >= rule.days_away
$function$;

-- The last week of the version she follows is about to end. One that repeats never does.
create function intelligence.detect_plan_ending(p_person_id uuid, p_now timestamptz)
returns table (subject_kind text, subject_id uuid, evidence jsonb)
language sql
stable
set search_path = pg_catalog
as $function$
  with followed as (
    select assignment.id,
           (date_trunc('week', assignment.starts_on::timestamp))::date
             + 7 * (select max(composed.week) from planning.program_version_sessions as composed
                    where composed.program_version_id = assignment.program_version_id) - 1 as ends_on,
           (p_now at time zone assignment.timezone)::date as today
    from planning.program_assignments as assignment
    join planning.program_versions as version on version.id = assignment.program_version_id
    where assignment.person_id = p_person_id
      and assignment.lifecycle in ('personal', 'active')
      and assignment.assigned_at <= p_now
      and not version.repeats_forever
  )
  select 'assignment', followed.id, jsonb_build_object(
    'ends_on', followed.ends_on, 'days_left', followed.ends_on - followed.today)
  from followed
  where followed.ends_on - followed.today
        between 0 and intelligence.rule_value('plan-ending', 'days_left')
$function$;

/*
 * Everything that holds for a person at an instant. It opens nothing and tells nobody. The
 * caller opened the scope `assistant_signals` for her; without it there is nothing to read.
 */
create function intelligence.signals_of(p_person_id uuid, p_now timestamptz)
returns table (kind text, subject_kind text, subject_id uuid, evidence jsonb)
language sql
stable
set search_path = pg_catalog
as $function$
  select 'missed-sessions', found.* from intelligence.detect_missed_sessions(p_person_id, p_now) as found
  union all
  select 'stalled-progress', found.* from intelligence.detect_stalled_progress(p_person_id, p_now) as found
  union all
  select 'performance-drop', found.* from intelligence.detect_performance_drop(p_person_id, p_now) as found
  union all
  select 'progress', found.* from intelligence.detect_progress(p_person_id, p_now) as found
  union all
  select 'nutrition-gap', found.* from intelligence.detect_nutrition_gap(p_person_id, p_now) as found
  union all
  select 'plan-ending', found.* from intelligence.detect_plan_ending(p_person_id, p_now) as found
$function$;

-- ---------------------------------------------------------------------------
-- The census
-- ---------------------------------------------------------------------------

create table intelligence.signal_census (
  -- A day of Bogotá, counted at its midnight.
  census_on date not null,
  -- A kind of signal, or `any` for all six together.
  kind text not null,
  -- The version of the rule that counted; 0 for `any`.
  rule_version smallint not null,
  people_evaluated integer not null default 0,
  -- Of those, who trained or wrote a meal down in the four weeks before.
  people_active integer not null default 0,
  people_open integer not null default 0,
  signals_opened integer not null default 0,
  signals_opened_week integer not null default 0,
  people_opened_week integer not null default 0,
  most_opened_week integer not null default 0,
  taken_at timestamptz not null default clock_timestamp(),
  constraint pk_signal_census primary key (census_on, kind),
  constraint ck_signal_census_kind check (kind in (
    'any', 'missed-sessions', 'stalled-progress', 'performance-drop', 'progress', 'nutrition-gap', 'plan-ending')),
  constraint ck_signal_census_rule_version check ((rule_version = 0) = (kind = 'any')),
  constraint ck_signal_census_people check (
    people_active between 0 and people_evaluated
    and people_open between 0 and people_evaluated
    and people_opened_week between 0 and people_evaluated),
  constraint ck_signal_census_signals check (
    signals_opened >= 0 and signals_opened_week >= signals_opened and most_opened_week >= 0)
);

comment on table intelligence.signal_census is
  'How many people each rule would open for, by day. Sums only: no row is about anybody.';
comment on column intelligence.signal_census.signals_opened is
  'What holds at the end of the day and did not at the end of the one before.';

alter table intelligence.signal_census owner to allfit_owner;
alter table intelligence.signal_census enable row level security;
alter table intelligence.signal_census force row level security;
revoke all on intelligence.signal_census from public, allfit_api;
create policy signal_census_all_owner on intelligence.signal_census
  for all to allfit_owner using (true) with check (true);

/*
 * Counts the closed days of the last fourteen that nobody counted, over the people with
 * Allfit Pro, and answers how many days it counted. A second copy finds the lock taken and
 * counts none.
 */
create function intelligence.take_census()
returns integer
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $function$
declare
  today date := (clock_timestamp() at time zone 'America/Bogota')::date;
  days date[];
  subject uuid;
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
begin
  if access_control.actor_kind() is distinct from 'assistant' then
    raise exception 'only the assistant takes its census' using errcode = '42501';
  end if;
  if not pg_try_advisory_xact_lock(hashtextextended('intelligence.signal_census', 0)) then
    return 0;
  end if;

  select array_agg(today - back order by back desc) into days
  from generate_series(1, 14) as back
  where not exists (select 1 from intelligence.signal_census as taken where taken.census_on = today - back);
  if days is null then
    return 0;
  end if;

  insert into intelligence.signal_census (census_on, kind, rule_version)
  select counted.day, rule.kind, rule.version
  from unnest(days) as counted(day)
  cross join (
    select published.kind, max(published.version) as version
    from intelligence.signal_rules as published group by published.kind
    union all select 'any', 0
  ) as rule;

  for subject in
    select person.id from identity.people as person where person.status = 'active' order by person.id
  loop
    perform access_control.open_contract_scope('assistant_signals', subject);
    continue when payments.resolve_pro(subject) ->> 'effective_source' = 'free';

    -- A week before the first day, so that each knows what already held.
    with instant as (
      select day.moment::date as day,
             (day.moment::date + 1)::timestamp at time zone 'America/Bogota' as ends_at
      from generate_series(days[1] - 7, days[array_upper(days, 1)], interval '1 day') as day(moment)
    ),
    holding as materialized (
      select instant.day, signal.kind, signal.subject_kind, signal.subject_id
      from instant cross join lateral intelligence.signals_of(subject, instant.ends_at) as signal
    ),
    opened as (
      select holding.day, holding.kind
      from holding
      where holding.day > days[1] - 7
        and not exists (
          select 1 from holding as before
          where before.day = holding.day - 1 and before.kind = holding.kind
            and before.subject_kind = holding.subject_kind
            and before.subject_id is not distinct from holding.subject_id)
    ),
    counted as (
      select census.census_on, census.kind,
             exists (select 1 from holding
                     where holding.day = census.census_on and census.kind in (holding.kind, 'any')) as is_open,
             (select count(*) from opened
              where opened.day = census.census_on and census.kind in (opened.kind, 'any'))::integer as day_count,
             (select count(*) from opened
              where opened.day between census.census_on - 6 and census.census_on
                and census.kind in (opened.kind, 'any'))::integer as week_count,
             exists (select 1 from execution.executed_sessions as session
                     where session.person_id = subject
                       and session.started_at >= (census.census_on - 27)::timestamp at time zone 'America/Bogota'
                       and session.started_at < (census.census_on + 1)::timestamp at time zone 'America/Bogota')
               or exists (select 1 from nutrition.meals as meal
                          where meal.person_id = subject
                            and meal.local_date between census.census_on - 27 and census.census_on) as is_active
      from intelligence.signal_census as census
      where census.census_on = any (days)
    )
    update intelligence.signal_census as census
    set people_evaluated = census.people_evaluated + 1,
        people_active = census.people_active + counted.is_active::integer,
        people_open = census.people_open + counted.is_open::integer,
        signals_opened = census.signals_opened + counted.day_count,
        signals_opened_week = census.signals_opened_week + counted.week_count,
        people_opened_week = census.people_opened_week + (counted.week_count > 0)::integer,
        most_opened_week = greatest(census.most_opened_week, counted.week_count)
    from counted
    where census.census_on = counted.census_on and census.kind = counted.kind;
  end loop;

  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
  return cardinality(days);
end
$function$;

-- ---------------------------------------------------------------------------
-- Who may run what
-- ---------------------------------------------------------------------------

alter function intelligence.rule_value(text, text) owner to allfit_owner;
alter function execution.due_sessions(uuid, timestamptz, integer) owner to allfit_owner;
alter function intelligence.person_timezone(uuid, timestamptz) owner to allfit_owner;
alter function intelligence.weekly_bests(uuid, timestamptz, integer) owner to allfit_owner;
alter function intelligence.nutrition_days(uuid, timestamptz, integer, numeric) owner to allfit_owner;
alter function intelligence.detect_missed_sessions(uuid, timestamptz) owner to allfit_owner;
alter function intelligence.detect_stalled_progress(uuid, timestamptz) owner to allfit_owner;
alter function intelligence.detect_performance_drop(uuid, timestamptz) owner to allfit_owner;
alter function intelligence.detect_progress(uuid, timestamptz) owner to allfit_owner;
alter function intelligence.detect_nutrition_gap(uuid, timestamptz) owner to allfit_owner;
alter function intelligence.detect_plan_ending(uuid, timestamptz) owner to allfit_owner;
alter function intelligence.signals_of(uuid, timestamptz) owner to allfit_owner;
alter function intelligence.take_census() owner to allfit_owner;

revoke all on function
  intelligence.rule_value(text, text),
  execution.due_sessions(uuid, timestamptz, integer),
  intelligence.person_timezone(uuid, timestamptz),
  intelligence.weekly_bests(uuid, timestamptz, integer),
  intelligence.nutrition_days(uuid, timestamptz, integer, numeric),
  intelligence.detect_missed_sessions(uuid, timestamptz),
  intelligence.detect_stalled_progress(uuid, timestamptz),
  intelligence.detect_performance_drop(uuid, timestamptz),
  intelligence.detect_progress(uuid, timestamptz),
  intelligence.detect_nutrition_gap(uuid, timestamptz),
  intelligence.detect_plan_ending(uuid, timestamptz),
  intelligence.signals_of(uuid, timestamptz),
  intelligence.take_census()
from public, allfit_api;

grant execute on function intelligence.take_census() to allfit_assistant;
