-- TECH-451 — the assistant proposes a change only over a plan she may change
-- (ADR-057, decision 10).
--
-- Whoever trains without a professional confirms a proposal over her own routine, and over
-- nothing else. A plan a gym left her when it stopped managing it is the gym's content: the
-- proposal waited, she asked to apply it, and it was refused. So it is not written. The step
-- a draft is about is found among what is hers, a routine she owns inside a programme she
-- owns, which is what a confirmation asks. With no such step the draft offers no change and
-- she is told what happened, as when her plan leaves nothing small to move.
--
-- What the scope shows. A routine and a programme say whose they are in their own row, which
-- the scope of her signals did not open. It opens the ones she owns and no other: one that is
-- not hers stays unseen, and unseen answers the same as not hers.
--
-- What already waited. A proposal written before this over a plan that is not hers ends as
-- `cancelled`, with `plan_not_own`, so she is not left with something she can only dismiss.

set lock_timeout = '5s';
set statement_timeout = '60s';

-- ---------------------------------------------------------------------------
-- Whose a routine and a programme are
-- ---------------------------------------------------------------------------

create policy session_templates_select_signals on planning.session_templates
  for select to allfit_owner
  using (owner_person_id = (select access_control.contract_scope('assistant_signals')::uuid));
create policy programs_select_signals on planning.programs
  for select to allfit_owner
  using (owner_person_id = (select access_control.contract_scope('assistant_signals')::uuid));

-- Whether a version of a routine and the version of the programme that holds it are both of
-- content she owns. A change enters nothing else.
create function planning.is_own_plan(p_person_id uuid, p_program_version_id uuid, p_template_version_id uuid)
returns boolean
language sql
stable
set search_path = pg_catalog
as $function$
  select exists (
    select 1
    from planning.session_template_versions as routine
    join planning.session_templates as parent on parent.id = routine.template_id
    where routine.id = p_template_version_id and parent.owner_person_id = p_person_id
  ) and exists (
    select 1
    from planning.program_versions as followed
    join planning.programs as program on program.id = followed.program_id
    where followed.id = p_program_version_id and program.owner_person_id = p_person_id
  )
$function$;

-- ---------------------------------------------------------------------------
-- The step a draft is about
-- ---------------------------------------------------------------------------

-- Alone, the step is looked for among what is hers. With a professional it is as before:
-- their adjustment enters her plan whoever wrote the routine.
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
      and case when p_relationship_id is null
          then assignment.lifecycle = 'personal'
               and planning.is_own_plan(p_person_id, assignment.program_version_id, planned.template_version_id)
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

-- ---------------------------------------------------------------------------
-- What already waited over a plan that is not hers
-- ---------------------------------------------------------------------------

alter table intelligence.proposals
  drop constraint ck_proposals_reason,
  add constraint ck_proposals_reason check (case status
    when 'dismissed' then
      reason is not null and reason in ('not_now', 'disagree', 'already_handled', 'wrong_data', 'other')
    when 'cancelled' then
      reason is not null and reason in ('consent_withdrawn', 'relationship_ended', 'sharing_revoked',
        'assignment_ended', 'session_annulled', 'session_hidden', 'professional_assigned', 'plan_not_own')
    when 'superseded' then reason is not null and reason in ('plan_changed', 'signal_closed')
    else reason is null end);

/*
 * Ends what waits about one person for one cause. `p_about` is what moved and `p_within`
 * narrows it: the relationship a session was hidden from, or the plan a step belongs to.
 */
create or replace function intelligence.end_waiting_proposals(
  p_subject_person_id uuid,
  p_cause text,
  p_about uuid,
  p_within uuid default null
)
returns integer
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $function$
declare
  ended integer;
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
begin
  perform access_control.open_contract_scope('assistant_signals', p_subject_person_id);
  update intelligence.proposals as proposal
  set status = case when p_cause in ('plan_changed', 'signal_closed') then 'superseded' else 'cancelled' end,
      reason = p_cause,
      settled_at = greatest(clock_timestamp(), proposal.created_at)
  where proposal.subject_person_id = p_subject_person_id
    and proposal.status = 'pending'
    and case p_cause
      when 'relationship_ended' then proposal.relationship_id = p_about
      when 'sharing_revoked' then proposal.relationship_id = p_about
      when 'assignment_ended' then
        proposal.assignment_id = p_about and (p_within is null or proposal.relationship_id = p_within)
      when 'session_annulled' then intelligence.proposal_rests_on(proposal, p_about)
      when 'session_hidden' then
        proposal.relationship_id = p_within and intelligence.proposal_rests_on(proposal, p_about)
      when 'professional_assigned' then proposal.relationship_id is null
      when 'plan_changed' then
        proposal.assignment_id = p_within and exists (
          select 1 from intelligence.proposal_changes as change
          where change.proposal_id = proposal.id and change.planned_step_id = p_about)
      when 'signal_closed' then exists (
        select 1 from intelligence.runs as run
        where run.id = proposal.run_id and run.signal_id = p_about)
      -- Hers to decide, over a step of a routine or a programme that is not hers.
      when 'plan_not_own' then proposal.relationship_id is null and exists (
        select 1
        from intelligence.proposal_changes as change
        join planning.planned_steps as planned on planned.id = change.planned_step_id
        where change.proposal_id = proposal.id
          and not planning.is_own_plan(p_subject_person_id, (
            select assignment.program_version_id from planning.program_assignments as assignment
            where assignment.id = proposal.assignment_id), planned.template_version_id))
      else false
    end;
  get diagnostics ended = row_count;
  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
  return ended;
end
$function$;

do $ended$
declare
  subject uuid;
begin
  for subject in
    select distinct proposal.subject_person_id
    from intelligence.proposals as proposal
    where proposal.status = 'pending' and proposal.relationship_id is null
  loop
    perform intelligence.end_waiting_proposals(subject, 'plan_not_own', null);
  end loop;
end
$ended$;

-- ---------------------------------------------------------------------------
-- Ownership and privileges
-- ---------------------------------------------------------------------------

alter function planning.is_own_plan(uuid, uuid, uuid) owner to allfit_owner;
revoke all on function planning.is_own_plan(uuid, uuid, uuid) from public, allfit_api, allfit_assistant;
