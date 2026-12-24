-- What the assistant reads to write about a signal (ADR-057, decisions 1 and 7).
--
-- A run says which signal it answers and for whom. From there three reads give worked-out
-- figures, and the model gets nothing the service did not get here:
--
--   · `read_signal`, the context of the draft: the movement, the step of the plan, the last
--     weeks, what she declared and the language and unit of whoever reads.
--   · `read_adherence` and `read_nutrition_days`, for when the model asks for more.
--
-- **A professional gets what they could open themselves.** A figure is a sum over sessions
-- they may not all see, so it goes only when they see every session behind it, the same
-- test the gate applies (`intelligence.is_shared`). A day against its goal needs both
-- permissions of nutrition: what she eats and what she aims at.
--
-- **No words somebody typed.** A movement of the catalogue travels by its name; one that a
-- person or a gym wrote has none here. Of a discomfort, only its kind and its area.
--
-- **A step whose sets differ among themselves is left out.** One number for all of them
-- would flatten what its author wrote, so there is nothing to propose about it.
--
-- Every read is a line in her access log, refused or not. Nothing runs these yet. Additive.

set lock_timeout = '5s';
set statement_timeout = '60s';

-- ---------------------------------------------------------------------------
-- The run says which signal it answers
-- ---------------------------------------------------------------------------

alter table intelligence.runs add column signal_id uuid;
alter table intelligence.runs
  add constraint ck_runs_signal check (signal_id is null or capability = 'signal-response'),
  -- A signal goes with the consent and after a year; what it cost stays.
  add constraint fk_runs_signal foreign key (signal_id) references intelligence.signals (id) on delete set null;
create unique index uidx_runs_signal_recipient
  on intelligence.runs (signal_id, relationship_id, recipient_membership_id) nulls not distinct
  where signal_id is not null;

create or replace function intelligence.reject_run_rewrite()
returns trigger
language plpgsql
set search_path = pg_catalog
as $function$
begin
  if tg_op = 'UPDATE'
     and new.id = old.id and new.capability = old.capability
     and new.actor_person_id is not distinct from old.actor_person_id
     and new.subject_person_id = old.subject_person_id
     and new.relationship_id is not distinct from old.relationship_id
     and new.recipient_membership_id is not distinct from old.recipient_membership_id
     and new.contract = old.contract
     and new.week_starts_on is not distinct from old.week_starts_on
     and new.started_at = old.started_at then
    if old.outcome is null and new.outcome is not null
       and new.signal_id is not distinct from old.signal_id then
      return new;
    end if;
    -- Its signal was deleted: the run lets go of it and of nothing else.
    if old.signal_id is not null and new.signal_id is null
       and new.outcome is not distinct from old.outcome
       and new.finished_at is not distinct from old.finished_at
       and new.model is not distinct from old.model
       and new.input_tokens is not distinct from old.input_tokens
       and new.output_tokens is not distinct from old.output_tokens then
      return new;
    end if;
  end if;
  raise exception 'intelligence.runs keeps what happened: a run only ends, once'
    using errcode = '42501';
end
$function$;

-- ---------------------------------------------------------------------------
-- What the scope of her signals shows besides
-- ---------------------------------------------------------------------------

-- The steps, the sets and the targets follow the version they belong to.
create policy session_template_versions_select_signals on planning.session_template_versions
  for select to allfit_owner
  using (exists (
    select 1 from planning.planned_sessions as session
    where session.template_version_id = session_template_versions.id
      and session.person_id = (select access_control.contract_scope('assistant_signals')::uuid)));
create policy prescription_revisions_select_signals on planning.prescription_revisions
  for select to allfit_owner
  using (person_id = (select access_control.contract_scope('assistant_signals')::uuid));
create policy movements_select_signals on catalog.movements
  for select to allfit_owner
  using (content_scope = 'global' and status <> 'draft'
         and (select access_control.contract_scope('assistant_signals')) is not null);
create policy muscles_select_signals on catalog.muscles
  for select to allfit_owner
  using ((select access_control.contract_scope('assistant_signals')) is not null);
-- Which fields a permission opens, as it already sees which permission it is.
create policy scope_resource_rules_select_assistant on privacy.scope_resource_rules
  for select to allfit_owner
  using ((select access_control.actor_kind() = 'assistant') and exists (
    select 1 from privacy.scope_definitions as definition
    where definition.id = scope_resource_rules.scope_definition_id and definition.status = 'published'));

