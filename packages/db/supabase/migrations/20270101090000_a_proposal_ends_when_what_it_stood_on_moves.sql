-- HU-STUDIO-093 (criterion 7) and HU-SP-130 (criterion 8) — a proposal that waits ends by
-- itself when what it stood on moves (ADR-057, decision 10).
--
-- A proposal names a person, a recipient, a plan and the sessions it looked at. When one of
-- those stops being so there is nobody left to propose to, or nothing true left to propose,
-- and it is settled where the change happens, in the same transaction:
--
--   cancelled
--   · `relationship_ended`: the relationship it was written inside ended, by any path.
--   · `sharing_revoked`: she stopped sharing her training with that relationship.
--   · `assignment_ended`: the plan it would change ended or was let go, or stopped being
--     managed by that relationship.
--   · `session_annulled`, `session_hidden`: she annulled a session it rests on, or hid it
--     from that relationship.
--   · `professional_assigned`: somebody who trained alone is attended by a professional.
--
--   superseded
--   · `plan_changed`: the plan was adjusted at a step it would change.
--   · `signal_closed`: what the rules saw is no longer so.
--
-- `intelligence.end_waiting_proposals` holds the whole list, so what ends a proposal reads
-- in one place; each trigger only says what happened. Confirming compares the plan again,
-- so a change these do not watch — her routine republished — is caught there.
--
-- Only `pending` ends here. One that already ended keeps how, and one in `shadow` waits for
-- nobody.

set lock_timeout = '5s';
set statement_timeout = '60s';

-- Whether it was written looking at this session: hers, with that movement, in its six weeks.
create function intelligence.proposal_rests_on(p_proposal intelligence.proposals, p_executed_session_id uuid)
returns boolean
language sql
stable
set search_path = pg_catalog
as $function$
  select exists (
    select 1
    from execution.executed_sessions as session
    where session.id = p_executed_session_id
      and session.person_id = p_proposal.subject_person_id
      and session.started_at > p_proposal.created_at - interval '6 weeks'
      and session.started_at <= p_proposal.created_at
      and exists (
        select 1 from execution.strength_sets as sets
        where sets.executed_session_id = session.id
          and sets.movement_id = p_proposal.movement_id
          and sets.kind <> 'warmup'))
$function$;

/*
 * Ends what waits about one person for one cause. `p_about` is what moved and `p_within`
 * narrows it: the relationship a session was hidden from, or the plan a step belongs to.
 */
