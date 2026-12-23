-- The six rules that say what is worth telling (ADR-057, decision 3; TECH-346).
--
-- One person per case, read at an instant handed in: Wednesday 5 November 2025 at ten in
-- the morning in Bogotá. Nobody's data arrive by the wall clock. For each rule there is one
-- case that meets it and the nearest one that does not.
begin;

select plan(38);

select '2025-11-05 10:00-05'::timestamptz as moment \gset

create function pg_temp.id(family text, n integer) returns uuid language sql immutable as $$
  select ('019f5c00-0000-7000-8000-' || family || lpad(n::text, 9, '0'))::uuid
$$;

insert into identity.people (id, given_name, family_name, status)
select pg_temp.id('001', n), 'Persona', n::text, 'active' from generate_series(1, 40) as n;

insert into catalog.movements (id, discipline_code, name, normalized_name, content_scope, status)
values (pg_temp.id('002', 1), 'test_strength', 'Press de señal', 'press de senal', 'global', 'published'),
       (pg_temp.id('002', 2), 'test_strength', 'Remo de señal', 'remo de senal', 'global', 'published');

-- A program of four weeks, and one that repeats forever.
insert into planning.session_templates (id, content_scope, owner_person_id, author_person_id, discipline_code, status)
values (pg_temp.id('003', 1), 'person', pg_temp.id('001', 40), pg_temp.id('001', 40), 'test_strength', 'published');
insert into planning.programs (id, content_scope, owner_person_id, author_person_id, status)
select pg_temp.id('004', n), 'person', pg_temp.id('001', 40), pg_temp.id('001', 40), 'published' from generate_series(1, 2) as n;
select set_config('app.planning_publication', 'true', true);
insert into planning.session_template_versions (id, template_id, version_number, discipline_code, activity_type_id, title, content_hash)
values (pg_temp.id('005', 1), pg_temp.id('003', 1), 1, 'test_strength',
        '019c0000-0000-7000-8000-000000000011', 'Fuerza', decode(repeat('f1', 32), 'hex'));
insert into planning.planned_steps (id, template_version_id, position, movement_id)
values (pg_temp.id('006', 1), pg_temp.id('005', 1), 1, pg_temp.id('002', 1));
insert into planning.program_versions (id, program_id, version_number, title, content_hash, status, repeats_forever)
values (pg_temp.id('007', 1), pg_temp.id('004', 1), 1, 'Cuatro semanas', decode(repeat('f2', 32), 'hex'), 'published', false),
       (pg_temp.id('007', 2), pg_temp.id('004', 2), 1, 'Sin fin', decode(repeat('f3', 32), 'hex'), 'published', true);
insert into planning.program_version_sessions (program_version_id, template_version_id, position, week, day)
values (pg_temp.id('007', 1), pg_temp.id('005', 1), 1, 1, 1),
       (pg_temp.id('007', 1), pg_temp.id('005', 1), 2, 4, 1),
       (pg_temp.id('007', 2), pg_temp.id('005', 1), 1, 1, 1);
select set_config('app.planning_publication', '', true);

create function pg_temp.follows(n integer, version integer, starts date, life text default 'personal') returns void
language sql as $$
  insert into planning.program_assignments (id, person_id, program_version_id, lifecycle, starts_on, timezone, assigned_at, display_order)
  values (pg_temp.id('008', n), pg_temp.id('001', n), pg_temp.id('007', version),
          life::planning.assignment_lifecycle, starts, 'America/Bogota', starts::timestamptz, 1)
$$;

create function pg_temp.trained(
  n integer, at timestamptz, movement integer default null, load numeric default null, reps integer default 5,
  status text default 'completed', planned uuid default null, in_plan boolean default true,
  unit text default 'kg', kind text default 'normal', annulled boolean default false
) returns void language plpgsql as $$
declare
  session uuid := extensions.uuid_generate_v7();