-- ---------------------------------------------------------------------------
-- The figures
-- ---------------------------------------------------------------------------

/* The best set of a movement in each week, by the same estimate the rules compare. */
create function intelligence.weekly_top_sets(p_person_id uuid, p_movement_id uuid, p_now timestamptz, p_weeks integer)
returns table (week date, load_kg numeric, reps integer, rpe numeric, e1rm_kg numeric)
language sql
stable
set search_path = pg_catalog
as $function$
  select distinct on (lifted.week) lifted.week, round(lifted.load_kg, 2), lifted.reps, lifted.rpe, round(lifted.e1rm, 2)
  from (
    select (date_trunc('week', session.started_at at time zone session.timezone))::date as week,
           sets.load_value * unit.to_canonical_factor as load_kg, sets.achieved_reps as reps, sets.rpe,
           sets.load_value * unit.to_canonical_factor * (1 + sets.achieved_reps / 30.0) as e1rm
    from execution.executed_sessions as session
    join execution.strength_sets as sets on sets.executed_session_id = session.id
    join catalog.units as unit on unit.code = sets.load_unit_code and unit.dimension = 'mass'
    where session.person_id = p_person_id
      and session.execution_status = 'completed'
      and session.validation_status <> 'annulled'
      and session.annulled_at is null
      and session.started_at between p_now - make_interval(weeks => p_weeks + 1) and p_now
      and sets.movement_id = p_movement_id
      and sets.kind <> 'warmup'
      and sets.load_value > 0
      and sets.achieved_reps between 1 and 12
  ) as lifted
  where lifted.week > (date_trunc('week', p_now at time zone intelligence.person_timezone(p_person_id, p_now)))::date - 7 * p_weeks
  order by lifted.week, lifted.e1rm desc, lifted.load_kg desc
$function$;

/* Planned and done in each closed week; for a professional, of the programmes they manage. */
create function intelligence.adherence_weeks(p_person_id uuid, p_relationship_id uuid, p_now timestamptz, p_weeks integer)
returns table (week date, planned integer, done integer)
language sql
stable
set search_path = pg_catalog
as $function$
  select session.week, count(*)::integer, (count(*) filter (where session.logged))::integer
  from execution.due_sessions(p_person_id, p_now, p_weeks + 2) as session
  where session.due and session.week > session.closes - 7 * p_weeks
    and (p_relationship_id is null or exists (
      select 1 from planning.assignment_management_periods as managed
      where managed.assignment_id = session.assignment_id
        and managed.relationship_id = p_relationship_id and managed.ended_at is null))
  group by session.week
  order by session.week
$function$;

/* Each logged day against what the rule judges: energy when the goal has it, or all of it. */
create function intelligence.nutrition_totals(p_person_id uuid, p_now timestamptz, p_days integer)
returns table (day date, nutrient text, unit text, total numeric, goal_least numeric, goal_most numeric, away boolean)
language sql
stable
set search_path = pg_catalog
as $function$
  with zone as (
    select intelligence.person_timezone(p_person_id, p_now) as name
  )
  select meal.local_date, nutrient.code, nutrient.canonical_unit_code, round(sum(value.value_numeric), 1),
         coalesce(goal.minimum_value, goal.exact_value), coalesce(goal.maximum_value, goal.exact_value),
         coalesce(sum(value.value_numeric) < coalesce(goal.minimum_value, goal.exact_value)
                  * (1 - intelligence.rule_value('nutrition-gap', 'tolerance')), false)
         or coalesce(sum(value.value_numeric) > coalesce(goal.maximum_value, goal.exact_value)
                  * (1 + intelligence.rule_value('nutrition-gap', 'tolerance')), false)
  from zone
  join nutrition.goal_versions as version
    on version.person_id = p_person_id and version.status = 'active' and version.activated_at <= p_now
  join nutrition.goal_targets as goal on goal.goal_version_id = version.id
  join nutrition.nutrient_definitions as nutrient
    on nutrient.id = goal.nutrient_definition_id and nutrient.canonical_unit_code = goal.unit_code
  join nutrition.meals as meal
    on meal.person_id = p_person_id
   and meal.local_date between (p_now at time zone zone.name)::date - p_days and (p_now at time zone zone.name)::date - 1
   and meal.local_date >= (version.activated_at at time zone zone.name)::date
  join nutrition.meal_nutrient_values as value
    on value.meal_id = meal.id and value.nutrient_definition_id = nutrient.id
  where nutrient.code = 'energy' or not exists (
    select 1 from nutrition.goal_targets as other
    join nutrition.nutrient_definitions as energy on energy.id = other.nutrient_definition_id and energy.code = 'energy'
    where other.goal_version_id = version.id)
  group by meal.local_date, nutrient.code, nutrient.canonical_unit_code,
           goal.minimum_value, goal.maximum_value, goal.exact_value
  order by meal.local_date desc, nutrient.code
