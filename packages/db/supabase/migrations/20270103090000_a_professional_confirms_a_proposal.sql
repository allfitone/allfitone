-- HU-STUDIO-093 and HU-STUDIO-094 — the professional a proposal was written for confirms it
-- (ADR-057, decision 10; OP-ITL-009).
--
-- Until now he could read a proposal and say no. Saying yes changes something of hers, and
-- it changes it the way he would by hand: a proposed adjustment enters her plan through the
-- rules of OP-PLN-013, and a proposed observation is written on a session through those of
-- OP-EXE-010. He needs what each of those needs — to attend her, the capability, her
-- training shared at `contribute` — and he is the author. The assistant never is.
--
-- **One writer for each.** The part of `planning.revise_prescription` that checks a value
-- and writes it, and the part of `execution.record_observation` that writes one, become
-- functions of their own, and both commands call them. A confirmation calls the same two,
-- so there is no second copy of the rules to keep in step.
--
-- **What entered is said twice.** The row written in her plan or on her session points to
-- the proposal it came from (`proposal_id`), and each proposed change keeps the value that
-- was confirmed next to the one that was proposed: he may adjust it before he confirms. A
-- proposal is deleted with her account, and then the pointer goes and the row stays as it
-- was, which is the only change the guards over those rows let through.
--
-- **A proposal counts working sets and an adjustment counts every set.** «Three sets» in a
-- proposal are three working sets, and a step that draws a warm-up before them keeps four.
-- The confirmation writes the count the plan uses, and then reads the step back: if the plan
-- does not ask what was confirmed, nothing is written.
--
-- **If the plan moved, nothing is overwritten.** An adjustment by hand at that step already
-- supersedes what waited there. Confirming compares again, against what the step asks now,
-- and a proposal written over something else ends as `superseded` instead of entering.
--
-- An observation is always about a session, and one proposed because she stopped coming
-- names none: it is written on the last session she finished with that organization.
--
-- **Locks.** A confirmation holds her relationship, then the assignment, then the proposal:
-- the order an adjustment by hand takes them in, with its trigger that ends what waited at
-- that step. Whichever of the two goes second sees the first.

set lock_timeout = '5s';
set statement_timeout = '60s';

-- ---------------------------------------------------------------------------
-- Where a change came from, and what was confirmed
-- ---------------------------------------------------------------------------

alter table planning.prescription_revisions
  add column proposal_id uuid,
  add constraint fk_prescription_revisions_proposal foreign key (proposal_id) references intelligence.proposals (id) on delete set null;
-- One change of a proposal enters a plan once.
create unique index uidx_prescription_revisions_proposal_kind
  on planning.prescription_revisions (proposal_id, override_kind) where proposal_id is not null;
comment on column planning.prescription_revisions.proposal_id is 'The proposal this adjustment was confirmed from. Null when it was made by hand.';

alter table execution.professional_observations
  add column proposal_id uuid,
  add constraint fk_professional_observations_proposal foreign key (proposal_id) references intelligence.proposals (id) on delete set null;
create unique index uidx_professional_observations_proposal
  on execution.professional_observations (proposal_id) where proposal_id is not null;
comment on column execution.professional_observations.proposal_id is 'The proposal this observation was confirmed from. Null when it was written by hand.';

alter table intelligence.proposal_changes
  add column confirmed_value numeric(10, 3),
  add constraint ck_proposal_changes_confirmed check (confirmed_value is null or confirmed_value > 0);
comment on column intelligence.proposal_changes.confirmed_value is 'What entered the plan, which he may have adjusted. Null until it is confirmed.';

create or replace function planning.keep_prescription_revision_tg()
returns trigger
language plpgsql
set search_path = pg_catalog
as $function$
begin
  -- An erased account takes her plan, and what a coach adjusted in it goes with it.
  if tg_op = 'DELETE' and privacy.erasing_in_this_transaction() then
    return old;
  end if;
  -- The proposal it came from was deleted: the pointer goes and nothing else moves.
  if tg_op = 'UPDATE' and new.proposal_id is null and old.proposal_id is not null
     and (to_jsonb(new) - 'proposal_id') = (to_jsonb(old) - 'proposal_id') then
    return new;
  end if;
  raise exception 'a prescription revision is history and is never rewritten'
    using errcode = '23514';
end
$function$;

