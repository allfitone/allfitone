-- HU-STUDIO-093, HU-STUDIO-094 and HU-SP-130 — a proposal waits for a person, who reads it
-- and may say no (ADR-057, decision 10). Confirming one comes next.
--
-- Until now a proposal was only written: nobody could open one and nothing ended it. From
-- here it has a life. `pending` waits for whoever it was written for — the professional who
-- attends her or, when she trains alone, herself — and only that person moves it: to
-- `dismissed` here, to `confirmed` later. Every other ending is the database's, and this
-- migration brings two of them: `expired`, fourteen days without an answer, which a read
-- and a command take from the clock and the hourly sweep writes down; and `cancelled`
-- when she withdraws the consent. The ones that follow a change somewhere else come in
-- `20270101090000`.
--
-- OP-ITL-007 lists to a professional what waits and what ended about one client: only what
-- was written for him, while he attends her and she shares her training, and with a line in
-- her access log. OP-ITL-011 lists her own to whoever trains alone; she never sees what was
-- written for a professional. OP-ITL-008 and OP-ITL-012 dismiss, with one reason of a closed
-- list, and tell nobody. A dismissal answers how the proposal ended and none of its words,
-- so a command never stands for a read, and whether it had already been answered.
--
-- **The sessions a proposal rests on are not stored.** They are her finished sessions with
-- working sets of that movement in the six weeks before it was written, read when the card
-- is opened and through the screening of every read of Studio: one she hid since is not
-- shown.
--
-- Its rows are read and settled inside `assistant_signals`, the scope that already writes
-- them, so no policy changes. A trigger keeps what a proposal is: it ends once, only from
-- waiting, and its words are emptied or left alone, never rewritten.
--
-- Withdrawing the consent no longer deletes them all (decision 12): what nobody saw goes,
-- what was waiting is cancelled, and whatever is left keeps its row and loses its words,
-- its figures, its movement and its changes. One that ended without changing a plan lasts
-- twelve months, as a notice does.

set lock_timeout = '5s';
set statement_timeout = '60s';

-- ---------------------------------------------------------------------------
-- How a proposal ended
-- ---------------------------------------------------------------------------

alter table intelligence.proposals
  add column settled_at timestamptz,
  add column reason text,
  alter column message drop not null,
  alter column figures drop not null,
  drop constraint ck_proposals_for_person,
  add constraint ck_proposals_for_person check (
    (for_person is null or (btrim(for_person) <> '' and char_length(for_person) <= 300))
    and (message is null or (relationship_id is null) = (for_person is null))),
  -- Emptied only after it ended, and then all of it.
  add constraint ck_proposals_content check (
    (message is null) = (figures is null)
    and (message is not null
         or (for_person is null and movement_id is null and status not in ('shadow', 'pending')))),
  add constraint ck_proposals_settled check (
    (status in ('shadow', 'pending')) = (settled_at is null)
    and (settled_at is null or settled_at >= created_at)),
  add constraint ck_proposals_reason check (case status
    when 'dismissed' then
      reason is not null and reason in ('not_now', 'disagree', 'already_handled', 'wrong_data', 'other')
    when 'cancelled' then
      reason is not null and reason in ('consent_withdrawn', 'relationship_ended', 'sharing_revoked',
        'assignment_ended', 'session_annulled', 'session_hidden', 'professional_assigned')
    when 'superseded' then reason is not null and reason in ('plan_changed', 'signal_closed')
    else reason is null end);
comment on column intelligence.proposals.settled_at is 'When it stopped waiting. Null while nobody saw it or it waits.';
comment on column intelligence.proposals.reason is 'Why it was dismissed, cancelled or superseded, of a closed list.';

create index idx_proposals_pending on intelligence.proposals (created_at) where status = 'pending';

create function intelligence.proposal_expiry(p_created_at timestamptz)
returns timestamptz
language sql
stable
set search_path = pg_catalog
as $function$
  select p_created_at + interval '14 days'
$function$;