$function$;

/*
 * The step she trains a movement with: the next session that has it or, with none ahead,
 * the last. Null when its working sets differ, because one number would not say them.
 */
create function intelligence.current_step(p_person_id uuid, p_relationship_id uuid, p_movement_id uuid, p_now timestamptz)
returns table (
  planned_step_id uuid, assignment_id uuid, template_version_id uuid,
  sets integer, reps integer, load_value numeric, load_unit text
)
language plpgsql
stable
set search_path = pg_catalog
as $function$
#variable_conflict use_column
declare
  step record;
  target jsonb;
  prescribed jsonb;
begin
  select found.id, found.assignment_id, found.template_version_id into step
  from (
    select planned.id, session.assignment_id, planned.template_version_id, session.scheduled_at, planned.position
    from planning.planned_sessions as session
    join planning.program_assignments as assignment on assignment.id = session.assignment_id
    join planning.planned_steps as planned on planned.template_version_id = session.template_version_id
    where session.person_id = p_person_id
      and session.status <> 'cancelled'
      and session.scheduled_at > p_now - interval '4 weeks'
      and planned.movement_id = p_movement_id
      and case when p_relationship_id is null then assignment.lifecycle = 'personal'
          else assignment.lifecycle = 'active' and exists (
            select 1 from planning.assignment_management_periods as managed
            where managed.assignment_id = assignment.id
              and managed.relationship_id = p_relationship_id and managed.ended_at is null) end
  ) as found
  order by (found.scheduled_at >= p_now) desc,
           case when found.scheduled_at >= p_now then found.scheduled_at end,
           found.scheduled_at desc, found.position
  limit 1;
  if step.id is null then
    return;
  end if;

  select planning.effective_target(step.assignment_id, step.id, jsonb_build_object(
           'target_sets', summary.target_sets, 'target_reps', summary.target_reps,
           'target_load_value', summary.target_load_value, 'target_load_unit_code', summary.target_load_unit_code))
    into target
  from planning.strength_targets as summary where summary.planned_step_id = step.id;
  select planning.effective_sets(step.assignment_id, step.id, jsonb_agg(jsonb_build_object(
           'set_order', one.set_order, 'kind', one.kind, 'target_reps', one.target_reps,
           'target_load_value', one.target_load_value, 'target_load_unit_code', one.target_load_unit_code)
           order by one.set_order))
    into prescribed
  from planning.planned_sets as one where one.planned_step_id = step.id;

  if prescribed is not null then
    if (select count(distinct one - 'set_order') filter (where one ->> 'kind' <> 'warmup') <> 1
        from jsonb_array_elements(prescribed) as one) then
      return;
    end if;
    select jsonb_build_object('target_sets', count(*)) || (min((one - 'set_order')::text))::jsonb into target
    from jsonb_array_elements(prescribed) as one where one ->> 'kind' <> 'warmup';
    if target ->> 'kind' <> 'normal' then
      return;
    end if;
  end if;
  if target is null then
    return;
  end if;

  return query select step.id, step.assignment_id, step.template_version_id,
    (target ->> 'target_sets')::integer, (target ->> 'target_reps')::integer,
    (target ->> 'target_load_value')::numeric, target ->> 'target_load_unit_code';
end
$function$;

-- ---------------------------------------------------------------------------
-- What may be opened, and its line in her log
-- ---------------------------------------------------------------------------

/* Whether this run may read a category for its recipient. What is hers needs no permission. */
create function intelligence.open_category(p_relationship_id uuid, p_scope_code text, p_resource text)
returns boolean
language plpgsql
set search_path = pg_catalog
as $function$
declare
  held record;
begin
  if p_relationship_id is null then
    perform privacy.log_assistant_access_event(null, null, null, null, p_resource, 'allowed');
    return true;
  end if;
  if not access_control.can_access(p_relationship_id, p_scope_code, 'read') then
    perform privacy.log_assistant_access_event(p_relationship_id, null, null, null, p_resource, 'denied');
    return false;
  end if;
  select * into held from execution.shared_category(p_relationship_id, p_scope_code);
  perform privacy.log_assistant_access_event(
    p_relationship_id, held.grant_id, p_scope_code, held.scope_version, p_resource, 'allowed');
  return true;