create or replace function execution.keep_professional_observation_tg()
returns trigger
language plpgsql
set search_path = pg_catalog
as $function$
begin
  -- The proposal it came from was deleted: the pointer goes and nothing else moves.
  if new.proposal_id is null and old.proposal_id is not null
     and (to_jsonb(new) - 'proposal_id') = (to_jsonb(old) - 'proposal_id') then
    return new;
  end if;
  if (new.id, new.person_id, new.executed_session_id, new.relationship_id, new.organization_id,
      new.author_assignment_id, new.author_membership_id, new.data_classification_code,
      new.provenance, new.created_at, new.proposal_id)
     is distinct from
     (old.id, old.person_id, old.executed_session_id, old.relationship_id, old.organization_id,
      old.author_assignment_id, old.author_membership_id, old.data_classification_code,
      old.provenance, old.created_at, old.proposal_id) then
    raise exception 'an observation keeps who wrote it, where and as what' using errcode = '23514';
  end if;
  if new.revision_number <> old.revision_number + 1 or new.revised_at is null then
    raise exception 'an observation changes only as its next revision' using errcode = '23514';
  end if;
  return new;
end
$function$;

-- ---------------------------------------------------------------------------
-- One writer for an adjustment, and one for an observation
-- ---------------------------------------------------------------------------

-- Writes one adjustment on an assignment the caller already authorized and holds: the value
-- is checked against the step, the row written and the event queued.
create function planning.write_prescription_revision(
  p_assignment_id uuid,
  p_subject_person_id uuid,
  p_relationship_id uuid,
  p_author_assignment_id uuid,
  p_planned_step_id uuid,
  p_kind text,
  p_value jsonb,
  p_unit_code text,
  p_proposal_id uuid
)
returns uuid
language plpgsql
volatile
set search_path = pg_catalog
as $function$
declare
  step_family text;
  families text[];
  value_numeric numeric;
  value_integer integer;
  value_text text;
  unit_required boolean;
  problems text[] := array[]::text[];
  new_revision_id uuid;
begin
  step_family := planning.assigned_step_family(p_assignment_id, p_planned_step_id);
  families := planning.prescription_kind_families(p_kind);
  if step_family is null then
    problems := array_append(problems, 'planned-step');
  end if;
  if families is null or (step_family is not null and p_kind <> 'notes'
                          and not step_family = any (families)) then
    problems := array_append(problems, 'kind');
  end if;

  -- The value travels as JSON; its kind decides the column and the type it must have.
  if p_kind in ('target_sets', 'target_reps', 'rounds', 'target_repetitions') then
    if jsonb_typeof(p_value) = 'number' and p_value::text ~ '^[0-9]{1,9}$' then
      value_integer := p_value::text::integer;
    end if;
  elsif p_kind in ('side', 'notes') then
    if jsonb_typeof(p_value) = 'string' then
      value_text := p_value #>> '{}';
    end if;
  elsif families is not null and jsonb_typeof(p_value) = 'number' then
    value_numeric := p_value::text::numeric;
  end if;
  -- The value and the unit are judged apart, so each problem names its own field.
  unit_required := p_kind in ('target_load', 'target_distance', 'target_pace');
  if families is not null
     and not planning.prescription_value_fits(
       p_kind, value_numeric, value_integer, value_text,
       case when unit_required and value_numeric is not null then coalesce(p_unit_code, '-') end
     ) then
    problems := array_append(problems, 'value');
  end if;
  if families is not null
     and ((unit_required and not exists (
             select 1 from catalog.units as unit where unit.code = p_unit_code
           ))
          or (not unit_required and p_unit_code is not null)) then
    problems := array_append(problems, 'unit-code');
  end if;

  if cardinality(problems) > 0 then
    raise exception 'the adjustment does not fit the step' using errcode = '22023',
      detail = to_jsonb(problems)::text;
  end if;

  insert into planning.prescription_revisions (
    assignment_id, person_id, planned_step_id, override_kind, value_numeric, value_integer,
    value_text, unit_code, created_by_assignment_id, proposal_id
  ) values (
    p_assignment_id, p_subject_person_id, p_planned_step_id, p_kind, value_numeric,
    value_integer, value_text, p_unit_code, p_author_assignment_id, p_proposal_id
  )
  returning id into new_revision_id;

  perform system.enqueue_outbox_event(
    'program_assignment', p_assignment_id, 'planning.prescription_revised.v1',
    jsonb_build_object(
      'revision_id', new_revision_id,
      'assignment_id', p_assignment_id,
      'person_id', p_subject_person_id,
      'relationship_id', p_relationship_id,
      'planned_step_id', p_planned_step_id,
      'kind', p_kind
    )
  );
  return new_revision_id;