begin
  insert into execution.executed_sessions (
    id, person_id, activity_type_id, result_contract_id, contract_version, is_autonomous,
    started_at, ended_at, timezone, execution_status, validation_status,
    requested_level, achieved_level, capture_source, annulled_at, annulment_reason
  ) values (
    session, pg_temp.id('001', n), '019c0000-0000-7000-8000-000000000011',
    '019c0000-0000-7000-8000-000000000031', 1, true, at, at + interval '1 hour', 'America/Bogota',
    status::execution.execution_status,
    case when annulled then 'annulled' else 'valid' end::execution.validation_status,
    'detailed', 'detailed', 'manual',
    case when annulled then at + interval '2 hours' end, case when annulled then 'Duplicada' end);
  if movement is not null then
    insert into execution.strength_sets (
      executed_session_id, movement_id, planned_step_id, set_order, achieved_reps, load_value, load_unit_code, kind)
    values (session, pg_temp.id('002', movement), case when in_plan then pg_temp.id('006', 1) end,
            1, reps, load, unit, kind::planning.set_kind);
  end if;
  if planned is not null then
    insert into execution.planned_session_executions (planned_session_id, executed_session_id, person_id, attempt_number, is_primary)
    values (planned, session, pg_temp.id('001', n), 1, true);
  end if;
end
$$;

-- One planned session a week, Monday to Sunday, and whether she logged it at its hour.
create function pg_temp.planned(n integer, week date, logged boolean, status text default 'scheduled', day integer default 1)
returns void language plpgsql as $$
declare
  session uuid := extensions.uuid_generate_v7();
begin
  insert into planning.planned_sessions (id, assignment_id, person_id, template_version_id, scheduled_at, timezone, week_starts_on, program_day, status)
  values (session, pg_temp.id('008', n), pg_temp.id('001', n), pg_temp.id('005', 1),
          ((week + day - 1)::timestamp + interval '7 hours') at time zone 'America/Bogota', 'America/Bogota', week, day, status);
  if logged then
    perform pg_temp.trained(n, ((week + day - 1)::timestamp + interval '7 hours') at time zone 'America/Bogota', planned => session);
  end if;
end
$$;

create function pg_temp.ate(n integer, day date, kcal numeric default null) returns void language plpgsql as $$
declare
  meal uuid := extensions.uuid_generate_v7();
  item uuid := extensions.uuid_generate_v7();
begin
  insert into nutrition.meals (id, person_id, occurred_at, timezone, local_date, meal_type)
  values (meal, pg_temp.id('001', n), (day::timestamp + interval '13 hours') at time zone 'America/Bogota', 'America/Bogota', day, 'lunch');
  insert into nutrition.meal_items (id, meal_id, person_id, position, name) values (item, meal, pg_temp.id('001', n), 1, 'Almuerzo');
  if kcal is not null then
    insert into nutrition.meal_nutrient_values (meal_item_id, meal_id, person_id, nutrient_definition_id, value_numeric, unit_code)
    select item, meal, pg_temp.id('001', n), id, kcal, 'kcal' from nutrition.nutrient_definitions where code = 'energy';
  end if;
end
$$;

create function pg_temp.aims(n integer, kcal numeric, since timestamptz default '2025-01-01') returns void language sql as $$
  insert into nutrition.goal_sets (id, person_id) values (pg_temp.id('009', n), pg_temp.id('001', n));
  insert into nutrition.goal_versions (id, goal_set_id, person_id, version_number, origin, status, author_person_id, activated_at)
  values (pg_temp.id('00a', n), pg_temp.id('009', n), pg_temp.id('001', n), 1, 'self', 'active', pg_temp.id('001', n), since);
  insert into nutrition.goal_targets (goal_version_id, nutrient_definition_id, mode, exact_value, unit_code)
  select pg_temp.id('00a', n), id, 'exact', kcal, 'kcal' from nutrition.nutrient_definitions where code = 'energy'
$$;

-- What holds for her, read as the owner of the functions with her scope open and no other.
create function pg_temp.holds(n integer, rule text, at timestamptz default '2025-11-05 10:00-05', scope integer default null)
returns jsonb language plpgsql as $$
declare
  result jsonb;
begin
  perform set_config('app.actor_kind', 'assistant', true);
  perform set_config('role', 'allfit_owner', true);
  perform access_control.open_contract_scope('assistant_signals', pg_temp.id('001', coalesce(scope, n)));
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('about', signal.subject_kind, 'evidence', signal.evidence))
                            order by signal.subject_kind, signal.subject_id), '[]')
    into result
  from intelligence.signals_of(pg_temp.id('001', n), at) as signal where signal.kind = rule;
  perform access_control.close_contract_scope();
  perform set_config('role', 'postgres', true);
  return result;
end
$$;

