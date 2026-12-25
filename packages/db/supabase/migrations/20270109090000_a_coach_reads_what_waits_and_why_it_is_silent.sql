-- HU-STUDIO-089, criteria 1, 5 and 6, and HU-STUDIO-090 — what a coach reads of the assistant
-- outside a client's card: what waits for him, and why it says nothing about one of them
-- (ADR-053, decision 5; ADR-057, decisions 4 and 11; OP-REL-020, OP-ITL-025).
--
-- The home. «What needs attention today» gains an entry of the assistant: the clients about
-- whom a proposal waits for his decision or a notice was not seen by him yet, the ones with
-- something to decide first and then the newest. It counts and names; the words are read on
-- her card. Only what was written for whoever reads, about a client he attends and who
-- shares her training, and never what was written in shadow. It is the look the home already
-- takes at each client and already leaves on her log, so it writes no second line.
--
-- Missed sessions in one entry. The home already lists a client for the sessions of her
-- closed week she did not log. What the assistant left about her missed sessions is counted
-- on that entry, and not again on the assistant's. When the home does not list her for them,
-- because five others come first or because she logged them since, it stays on the
-- assistant's, so nothing waits where nobody sees it.
--
-- An entry leaves by itself. It is derived on each read: a notice seen, a proposal decided
-- or one past its fourteen days no longer counts. Turning the assistant off ends nothing
-- that waits, here as on her card.
--
-- Why it is silent. `intelligence.read_client_state` answers one word about a client he
-- attends: `active`, or the first reason nothing reaches him, asked from the widest to the
-- one about her:
--
--   · `not_available`        nobody in this gym is told yet;
--   · `off_for_organization` the gym's maximum is off;
--   · `off_for_you`          his own level is off;
--   · `told_to_substitute`   whoever covers for him is told meanwhile;
--   · `no_consent`           she has not agreed to the use of AI;
--   · `not_in_plan`          her plan brings neither proposals nor notices;
--   · `used_up`              she used what her plan brings this month.
--
-- Her choice is told only when it is the reason: with his level off he reads that, of every
-- client alike. `no_consent` is the same answer whether she never agreed or took it back,
-- and carries no date and nothing of what she has. The door offers nothing to do about it.
-- A client who does not share her training is answered as on the rest of her card, with the
-- category she would have to share, and nothing else.
--
-- What her plan brings in a month was read inside `decide_signals`. It moves to
-- `intelligence.allowance_of`, so the gate and this door ask the same thing; `decide_signals`
-- is the one of `20261230090000` with that single difference. Additive.

set lock_timeout = '5s';
set statement_timeout = '60s';

-- ---------------------------------------------------------------------------
-- What waits for a professional about one client
-- ---------------------------------------------------------------------------

/*
 * Counts what the assistant left for one professional about one client and still waits:
 * proposals to decide and notices not seen. Her missed sessions are counted apart. The
 * caller has already checked that he attends her and may read her training.
 */
create function intelligence.waiting_for(
  p_membership_id uuid,
  p_relationship_id uuid,
  p_subject_person_id uuid,
  p_now timestamptz,
  out proposals integer,
  out notices integer,
  out latest_at timestamptz,
  out missed_proposals integer,
  out missed_notices integer,
  out missed_latest_at timestamptz
)
language plpgsql
volatile
set search_path = pg_catalog
as $function$
declare
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
begin
  perform access_control.open_contract_scope('assistant_signals', p_subject_person_id);
  select count(*) filter (where waiting.is_proposal and not waiting.is_missed),
         count(*) filter (where not waiting.is_proposal and not waiting.is_missed),
         max(waiting.created_at) filter (where not waiting.is_missed),
         count(*) filter (where waiting.is_proposal and waiting.is_missed),
         count(*) filter (where not waiting.is_proposal and waiting.is_missed),
         max(waiting.created_at) filter (where waiting.is_missed)
  into proposals, notices, latest_at, missed_proposals, missed_notices, missed_latest_at
  from (
    select true as is_proposal, proposal.signal_kind = 'missed-sessions' as is_missed, proposal.created_at
    from intelligence.proposals as proposal
    where proposal.subject_person_id = p_subject_person_id
      and proposal.relationship_id = p_relationship_id
      and proposal.recipient_membership_id = p_membership_id
      and proposal.status = 'pending'
      and intelligence.proposal_expiry(proposal.created_at) > p_now
    union all
    select false, notice.signal_kind = 'missed-sessions', notice.created_at
    from intelligence.notices as notice
    where notice.subject_person_id = p_subject_person_id
      and notice.relationship_id = p_relationship_id
      and notice.recipient_membership_id = p_membership_id
      and not notice.is_shadow
      and notice.seen_at is null
  ) as waiting;
  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