end
$function$;

create or replace function planning.revise_prescription(
  p_person_id uuid,
  p_organization_id uuid,
  p_assignment_id uuid,
  p_planned_step_id uuid,
  p_kind text,
  p_value jsonb,
  p_unit_code text,
  p_idempotency_key uuid,
  p_command_id uuid,
  p_request_hash bytea
)
returns table (result jsonb, replayed boolean)
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $function$
declare
  actor record;
  receipt record;
  relationship_status text;
  new_revision_id uuid;
begin
  select * into actor from planning.authorize_managed_assignment(
    p_person_id, p_organization_id, p_assignment_id, null, false
  );

  select * into receipt from system.begin_idempotency(
    p_person_id, 'OP-PLN-013', p_idempotency_key, p_command_id, p_request_hash
  );

  select relationship.status into relationship_status
  from relationships.service_relationships as relationship
  where relationship.id = actor.relationship_id
  for share;
  perform pg_advisory_xact_lock(hashtextextended(actor.assignment_id::text, 0::bigint));

  if not receipt.claimed then
    return query select planning.prescription_revision_document(receipt.aggregate_id), true;
    return;
  end if;

  if relationship_status is distinct from 'active' or not planning.is_managed(actor.assignment_id) then
    raise exception 'the organization no longer manages this program' using errcode = '55000';
  end if;

  new_revision_id := planning.write_prescription_revision(
    p_assignment_id, actor.subject_person_id, actor.relationship_id, actor.professional_assignment_id,
    p_planned_step_id, p_kind, p_value, p_unit_code, null
  );

  perform system.finish_idempotency(
    receipt.receipt_id, 201::smallint, 'prescription-revised', 'prescription_revision',
    new_revision_id
  );
  return query select planning.prescription_revision_document(new_revision_id), false;
end
$function$;

-- Writes one observation the caller already authorized, on a session it already found.
create function execution.write_observation(
  p_observation_id uuid,
  p_subject_person_id uuid,
  p_execution_id uuid,
  p_relationship_id uuid,
  p_organization_id uuid,
  p_author_assignment_id uuid,
  p_author_membership_id uuid,
  p_category text,
  p_provenance text,
  p_content text,
  p_proposal_id uuid
)
returns void
language plpgsql
volatile
set search_path = pg_catalog
as $function$
begin
  insert into execution.professional_observations (
    id, person_id, executed_session_id, relationship_id, organization_id,
    author_assignment_id, author_membership_id, data_classification_code, provenance, content,
    proposal_id
  ) values (
    p_observation_id, p_subject_person_id, p_execution_id, p_relationship_id, p_organization_id,
    p_author_assignment_id, p_author_membership_id, p_category, p_provenance::identity.provenance,
    btrim(p_content), p_proposal_id
  );

  perform system.enqueue_outbox_event(
    'professional_observation', p_observation_id, 'execution.observation_created.v1',
    jsonb_build_object(
      'observation_id', p_observation_id,
      'execution_id', p_execution_id,
      'person_id', p_subject_person_id,
      'relationship_id', p_relationship_id,
      'category', p_category
    )
  );
end
$function$;