-- ---------------------------------------------------------------------------
-- missed-sessions
-- ---------------------------------------------------------------------------

-- 1: the last two due are not logged. 2: only the last one. 3: two, and she trained after.
select pg_temp.follows(n, 2, '2025-09-01') from generate_series(1, 6) as n;
select pg_temp.planned(1, '2025-10-13', true), pg_temp.planned(1, '2025-10-20', false), pg_temp.planned(1, '2025-10-27', false);
select pg_temp.planned(2, '2025-10-13', false), pg_temp.planned(2, '2025-10-20', true), pg_temp.planned(2, '2025-10-27', false);
select pg_temp.trained(2, '2025-10-30 18:00-05');
select pg_temp.planned(3, '2025-10-20', false), pg_temp.planned(3, '2025-10-27', false);
select pg_temp.trained(3, '2025-11-03 18:00-05');
-- 4: two of this open week, which are not due. 5: two she cancelled. 6: two of a month ago.
select pg_temp.planned(4, '2025-11-03', false), pg_temp.planned(4, '2025-11-03', false, day => 2);
select pg_temp.planned(5, '2025-10-20', false, 'cancelled'), pg_temp.planned(5, '2025-10-27', false, 'cancelled');
select pg_temp.planned(6, '2025-09-29', false), pg_temp.planned(6, '2025-10-06', false);
-- 7 to 10: no plan. Seven days idle, six, twenty nine, and one who never trained.
select pg_temp.trained(7, '2025-10-29 09:00-05');
select pg_temp.trained(8, '2025-10-30 18:00-05');
select pg_temp.trained(9, '2025-10-07 09:00-05');

select is(pg_temp.holds(1, 'missed-sessions'),
  '[{"about":"training","evidence":{"missed_in_a_row":2,"days_without_training":23}}]'::jsonb,
  'T-ITL-SIGNAL-01 two due in a row not done are told, with the count');
select is(pg_temp.holds(2, 'missed-sessions'), '[]'::jsonb, 'T-ITL-SIGNAL-02 one is not');
select is(pg_temp.holds(3, 'missed-sessions'), '[]'::jsonb, 'T-ITL-SIGNAL-03 nor two when she trained after their week closed');
select is(pg_temp.holds(4, 'missed-sessions'), '[]'::jsonb, 'T-ITL-SIGNAL-04 what this week asks for is not due yet');
select is(pg_temp.holds(5, 'missed-sessions'), '[]'::jsonb, 'T-ITL-SIGNAL-05 what she cancelled never was');
select is(pg_temp.holds(6, 'missed-sessions'), '[]'::jsonb, 'T-ITL-SIGNAL-06 and two of last month are an old story');
select is(pg_temp.holds(7, 'missed-sessions'),
  '[{"about":"training","evidence":{"missed_in_a_row":0,"days_without_training":7}}]'::jsonb,
  'T-ITL-SIGNAL-07 seven days without training are told, with no plan at all');
select is(pg_temp.holds(8, 'missed-sessions'), '[]'::jsonb, 'T-ITL-SIGNAL-08 six are not');
select is(pg_temp.holds(9, 'missed-sessions'), '[]'::jsonb, 'T-ITL-SIGNAL-09 past four weeks she left, and another day is not news');
select is(pg_temp.holds(10, 'missed-sessions'), '[]'::jsonb, 'T-ITL-SIGNAL-10 whoever never trained missed nothing');

-- ---------------------------------------------------------------------------
-- stalled-progress
-- ---------------------------------------------------------------------------

-- 11: a best, then three weeks at or under it. 12: the third beats it. 13: a week off in between.
select pg_temp.trained(11, '2025-10-08 18:00-05', 1, 100), pg_temp.trained(11, '2025-10-15 18:00-05', 1, 95),
       pg_temp.trained(11, '2025-10-22 18:00-05', 1, 100), pg_temp.trained(11, '2025-10-29 18:00-05', 1, 97.5);
select pg_temp.trained(12, '2025-10-08 18:00-05', 1, 100), pg_temp.trained(12, '2025-10-15 18:00-05', 1, 95),
       pg_temp.trained(12, '2025-10-22 18:00-05', 1, 100), pg_temp.trained(12, '2025-10-29 18:00-05', 1, 102.5);