create function intelligence.end_waiting_proposals(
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
      else false
    end;
  get diagnostics ended = row_count;
  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
  return ended;
end
$function$;

-- ---------------------------------------------------------------------------
-- What happened, said where it happens
-- ---------------------------------------------------------------------------

create function intelligence.end_proposals_on_relationship_end_tg()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
  perform intelligence.end_waiting_proposals(new.person_id, 'relationship_ended', new.id);
  return null;
end
$function$;

create trigger trg_service_relationships_after_end_end_proposals
after update of status on relationships.service_relationships
for each row when (old.status = 'active' and new.status <> 'active')
execute function intelligence.end_proposals_on_relationship_end_tg();

create function intelligence.end_proposals_on_unsharing_tg()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
  -- A newer permission for the same category may already stand in its place.
  if not exists (select 1 from access_control.grant_of(new.relationship_id, 'relationship_training')) then
    perform intelligence.end_waiting_proposals(new.person_id, 'sharing_revoked', new.relationship_id);
  end if;
  return null;
end
$function$;

create trigger trg_data_grants_after_unsharing_end_proposals
after update of status on privacy.data_grants
for each row when (old.status = 'active' and new.status <> 'active'
  and new.scope_code = 'relationship_training' and new.relationship_id is not null)
execute function intelligence.end_proposals_on_unsharing_tg();

create function intelligence.end_proposals_on_assignment_end_tg()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
  -- Kept as her own, only what the relationship that managed it was to decide ends.
  perform intelligence.end_waiting_proposals(new.person_id, 'assignment_ended', new.id,
    case when new.lifecycle = 'personal' then new.origin_relationship_id end);
  return null;
end
$function$;

create trigger trg_program_assignments_after_lifecycle_end_proposals
after update of lifecycle on planning.program_assignments
for each row when (old.lifecycle is distinct from new.lifecycle)
execute function intelligence.end_proposals_on_assignment_end_tg();

create function intelligence.end_proposals_on_annulment_tg()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
  perform intelligence.end_waiting_proposals(new.person_id, 'session_annulled', new.id);
  return null;
end
$function$;

create trigger trg_executed_sessions_after_annulment_end_proposals
after update of annulled_at on execution.executed_sessions
for each row when (old.annulled_at is null and new.annulled_at is not null)
execute function intelligence.end_proposals_on_annulment_tg();

create function intelligence.end_proposals_on_hiding_tg()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
  perform intelligence.end_waiting_proposals(
    new.person_id, 'session_hidden', new.executed_session_id, new.relationship_id);
  return null;
end
$function$;

create trigger trg_session_visibility_denials_after_hiding_end_proposals
after insert or update of status on privacy.session_visibility_denials
for each row when (new.status = 'active')
execute function intelligence.end_proposals_on_hiding_tg();

create function intelligence.end_proposals_on_professional_tg()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
  perform intelligence.end_waiting_proposals(new.person_id, 'professional_assigned', new.id);
  return null;
end
$function$;

create trigger trg_professional_assignments_after_start_end_proposals
after insert or update of status on relationships.relationship_professional_assignments
for each row when (new.status = 'active')
execute function intelligence.end_proposals_on_professional_tg();

create function intelligence.end_proposals_on_revision_tg()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
  perform intelligence.end_waiting_proposals(
    new.person_id, 'plan_changed', new.planned_step_id, new.assignment_id);
  return null;
end
$function$;

create trigger trg_prescription_revisions_after_insert_end_proposals
after insert on planning.prescription_revisions
for each row execute function intelligence.end_proposals_on_revision_tg();

create function intelligence.end_proposals_on_signal_close_tg()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
  perform intelligence.end_waiting_proposals(new.subject_person_id, 'signal_closed', new.id);
  return null;
end
$function$;

create trigger trg_signals_after_close_end_proposals
after update of closed_at on intelligence.signals
for each row when (old.closed_at is null and new.closed_at is not null)
execute function intelligence.end_proposals_on_signal_close_tg();

-- ---------------------------------------------------------------------------
-- Ownership and privileges
-- ---------------------------------------------------------------------------

alter function intelligence.proposal_rests_on(intelligence.proposals, uuid) owner to allfit_owner;
alter function intelligence.end_waiting_proposals(uuid, text, uuid, uuid) owner to allfit_owner;
alter function intelligence.end_proposals_on_relationship_end_tg() owner to allfit_owner;
alter function intelligence.end_proposals_on_unsharing_tg() owner to allfit_owner;
alter function intelligence.end_proposals_on_assignment_end_tg() owner to allfit_owner;
alter function intelligence.end_proposals_on_annulment_tg() owner to allfit_owner;
alter function intelligence.end_proposals_on_hiding_tg() owner to allfit_owner;
alter function intelligence.end_proposals_on_professional_tg() owner to allfit_owner;
alter function intelligence.end_proposals_on_revision_tg() owner to allfit_owner;
alter function intelligence.end_proposals_on_signal_close_tg() owner to allfit_owner;

revoke all on function intelligence.proposal_rests_on(intelligence.proposals, uuid) from public, allfit_api;
revoke all on function intelligence.end_waiting_proposals(uuid, text, uuid, uuid) from public, allfit_api;
revoke all on function intelligence.end_proposals_on_relationship_end_tg() from public, allfit_api;
revoke all on function intelligence.end_proposals_on_unsharing_tg() from public, allfit_api;
revoke all on function intelligence.end_proposals_on_assignment_end_tg() from public, allfit_api;
revoke all on function intelligence.end_proposals_on_annulment_tg() from public, allfit_api;
revoke all on function intelligence.end_proposals_on_hiding_tg() from public, allfit_api;
revoke all on function intelligence.end_proposals_on_professional_tg() from public, allfit_api;
revoke all on function intelligence.end_proposals_on_revision_tg() from public, allfit_api;
revoke all on function intelligence.end_proposals_on_signal_close_tg() from public, allfit_api;