create or replace function execution.record_observation(
  p_person_id uuid,
  p_organization_id uuid,
  p_subject_person_id uuid,
  p_execution_id uuid,
  p_category text,
  p_provenance text,
  p_content text,
  p_idempotency_key uuid,
  p_command_id uuid,
  p_request_hash bytea
)
returns table (result jsonb, replayed boolean)
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $function$
declare
  attending record;
  receipt record;
  scope_code text;
  author_id uuid;
  problems text[] := array[]::text[];
  seen record;
  document jsonb;
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
begin
  select * into attending
  from execution.require_attending_coach(p_person_id, p_organization_id, p_subject_person_id);
  if not access_control.has_capability(p_organization_id, 'observe_training') then
    raise exception 'this action requires observe_training' using errcode = '42501';
  end if;

  scope_code := case p_category
    when 'training' then 'relationship_training'
    when 'health' then 'health_context'
  end;
  if scope_code is null then
    raise exception 'an observation is training or health context' using errcode = '22023',
      detail = '["category"]';
  end if;
  perform execution.require_category_grant(attending.relationship_id, scope_code, 'contribute');

  if p_provenance is null or p_provenance not in ('professional_observation', 'person_declared') then
    problems := array_append(problems, 'provenance');
  end if;
  if p_content is null or btrim(p_content) = '' or char_length(btrim(p_content)) > 2000 then
    problems := array_append(problems, 'content');
  end if;
  if cardinality(problems) > 0 then
    raise exception 'the observation is not valid' using errcode = '22023',
      detail = to_jsonb(problems)::text;
  end if;

  select * into receipt from system.begin_idempotency(
    p_person_id, 'OP-EXE-010', p_idempotency_key, p_command_id, p_request_hash
  );
  perform 1
  from relationships.service_relationships as relationship
  where relationship.id = attending.relationship_id
  for share;

  perform access_control.open_contract_scope('session_screening', attending.relationship_id);
  if not receipt.claimed then
    document := execution.observation_document(receipt.aggregate_id);
    perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
    return query select document, true;
    return;
  end if;

  -- Read under the lock: an end committed meanwhile ended this assignment, as after it.
  author_id := execution.attending_assignment(attending.relationship_id, attending.membership_id);
  if author_id is null then
    raise exception 'client not found' using errcode = 'P0002';
  end if;

  select session.id, session.context_relationship_id into seen
  from execution.executed_sessions as session
  where session.id = p_execution_id
    and session.person_id = p_subject_person_id
    and session.execution_status = 'completed'
    and session.validation_status <> 'annulled'
    and session.annulled_at is null
    and session.ended_at is not null;
  if seen.id is null then
    raise exception 'execution not found' using errcode = 'P0002';
  end if;
  -- Seen, but trained on her own: read under `prior_training_history`, never written on.
  if seen.context_relationship_id is distinct from attending.relationship_id then
    raise exception 'only a session this relationship produced takes an observation'
      using errcode = '22023', detail = '["execution"]';
  end if;

  perform execution.write_observation(
    p_command_id, p_subject_person_id, p_execution_id, attending.relationship_id, p_organization_id,
    author_id, attending.membership_id, p_category, p_provenance, p_content, null
  );
  perform system.finish_idempotency(
    receipt.receipt_id, 201::smallint, 'observation-recorded', 'professional_observation', p_command_id
  );

  document := execution.observation_document(p_command_id);
  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
  return query select document, false;
end
$function$;

-- ---------------------------------------------------------------------------
-- What a step asks today
-- ---------------------------------------------------------------------------

-- What an assignment asks at a step today: its working sets, and the sets as drawn if it
-- draws them. No row when the working sets differ: one number would not say them.
create function intelligence.step_prescription(p_assignment_id uuid, p_step_id uuid)
returns table (sets integer, reps integer, load_value numeric, load_unit text, drawn jsonb)
language plpgsql
stable
set search_path = pg_catalog
as $function$
#variable_conflict use_column
declare
  target jsonb;
  prescribed jsonb;
begin
  select planning.effective_target(p_assignment_id, p_step_id, jsonb_build_object(
           'target_sets', summary.target_sets, 'target_reps', summary.target_reps,
           'target_load_value', summary.target_load_value, 'target_load_unit_code', summary.target_load_unit_code))
    into target
  from planning.strength_targets as summary where summary.planned_step_id = p_step_id;
  select planning.effective_sets(p_assignment_id, p_step_id, jsonb_agg(jsonb_build_object(
           'set_order', one.set_order, 'kind', one.kind, 'target_reps', one.target_reps,
           'target_load_value', one.target_load_value, 'target_load_unit_code', one.target_load_unit_code)
           order by one.set_order))
    into prescribed
  from planning.planned_sets as one where one.planned_step_id = p_step_id;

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

  return query select (target ->> 'target_sets')::integer, (target ->> 'target_reps')::integer,
    (target ->> 'target_load_value')::numeric, target ->> 'target_load_unit_code', prescribed;
end
$function$;

-- The step is found as before; what it asks is read by the function a confirmation reads it with.
create or replace function intelligence.current_step(p_person_id uuid, p_relationship_id uuid, p_movement_id uuid, p_now timestamptz)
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

  return query select step.id, step.assignment_id, step.template_version_id,
    asked.sets, asked.reps, asked.load_value, asked.load_unit
  from intelligence.step_prescription(step.assignment_id, step.id) as asked;