select pg_temp.trained(13, '2025-10-01 18:00-05', 1, 100), pg_temp.trained(13, '2025-10-08 18:00-05', 1, 95),
       pg_temp.trained(13, '2025-10-22 18:00-05', 1, 95), pg_temp.trained(13, '2025-10-29 18:00-05', 1, 95);
-- 14: three weeks and nothing before to beat. 15: as 11, and what would beat it does not count.
select pg_temp.trained(14, '2025-10-15 18:00-05', 1, 95), pg_temp.trained(14, '2025-10-22 18:00-05', 1, 95),
       pg_temp.trained(14, '2025-10-29 18:00-05', 1, 95);
select pg_temp.trained(15, '2025-10-08 18:00-05', 1, 100), pg_temp.trained(15, '2025-10-15 18:00-05', 1, 95),
       pg_temp.trained(15, '2025-10-22 18:00-05', 1, 95), pg_temp.trained(15, '2025-10-29 18:00-05', 1, 95),
       pg_temp.trained(15, '2025-10-30 18:00-05', 1, 150, kind => 'warmup'),
       pg_temp.trained(15, '2025-10-30 19:00-05', 1, 90, 20),
       pg_temp.trained(15, '2025-10-31 18:00-05', 1, 150, annulled => true),
       pg_temp.trained(15, '2025-10-31 19:00-05', 1, 150, status => 'abandoned'),
       pg_temp.trained(15, '2025-11-01 18:00-05', 1, 200, unit => 'lb');

select is(pg_temp.holds(11, 'stalled-progress') #> '{0,evidence}',
  '{"to_beat_kg":116.67,"best_e1rm_kg":[{"value":110.83,"week_starts_on":"2025-10-13"},
    {"value":116.67,"week_starts_on":"2025-10-20"},{"value":113.75,"week_starts_on":"2025-10-27"}]}'::jsonb,
  'T-ITL-SIGNAL-11 three weeks training a movement without beating the best before them');
select is(pg_temp.holds(12, 'stalled-progress'), '[]'::jsonb, 'T-ITL-SIGNAL-12 beating it in the third is progress');
select is(pg_temp.holds(13, 'stalled-progress'), '[]'::jsonb, 'T-ITL-SIGNAL-13 a week without the movement breaks the row');
select is(pg_temp.holds(14, 'stalled-progress'), '[]'::jsonb, 'T-ITL-SIGNAL-14 with nothing before there is nothing to beat');
select is(jsonb_array_length(pg_temp.holds(15, 'stalled-progress')), 1,
  'T-ITL-SIGNAL-15 a warm-up, twenty repetitions, an annulled, an abandoned and pounds taken as kilograms beat nothing');
select is(pg_temp.holds(11, 'stalled-progress', '2025-11-12 10:00-05'), '[]'::jsonb,
  'T-ITL-SIGNAL-16 and a movement she left two weeks ago is not stalled');

-- ---------------------------------------------------------------------------
-- performance-drop
-- ---------------------------------------------------------------------------

-- 17: a lift of her plan, four weeks, ten per cent down. 18: nine. 19: not in her plan. 20: three weeks.
select pg_temp.trained(17, '2025-10-08 18:00-05', 1, 100), pg_temp.trained(17, '2025-10-15 18:00-05', 1, 98),
       pg_temp.trained(17, '2025-10-22 18:00-05', 1, 99), pg_temp.trained(17, '2025-10-29 18:00-05', 1, 90);
select pg_temp.trained(18, '2025-10-08 18:00-05', 1, 100), pg_temp.trained(18, '2025-10-15 18:00-05', 1, 98),
       pg_temp.trained(18, '2025-10-22 18:00-05', 1, 99), pg_temp.trained(18, '2025-10-29 18:00-05', 1, 91);
select pg_temp.trained(19, '2025-10-08 18:00-05', 2, 100, in_plan => false), pg_temp.trained(19, '2025-10-15 18:00-05', 2, 98, in_plan => false),
       pg_temp.trained(19, '2025-10-22 18:00-05', 2, 99, in_plan => false), pg_temp.trained(19, '2025-10-29 18:00-05', 2, 80, in_plan => false);
select pg_temp.trained(20, '2025-10-15 18:00-05', 1, 100), pg_temp.trained(20, '2025-10-22 18:00-05', 1, 99),
       pg_temp.trained(20, '2025-10-29 18:00-05', 1, 80);