end
$function$;

-- ---------------------------------------------------------------------------
-- Studio's home
-- ---------------------------------------------------------------------------

/*
 * OP-REL-020 — what needs attention today in one organization. The one of `20261211090000`
 * with the assistant's entry, and what it left about missed sessions on the training entry.
 */
create or replace function relationships.read_studio_today(p_person_id uuid, p_organization_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $function$
declare
  actor_membership_id uuid;
  now_at timestamptz := clock_timestamp();
  viewer_timezone text := nullif(current_setting('app.viewer_timezone', true), '');
  notices jsonb := '{}'::jsonb;
  indicators jsonb := '{}'::jsonb;
  training_notice jsonb;
  assistant_notice jsonb;
  adherence jsonb;
begin
  if access_control.actor_kind() <> 'person'
     or access_control.person() is distinct from p_person_id then
    raise exception 'person actor mismatch' using errcode = '42501';
  end if;

  if p_organization_id is null then
    raise exception 'an organization is required' using errcode = '22023';
  end if;

  select membership.id into actor_membership_id
  from organizations.organizations as organization
  join organizations.organization_memberships as membership
    on membership.organization_id = organization.id
   and membership.person_id = p_person_id
   and membership.status = 'active'
  where organization.id = p_organization_id
    and organization.status = 'active';

  if actor_membership_id is null then
    raise exception 'a live membership is required' using errcode = '42501';
  end if;

  perform set_config('app.actor_org_id', p_organization_id::text, true);
  perform set_config('app.actor_membership_id', actor_membership_id::text, true);

  if not exists (
    select 1
    from unnest(array['invite_clients', 'assign_professionals', 'terminate_relationships',
                      'invite', 'manage_memberships', 'view_directory', 'observe_training']) as code
    where access_control.has_capability(p_organization_id, code)
  ) then
    raise exception 'a studio capability is required' using errcode = '42501';
  end if;

  if viewer_timezone is not null and not exists (
    select 1 from pg_catalog.pg_timezone_names as zone where zone.name = viewer_timezone
  ) then
    raise exception 'unknown timezone' using errcode = '22023';
  end if;

  if access_control.has_capability(p_organization_id, 'invite_clients') then
    notices := notices || jsonb_build_object('client_invitations',
      relationships.today_invitations(
        p_organization_id, 'service_relationship',
        case when access_control.has_capability(p_organization_id, 'view_directory')
             then null else actor_membership_id end,
        now_at));
  end if;

  if access_control.has_capability(p_organization_id, 'assign_professionals') then
    notices := notices || jsonb_build_object('unassigned_relationships', (
      with waiting as (
        select relationship.id, relationship.person_id, person.display_name, relationship.started_at
        from relationships.service_relationships as relationship
        join identity.people as person on person.id = relationship.person_id
        where relationship.organization_id = p_organization_id
          and relationship.status = 'active'
          and not exists (
            select 1 from relationships.relationship_professional_assignments as assignment
            where assignment.relationship_id = relationship.id
              and assignment.kind = 'holder'
              and assignment.status = 'active'
              and assignment.valid_from <= now_at
              and (assignment.valid_to is null or assignment.valid_to > now_at))
      )
      select jsonb_build_object(
        'count', (select count(*) from waiting),
        'items', coalesce((
          select jsonb_agg(jsonb_build_object(
                   'relationship_id', listed.id, 'person_id', listed.person_id,
                   'display_name', listed.display_name, 'started_at', listed.started_at)
                 order by listed.started_at, listed.id)
          from (select * from waiting order by started_at, id limit 5) as listed
        ), '[]'::jsonb))
    ));

    -- Whoever holds the coach role in force may be given a client, the one with none first of all.
    indicators := indicators || jsonb_build_object('professional_load', (
      with professionals as (
        select membership.id, person.display_name, (
                 select count(*)
                 from relationships.relationship_professional_assignments as assignment
                 join relationships.service_relationships as relationship
                   on relationship.id = assignment.relationship_id
                 where assignment.membership_id = membership.id
                   and assignment.kind = 'holder'
                   and assignment.status = 'active'
                   and assignment.valid_from <= now_at
                   and (assignment.valid_to is null or assignment.valid_to > now_at)
                   and relationship.status = 'active'
               ) as clients
        from organizations.organization_memberships as membership
        join identity.people as person on person.id = membership.person_id
        where membership.organization_id = p_organization_id
          and membership.status = 'active'
          and exists (
            select 1 from organizations.membership_roles as membership_role
            where membership_role.membership_id = membership.id
              and membership_role.role_code = 'coach'
              and membership_role.valid_to is null)
      )
      select jsonb_build_object(
        'count', (select count(*) from professionals),
        'unassigned', notices->'unassigned_relationships'->'count',
        'items', coalesce((
          select jsonb_agg(jsonb_build_object(
                   'membership_id', listed.id, 'display_name', listed.display_name,
                   'clients', listed.clients)
                 order by listed.clients desc, listed.display_name, listed.id)
          from (select * from professionals order by clients desc, display_name, id limit 12) as listed
        ), '[]'::jsonb))
    ));
  end if;

  if access_control.has_capability(p_organization_id, 'terminate_relationships') then
    notices := notices || jsonb_build_object('termination_requests', (
      with waiting as (
        select request.id, request.relationship_id, relationship.person_id, person.display_name,
               request.created_at
        from relationships.relationship_termination_requests as request
        join relationships.service_relationships as relationship on relationship.id = request.relationship_id
        join identity.people as person on person.id = relationship.person_id
        where request.organization_id = p_organization_id
          and request.status = 'pending'
      )
      select jsonb_build_object(
        'count', (select count(*) from waiting),
        'items', coalesce((
          select jsonb_agg(jsonb_build_object(
                   'request_id', listed.id, 'relationship_id', listed.relationship_id,
                   'person_id', listed.person_id, 'display_name', listed.display_name,
                   'requested_at', listed.created_at)
                 order by listed.created_at, listed.id)
          from (select * from waiting order by created_at, id limit 5) as listed
        ), '[]'::jsonb))
    ));
  end if;

  if access_control.has_capability(p_organization_id, 'invite') then
    notices := notices || jsonb_build_object('team_invitations',
      relationships.today_invitations(p_organization_id, 'membership', null, now_at));
  end if;

  if access_control.has_capability(p_organization_id, 'manage_memberships') then
    notices := notices || jsonb_build_object('team', (
      with members as (
        select membership.id, membership_role.role_code
        from organizations.organization_memberships as membership
        join organizations.membership_roles as membership_role
          on membership_role.membership_id = membership.id
         and membership_role.valid_to is null
        where membership.organization_id = p_organization_id
          and membership.status = 'active'
      )
      select jsonb_build_object(
        'count', (select count(distinct id) from members),
        'by_role', coalesce((
          select jsonb_agg(jsonb_build_object('role_code', role_code, 'count', members_in_role)
                           order by role_code)
          from (select role_code, count(distinct id) as members_in_role
                from members group by role_code) as roles
        ), '[]'::jsonb))
    ));
  end if;

  if access_control.has_capability(p_organization_id, 'view_directory') then
    notices := notices || jsonb_build_object('new_relationships', (
      with recent as (
        select relationship.id, relationship.person_id, person.display_name, relationship.started_at
        from relationships.service_relationships as relationship
        join identity.people as person on person.id = relationship.person_id
        where relationship.organization_id = p_organization_id
          and relationship.status = 'active'
          and relationship.started_at > now_at - interval '7 days'
      )
      select jsonb_build_object(
        'count', (select count(*) from recent),
        'items', coalesce((
          select jsonb_agg(jsonb_build_object(
                   'relationship_id', listed.id, 'person_id', listed.person_id,
                   'display_name', listed.display_name, 'started_at', listed.started_at)
                 order by listed.started_at desc, listed.id desc)
          from (select * from recent order by started_at desc, id desc limit 5) as listed
        ), '[]'::jsonb))
    ));

    if viewer_timezone is not null then
      indicators := indicators || jsonb_build_object('relationship_changes',
        relationships.today_relationship_changes(p_organization_id, viewer_timezone, now_at));
    end if;
  end if;

  if access_control.has_capability(p_organization_id, 'observe_training') then
    if nullif(current_setting('app.request_id', true), '') is null then
      raise exception 'request id required for audited read' using errcode = '22023';
    end if;
    perform set_config('app.purpose', 'studio_attention_today', true);

    -- One look per client, materialized: the notices and the sum all come out of it.
    with evaluated as materialized (
      select * from relationships.today_training(p_organization_id, now_at)
    ),
    looked as (
      select * from evaluated where evaluated.not_logged > 0 or evaluated.recent_count > 0
    ),
    listed as (
      select * from looked order by not_logged desc, display_name, person_id limit 5
    ),
    -- What the assistant left for whoever reads: the look above is only at clients he attends.
    left_for_him as materialized (
      select evaluated.relationship_id, evaluated.person_id, evaluated.display_name, waiting.*,
             exists (select 1 from listed
                     where listed.relationship_id = evaluated.relationship_id and listed.not_logged > 0) as is_listed
      from evaluated
      cross join lateral intelligence.waiting_for(
        actor_membership_id, evaluated.relationship_id, evaluated.person_id, now_at) as waiting
    ),
    -- Her missed sessions go in the entry the home lists for them; the rest is the assistant's.
    apart as (
      select entry.relationship_id, entry.person_id, entry.display_name,
             entry.proposals + case when entry.is_listed then 0 else entry.missed_proposals end as proposals,
             entry.notices + case when entry.is_listed then 0 else entry.missed_notices end as notices,
             case when entry.is_listed then entry.latest_at
                  else greatest(entry.latest_at, entry.missed_latest_at) end as latest_at
      from left_for_him as entry
    ),
    waiting as (
      select * from apart where apart.proposals + apart.notices > 0
    )
    select jsonb_build_object(
             'count', (select count(*) from looked),
             'items', coalesce((
               select jsonb_agg(jsonb_build_object(
                        'person_id', listed.person_id,
                        'display_name', listed.display_name,
                        'relationship_id', listed.relationship_id,
                        'closed_week', case when listed.planned > 0 then jsonb_build_object(
                          'week_starts_on', listed.week_starts_on,
                          'planned', listed.planned,
                          'not_logged', listed.not_logged) end,
                        'recent_results', jsonb_build_object(
                          'count', listed.recent_count,
                          'last_ended_at', listed.last_ended_at),
                        'assistant', jsonb_build_object(
                          'proposals', coalesce(entry.missed_proposals, 0),
                          'notices', coalesce(entry.missed_notices, 0)))
                      order by listed.not_logged desc, listed.display_name, listed.person_id)
               from listed
               left join left_for_him as entry
                 on entry.relationship_id = listed.relationship_id and entry.is_listed
             ), '[]'::jsonb)),
           jsonb_build_object(
             'count', (select count(*) from waiting),
             'items', coalesce((
               select jsonb_agg(jsonb_build_object(
                        'person_id', shown.person_id,
                        'display_name', shown.display_name,
                        'relationship_id', shown.relationship_id,
                        'proposals', shown.proposals,
                        'notices', shown.notices,
                        'latest_at', shown.latest_at)
                      order by (shown.proposals > 0) desc, shown.latest_at desc, shown.display_name, shown.person_id)
               from (
                 select * from waiting
                 order by (proposals > 0) desc, latest_at desc, display_name, person_id
                 limit 5
               ) as shown
             ), '[]'::jsonb)),
           relationships.today_adherence(
             (select coalesce(jsonb_agg(jsonb_build_object(
                       'closed_through', evaluated.closed_through, 'weeks', evaluated.weeks)), '[]'::jsonb)
                from evaluated),
             now_at)
      into training_notice, assistant_notice, adherence;

    notices := notices || jsonb_build_object('training', training_notice, 'assistant', assistant_notice);
    indicators := indicators || jsonb_build_object('training_adherence', adherence);
  end if;

  return jsonb_build_object(
    'organization_id', p_organization_id,
    'generated_at', now_at,
    'empty', not exists (
      select 1 from jsonb_each(notices) as notice
      where notice.key <> 'team' and (notice.value->>'count')::integer > 0),
    'notices', notices,
    'indicators', indicators
  );
end
$function$;

-- ---------------------------------------------------------------------------
-- What her plan brings in a month
-- ---------------------------------------------------------------------------

/*
 * The proposals and the notices a month allows about her, each null when her plan brings
 * none. Declared with no number is not unlimited: the numbers agreed are 4 and 8.
 */
create function intelligence.allowance_of(p_person_id uuid, out proposals integer, out notices integer)
language plpgsql
stable
set search_path = pg_catalog
as $function$
begin
  if intelligence.exposure_level() = 'shadow' then
    -- Nobody is told at `shadow`, so her plan is not asked: the numbers agreed.
    proposals := 4;
    notices := 8;
    return;
  end if;
  select nullif(coalesce(feature.limit_value, 4), 0) into proposals
  from payments.feature_for(p_person_id, 'assistant_proposals') as feature
  where feature.declared and feature.enabled;
  select nullif(coalesce(feature.limit_value, 8), 0) into notices
  from payments.feature_for(p_person_id, 'assistant_notices') as feature
  where feature.declared and feature.enabled;
end
$function$;

/*
 * Passes through the gate everything open about her that was not told yet, for each of its
 * recipients. The caller holds her lock and her consent.
 */
create or replace function intelligence.decide_signals(
  p_person_id uuid,
  p_now timestamptz,
  out proposals integer,
  out notices integer,
  out silenced integer
)
language plpgsql
volatile
set search_path = pg_catalog
as $function$
declare
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
  zone text;
  most_proposals integer;
  most_notices integer;
  attended boolean;
  pending record;
  decided record;
begin
  perform access_control.open_contract_scope('assistant_signals', p_person_id);
  proposals := 0;
  notices := 0;
  silenced := 0;
  zone := intelligence.person_timezone(p_person_id, p_now);

  select allowance.proposals, allowance.notices into most_proposals, most_notices
  from intelligence.allowance_of(p_person_id) as allowance;

  -- Whoever stopped attending her, or no longer sees her training, holds no place.
  update intelligence.gate_decisions as decision
  set answer = 'suppress', reason = 'recipient_left', allowed_at = null, decided_at = p_now
  from intelligence.signals as signal
  where signal.id = decision.signal_id and signal.closed_at is null and signal.delivered_at is null
    and decision.subject_person_id = p_person_id and decision.relationship_id is not null
    and not exists (
      select 1 from intelligence.recipients_of(p_person_id) as recipient
      where recipient.relationship_id = decision.relationship_id
        and recipient.membership_id = decision.recipient_membership_id);
  attended := exists (select 1 from intelligence.recipients_of(p_person_id));

  for pending in
    select signal, recipient.audience, recipient.relationship_id, recipient.membership_id,
           not intelligence.is_let_out(recipient.organization_ids) as is_shadow
    from (
      select 'professional' as audience, professional.relationship_id, professional.membership_id,
             array[professional.organization_id] as organization_ids
      from intelligence.recipients_of(p_person_id) as professional
      union all
      select case when attended then 'attended' else 'alone' end, null, null, coalesce((
        select array_agg(relationship.organization_id)
        from relationships.service_relationships as relationship
        where relationship.person_id = p_person_id and relationship.status = 'active'), '{}')
    ) as recipient
    cross join intelligence.signals as signal
    join intelligence.gate_outcomes as outcome
      on outcome.signal_kind = signal.kind and outcome.audience = recipient.audience
    where signal.subject_person_id = p_person_id and signal.closed_at is null and signal.delivered_at is null
    order by recipient.relationship_id nulls last, outcome.priority, signal.opened_at, signal.id
  loop
    select * into decided from intelligence.gate(
      pending.signal, pending.audience, pending.relationship_id, pending.membership_id, pending.is_shadow,
      most_proposals, most_notices, zone, p_now);
    insert into intelligence.gate_decisions as known (
      signal_id, subject_person_id, relationship_id, recipient_membership_id, answer, reason, is_shadow, allowed_at, decided_at)
    values ((pending.signal).id, p_person_id, pending.relationship_id, pending.membership_id, decided.answer,
      decided.reason, pending.is_shadow, case when decided.answer <> 'suppress' then p_now end, p_now)
    on conflict on constraint uq_gate_decisions_recipient do update
    set answer = excluded.answer, reason = excluded.reason, is_shadow = excluded.is_shadow, decided_at = excluded.decided_at,
        allowed_at = case when excluded.allowed_at is null then null
                          when known.is_shadow = excluded.is_shadow then coalesce(known.allowed_at, excluded.allowed_at)
                          else excluded.allowed_at end;
    proposals := proposals + (decided.answer = 'proposal')::integer;
    notices := notices + (decided.answer = 'notice')::integer;
    silenced := silenced + (decided.answer = 'suppress')::integer;
  end loop;

  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
end
$function$;

-- ---------------------------------------------------------------------------
-- Why the assistant says nothing about a client
-- ---------------------------------------------------------------------------

/*
 * OP-ITL-025 — whether the assistant is watching a client for the professional who attends
 * her, or the first reason nothing reaches him. Read-only, and one line on her log.
 */
create function intelligence.read_client_state(p_person_id uuid, p_organization_id uuid, p_subject_person_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $function$
declare
  attending record;
  shared record;
  levels jsonb;
  consented boolean;
  allowance record;
  used record;
  zone text;
  now_at timestamptz := clock_timestamp();
  state text;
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
      'live', 'intelligence.client_state', 'denied'
    );
    return jsonb_build_object(
      'outcome', 'scope_required',
      'required_scope', jsonb_build_object('code', 'relationship_training', 'level', 'read')
    );
  end if;
  perform privacy.log_access_event(
    p_subject_person_id, null, attending.relationship_id, shared.grant_id, null,
    'relationship_training', shared.scope_version, 'live', 'intelligence.client_state', 'allowed'
  );

  -- From the widest reason to the one about her: her choice is told only when it is the reason.
  levels := intelligence.professional_level(attending.membership_id, p_organization_id);
  if not intelligence.is_let_out(array[p_organization_id]) then
    state := 'not_available';
  elsif levels ->> 'maximum_level' = 'off' then
    state := 'off_for_organization';
  elsif levels ->> 'level' = 'off' then
    state := 'off_for_you';
  else
    perform access_control.open_contract_scope('assistant_inbox', p_subject_person_id);
    consented := exists (
      select 1 from intelligence.consents as consent
      where consent.person_id = p_subject_person_id and consent.ended_at is null);
    perform access_control.open_contract_scope('assistant_signals', p_subject_person_id);
    if not exists (
      select 1 from intelligence.recipients_of(p_subject_person_id) as recipient
      where recipient.relationship_id = attending.relationship_id
        and recipient.membership_id = attending.membership_id
    ) then
      state := 'told_to_substitute';
    elsif not consented then
      state := 'no_consent';
    else
      select * into allowance from intelligence.allowance_of(p_subject_person_id);
      zone := intelligence.person_timezone(p_subject_person_id, now_at);
      -- What the gate counts: each signal it allowed this month of hers, outside shadow.
      select count(distinct decision.signal_id) filter (where decision.answer = 'proposal') as proposals,
             count(distinct decision.signal_id) filter (where decision.answer = 'notice') as notices
      into used
      from intelligence.gate_decisions as decision
      where decision.subject_person_id = p_subject_person_id
        and not decision.is_shadow
        and decision.allowed_at > now_at - interval '33 days'
        and date_trunc('month', intelligence.local_day(zone, decision.allowed_at))
              = date_trunc('month', intelligence.local_day(zone, now_at));
      state := case
        when allowance.proposals is null and allowance.notices is null then 'not_in_plan'
        when coalesce(used.proposals >= allowance.proposals, true)
         and coalesce(used.notices >= allowance.notices, true) then 'used_up'
        else 'active' end;
    end if;
    perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
  end if;

  return jsonb_build_object('outcome', 'found', 'state', state);
end
$function$;

comment on function intelligence.read_client_state(uuid, uuid, uuid) is
  'OP-ITL-025. Whether the assistant watches a client for the professional who attends her, or the first reason it does not.';

alter function intelligence.waiting_for(uuid, uuid, uuid, timestamptz) owner to allfit_owner;
alter function intelligence.allowance_of(uuid) owner to allfit_owner;
alter function intelligence.read_client_state(uuid, uuid, uuid) owner to allfit_owner;

revoke all on function intelligence.waiting_for(uuid, uuid, uuid, timestamptz) from public, allfit_api, allfit_assistant;
revoke all on function intelligence.allowance_of(uuid) from public, allfit_api, allfit_assistant;
revoke all on function intelligence.read_client_state(uuid, uuid, uuid) from public, allfit_assistant;

grant execute on function intelligence.read_client_state(uuid, uuid, uuid) to allfit_api;