end
$function$;

-- How many sets a step keeps so that `p_working` of them are working sets: a warm-up and
-- four sets keep four to leave three. Growing repeats the last set, as the plan does.
create function intelligence.sets_to_keep(p_drawn jsonb, p_working integer)
returns integer
language sql
immutable
set search_path = pg_catalog
as $function$
  select case
    when p_drawn is null then p_working
    when p_working > counted.working then counted.total + (p_working - counted.working)
    else (
      select min(placed.ordinal)
      from (
        select one.ordinal,
               count(*) filter (where one.value ->> 'kind' <> 'warmup') over (order by one.ordinal) as working
        from jsonb_array_elements(p_drawn) with ordinality as one(value, ordinal)
      ) as placed
      where placed.working = p_working
    )
  end::integer
  from (
    select count(*) as total, count(*) filter (where one ->> 'kind' <> 'warmup') as working
    from jsonb_array_elements(coalesce(p_drawn, '[]'::jsonb)) as one
  ) as counted
$function$;

-- The card says what entered next to what was proposed.
create or replace function intelligence.proposal_card(p_proposal intelligence.proposals)
returns jsonb
language sql
stable
set search_path = pg_catalog
as $function$
  select intelligence.proposal_state(p_proposal) || jsonb_build_object(
    'signal_kind', p_proposal.signal_kind,
    'change', p_proposal.change,
    'movement', case when p_proposal.movement_id is not null then jsonb_build_object(
      'id', p_proposal.movement_id,
      'name', (select movement.name from catalog.movements as movement where movement.id = p_proposal.movement_id)) end,
    'language', p_proposal.language,
    'message', p_proposal.message,
    'for_person', p_proposal.for_person,
    'figures', p_proposal.figures,
    'changes', coalesce((
      select jsonb_agg(jsonb_build_object('kind', change.kind, 'from', change.from_value,
        'to', change.to_value, 'unit', change.unit, 'confirmed', change.confirmed_value) order by change.kind)
      from intelligence.proposal_changes as change where change.proposal_id = p_proposal.id), '[]'::jsonb))
$function$;

-- ---------------------------------------------------------------------------
-- OP-ITL-009: saying yes
-- ---------------------------------------------------------------------------

-- What a confirmation may bring: other values for the changes of the proposal, never another
-- change. A kind once, a positive number, whole unless it is a load.
create function intelligence.check_confirmed_values(p_proposal_id uuid, p_changes jsonb)
returns void
language plpgsql
stable
set search_path = pg_catalog
as $function$
declare
  kinds text[];
begin
  select array_agg(proposed.kind order by proposed.kind) into kinds
  from intelligence.proposal_changes as proposed where proposed.proposal_id = p_proposal_id;
  if kinds is null then
    raise exception 'the proposal has nothing left to confirm' using errcode = '55000';
  end if;
  if p_changes is not null and (
       (select count(*) <> count(distinct given ->> 'kind') from jsonb_array_elements(p_changes) as given)
       or exists (
         select 1 from jsonb_array_elements(p_changes) as given
         where case
           when jsonb_typeof(given) <> 'object' then true
           when (given - 'kind' - 'value') <> '{}'::jsonb then true
           when jsonb_typeof(given -> 'kind') is distinct from 'string'
                or not (given ->> 'kind' = any (kinds)) then true
           when jsonb_typeof(given -> 'value') is distinct from 'number' then true
           when (given ->> 'value')::numeric <= 0 or (given ->> 'value')::numeric >= 10000000 then true
           when given ->> 'kind' = 'target_load' then round((given ->> 'value')::numeric, 3) <> (given ->> 'value')::numeric
           else trunc((given ->> 'value')::numeric) <> (given ->> 'value')::numeric
         end)) then
    raise exception 'a confirmation adjusts the values the proposal brings' using errcode = '22023',
      detail = '["changes"]';
  end if;
end
$function$;

-- Whether her plan asks at a step something else than the proposal was written over (`from`)
-- or than was confirmed. With no step given, the one each change names.
create function intelligence.asks_otherwise(p_waiting intelligence.proposals, p_step_id uuid, p_than text)
returns boolean
language plpgsql
stable
set search_path = pg_catalog
as $function$
declare
  change record;
  asked record;
  expected numeric;
