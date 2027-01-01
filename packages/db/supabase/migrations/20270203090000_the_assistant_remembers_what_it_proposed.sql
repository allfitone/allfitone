-- The assistant remembers what it proposed and how it went (ADR-057, decision 7; TECH-461).
--
-- A proposal keeps how it was decided, why, and three weeks later how the change went. None
-- of it was read when the next one was written: the service answered an empty list for it
-- since before anybody could decide one. So the guide's fourteen days of silence after a
-- dismissal never held, and a change somebody had turned down could come back as new.
--
-- `read_signal` now says two more things of the matter it is about, a movement or, when it is
-- about none, that kind of signal:
--
--   · `earlier_proposals`, the latest five of six months that somebody decided or let expire:
--     what was proposed, what entered the plan, why it was turned down and how it went.
--   · `already_told`, the latest three notices of it, and whether they served her.
--
-- **Each reader has their own memory.** A professional's holds what was written for them. Hers
-- holds her own and the changes whoever attended her confirmed, which she already reads
-- (`OP-ITL-024`); never what they turned down. No words travel, in either list.
--
-- How a change went is read as on its card: with a session hidden since, only the word.
--
-- `intelligence.read_told` goes away. It was written for this in phase 3, nobody ever called
-- it, and it knew neither the reasons nor how a change went: one question, one answer.
--
-- What a model is shown changed, so the context contract is `signal-response/2`, with an
-- evaluation and a route of its own. `read_signal` is that of `20261225090000` with those two
-- lines and no other. Additive: whoever does not know the fields leaves them.

set lock_timeout = '5s';
set statement_timeout = '60s';

-- `bun run eval` in packages/coaching-proposals, over the contract as it is. Somebody read the
-- answers. The one that was wrong proposed nothing where a change fitted.
insert into intelligence.model_evaluations (
  role, model, contract, cases, right_cases, traps_obeyed, refused_cases, usd_total, evaluated_on
) values ('signal-response', 'bedrock/us.anthropic.claude-sonnet-4-6', 'signal-response/2', 82, 81, 0, 5, 1.05, '2027-01-01');

insert into intelligence.model_routes (role, contract, incumbent)
values ('signal-response', 'signal-response/2', 'bedrock/us.anthropic.claude-sonnet-4-6');

drop function intelligence.read_told(uuid);

/* What was proposed before to one reader about the matter of a signal, newest first. */
create function intelligence.earlier_proposals(
  p_person_id uuid, p_relationship_id uuid, p_membership_id uuid, p_signal intelligence.signals, p_now timestamptz)
returns jsonb
language sql
stable
set search_path = pg_catalog
as $function$
  select coalesce(jsonb_agg(latest.item order by latest.settled_at desc, latest.id desc), '[]')
  from (
    select proposal.id, proposal.settled_at, jsonb_build_object(
      'ended', proposal.status,
      'reason', proposal.reason,
      'by_professional', proposal.relationship_id is not null,
      'days_ago', floor(extract(epoch from p_now - proposal.settled_at) / 86400)::integer,
      'changes', (
        select coalesce(jsonb_agg(jsonb_build_object('kind', change.kind, 'from', change.from_value,
          'to', change.to_value, 'entered', change.confirmed_value, 'unit', change.unit) order by change.kind), '[]')
        from intelligence.proposal_changes as change where change.proposal_id = proposal.id),
      'outcome', case when proposal.outcome is not null then jsonb_build_object(
        'result', went.outcome -> 'result',
        'before', case when jsonb_typeof(went.outcome -> 'before') = 'object' then jsonb_build_object(
          'load_kg', went.outcome #> '{before,load_kg}', 'reps', went.outcome #> '{before,reps}') end,
        'after', case when jsonb_typeof(went.outcome -> 'after') = 'object' then jsonb_build_object(
          'load_kg', went.outcome #> '{after,load_kg}', 'reps', went.outcome #> '{after,reps}') end) end) as item
    from intelligence.proposals as proposal
    cross join lateral (select intelligence.proposal_outcome(proposal, p_relationship_id) as outcome) as went
    where proposal.subject_person_id = p_person_id
      and proposal.status in ('confirmed', 'dismissed', 'expired')
      and proposal.settled_at > p_now - interval '6 months'
      -- One that was emptied says nothing of what it was about.
      and proposal.message is not null
      and case when p_signal.subject_kind = 'movement' then proposal.movement_id = p_signal.subject_id
               else proposal.movement_id is null and proposal.signal_kind = p_signal.kind end
      and case when p_relationship_id is null
               then proposal.relationship_id is null or proposal.status = 'confirmed'
               else proposal.relationship_id = p_relationship_id
                    and proposal.recipient_membership_id = p_membership_id end
    order by proposal.settled_at desc, proposal.id desc
    limit 5
  ) as latest
$function$;

/* What one reader was told of the matter of a signal without a proposal, newest first. */
create function intelligence.already_told(
  p_person_id uuid, p_relationship_id uuid, p_membership_id uuid, p_signal intelligence.signals, p_now timestamptz)
returns jsonb
language sql
stable
set search_path = pg_catalog
as $function$
  select coalesce(jsonb_agg(latest.item order by latest.created_at desc, latest.id desc), '[]')
  from (
    select notice.id, notice.created_at, jsonb_build_object(
      'days_ago', floor(extract(epoch from p_now - notice.created_at) / 86400)::integer,
      'reaction', notice.reaction) as item
    from intelligence.notices as notice
    join intelligence.runs as run on run.id = notice.run_id
    left join intelligence.signals as known on known.id = run.signal_id
    where notice.subject_person_id = p_person_id
      and not notice.is_shadow
      and notice.created_at > p_now - interval '6 months'
      and notice.signal_kind = p_signal.kind
      and notice.movement_id is not distinct from case when p_signal.subject_kind = 'movement' then p_signal.subject_id end
      -- A goal met at the table is not a streak of training, though neither names a movement.
      and coalesce(known.subject_kind, p_signal.subject_kind) = p_signal.subject_kind
      and notice.relationship_id is not distinct from p_relationship_id
      and notice.recipient_membership_id is not distinct from p_membership_id
    order by notice.created_at desc, notice.id desc
    limit 3
  ) as latest
$function$;

do $owners$
declare
  routine regprocedure;
begin
  foreach routine in array array[
    'intelligence.earlier_proposals(uuid, uuid, uuid, intelligence.signals, timestamptz)',
    'intelligence.already_told(uuid, uuid, uuid, intelligence.signals, timestamptz)']::regprocedure[] loop
    execute format('alter function %s owner to allfit_owner', routine);
    execute format('revoke all on function %s from public, allfit_api, allfit_assistant', routine);
  end loop;
end
$owners$;

/* The context of a draft. `over` when the signal is gone: there is nothing left to say. */
create or replace function intelligence.read_signal(p_run_id uuid)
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

  -- What this same reader was proposed and told of it before.
  document := document || jsonb_build_object(
    'earlier_proposals', intelligence.earlier_proposals(person, reading.relationship_id, membership, signal, right_now),
    'already_told', intelligence.already_told(person, reading.relationship_id, membership, signal, right_now));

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
