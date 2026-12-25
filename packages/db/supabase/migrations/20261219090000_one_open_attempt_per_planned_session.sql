-- TECH-384 — a planned session holds at most one open attempt.
--
-- Two taps on «Empezar», the second made before Hoy knew about the first, opened two
-- sessions of the same day: one with the recorded set, one empty with its clock
-- running. A replay could not catch it, because each tap carried its own command.
--
-- Now, while an attempt of the planned session is in progress or paused, a start with
-- a new command answers that attempt instead of opening another; its receipt points at
-- it, so replaying the command answers it too. Once the attempt is completed or
-- abandoned it no longer holds the day, and the next start opens a new attempt:
-- doing the same day twice is still allowed, one at a time.
--
-- Only the function changes. Existing duplicates stay as they are: closing either one
-- is the person's decision, and nothing here reads them differently.

set lock_timeout = '5s';
set statement_timeout = '60s';

create or replace function execution.start_planned_session_attempt(
  p_person_id uuid,
  p_planned_session_id uuid,
  p_started_at timestamptz,
  p_timezone text,
  p_requested_level catalog.completeness_level,
  p_capture_source text,
  p_idempotency_key uuid,
  p_command_id uuid,
  p_request_hash bytea
)
returns table (
  id uuid,
  attempt_number integer,
  revision_number bigint,
  result_contract_id uuid,
  contract_version integer,
  requested_level text
)
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  receipt record;
  planned record;
  contract record;
  managing_relationship_id uuid;
  context record;
  next_attempt integer;
  open_attempt uuid;
begin
  if access_control.actor_kind() <> 'person' or access_control.person() <> p_person_id then
    raise exception 'execution person does not match the authenticated actor' using errcode = '42501';
  end if;

  select * into receipt from system.begin_idempotency(
    p_person_id, 'OP-EXE-001', p_idempotency_key, p_command_id, p_request_hash
  );
  -- A replay answers the attempt that was already started, whole: the caller cannot
  -- tell a retry from the first call, which is the point of the receipt.
  if not receipt.claimed then
    return query
      select executed.id, attempt.attempt_number, executed.revision_number,
             executed.result_contract_id, executed.contract_version,
             executed.requested_level::text
      from execution.executed_sessions as executed
      join execution.planned_session_executions as attempt
        on attempt.executed_session_id = executed.id
      where executed.id = receipt.aggregate_id;
    return;
  end if;

  select assignment.origin_relationship_id into managing_relationship_id
  from planning.planned_sessions as session
  join planning.program_assignments as assignment on assignment.id = session.assignment_id
  where session.id = p_planned_session_id
    and session.person_id = p_person_id
    and assignment.lifecycle = 'active';
  if managing_relationship_id is not null then
    perform 1
    from relationships.service_relationships as relationship
    where relationship.id = managing_relationship_id
    for share;
  end if;

  select session.id, session.assignment_id, session.template_version_id, session.status
  into planned
  from planning.planned_sessions as session
  where session.id = p_planned_session_id and session.person_id = p_person_id
  for update;
  if planned.id is null then
    raise exception 'planned session is not this person''s' using errcode = '42501';
  end if;
  -- Cancelled and paused are refusals; completed is not. Somebody who wants to do
  -- their push day twice has done it twice, and the history should say so.
  if planned.status in ('cancelled', 'paused') then
    raise exception 'planned session is not open' using errcode = '23514';
  end if;
  -- Nothing of a held program starts, repeats included, and a day that passed while
  -- it was held does not start later.
  if planning.session_hold_of(p_planned_session_id) is not null then
    raise exception 'planned session is held by a suspension' using errcode = '23514';
  end if;

  -- One open attempt per day. The planned session is locked above, so two starts at
  -- the same instant queue here and the second finds the first.
  select attempt.executed_session_id into open_attempt
  from execution.planned_session_executions as attempt
  join execution.executed_sessions as executed on executed.id = attempt.executed_session_id
  where attempt.planned_session_id = p_planned_session_id
    and executed.execution_status in ('in_progress', 'paused')
  order by attempt.attempt_number desc
  limit 1;
  if open_attempt is not null then
    perform system.finish_idempotency(
      receipt.receipt_id, 201::smallint, 'attempt-already-open', 'executed_session', open_attempt
    );
    return query
      select executed.id, attempt.attempt_number, executed.revision_number,
             executed.result_contract_id, executed.contract_version,
             executed.requested_level::text
      from execution.executed_sessions as executed
      join execution.planned_session_executions as attempt
        on attempt.executed_session_id = executed.id
      where executed.id = open_attempt;
    return;
  end if;

  -- Inside the relationship only while its gym manages the program: live, managed,
  -- with the period open. A program she kept, or a gym that let go, is hers alone.
  select relationship.id, relationship.organization_id into context
  from planning.program_assignments as assignment
  join planning.assignment_management_periods as period
    on period.assignment_id = assignment.id
   and period.relationship_id = assignment.origin_relationship_id
   and period.ended_at is null
  join relationships.service_relationships as relationship
    on relationship.id = period.relationship_id
  where assignment.id = planned.assignment_id
    and assignment.lifecycle = 'active'
    and relationship.status = 'active';

  -- The contract is frozen onto the execution: what a result means must not change
  -- underneath a session somebody already recorded.
  select version.activity_type_id,
         association.result_contract_id,
         published.version_number
  into contract
  from planning.session_template_versions as version
  join catalog.activity_type_result_contracts as association
    on association.activity_type_id = version.activity_type_id
   and association.is_default
   and association.valid_from <= clock_timestamp()
   and (association.valid_to is null or association.valid_to > clock_timestamp())
  join catalog.result_contracts as published on published.id = association.result_contract_id
  where version.id = planned.template_version_id;
  if contract.result_contract_id is null then
    raise exception 'session template has no result contract' using errcode = '23514';
  end if;

  insert into execution.executed_sessions (
    id, person_id, activity_type_id, result_contract_id, contract_version,
    is_autonomous, context_relationship_id, context_organization_id,
    started_at, timezone, requested_level, capture_source
  ) values (
    p_command_id, p_person_id, contract.activity_type_id, contract.result_contract_id,
    contract.version_number, context.id is null, context.id, context.organization_id,
    p_started_at, p_timezone, p_requested_level, p_capture_source
  );

  select coalesce(max(attempt.attempt_number), 0) + 1 into next_attempt
  from execution.planned_session_executions as attempt
  where attempt.planned_session_id = p_planned_session_id;

  insert into execution.planned_session_executions (
    planned_session_id, executed_session_id, person_id, attempt_number
  ) values (p_planned_session_id, p_command_id, p_person_id, next_attempt);

  -- The session starts as a copy of its routine, supersets and rest included; from here
  -- on it is the session's own list, and the plan does not decide it again (ADR-034/035).
  insert into execution.session_exercises (
    executed_session_id, position, movement_id, planned_step_id, superset_group, rest_seconds
  )
  select p_command_id, row_number() over (order by step.position), step.movement_id,
         step.id, step.superset_group, target.target_rest_seconds
  from planning.planned_steps as step
  left join planning.strength_targets as target on target.planned_step_id = step.id
  where step.template_version_id = planned.template_version_id;

  perform system.finish_idempotency(
    receipt.receipt_id, 201::smallint, 'attempt-started', 'executed_session', p_command_id
  );

  return query
    select p_command_id, next_attempt, 0::bigint, contract.result_contract_id,
           contract.version_number, p_requested_level::text;
end
$function$;