-- 21: the last two abandoned. 22: one, and then a finished one.
select pg_temp.trained(21, '2025-10-28 18:00-05'), pg_temp.trained(21, '2025-10-31 18:00-05', status => 'abandoned'),
       pg_temp.trained(21, '2025-11-03 18:00-05', status => 'abandoned');
select pg_temp.trained(22, '2025-10-31 18:00-05', status => 'abandoned'), pg_temp.trained(22, '2025-11-03 18:00-05', status => 'abandoned'),
       pg_temp.trained(22, '2025-11-04 18:00-05');

select is(pg_temp.holds(17, 'performance-drop'),
  '[{"about":"movement","evidence":{"drop":0.100,"best_e1rm_kg":116.67,"latest_e1rm_kg":105.00}}]'::jsonb,
  'T-ITL-SIGNAL-17 a tenth less in a lift of her plan is a drop');
select is(pg_temp.holds(18, 'performance-drop'), '[]'::jsonb, 'T-ITL-SIGNAL-18 nine per cent is not');
select is(pg_temp.holds(19, 'performance-drop'), '[]'::jsonb, 'T-ITL-SIGNAL-19 nor a lift her plan does not ask for');
select is(pg_temp.holds(20, 'performance-drop'), '[]'::jsonb, 'T-ITL-SIGNAL-20 nor one she trained three of the six weeks');
select is(pg_temp.holds(21, 'performance-drop'),
  '[{"about":"training","evidence":{"abandoned_in_a_row":2}}]'::jsonb,
  'T-ITL-SIGNAL-21 two sessions in a row left half done are told');
select is(pg_temp.holds(22, 'performance-drop'), '[]'::jsonb, 'T-ITL-SIGNAL-22 and finishing one ends it');

-- ---------------------------------------------------------------------------
-- progress
-- ---------------------------------------------------------------------------

-- 23: a record two days ago. 24: the same nine days ago.
select pg_temp.trained(23, '2025-10-20 18:00-05', 1, 100), pg_temp.trained(23, '2025-11-03 18:00-05', 1, 105);
select pg_temp.trained(24, '2025-10-20 18:00-05', 1, 100), pg_temp.trained(24, '2025-10-27 09:00-05', 1, 105);
-- 25: four closed weeks kept. 26: one of them half kept.
select pg_temp.follows(25, 2, '2025-09-01'), pg_temp.follows(26, 2, '2025-09-01');
select pg_temp.planned(25, week, true)
from unnest(array['2025-10-06', '2025-10-13', '2025-10-20', '2025-10-27']::date[]) as week;
select pg_temp.planned(26, week, true)
from unnest(array['2025-10-06', '2025-10-13', '2025-10-20', '2025-10-27']::date[]) as week;
select pg_temp.planned(26, '2025-10-20', false, day => 3);
-- 27: six of her last seven days on the goal, and one away.
select pg_temp.aims(27, 2000);
select pg_temp.ate(27, '2025-11-05'::date - back, case when back = 3 then 3000 else 2100 end) from generate_series(1, 7) as back;

select is(pg_temp.holds(23, 'progress'),
  '[{"about":"movement","evidence":{"e1rm_kg":122.50,"previous_e1rm_kg":116.67}}]'::jsonb,
  'T-ITL-SIGNAL-23 a record of this week is good news, with what it beat');
select is(pg_temp.holds(24, 'progress'), '[]'::jsonb, 'T-ITL-SIGNAL-24 one of nine days ago is not news');
select is(pg_temp.holds(25, 'progress'), '[{"about":"training","evidence":{"weeks_kept":4}}]'::jsonb,
  'T-ITL-SIGNAL-25 four weeks doing all that was due');
select is(pg_temp.holds(26, 'progress'), '[]'::jsonb, 'T-ITL-SIGNAL-26 a session missing in one of them is not');
select is(pg_temp.holds(27, 'progress'),
  '[{"about":"nutrition","evidence":{"of_days":7,"days_on_goal":6}}]'::jsonb,
  'T-ITL-SIGNAL-27 six days of seven on her nutrition goal');

-- ---------------------------------------------------------------------------
-- nutrition-gap
-- ---------------------------------------------------------------------------