create function intelligence.keep_proposal_tg()
returns trigger
language plpgsql
set search_path = pg_catalog
as $function$
begin
  if (new.id, new.run_id, new.subject_person_id, new.relationship_id, new.recipient_membership_id,
      new.signal_kind, new.change, new.assignment_id, new.language, new.created_at)
     is distinct from
     (old.id, old.run_id, old.subject_person_id, old.relationship_id, old.recipient_membership_id,
      old.signal_kind, old.change, old.assignment_id, old.language, old.created_at) then
    raise exception 'a proposal keeps who it is for and what it is about' using errcode = '55000';
  end if;
  if new.status is distinct from old.status then
    if old.status <> 'pending'
       or new.status not in ('confirmed', 'dismissed', 'expired', 'superseded', 'cancelled') then
      raise exception 'a proposal ends once, and only one that waits' using errcode = '55000';
    end if;
  elsif (new.settled_at, new.reason) is distinct from (old.settled_at, old.reason) then
    raise exception 'how a proposal ended is not rewritten' using errcode = '55000';
  end if;
  if (new.message is not null and new.message is distinct from old.message)
     or (new.for_person is not null and new.for_person is distinct from old.for_person)
     or (new.figures is not null and new.figures is distinct from old.figures)
     or (new.movement_id is not null and new.movement_id is distinct from old.movement_id) then
    raise exception 'what a proposal says is emptied, never rewritten' using errcode = '55000';
  end if;
  return new;
end
$function$;

create trigger trg_proposals_keep before update on intelligence.proposals
  for each row execute function intelligence.keep_proposal_tg();

-- ---------------------------------------------------------------------------
-- The card
-- ---------------------------------------------------------------------------

-- Her finished sessions with that movement in the six weeks before it was written, as the reader may see them.
create function intelligence.proposal_sessions(p_person_id uuid, p_movement_id uuid, p_written_at timestamptz)
returns jsonb
language sql
stable
set search_path = pg_catalog
as $function$
  with
  work as (
    select session.id, session.started_at,
           (session.started_at at time zone session.timezone)::date as trained_on,
           sets.achieved_reps,
           round(sets.load_value * unit.to_canonical_factor, 2) as load_kg
    from execution.executed_sessions as session
    join execution.strength_sets as sets on sets.executed_session_id = session.id
    left join catalog.units as unit on unit.code = sets.load_unit_code and unit.dimension = 'mass'
    where session.person_id = p_person_id
      and session.execution_status = 'completed'
      and session.validation_status <> 'annulled'
      and session.annulled_at is null
      and session.started_at > p_written_at - interval '6 weeks'
      and session.started_at <= p_written_at
      and sets.movement_id = p_movement_id
      and sets.kind <> 'warmup'
  ),
  per_session as (
    select work.id, work.started_at, work.trained_on,
           count(*)::integer as sets,
           max(work.load_kg) as best_load_kg,
           (array_agg(work.achieved_reps order by work.load_kg desc nulls last, work.achieved_reps desc nulls last))[1]
             as best_reps
    from work
    group by work.id, work.started_at, work.trained_on
    order by work.started_at desc, work.id desc
    limit 12
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', seen.id,
    'trained_on', seen.trained_on,
    'sets', seen.sets,
    'best_load_kg', seen.best_load_kg,
    'best_reps', seen.best_reps
  ) order by seen.started_at desc, seen.id desc), '[]'::jsonb)
  from per_session as seen
$function$;

-- How it ended, with none of its words. One that waited past its term reads as expired.
create function intelligence.proposal_state(p_proposal intelligence.proposals)
returns jsonb
language sql
stable
set search_path = pg_catalog
as $function$
  select jsonb_build_object(
    'id', p_proposal.id,
    'status', case when overdue.is then 'expired' else p_proposal.status end,
    'created_at', p_proposal.created_at,
    'expires_at', intelligence.proposal_expiry(p_proposal.created_at),
    'settled_at', case when overdue.is then intelligence.proposal_expiry(p_proposal.created_at)
                       else p_proposal.settled_at end,
    'reason', p_proposal.reason)
  from (select p_proposal.status = 'pending'
               and intelligence.proposal_expiry(p_proposal.created_at) <= clock_timestamp() as is) as overdue
