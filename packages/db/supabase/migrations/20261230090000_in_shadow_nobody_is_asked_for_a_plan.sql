-- In shadow nobody is asked for a plan (ADR-057, decisions 4 and 13; TECH-350, TECH-351).
--
-- The gate reads what a month allows from her plan, and a plan that does not declare the two
-- functions opens nothing. That is right where somebody is told. At `shadow` nobody is: the
-- level exists so that the team reads what the assistant would have written, and it has to
-- be read before any plan is on sale. Asked there, the plan left it nobody to write about.
--
--   · **At `shadow` the ceilings are the agreed numbers,** 4 proposals and 8 notices a
--     month, whatever her plan says and also when she has none.
--   · **Past `shadow` nothing changes.** At `internal`, `beta` and `on` the plan is asked of
--     everybody, also of whoever is decided in shadow there.
--   · **Her consent is asked as before,** and so are the ceilings of a run and of a day,
--     which are what bounds the spending.
--
-- `decide_signals` is the one of `20261224100000` with that single difference. Additive.

set lock_timeout = '5s';
set statement_timeout = '60s';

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

  if intelligence.exposure_level() = 'shadow' then
    -- Nobody is told at `shadow`, so her plan is not asked: the numbers agreed.
    most_proposals := 4;
    most_notices := 8;
  else
    -- Declared with no number is not unlimited: the numbers agreed are 4 and 8.
    select nullif(coalesce(feature.limit_value, 4), 0) into most_proposals
    from payments.feature_for(p_person_id, 'assistant_proposals') as feature
    where feature.declared and feature.enabled;
    select nullif(coalesce(feature.limit_value, 8), 0) into most_notices
    from payments.feature_for(p_person_id, 'assistant_notices') as feature
    where feature.declared and feature.enabled;
  end if;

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