begin
  for change in
    select proposed.* from intelligence.proposal_changes as proposed where proposed.proposal_id = p_waiting.id
  loop
    select * into asked
    from intelligence.step_prescription(p_waiting.assignment_id, coalesce(p_step_id, change.planned_step_id));
    expected := case p_than when 'from' then change.from_value else change.confirmed_value end;
    if not found or (case change.kind
         when 'target_load' then asked.load_value is distinct from expected
                                 or asked.load_unit is distinct from change.unit
         when 'target_reps' then asked.reps is distinct from expected
         else asked.sets is distinct from expected
       end) then
      return true;
    end if;
  end loop;
  return false;
end
$function$;

-- How a confirmation ends a proposal: superseded when the plan moved, or confirmed, with what
-- was confirmed kept next to what was proposed.
create function intelligence.settle_confirmation(p_proposal_id uuid, p_changes jsonb, p_moved boolean)
returns intelligence.proposals
language plpgsql
volatile
set search_path = pg_catalog
as $function$
declare
  settled intelligence.proposals;
begin
  update intelligence.proposals as proposal
  set status = case when p_moved then 'superseded' else 'confirmed' end,
      reason = case when p_moved then 'plan_changed' end,
      settled_at = clock_timestamp()
  where proposal.id = p_proposal_id
  returning proposal.* into settled;
  if not p_moved then
    update intelligence.proposal_changes as proposed
    set confirmed_value = coalesce((
          select (given ->> 'value')::numeric from jsonb_array_elements(coalesce(p_changes, '[]'::jsonb)) as given
          where given ->> 'kind' = proposed.kind), proposed.to_value)
    where proposed.proposal_id = p_proposal_id;
  end if;
  return settled;
end
$function$;

-- A proposed adjustment enters her plan, on a proposal the caller holds: every change or
-- none. Answers it as it ended: `confirmed`, or `superseded` when the plan asks something else.
create function intelligence.confirm_prescription(
  p_waiting intelligence.proposals,
  p_person_id uuid,
  p_organization_id uuid,
  p_changes jsonb
)
returns intelligence.proposals
language plpgsql
volatile
set search_path = pg_catalog
as $function$
declare
  actor record;
  change record;
  asked record;
  settled intelligence.proposals;
begin
  select * into actor from planning.authorize_managed_assignment(
    p_person_id, p_organization_id, p_waiting.assignment_id, null, false
  );
  if actor.relationship_id is distinct from p_waiting.relationship_id then
    raise exception 'proposal not found' using errcode = 'P0002';
  end if;
  if not planning.is_managed(p_waiting.assignment_id) then
    raise exception 'the organization no longer manages this program' using errcode = '55000';
  end if;
  perform intelligence.check_confirmed_values(p_waiting.id, p_changes);

  if intelligence.asks_otherwise(p_waiting, null, 'from') or exists (
       select 1 from intelligence.proposal_changes as proposed
       where proposed.proposal_id = p_waiting.id
         and planning.assigned_step_family(p_waiting.assignment_id, proposed.planned_step_id) is null) then
    return intelligence.settle_confirmation(p_waiting.id, null, true);
  end if;

  -- Confirmed before its changes are written, so the adjustment does not supersede its own proposal.
  settled := intelligence.settle_confirmation(p_waiting.id, p_changes, false);
  for change in
    select proposed.* from intelligence.proposal_changes as proposed
    where proposed.proposal_id = p_waiting.id order by proposed.kind
  loop
    select * into asked from intelligence.step_prescription(p_waiting.assignment_id, change.planned_step_id);
    perform planning.write_prescription_revision(
      p_waiting.assignment_id, actor.subject_person_id, actor.relationship_id, actor.professional_assignment_id,
      change.planned_step_id, change.kind,
      case change.kind
        when 'target_load' then to_jsonb(change.confirmed_value)
        when 'target_reps' then to_jsonb(change.confirmed_value::integer)
        else to_jsonb(intelligence.sets_to_keep(asked.drawn, change.confirmed_value::integer))
      end,
      change.unit, p_waiting.id
    );
  end loop;

  -- Read back: the plan asks what he confirmed, or nothing was written.
  if intelligence.asks_otherwise(p_waiting, null, 'confirmed') then
    raise exception 'the plan would not ask what was confirmed' using errcode = '22023',
      detail = '["changes"]';
  end if;
  return settled;
end
$function$;