end
$function$;

/* Whether every session of the last weeks is one the recipient sees. */
create function intelligence.sees_every_session(p_person_id uuid, p_relationship_id uuid, p_now timestamptz)
returns boolean
language plpgsql
stable
set search_path = pg_catalog
as $function$
declare
  about intelligence.signals;
begin
  if p_relationship_id is null then
    return true;
  end if;
  about.subject_person_id := p_person_id;
  about.subject_kind := 'movement';
  return intelligence.is_shared(about, p_relationship_id, p_now);
end
$function$;

-- ---------------------------------------------------------------------------
-- The three reads
-- ---------------------------------------------------------------------------

create function intelligence.read_adherence(p_run_id uuid, p_weeks integer)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  reading record;
  right_now timestamptz := clock_timestamp();
  document jsonb := jsonb_build_object('outcome', 'not_available');
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
begin
  select * into reading from intelligence.require_open_run(p_run_id);
  if p_weeks is null or p_weeks not between 1 and 8 then
    raise exception 'adherence is read over 1 to 8 weeks' using errcode = '22023';
  end if;
  perform access_control.open_contract_scope('assistant_signals', reading.subject_person_id);
  if intelligence.open_category(reading.relationship_id, 'relationship_training', 'planning.planned_sessions')
     and intelligence.sees_every_session(reading.subject_person_id, reading.relationship_id, right_now) then
    select jsonb_build_object('outcome', 'found', 'weeks', coalesce(jsonb_agg(to_jsonb(seen) order by seen.week), '[]'))
      into document
    from intelligence.adherence_weeks(reading.subject_person_id, reading.relationship_id, right_now, p_weeks) as seen;
  end if;
  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
  return document;
end
$function$;

create function intelligence.read_nutrition_days(p_run_id uuid, p_days integer)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  reading record;
  eats boolean;
  aims boolean;
  document jsonb := jsonb_build_object('outcome', 'not_available');
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
begin
  select * into reading from intelligence.require_open_run(p_run_id);
  if p_days is null or p_days not between 1 and 14 then
    raise exception 'nutrition is read over 1 to 14 days' using errcode = '22023';
  end if;
  perform access_control.open_contract_scope('assistant_signals', reading.subject_person_id);
  eats := intelligence.open_category(reading.relationship_id, 'nutrition_intake', 'nutrition.meals');
  aims := intelligence.open_category(reading.relationship_id, 'nutrition_guidance', 'nutrition.goal_versions');
  if eats and aims then
    select jsonb_build_object('outcome', 'found', 'days', coalesce(jsonb_agg(to_jsonb(eaten)), '[]'))
      into document
    from intelligence.nutrition_totals(reading.subject_person_id, clock_timestamp(), p_days) as eaten;
  end if;
  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
  return document;
end
$function$;