-- 28: a week writing and three days of silence. 29: two days. 30: wrote twice and stopped.
select pg_temp.ate(28, '2025-11-05'::date - back) from generate_series(4, 10) as back;
select pg_temp.ate(29, '2025-11-05'::date - back) from generate_series(3, 10) as back;
select pg_temp.ate(30, '2025-11-05'::date - back) from generate_series(4, 5) as back;
-- 31: four days a fifth over the goal. 32: three. 33: four, with a goal set yesterday. 34: a tenth over.
select pg_temp.aims(31, 2000), pg_temp.aims(32, 2000), pg_temp.aims(33, 2000, '2025-11-04 08:00-05'), pg_temp.aims(34, 2000);
select pg_temp.ate(31, '2025-11-05'::date - back, case when back <= 4 then 2400 else 2000 end) from generate_series(1, 7) as back;
select pg_temp.ate(32, '2025-11-05'::date - back, case when back <= 3 then 2400 else 2000 end) from generate_series(1, 7) as back;
select pg_temp.ate(33, '2025-11-05'::date - back, 2400) from generate_series(1, 7) as back;
select pg_temp.ate(34, '2025-11-05'::date - back, 2200) from generate_series(1, 7) as back;

select is(pg_temp.holds(28, 'nutrition-gap') #> '{0,evidence,days_not_logged}', '3'::jsonb,
  'T-ITL-SIGNAL-28 three days without writing a meal, after doing it every day');
select is(pg_temp.holds(29, 'nutrition-gap'), '[]'::jsonb, 'T-ITL-SIGNAL-29 two are not');
select is(pg_temp.holds(30, 'nutrition-gap'), '[]'::jsonb, 'T-ITL-SIGNAL-30 nor is it a habit to have done it twice');
select is(pg_temp.holds(31, 'nutrition-gap') #> '{0,evidence,days_away}', '4'::jsonb,
  'T-ITL-SIGNAL-31 four of seven days away from her goal');
select is(pg_temp.holds(32, 'nutrition-gap'), '[]'::jsonb, 'T-ITL-SIGNAL-32 three are not');
select is(pg_temp.holds(33, 'nutrition-gap'), '[]'::jsonb, 'T-ITL-SIGNAL-33 a day is compared with the goal she had that day');
select is(pg_temp.holds(34, 'nutrition-gap'), '[]'::jsonb, 'T-ITL-SIGNAL-34 and a tenth over is within reach of it');

-- ---------------------------------------------------------------------------
-- plan-ending
-- ---------------------------------------------------------------------------

-- 35: the fourth week ends on Sunday 9. 36: a week later. 37: repeats forever. 38: over.
select pg_temp.follows(35, 1, '2025-10-15'), pg_temp.follows(36, 1, '2025-10-20'),
       pg_temp.follows(37, 2, '2025-10-15'), pg_temp.follows(38, 1, '2025-10-15', 'ended');

select is(pg_temp.holds(35, 'plan-ending'),
  '[{"about":"assignment","evidence":{"ends_on":"2025-11-09","days_left":4}}]'::jsonb,
  'T-ITL-SIGNAL-35 a plan with a week or less ahead, by the last week it has');
select is(
  jsonb_build_array(pg_temp.holds(36, 'plan-ending'), pg_temp.holds(37, 'plan-ending'), pg_temp.holds(38, 'plan-ending')),
  '[[],[],[]]'::jsonb,
  'T-ITL-SIGNAL-36 not one with more, nor one that repeats forever, nor one that ended');

-- ---------------------------------------------------------------------------
-- Who can be read, and the thresholds
-- ---------------------------------------------------------------------------

select is(
  jsonb_build_array(pg_temp.holds(1, 'missed-sessions', scope => 2), pg_temp.holds(11, 'stalled-progress', scope => 2),
    pg_temp.holds(28, 'nutrition-gap', scope => 2), pg_temp.holds(31, 'nutrition-gap', scope => 2),
    pg_temp.holds(35, 'plan-ending', scope => 2)),
  '[[],[],[],[],[]]'::jsonb,
  'T-ITL-SIGNAL-37 with the scope open for somebody else nothing of hers is read');

insert into intelligence.signal_rules (kind, version, parameter, value)
select kind, 2, parameter, case parameter when 'days_left' then 3 else value end
from intelligence.signal_rules where kind = 'plan-ending' and version = 1;
select is(pg_temp.holds(35, 'plan-ending'), '[]'::jsonb,
  'T-ITL-SIGNAL-38 publishing another version of a rule changes it, with no deploy');

select * from finish();
rollback;