-- A proposed observation becomes his, on the last session she finished with this
-- organization and with the words he sends: the ones proposed, or his own.
create function intelligence.confirm_observation(
  p_waiting intelligence.proposals,
  p_organization_id uuid,
  p_observation text
)
returns intelligence.proposals
language plpgsql
volatile
set search_path = pg_catalog
as $function$
declare
  author_id uuid;
  session_id uuid;
  settled intelligence.proposals;
begin
  if not access_control.has_capability(p_organization_id, 'observe_training') then
    raise exception 'this action requires observe_training' using errcode = '42501';
  end if;
  perform execution.require_category_grant(p_waiting.relationship_id, 'relationship_training', 'contribute');
  author_id := execution.attending_assignment(p_waiting.relationship_id, p_waiting.recipient_membership_id);
  if author_id is null then
    raise exception 'client not found' using errcode = 'P0002';
  end if;

  perform access_control.open_contract_scope('session_screening', p_waiting.relationship_id);
  select session.id into session_id
  from execution.executed_sessions as session
  where session.person_id = p_waiting.subject_person_id
    and session.context_relationship_id = p_waiting.relationship_id
    and session.execution_status = 'completed'
    and session.validation_status <> 'annulled'
    and session.annulled_at is null
    and session.ended_at is not null
  order by session.ended_at desc, session.id desc
  limit 1;
  perform access_control.open_contract_scope('assistant_signals', p_waiting.subject_person_id);
  if session_id is null then
    raise exception 'she finished no session with this organization to write it on' using errcode = '55000',
      detail = 'no_session';
  end if;

  update intelligence.proposals as proposal
  set status = 'confirmed', settled_at = clock_timestamp()
  where proposal.id = p_waiting.id
  returning proposal.* into settled;
  perform execution.write_observation(
    extensions.uuid_generate_v7(), p_waiting.subject_person_id, session_id, p_waiting.relationship_id,
    p_organization_id, author_id, p_waiting.recipient_membership_id, 'training', 'professional_observation',
    coalesce(nullif(btrim(p_observation), ''), p_waiting.for_person), p_waiting.id
  );
  return settled;
end
$function$;

