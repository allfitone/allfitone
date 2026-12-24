-- HU-SP-129, HU-SP-133 and HU-STUDIO-089 — what the assistant said is read and answered
-- (ADR-057, decisions 8, 11 and 12; OP-ITL-013, 016, 017, 019 and 023).
--
-- The service has left notices since the day it wrote its first one, and nobody could read
-- them: the table had no door. These are the doors. A person reads the notes written to her,
-- says whether one served her, deletes one, and reads in one place everything the assistant
-- keeps about her. A professional reads what he was told about one client and marks it seen.
--
-- **A note and a notice are one row, read from two sides.** What was written to her has no
-- recipient; what was written to whoever attends her has theirs. She never reads theirs and
-- they never read hers, so her answer lives on her rows only and `seen_at` on theirs only.
--
-- **Three «no me sirve» in a row turn a kind off** (TECH-350, criterion 6). The row is her
-- last three answers of one kind, by when she gave them. The three that turn a kind off are
-- stamped, so after she turns it back on it takes three new ones. The mute is hers like any
-- other: saying afterwards that one served her does not lift it. Two answers given at the
-- same instant may each miss the other; the next one counts both.
--
-- **Deleting a note deletes what was read to write it.** Its run and what the gate decided
-- stay, with no content, because the figures the back office reads count them.
--
-- **Forgetting a decided proposal empties it.** One she applied keeps its row, which her
-- routine points to, and none of what it said or changed. One that ended any other way is
-- deleted. One that still waits is decided first. What is emptied is no longer shown to the
-- service when it writes the next one.
--
-- **What a professional was told is read like the rest of her training:** while she shares
-- it, with every reading on her access log. Marking one seen asks for the same.

set lock_timeout = '5s';
set statement_timeout = '60s';

-- ---------------------------------------------------------------------------
-- What each side leaves on what it was told
-- ---------------------------------------------------------------------------

alter table intelligence.notices
  add column seen_at timestamptz,
  add column reaction text,
  add column reacted_at timestamptz,
  add column reaction_counted_at timestamptz;

alter table intelligence.notices
  add constraint ck_notices_reaction check (reaction is null or reaction in ('useful', 'not_useful')),
  add constraint ck_notices_reacted check (
    (reaction is null) = (reacted_at is null)
    and (reaction_counted_at is null or reaction = 'not_useful')),
  add constraint ck_notices_side check (
    case when recipient_membership_id is null then seen_at is null else reaction is null end);

comment on column intelligence.notices.seen_at is
  'When the professional it was written to marked it seen. Never set on a note written to the person.';
comment on column intelligence.notices.reaction is
  'Whether the note served the person it was written to: useful or not_useful. Never set on a professional''s notice.';
comment on column intelligence.notices.reaction_counted_at is
  'When this not_useful was one of the three in a row that turned its kind off, so it is not counted again.';

-- ---------------------------------------------------------------------------
-- What is read of one
-- ---------------------------------------------------------------------------

create function intelligence.notice_card(p_notice intelligence.notices)
returns jsonb
language sql
stable
set search_path = pg_catalog
as $function$
  select jsonb_build_object(
    'id', p_notice.id,
    'signal_kind', p_notice.signal_kind,
    'movement', case when p_notice.movement_id is not null then jsonb_build_object(
      'id', p_notice.movement_id,
      'name', (select movement.name from catalog.movements as movement where movement.id = p_notice.movement_id)) end,
    'language', p_notice.language,
    'message', p_notice.message,
    'figures', p_notice.figures,
    'created_at', p_notice.created_at)
$function$;

-- Her notes from the newest, a page at a time. The scope is opened by whoever calls.
create function intelligence.notes_of(p_person_id uuid, p_before uuid, p_limit integer)
returns jsonb
language sql
stable
set search_path = pg_catalog
as $function$
  with page as (
    select note, row_number() over (order by note.id desc) as place
    from intelligence.notices as note
    where note.subject_person_id = p_person_id
      and note.recipient_membership_id is null
      and not note.is_shadow
      and (p_before is null or note.id < p_before)
    order by note.id desc
    limit p_limit + 1
  )
  select jsonb_build_object(
    'notes', coalesce(jsonb_agg(
      intelligence.notice_card(page.note) || jsonb_build_object('reaction', (page.note).reaction)
      order by page.place) filter (where page.place <= p_limit), '[]'::jsonb),
    'next_before', case when count(*) > p_limit
                        then max((page.note).id::text) filter (where page.place = p_limit) end)
  from page