$function$;

-- One proposal as its reader gets it. Its sessions are read apart, through the reader's screening.
create function intelligence.proposal_card(p_proposal intelligence.proposals)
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
        'to', change.to_value, 'unit', change.unit) order by change.kind)
      from intelligence.proposal_changes as change where change.proposal_id = p_proposal.id), '[]'::jsonb))
$function$;

-- ---------------------------------------------------------------------------
-- OP-ITL-007 and OP-ITL-011: what waits, and what ended
-- ---------------------------------------------------------------------------

create function intelligence.list_client_proposals(
  p_person_id uuid,
  p_organization_id uuid,
  p_subject_person_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  attending record;
  shared record;
  cards jsonb;
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
begin
  select * into attending
  from execution.require_attending_coach(p_person_id, p_organization_id, p_subject_person_id);
  if nullif(current_setting('app.request_id', true), '') is null then
    raise exception 'request id required for audited read' using errcode = '22023';
  end if;
  perform set_config('app.purpose', 'studio_training_review', true);

  select * into shared from execution.shared_category(attending.relationship_id, 'relationship_training');
  if shared.grant_id is null then
    perform privacy.log_access_event(
      p_subject_person_id, null, attending.relationship_id, null, null, null, null,
      'live', 'intelligence.proposals', 'denied'
    );
    return jsonb_build_object(
      'outcome', 'scope_required',
      'required_scope', jsonb_build_object('code', 'relationship_training', 'level', 'read')
    );
  end if;
  perform privacy.log_access_event(
    p_subject_person_id, null, attending.relationship_id, shared.grant_id, null,
    'relationship_training', shared.scope_version, 'live', 'intelligence.proposals', 'allowed'
  );

  perform access_control.open_contract_scope('assistant_signals', p_subject_person_id);
  select coalesce(jsonb_agg(latest.card order by latest.created_at desc, latest.id desc), '[]'::jsonb) into cards
  from (
    select proposal.id, proposal.created_at, intelligence.proposal_card(proposal) as card
    from intelligence.proposals as proposal
    where proposal.subject_person_id = p_subject_person_id
      and proposal.relationship_id = attending.relationship_id
      and proposal.recipient_membership_id = attending.membership_id
      and proposal.status <> 'shadow'
    order by proposal.created_at desc, proposal.id desc
    limit 20
  ) as latest;

  -- Her sessions as he may read them today, which the scope of the proposals would not screen.
  perform access_control.open_contract_scope('session_screening', attending.relationship_id);
  select coalesce(jsonb_agg(card.value || jsonb_build_object('sessions', intelligence.proposal_sessions(
      p_subject_person_id, (card.value #>> '{movement,id}')::uuid, (card.value ->> 'created_at')::timestamptz))
    order by card.place), '[]'::jsonb) into cards
  from jsonb_array_elements(cards) with ordinality as card(value, place);

  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
  return jsonb_build_object('outcome', 'found', 'proposals', cards);
end
$function$;

create function intelligence.list_my_proposals(p_person_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  cards jsonb;
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
begin
  if access_control.actor_kind() is distinct from 'person'
     or access_control.person() is distinct from p_person_id then
    raise exception 'person actor mismatch' using errcode = '42501';
  end if;

  -- Only what was written for her: what a professional has to decide is his until he does.
  perform access_control.open_contract_scope('assistant_signals', p_person_id);
  select coalesce(jsonb_agg(latest.card order by latest.created_at desc, latest.id desc), '[]'::jsonb) into cards
  from (
    select proposal.id, proposal.created_at,
           intelligence.proposal_card(proposal) || jsonb_build_object('sessions',
             intelligence.proposal_sessions(p_person_id, proposal.movement_id, proposal.created_at)) as card
    from intelligence.proposals as proposal
    where proposal.subject_person_id = p_person_id
      and proposal.relationship_id is null
      and proposal.status <> 'shadow'
    order by proposal.created_at desc, proposal.id desc
    limit 20
  ) as latest;
  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
  return jsonb_build_object('proposals', cards);
end
$function$;

-- ---------------------------------------------------------------------------
-- OP-ITL-008 and OP-ITL-012: saying no
-- ---------------------------------------------------------------------------

-- The caller authorized who dismisses and opened the scope of her proposals.
create function intelligence.dismiss_proposal(
  p_proposal_id uuid,
  p_subject_person_id uuid,
  p_relationship_id uuid,
  p_membership_id uuid,
  p_reason text
)
returns jsonb
language plpgsql
volatile
set search_path = pg_catalog
as $function$
declare
  waiting intelligence.proposals;
begin
  select proposal.* into waiting
  from intelligence.proposals as proposal
  where proposal.id = p_proposal_id
    and proposal.subject_person_id = p_subject_person_id
    and proposal.relationship_id is not distinct from p_relationship_id
    and proposal.recipient_membership_id is not distinct from p_membership_id
    and proposal.status <> 'shadow'
  for update;
  if not found then
    raise exception 'proposal not found' using errcode = 'P0002';
  end if;
  if waiting.status <> 'pending' or intelligence.proposal_expiry(waiting.created_at) <= clock_timestamp() then
    raise exception 'the proposal no longer waits' using errcode = '55000',
      detail = intelligence.proposal_state(waiting) ->> 'status';
  end if;

  update intelligence.proposals as proposal
  set status = 'dismissed', reason = p_reason, settled_at = clock_timestamp()
  where proposal.id = waiting.id
  returning proposal.* into waiting;
  return intelligence.proposal_state(waiting);
end
$function$;

-- What a repeated command answers: how it stands today, for whoever it was written for.
create function intelligence.settled_proposal(
  p_proposal_id uuid,
  p_subject_person_id uuid,
  p_relationship_id uuid,
  p_membership_id uuid
)
returns jsonb
language sql
stable
set search_path = pg_catalog
as $function$
  select intelligence.proposal_state(proposal)
  from intelligence.proposals as proposal
  where proposal.id = p_proposal_id
    and proposal.subject_person_id = p_subject_person_id
    and proposal.relationship_id is not distinct from p_relationship_id
    and proposal.recipient_membership_id is not distinct from p_membership_id
    and proposal.status <> 'shadow'
$function$;

create function intelligence.dismiss_client_proposal(
  p_person_id uuid,
  p_organization_id uuid,
  p_subject_person_id uuid,
  p_proposal_id uuid,
  p_reason text,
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
  answer jsonb;
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
begin
  select * into attending
  from execution.require_attending_coach(p_person_id, p_organization_id, p_subject_person_id);
  perform planning.require_training_grant(attending.relationship_id, 'read');
  if p_proposal_id is null or p_reason is null
     or p_reason not in ('not_now', 'disagree', 'already_handled', 'wrong_data', 'other') then
    raise exception 'a dismissal names a proposal and one reason of the list' using errcode = '22023';
  end if;

  select * into receipt from system.begin_idempotency(
    p_person_id, 'OP-ITL-008', p_idempotency_key, p_command_id, p_request_hash
  );
  perform access_control.open_contract_scope('assistant_signals', p_subject_person_id);
  if receipt.claimed then
    answer := intelligence.dismiss_proposal(
      p_proposal_id, p_subject_person_id, attending.relationship_id, attending.membership_id, p_reason);
    perform system.finish_idempotency(
      receipt.receipt_id, 200::smallint, 'proposal-dismissed', 'intelligence_proposal', p_proposal_id);
  else
    answer := intelligence.settled_proposal(
      receipt.aggregate_id, p_subject_person_id, attending.relationship_id, attending.membership_id);
  end if;
  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
  if answer is null then
    raise exception 'proposal not found' using errcode = 'P0002';
  end if;
  return answer || jsonb_build_object('replayed', not receipt.claimed);
end
$function$;

create function intelligence.dismiss_my_proposal(
  p_person_id uuid,
  p_proposal_id uuid,
  p_reason text,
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
  receipt record;
  answer jsonb;
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
begin
  if access_control.actor_kind() is distinct from 'person'
     or access_control.person() is distinct from p_person_id then
    raise exception 'person actor mismatch' using errcode = '42501';
  end if;
  if p_proposal_id is null or p_reason is null
     or p_reason not in ('not_now', 'disagree', 'already_handled', 'wrong_data', 'other') then
    raise exception 'a dismissal names a proposal and one reason of the list' using errcode = '22023';
  end if;

  select * into receipt from system.begin_idempotency(
    p_person_id, 'OP-ITL-012', p_idempotency_key, p_command_id, p_request_hash
  );
  perform access_control.open_contract_scope('assistant_signals', p_person_id);
  if receipt.claimed then
    answer := intelligence.dismiss_proposal(p_proposal_id, p_person_id, null, null, p_reason);
    perform system.finish_idempotency(
      receipt.receipt_id, 200::smallint, 'proposal-dismissed', 'intelligence_proposal', p_proposal_id);
  else
    answer := intelligence.settled_proposal(receipt.aggregate_id, p_person_id, null, null);
  end if;
  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
  if answer is null then
    raise exception 'proposal not found' using errcode = 'P0002';
  end if;
  return answer || jsonb_build_object('replayed', not receipt.claimed);
end
$function$;

-- ---------------------------------------------------------------------------
-- Forgetting her, and what outlived its term
-- ---------------------------------------------------------------------------

create or replace function intelligence.forget_subject(p_person_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
begin
  perform access_control.open_contract_scope('assistant_inbox', p_person_id);
  delete from intelligence.subject_state where person_id = p_person_id;
  delete from intelligence.inbox where subject_person_id = p_person_id;
  -- What nobody saw goes with the rest, and an erased account takes them all, decided or not.
  delete from intelligence.proposals
  where subject_person_id = p_person_id and (status = 'shadow' or privacy.erasing_in_this_transaction());
  delete from intelligence.notices where subject_person_id = p_person_id;
  -- What was being written for her stops, and what was read to write it goes.
  perform intelligence.close_run(run.id, 'cancelled', 'consent-withdrawn')
  from intelligence.runs as run
  where run.subject_person_id = p_person_id and run.capability = 'signal-response' and run.finished_at is null;
  update intelligence.run_steps set content = null where subject_person_id = p_person_id and content is not null;

  -- What waited is cancelled. Whatever is left keeps its row, which a plan may point to, and nothing it said.
  perform access_control.open_contract_scope('assistant_signals', p_person_id);
  update intelligence.proposals as proposal
  set status = 'cancelled', reason = 'consent_withdrawn',
      settled_at = greatest(clock_timestamp(), proposal.created_at)
  where proposal.subject_person_id = p_person_id and proposal.status = 'pending';
  delete from intelligence.proposal_changes where subject_person_id = p_person_id;
  update intelligence.proposals
  set message = null, for_person = null, figures = null, movement_id = null
  where subject_person_id = p_person_id and (message is not null or movement_id is not null);

  perform access_control.open_contract_scope('assistant_inbox', p_person_id);
  delete from intelligence.signals where subject_person_id = p_person_id;
  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
end
$function$;

create or replace function intelligence.purge()
returns integer
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
  overdue uuid[];
  person uuid;
  one integer;
  gone integer := 0;
begin
  perform intelligence.open_queue();
  -- Fourteen days without an answer. Each is written inside the scope of who it is about.
  select array_agg(distinct proposal.subject_person_id) into overdue
  from intelligence.proposals as proposal
  where proposal.status = 'pending' and intelligence.proposal_expiry(proposal.created_at) <= clock_timestamp();
  foreach person in array coalesce(overdue, '{}') loop
    perform access_control.open_contract_scope('assistant_signals', person);
    update intelligence.proposals as proposal
    set status = 'expired', settled_at = intelligence.proposal_expiry(proposal.created_at)
    where proposal.subject_person_id = person and proposal.status = 'pending'
      and intelligence.proposal_expiry(proposal.created_at) <= clock_timestamp();
    get diagnostics one = row_count;
    gone := gone + one;
  end loop;
  perform intelligence.open_queue();

  delete from intelligence.inbox where settled_at < clock_timestamp() - interval '30 days';
  get diagnostics one = row_count;
  gone := gone + one;
  update intelligence.run_steps set content = null
  where content is not null and finished_at < clock_timestamp() - interval '90 days';
  get diagnostics one = row_count;
  gone := gone + one;
  delete from intelligence.notices where created_at < clock_timestamp() - interval '12 months';
  get diagnostics one = row_count;
  gone := gone + one;
  -- What was written in shadow changed nothing and nobody points to it.
  delete from intelligence.proposals where status = 'shadow' and created_at < clock_timestamp() - interval '12 months';
  get diagnostics one = row_count;
  gone := gone + one;
  -- Neither did one that ended without being confirmed.
  delete from intelligence.proposals
  where status in ('dismissed', 'expired', 'superseded', 'cancelled')
    and settled_at < clock_timestamp() - interval '12 months';
  get diagnostics one = row_count;
  gone := gone + one;
  delete from intelligence.signals where closed_at < clock_timestamp() - interval '12 months';
  get diagnostics one = row_count;
  gone := gone + one;
  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
  return gone;
end
$function$;

-- ---------------------------------------------------------------------------
-- Ownership and privileges
-- ---------------------------------------------------------------------------

alter function intelligence.proposal_expiry(timestamptz) owner to allfit_owner;
alter function intelligence.keep_proposal_tg() owner to allfit_owner;
alter function intelligence.proposal_sessions(uuid, uuid, timestamptz) owner to allfit_owner;
alter function intelligence.proposal_state(intelligence.proposals) owner to allfit_owner;
alter function intelligence.proposal_card(intelligence.proposals) owner to allfit_owner;
alter function intelligence.list_client_proposals(uuid, uuid, uuid) owner to allfit_owner;
alter function intelligence.list_my_proposals(uuid) owner to allfit_owner;
alter function intelligence.dismiss_proposal(uuid, uuid, uuid, uuid, text) owner to allfit_owner;
alter function intelligence.settled_proposal(uuid, uuid, uuid, uuid) owner to allfit_owner;
alter function intelligence.dismiss_client_proposal(uuid, uuid, uuid, uuid, text, uuid, uuid, bytea) owner to allfit_owner;
alter function intelligence.dismiss_my_proposal(uuid, uuid, text, uuid, uuid, bytea) owner to allfit_owner;

revoke all on function intelligence.proposal_expiry(timestamptz) from public, allfit_api;
revoke all on function intelligence.keep_proposal_tg() from public, allfit_api;
revoke all on function intelligence.proposal_sessions(uuid, uuid, timestamptz) from public, allfit_api;
revoke all on function intelligence.proposal_state(intelligence.proposals) from public, allfit_api;
revoke all on function intelligence.proposal_card(intelligence.proposals) from public, allfit_api;
revoke all on function intelligence.dismiss_proposal(uuid, uuid, uuid, uuid, text) from public, allfit_api;
revoke all on function intelligence.settled_proposal(uuid, uuid, uuid, uuid) from public, allfit_api;
revoke all on function intelligence.list_client_proposals(uuid, uuid, uuid) from public;
revoke all on function intelligence.list_my_proposals(uuid) from public;
revoke all on function intelligence.dismiss_client_proposal(uuid, uuid, uuid, uuid, text, uuid, uuid, bytea) from public;
revoke all on function intelligence.dismiss_my_proposal(uuid, uuid, text, uuid, uuid, bytea) from public;

grant execute on function intelligence.list_client_proposals(uuid, uuid, uuid) to allfit_api;
grant execute on function intelligence.list_my_proposals(uuid) to allfit_api;
grant execute on function intelligence.dismiss_client_proposal(uuid, uuid, uuid, uuid, text, uuid, uuid, bytea) to allfit_api;
grant execute on function intelligence.dismiss_my_proposal(uuid, uuid, text, uuid, uuid, bytea) to allfit_api;