-- The professional a proposal was written for confirms it, as written or with his values or
-- his words. Locks go in the order of an adjustment by hand, so the two never deadlock.
create function intelligence.confirm_client_proposal(
  p_person_id uuid,
  p_organization_id uuid,
  p_subject_person_id uuid,
  p_proposal_id uuid,
  p_changes jsonb,
  p_observation text,
  p_idempotency_key uuid,
  p_command_id uuid,
  p_request_hash bytea
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  attending record;
  receipt record;
  waiting intelligence.proposals;
  answer jsonb;
  problem text;
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
begin
  select * into attending
  from execution.require_attending_coach(p_person_id, p_organization_id, p_subject_person_id);
  perform planning.require_training_grant(attending.relationship_id, 'read');
  problem := case
    when p_proposal_id is null then 'proposal'
    when p_changes is not null and jsonb_typeof(p_changes) <> 'array' then 'changes'
    when p_observation is not null
         and (btrim(p_observation) = '' or char_length(btrim(p_observation)) > 2000) then 'observation'
  end;
  if problem is not null then
    raise exception 'a confirmation names a proposal, and brings a list of values or a text'
      using errcode = '22023', detail = jsonb_build_array(problem)::text;
  end if;

  select * into receipt from system.begin_idempotency(
    p_person_id, 'OP-ITL-009', p_idempotency_key, p_command_id, p_request_hash
  );
  perform access_control.open_contract_scope('assistant_signals', p_subject_person_id);
  if not receipt.claimed then
    answer := intelligence.settled_proposal(
      receipt.aggregate_id, p_subject_person_id, attending.relationship_id, attending.membership_id);
    perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
    if answer is null then
      raise exception 'proposal not found' using errcode = 'P0002';
    end if;
    return answer || jsonb_build_object('replayed', true);
  end if;

  -- Read first without holding it, to know which assignment to hold before it.
  select proposal.* into waiting
  from intelligence.proposals as proposal
  where proposal.id = p_proposal_id
    and proposal.subject_person_id = p_subject_person_id
    and proposal.relationship_id = attending.relationship_id
    and proposal.recipient_membership_id = attending.membership_id
    and proposal.status <> 'shadow';
  if not found then
    raise exception 'proposal not found' using errcode = 'P0002';
  end if;
  perform 1 from relationships.service_relationships as relationship
  where relationship.id = attending.relationship_id
  for share;
  if waiting.assignment_id is not null then
    perform pg_advisory_xact_lock(hashtextextended(waiting.assignment_id::text, 0::bigint));
  end if;
  select proposal.* into waiting
  from intelligence.proposals as proposal
  where proposal.id = waiting.id
  for update;
  if not found then
    raise exception 'proposal not found' using errcode = 'P0002';
  end if;
  if waiting.status <> 'pending' or intelligence.proposal_expiry(waiting.created_at) <= clock_timestamp() then
    raise exception 'the proposal no longer waits' using errcode = '55000',
      detail = intelligence.proposal_state(waiting) ->> 'status';
  end if;
  if (waiting.change = 'observation' and p_changes is not null)
     or (waiting.change <> 'observation' and p_observation is not null) then
    raise exception 'an observation takes a text and an adjustment takes values' using errcode = '22023',
      detail = case waiting.change when 'observation' then '["changes"]' else '["observation"]' end;
  end if;

  if waiting.change = 'observation' then
    waiting := intelligence.confirm_observation(waiting, p_organization_id, p_observation);
  else
    waiting := intelligence.confirm_prescription(waiting, p_person_id, p_organization_id, p_changes);
  end if;
  perform system.finish_idempotency(
    receipt.receipt_id,
    case waiting.status when 'confirmed' then 200 else 409 end::smallint,
    case waiting.status when 'confirmed' then 'proposal-confirmed' else 'proposal-superseded' end,
    'intelligence_proposal', waiting.id);
  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
  return intelligence.proposal_state(waiting) || jsonb_build_object('replayed', false);
end
$function$;

-- ---------------------------------------------------------------------------
-- Ownership and privileges
-- ---------------------------------------------------------------------------

alter function planning.write_prescription_revision(uuid, uuid, uuid, uuid, uuid, text, jsonb, text, uuid) owner to allfit_owner;
alter function execution.write_observation(uuid, uuid, uuid, uuid, uuid, uuid, uuid, text, text, text, uuid) owner to allfit_owner;
alter function intelligence.step_prescription(uuid, uuid) owner to allfit_owner;
alter function intelligence.sets_to_keep(jsonb, integer) owner to allfit_owner;
alter function intelligence.check_confirmed_values(uuid, jsonb) owner to allfit_owner;
alter function intelligence.asks_otherwise(intelligence.proposals, uuid, text) owner to allfit_owner;
alter function intelligence.settle_confirmation(uuid, jsonb, boolean) owner to allfit_owner;
alter function intelligence.confirm_prescription(intelligence.proposals, uuid, uuid, jsonb) owner to allfit_owner;
alter function intelligence.confirm_observation(intelligence.proposals, uuid, text) owner to allfit_owner;
alter function intelligence.confirm_client_proposal(uuid, uuid, uuid, uuid, jsonb, text, uuid, uuid, bytea) owner to allfit_owner;

revoke all on function planning.write_prescription_revision(uuid, uuid, uuid, uuid, uuid, text, jsonb, text, uuid) from public, allfit_api;
revoke all on function execution.write_observation(uuid, uuid, uuid, uuid, uuid, uuid, uuid, text, text, text, uuid) from public, allfit_api;
revoke all on function intelligence.step_prescription(uuid, uuid) from public, allfit_api;
revoke all on function intelligence.sets_to_keep(jsonb, integer) from public, allfit_api;
revoke all on function intelligence.check_confirmed_values(uuid, jsonb) from public, allfit_api;
revoke all on function intelligence.asks_otherwise(intelligence.proposals, uuid, text) from public, allfit_api;
revoke all on function intelligence.settle_confirmation(uuid, jsonb, boolean) from public, allfit_api;
revoke all on function intelligence.confirm_prescription(intelligence.proposals, uuid, uuid, jsonb) from public, allfit_api;
revoke all on function intelligence.confirm_observation(intelligence.proposals, uuid, text) from public, allfit_api;
revoke all on function intelligence.confirm_client_proposal(uuid, uuid, uuid, uuid, jsonb, text, uuid, uuid, bytea) from public;

grant execute on function intelligence.confirm_client_proposal(uuid, uuid, uuid, uuid, jsonb, text, uuid, uuid, bytea) to allfit_api;