$function$;

-- ---------------------------------------------------------------------------
-- Her notes in Space (OP-ITL-016)
-- ---------------------------------------------------------------------------

create function intelligence.list_my_notes(p_person_id uuid, p_before uuid, p_limit integer)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  answer jsonb;
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
begin
  perform intelligence.require_person(p_person_id);
  if p_limit is null or p_limit not between 1 and 50 then
    raise exception 'a page has from one to fifty notes' using errcode = '22023';
  end if;

  -- Only what was written to her: what whoever attends her was told is theirs.
  perform access_control.open_contract_scope('assistant_signals', p_person_id);
  answer := intelligence.notes_of(p_person_id, p_before, p_limit);
  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
  return answer;
end
$function$;

create function intelligence.delete_my_note(
  p_person_id uuid, p_note_id uuid,
  p_idempotency_key uuid, p_command_id uuid, p_request_hash bytea
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  receipt record;
  written_by_run uuid;
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
begin
  perform intelligence.require_person(p_person_id);
  if p_note_id is null then
    raise exception 'a deletion names a note' using errcode = '22023', detail = '["note_id"]';
  end if;

  select * into receipt from system.begin_idempotency(
    p_person_id, 'space'::system.command_surface, 'space',
    'OP-ITL-016', p_idempotency_key, p_command_id, p_request_hash
  );
  if receipt.claimed then
    perform access_control.open_contract_scope('assistant_signals', p_person_id);
    delete from intelligence.notices as note
    where note.id = p_note_id
      and note.subject_person_id = p_person_id
      and note.recipient_membership_id is null
      and not note.is_shadow
    returning note.run_id into written_by_run;
    if not found then
      raise exception 'note not found' using errcode = 'P0002';
    end if;
    -- What was read to write it goes with it. The run stays: its figures are counted.
    update intelligence.run_steps set content = null where run_id = written_by_run and content is not null;
    perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
    perform system.finish_idempotency(
      receipt.receipt_id, 204::smallint, 'assistant-note-deleted', 'intelligence_notice', p_note_id);
  end if;
  return jsonb_build_object('replayed', not receipt.claimed);
end
$function$;

-- ---------------------------------------------------------------------------
-- «Me sirve», «no me sirve» (OP-ITL-017)
-- ---------------------------------------------------------------------------

-- Her last three answers of a kind, all «no me sirve» and none counted before, turn it off.
create function intelligence.mute_after_three(p_person_id uuid, p_signal_kind text)
returns void
language plpgsql
set search_path = pg_catalog
as $function$
declare
  in_a_row uuid[];
begin
  select array_agg(answered.id) filter (
    where answered.reaction = 'not_useful' and answered.reaction_counted_at is null)
  into in_a_row
  from (
    select note.id, note.reaction, note.reaction_counted_at
    from intelligence.notices as note
    where note.subject_person_id = p_person_id
      and note.recipient_membership_id is null
      and not note.is_shadow
      and note.signal_kind = p_signal_kind
      and note.reaction is not null
    order by note.reacted_at desc, note.id desc
    limit 3
  ) as answered;

  if cardinality(in_a_row) = 3 then
    perform intelligence.write_mute(null, p_person_id, p_signal_kind, true);
    update intelligence.notices set reaction_counted_at = clock_timestamp() where id = any(in_a_row);
  end if;
end
$function$;

create function intelligence.react_to_my_note(
  p_person_id uuid, p_note_id uuid, p_reaction text,
  p_idempotency_key uuid, p_command_id uuid, p_request_hash bytea
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  receipt record;
  note intelligence.notices;
  outcome text := 'assistant-note-unchanged';
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
begin
  perform intelligence.require_person(p_person_id);
  if p_note_id is null or p_reaction is null or p_reaction not in ('useful', 'not_useful') then
    raise exception 'a note is answered with one of two' using errcode = '22023', detail = '["reaction"]';
  end if;

  select * into receipt from system.begin_idempotency(
    p_person_id, 'space'::system.command_surface, 'space',
    'OP-ITL-017', p_idempotency_key, p_command_id, p_request_hash
  );
  perform access_control.open_contract_scope('assistant_signals', p_person_id);
  -- Sent again, it says how the note it answered stands now.
  select known.* into note
  from intelligence.notices as known
  where known.id = case when receipt.claimed then p_note_id else receipt.aggregate_id end
    and known.subject_person_id = p_person_id
    and known.recipient_membership_id is null
    and not known.is_shadow
  for update;
  if not found then
    raise exception 'note not found' using errcode = 'P0002';
  end if;

  if receipt.claimed then
    if note.reaction is distinct from p_reaction then
      update intelligence.notices as answered
      set reaction = p_reaction, reacted_at = clock_timestamp(), reaction_counted_at = null
      where answered.id = note.id
      returning answered.* into note;
      outcome := 'assistant-note-answered';
      if p_reaction = 'not_useful' then
        perform intelligence.mute_after_three(p_person_id, note.signal_kind);
      end if;
    end if;
    perform system.finish_idempotency(
      receipt.receipt_id, 200::smallint, outcome, 'intelligence_notice', note.id);
  end if;
  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);

  return jsonb_build_object(
    'id', note.id, 'reaction', note.reaction, 'reacted_at', note.reacted_at,
    'muted', exists (
      select 1 from intelligence.mutes as mute
      where mute.membership_id is null and mute.subject_person_id = p_person_id
        and mute.signal_kind = note.signal_kind),
    'replayed', not receipt.claimed);
end
$function$;

-- ---------------------------------------------------------------------------
-- What the assistant knows about her (OP-ITL-019)
-- ---------------------------------------------------------------------------

create function intelligence.read_my_memory(p_person_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  proposals jsonb;
  notes jsonb;
  right_now timestamptz := clock_timestamp();
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
begin
  perform intelligence.require_person(p_person_id);
  proposals := intelligence.list_my_proposals(p_person_id) -> 'proposals';
  perform access_control.open_contract_scope('assistant_signals', p_person_id);
  notes := intelligence.notes_of(p_person_id, null, 20) -> 'notes';
  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);

  -- What she declared is read exactly as the service reads it: nothing here it does not take.
  return jsonb_build_object(
    'declared', coalesce((
      select jsonb_agg(jsonb_build_object('attribute_code', claim.attribute_code, 'value', claim.value_text,
        'declared_at', claim.valid_from) order by claim.attribute_code, claim.value_text)
      from identity.fitness_profile_claims as claim
      where claim.person_id = p_person_id and claim.valid_to is null and claim.value_text is not null
        and claim.provenance = 'person_declared'), '[]'::jsonb),
    'limitations', coalesce((
      select jsonb_agg(jsonb_build_object('id', claim.id, 'type', claim.context_type, 'area', claim.body_area,
        'since', claim.valid_from) order by claim.valid_from desc, claim.id)
      from identity.health_context_claims as claim
      where claim.person_id = p_person_id and claim.valid_from <= right_now
        and (claim.valid_to is null or claim.valid_to > right_now)), '[]'::jsonb),
    'mutes', intelligence.mutes_of(null, p_person_id) -> 'mutes',
    'notes', notes,
    'proposals', proposals);
end
$function$;

create function intelligence.forget_my_proposal(
  p_person_id uuid, p_proposal_id uuid,
  p_idempotency_key uuid, p_command_id uuid, p_request_hash bytea
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  receipt record;
  decided intelligence.proposals;
  outcome text := 'assistant-proposal-forgotten';
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
begin
  perform intelligence.require_person(p_person_id);
  if p_proposal_id is null then
    raise exception 'forgetting names a proposal' using errcode = '22023', detail = '["proposal_id"]';
  end if;

  select * into receipt from system.begin_idempotency(
    p_person_id, 'space'::system.command_surface, 'space',
    'OP-ITL-019', p_idempotency_key, p_command_id, p_request_hash
  );
  if receipt.claimed then
    perform access_control.open_contract_scope('assistant_signals', p_person_id);
    -- Only what was written for her: what a professional decided about her is his.
    select known.* into decided
    from intelligence.proposals as known
    where known.id = p_proposal_id
      and known.subject_person_id = p_person_id
      and known.relationship_id is null
      and known.status <> 'shadow'
    for update;
    if not found then
      raise exception 'proposal not found' using errcode = 'P0002';
    end if;
    if decided.status = 'pending' and intelligence.proposal_expiry(decided.created_at) > clock_timestamp() then
      raise exception 'a proposal that waits is decided before it is forgotten'
        using errcode = '55000', detail = 'pending';
    end if;

    if decided.status = 'confirmed' then
      -- Her routine points to this row, so it stays, with nothing of what it said or changed.
      delete from intelligence.proposal_changes where proposal_id = p_proposal_id;
      update intelligence.proposals
      set message = null, for_person = null, figures = null, movement_id = null
      where id = p_proposal_id and (message is not null or movement_id is not null);
      if not found then
        outcome := 'assistant-proposal-unchanged';
      end if;
    else
      delete from intelligence.proposals where id = p_proposal_id;
    end if;
    perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
    perform system.finish_idempotency(
      receipt.receipt_id, 204::smallint, outcome, 'intelligence_proposal', p_proposal_id);
  end if;
  return jsonb_build_object('replayed', not receipt.claimed);
end
$function$;

-- ---------------------------------------------------------------------------
-- What a professional was told about a client (OP-ITL-023, OP-ITL-013)
-- ---------------------------------------------------------------------------

create function intelligence.list_client_notices(
  p_person_id uuid, p_organization_id uuid, p_subject_person_id uuid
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
      'live', 'intelligence.notices', 'denied'
    );
    return jsonb_build_object(
      'outcome', 'scope_required',
      'required_scope', jsonb_build_object('code', 'relationship_training', 'level', 'read')
    );
  end if;
  perform privacy.log_access_event(
    p_subject_person_id, null, attending.relationship_id, shared.grant_id, null,
    'relationship_training', shared.scope_version, 'live', 'intelligence.notices', 'allowed'
  );

  -- Only what he was told: her own notes are hers, and a colleague's notices are theirs.
  perform access_control.open_contract_scope('assistant_signals', p_subject_person_id);
  select coalesce(jsonb_agg(
    intelligence.notice_card(latest.notice) || jsonb_build_object('seen_at', (latest.notice).seen_at)
    order by (latest.notice).id desc), '[]'::jsonb) into cards
  from (
    select notice
    from intelligence.notices as notice
    where notice.subject_person_id = p_subject_person_id
      and notice.relationship_id = attending.relationship_id
      and notice.recipient_membership_id = attending.membership_id
      and not notice.is_shadow
    order by notice.id desc
    limit 20
  ) as latest;
  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
  return jsonb_build_object('outcome', 'found', 'notices', cards);
end
$function$;

create function intelligence.acknowledge_client_notice(
  p_person_id uuid, p_organization_id uuid, p_subject_person_id uuid, p_notice_id uuid,
  p_idempotency_key uuid, p_command_id uuid, p_request_hash bytea
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  attending record;
  receipt record;
  notice intelligence.notices;
  outcome text := 'assistant-notice-unchanged';
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
begin
  select * into attending
  from execution.require_attending_coach(p_person_id, p_organization_id, p_subject_person_id);
  perform planning.require_training_grant(attending.relationship_id, 'read');
  if p_notice_id is null then
    raise exception 'an acknowledgement names a notice' using errcode = '22023', detail = '["notice_id"]';
  end if;

  select * into receipt from system.begin_idempotency(
    p_person_id, 'OP-ITL-013', p_idempotency_key, p_command_id, p_request_hash
  );
  perform access_control.open_contract_scope('assistant_signals', p_subject_person_id);
  select known.* into notice
  from intelligence.notices as known
  where known.id = case when receipt.claimed then p_notice_id else receipt.aggregate_id end
    and known.subject_person_id = p_subject_person_id
    and known.relationship_id = attending.relationship_id
    and known.recipient_membership_id = attending.membership_id
    and not known.is_shadow
  for update;
  if not found then
    raise exception 'notice not found' using errcode = 'P0002';
  end if;

  if receipt.claimed then
    -- Seen stays as it was first seen.
    if notice.seen_at is null then
      update intelligence.notices as seen
      set seen_at = clock_timestamp()
      where seen.id = notice.id
      returning seen.* into notice;
      outcome := 'assistant-notice-seen';
    end if;
    perform system.finish_idempotency(
      receipt.receipt_id, 200::smallint, outcome, 'intelligence_notice', notice.id);
  end if;
  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
  return jsonb_build_object('id', notice.id, 'seen_at', notice.seen_at, 'replayed', not receipt.claimed);
end
$function$;

-- ---------------------------------------------------------------------------
-- What the service is shown of what was proposed before
-- ---------------------------------------------------------------------------

-- The same reading as before, without a proposal that was emptied: forgotten is not shown.
create or replace function intelligence.read_told(p_run_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
  run intelligence.runs;
  zone text;
  answer jsonb;
begin
  perform from intelligence.require_open_run(p_run_id);
  select known.* into strict run from intelligence.runs as known where known.id = p_run_id;
  perform access_control.open_contract_scope('assistant_signals', run.subject_person_id);
  zone := intelligence.person_timezone(run.subject_person_id, clock_timestamp());
  select jsonb_build_object('outcome', 'found',
    'told', coalesce((
      select jsonb_agg(jsonb_build_object('kind', latest.signal_kind,
        'day', intelligence.local_day(zone, latest.created_at)) order by latest.created_at desc)
      from (
        select notice.signal_kind, notice.created_at from intelligence.notices as notice
        where notice.subject_person_id = run.subject_person_id and notice.is_shadow is not distinct from run.is_shadow
          and notice.relationship_id is not distinct from run.relationship_id
          and notice.recipient_membership_id is not distinct from run.recipient_membership_id
        order by notice.created_at desc limit 5
      ) as latest), '[]'),
    'proposed', coalesce((
      select jsonb_agg(jsonb_build_object('kind', latest.signal_kind, 'status', latest.status,
        'day', intelligence.local_day(zone, latest.created_at), 'changes', (
          select coalesce(jsonb_agg(jsonb_build_object('kind', change.kind, 'from', change.from_value,
            'to', change.to_value, 'unit', change.unit) order by change.kind), '[]')
          from intelligence.proposal_changes as change where change.proposal_id = latest.id
        )) order by latest.created_at desc)
      from (
        select proposal.* from intelligence.proposals as proposal
        join intelligence.signals as signal on signal.id = run.signal_id
        where proposal.subject_person_id = run.subject_person_id
          and proposal.message is not null
          and proposal.movement_id is not distinct from case when signal.subject_kind = 'movement' then signal.subject_id end
          and (proposal.status = 'shadow') is not distinct from run.is_shadow
          and proposal.relationship_id is not distinct from run.relationship_id
          and proposal.recipient_membership_id is not distinct from run.recipient_membership_id
        order by proposal.created_at desc limit 5
      ) as latest), '[]')) into answer;
  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
  return answer;
end
$function$;

-- ---------------------------------------------------------------------------
-- Ownership and privileges
-- ---------------------------------------------------------------------------

do $owners$
declare
  routine regprocedure;
begin
  foreach routine in array array[
    'intelligence.notice_card(intelligence.notices)', 'intelligence.notes_of(uuid, uuid, integer)',
    'intelligence.mute_after_three(uuid, text)',
    'intelligence.list_my_notes(uuid, uuid, integer)',
    'intelligence.delete_my_note(uuid, uuid, uuid, uuid, bytea)',
    'intelligence.react_to_my_note(uuid, uuid, text, uuid, uuid, bytea)',
    'intelligence.read_my_memory(uuid)',
    'intelligence.forget_my_proposal(uuid, uuid, uuid, uuid, bytea)',
    'intelligence.list_client_notices(uuid, uuid, uuid)',
    'intelligence.acknowledge_client_notice(uuid, uuid, uuid, uuid, uuid, uuid, bytea)'
  ]::regprocedure[] loop
    execute format('alter function %s owner to allfit_owner', routine);
    execute format('revoke all on function %s from public, allfit_api', routine);
  end loop;
end
$owners$;

grant execute on function intelligence.list_my_notes(uuid, uuid, integer) to allfit_api;
grant execute on function intelligence.delete_my_note(uuid, uuid, uuid, uuid, bytea) to allfit_api;
grant execute on function intelligence.react_to_my_note(uuid, uuid, text, uuid, uuid, bytea) to allfit_api;
grant execute on function intelligence.read_my_memory(uuid) to allfit_api;
grant execute on function intelligence.forget_my_proposal(uuid, uuid, uuid, uuid, bytea) to allfit_api;
grant execute on function intelligence.list_client_notices(uuid, uuid, uuid) to allfit_api;
grant execute on function intelligence.acknowledge_client_notice(uuid, uuid, uuid, uuid, uuid, uuid, bytea) to allfit_api;