/* The context of a draft. `over` when the signal is gone: there is nothing left to say. */
create function intelligence.read_signal(p_run_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  reading record;
  right_now timestamptz := clock_timestamp();
  answering uuid;
  membership uuid;
  person uuid;
  signal intelligence.signals;
  trains boolean := false;
  readable boolean;
  movement jsonb;
  step record;
  program record;
  document jsonb;
  definition uuid;
  preferences record;
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
begin
  select * into reading from intelligence.require_open_run(p_run_id);
  person := reading.subject_person_id;
  select run.signal_id, run.recipient_membership_id into answering, membership
  from intelligence.runs as run where run.id = p_run_id;

  perform access_control.open_contract_scope('assistant_signals', person);
  select known.* into signal from intelligence.signals as known
  where known.id = answering and known.subject_person_id = person and known.closed_at is null;
  if signal.id is null then
    perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
    return jsonb_build_object('outcome', 'over');
  end if;

  -- What she trained, unless the signal is about her meals and that is not shared.
  if intelligence.open_category(reading.relationship_id, 'relationship_training', 'execution.executed_sessions') then
    trains := intelligence.sees_every_session(person, reading.relationship_id, right_now);
    if reading.relationship_id is not null
       and access_control.can_access(reading.relationship_id, 'prior_training_history', 'read') then
      perform intelligence.open_category(reading.relationship_id, 'prior_training_history', 'execution.executed_sessions');
    end if;
  end if;
  if signal.subject_kind = 'nutrition' then
    readable := intelligence.open_category(reading.relationship_id, 'nutrition_intake', 'nutrition.meals');
    readable := intelligence.open_category(reading.relationship_id, 'nutrition_guidance', 'nutrition.goal_versions') and readable;
  else
    readable := trains and (reading.relationship_id is null
                            or intelligence.is_shared(signal, reading.relationship_id, right_now));
  end if;
  if not readable then
    perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
    return jsonb_build_object('outcome', 'not_available');
  end if;

  if signal.subject_kind = 'movement' then
    -- One that somebody wrote is not visible here: it has no name to travel.
    select jsonb_build_object('name', known.name, 'muscles', coalesce((
      select jsonb_agg(muscle.code order by muscle.code)
      from catalog.movement_muscles as works join catalog.muscles as muscle on muscle.id = works.muscle_id
      where works.movement_id = known.id), '[]'))
      into movement
    from catalog.movements as known where known.id = signal.subject_id and known.content_scope = 'global';
  end if;
  -- With no movement it answers no row, and `step` still has its columns.
  select * into step from intelligence.current_step(person, reading.relationship_id,
    case when signal.subject_kind = 'movement' then signal.subject_id end, right_now);

  select assignment.id, assignment.starts_on, assignment.program_version_id, version.repeats_forever,
         (right_now at time zone assignment.timezone)::date as today,
         (date_trunc('week', assignment.starts_on::timestamp))::date as first_monday
    into program
  from planning.program_assignments as assignment
  join planning.program_versions as version on version.id = assignment.program_version_id
  where trains and assignment.person_id = person
    and assignment.lifecycle in ('personal', 'active')
    and (reading.relationship_id is null or exists (
      select 1 from planning.assignment_management_periods as managed
      where managed.assignment_id = assignment.id
        and managed.relationship_id = reading.relationship_id and managed.ended_at is null))
  order by (assignment.id = signal.subject_id) desc,
           (signal.subject_kind = 'movement' and assignment.id = step.assignment_id) desc nulls last,
           assignment.assigned_at desc
  limit 1;

  document := jsonb_build_object(
    'outcome', 'found',
    'signal', jsonb_build_object('kind', signal.kind, 'about', signal.subject_kind, 'evidence', signal.evidence),
    'recipient', case when reading.relationship_id is null then 'self' else 'professional' end,
    'accompanied', reading.relationship_id is not null or exists (select 1 from intelligence.recipients_of(person)),
    'today', (right_now at time zone intelligence.person_timezone(person, right_now))::date,
    'movement', movement);

  if signal.subject_kind = 'movement' then
    document := document || jsonb_build_object(
      'step', case when step.planned_step_id is not null then jsonb_build_object(
        'planned_step_id', step.planned_step_id, 'assignment_id', step.assignment_id,
        'sets', step.sets, 'reps', step.reps, 'load_value', step.load_value, 'load_unit', step.load_unit,
        'changed_days_ago', (
          select floor(extract(epoch from right_now - max(changed.at)) / 86400)::integer
          from (
            select revision.created_at as at from planning.prescription_revisions as revision
            where revision.assignment_id = step.assignment_id and revision.planned_step_id = step.planned_step_id
              and revision.override_kind in ('target_load', 'target_reps', 'target_sets')
            union all
            -- She edits her routine by publishing it again.
            select version.published_at from planning.session_template_versions as version
            where version.id = step.template_version_id and version.version_number > 1
          ) as changed)) end,
      'weekly_top_sets', (
        select coalesce(jsonb_agg(to_jsonb(best) order by best.week), '[]')
        from intelligence.weekly_top_sets(person, signal.subject_id, right_now, 8) as best));
  end if;

  if signal.subject_kind = 'nutrition' then
    document := document || jsonb_build_object('nutrition_days', (
      select coalesce(jsonb_agg(to_jsonb(eaten)), '[]') from intelligence.nutrition_totals(person, right_now, 7) as eaten));
  end if;

  if trains then
    document := document || jsonb_build_object(
      'weeks', (
        select coalesce(jsonb_agg(to_jsonb(seen) order by seen.week), '[]')
        from intelligence.adherence_weeks(person, reading.relationship_id, right_now, 4) as seen),
      -- Between sessions, and from the last one to now.
      'longest_break_days', (
        select max(floor(extract(epoch from pause.until - pause.since) / 86400))::integer
        from (
          select session.started_at as since,
                 coalesce(lead(session.started_at) over (order by session.started_at), right_now) as until
          from execution.executed_sessions as session
          where session.person_id = person and session.execution_status = 'completed'
            and session.validation_status <> 'annulled' and session.annulled_at is null
            and session.started_at between right_now - interval '10 weeks' and right_now
        ) as pause
        where pause.until > right_now - interval '4 weeks'),
      'program', case when program.id is not null then jsonb_build_object(
        'weeks_done', greatest((program.today - program.starts_on) / 7, 0),
        'sessions_left', case when not program.repeats_forever then (
          select greatest(count(*) - (
            select count(*) from execution.due_sessions(person, right_now, 1) as session
            where session.assignment_id = program.id and session.logged and session.week > session.closes), 0)
          from planning.program_version_sessions as composed
          where composed.program_version_id = program.program_version_id
            and composed.week > (program.today - program.first_monday) / 7) end) end);
  end if;

  if reading.relationship_id is null
     or access_control.can_access(reading.relationship_id, 'relationship_training', 'read') then
    select shared.scope_definition_id into definition
    from identity.shared_scope(reading.relationship_id, 'relationship_training') as shared;
    perform intelligence.open_category(reading.relationship_id, 'relationship_training', 'identity.fitness_profile_claims');
    if reading.relationship_id is null
       or privacy.scope_allows(definition, 'identity.fitness_profile_claims', 'value_text') then
      document := document || jsonb_build_object('profile', (
        select coalesce(jsonb_object_agg(declared.attribute_code, declared.answers), '{}')
        from (
          select claim.attribute_code, jsonb_agg(claim.value_text order by claim.value_text) as answers
          from identity.fitness_profile_claims as claim
          where claim.person_id = person and claim.valid_to is null and claim.value_text is not null
            and claim.provenance = 'person_declared'
          group by claim.attribute_code
        ) as declared));
    end if;
  end if;

  if intelligence.open_category(reading.relationship_id, 'health_context', 'identity.health_context_claims') then
    select shared.scope_definition_id into definition
    from identity.shared_scope(reading.relationship_id, 'health_context') as shared;
    if reading.relationship_id is null
       or (privacy.scope_allows(definition, 'identity.health_context_claims', 'context_type')
           and privacy.scope_allows(definition, 'identity.health_context_claims', 'body_area')) then
      document := document || jsonb_build_object('discomforts', (
        select coalesce(jsonb_agg(distinct jsonb_build_object('type', claim.context_type, 'area', claim.body_area)), '[]')
        from identity.health_context_claims as claim
        where claim.person_id = person and claim.valid_from <= right_now
          and (claim.valid_to is null or claim.valid_to > right_now)));
    end if;
  end if;

  perform access_control.open_contract_scope('notice_recipient', case when membership is null then person else (
    select professional.person_id from organizations.organization_memberships as professional
    where professional.id = membership) end);
  select chosen.locale, chosen.mass_unit into preferences
  from identity.person_preferences as chosen
  where chosen.person_id::text = access_control.contract_scope('notice_recipient');
  document := document || jsonb_build_object(
    'language', coalesce(preferences.locale, 'es'), 'mass_unit', coalesce(preferences.mass_unit, 'kg'));

  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
  return document;
end
$function$;

do $owners$
declare
  routine regprocedure;
begin
  foreach routine in array array[
    'intelligence.weekly_top_sets(uuid, uuid, timestamptz, integer)',
    'intelligence.adherence_weeks(uuid, uuid, timestamptz, integer)',
    'intelligence.nutrition_totals(uuid, timestamptz, integer)',
    'intelligence.current_step(uuid, uuid, uuid, timestamptz)',
    'intelligence.open_category(uuid, text, text)',
    'intelligence.sees_every_session(uuid, uuid, timestamptz)',
    'intelligence.read_adherence(uuid, integer)',
    'intelligence.read_nutrition_days(uuid, integer)',
    'intelligence.read_signal(uuid)']::regprocedure[] loop
    execute format('alter function %s owner to allfit_owner', routine);
    execute format('revoke all on function %s from public, allfit_api, allfit_assistant', routine);
  end loop;
end
$owners$;
grant execute on function intelligence.read_adherence(uuid, integer) to allfit_assistant;
grant execute on function intelligence.read_nutrition_days(uuid, integer) to allfit_assistant;
grant execute on function intelligence.read_signal(uuid) to allfit_assistant;
