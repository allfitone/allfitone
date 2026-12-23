-- A gate says what is told, to whom and how (ADR-057, decision 4; TECH-350).
--
-- A signal says that something holds. Between it and a person there is now a decision, in SQL
-- and with its reason: `suppress`, `notice` or `proposal`. The checks, in order: how far the
-- assistant is let out, her consent, her plan, who receives it, their level, what they muted,
-- the ceilings and what was already proposed.
--
--   · **Who receives it.** The professional who attends her, in each gym where she shares her
--     training: whoever covers for the holder, or the holder. And she herself, always.
--   · **What each of them is told is data.** `gate_outcomes` is a row per signal and audience.
--     Changes go only to the professional when there is one.
--   · **A professional never learns what they could not open.** The rules measure everything
--     she did. If part of it was hidden from them, or belongs to another gym, it is not told.
--   · **The lower level counts:** the professional's or the maximum of the organization.
--     Nobody said anything yet means `proposes`.
--   · **The ceilings are the ones of her plan,** read like any other function of it. A version
--     that does not declare them opens nothing. One thing a day to each recipient about her.
--   · **What is allowed takes a place,** in the day and in the month, and keeps it while it
--     waits to be told. It is decided again every time she is measured, until then.
--   · **In shadow all of it is decided and nobody is told.** Those decisions are marked and
--     take no place from the real ones.
--
-- Her consent is asked by whoever calls, which holds it until the transaction ends. The
-- ceiling on a day's spending arrives with the runs that spend. The levels and the mutes have
-- no door yet: their commands arrive with the screens that use them, and so does switching a
-- signal off after three reactions. Nothing is told in this migration.

set lock_timeout = '5s';
set statement_timeout = '60s';

-- ---------------------------------------------------------------------------
-- How far, organization by organization
-- ---------------------------------------------------------------------------

alter table intelligence.exposure
  add column organization_id uuid,
  add constraint fk_exposure_organization foreign key (organization_id) references organizations.organizations (id) on delete cascade,
  -- An organization is of the team, invited, or left out.
  add constraint ck_exposure_organization check (organization_id is null or level in ('off', 'internal', 'beta'));
create index idx_exposure_organization on intelligence.exposure (organization_id, set_at desc)
  where organization_id is not null;

create or replace function intelligence.exposure_level()
returns text
language sql
stable
security definer
set search_path = pg_catalog
as $function$
  select coalesce(
    (select current.level from intelligence.exposure as current
     where current.organization_id is null
     order by current.set_at desc, current.id desc limit 1),
    'off')
$function$;

/*
 * Whether what is decided reaches somebody of these organizations. If it does not, it is
 * decided in shadow. Who has no gym waits for `on`.
 */
create function intelligence.is_let_out(p_organization_ids uuid[])
returns boolean
language sql
stable
set search_path = pg_catalog
as $function$
  with own as (
    select (select current.level from intelligence.exposure as current
            where current.organization_id = asked.id
            order by current.set_at desc, current.id desc limit 1) as level
    from unnest(p_organization_ids) as asked(id)
  )
  select case intelligence.exposure_level()
    when 'on' then not exists (select 1 from own) or exists (select 1 from own where own.level is distinct from 'off')
    when 'beta' then exists (select 1 from own where own.level in ('internal', 'beta'))
    when 'internal' then exists (select 1 from own where own.level = 'internal')
    else false
  end
$function$;

-- ---------------------------------------------------------------------------
-- What each one chose
-- ---------------------------------------------------------------------------

create table intelligence.settings (
  id uuid not null default extensions.uuid_generate_v7(),
  -- Hers, a professional's in one organization, or the maximum of an organization.
  person_id uuid,
  membership_id uuid,
  organization_id uuid,
  level text not null,
  updated_at timestamptz not null default clock_timestamp(),
  constraint pk_settings primary key (id),
  constraint fk_settings_person foreign key (person_id) references identity.people (id) on delete cascade,
  constraint fk_settings_membership foreign key (membership_id) references organizations.organization_memberships (id) on delete cascade,
  constraint fk_settings_organization foreign key (organization_id) references organizations.organizations (id) on delete cascade,
  constraint ck_settings_one_scope check (num_nonnulls(person_id, membership_id, organization_id) = 1),
  constraint ck_settings_level check (level in ('off', 'flags', 'proposes'))
);
create unique index uidx_settings_person on intelligence.settings (person_id) where person_id is not null;
create unique index uidx_settings_membership on intelligence.settings (membership_id) where membership_id is not null;
create unique index uidx_settings_organization on intelligence.settings (organization_id) where organization_id is not null;
comment on table intelligence.settings is
  'How much the assistant may say: off, flags (it tells) or proposes (it tells and proposes).';

create table intelligence.mutes (
  id uuid not null default extensions.uuid_generate_v7(),
  -- Whose silence it is: a professional's in one organization, or hers.
  membership_id uuid,
  -- About whom. Without it, a professional silences the kind for every client.
  subject_person_id uuid,
  signal_kind text not null,
  created_at timestamptz not null default clock_timestamp(),
  constraint pk_mutes primary key (id),
  constraint fk_mutes_membership foreign key (membership_id) references organizations.organization_memberships (id) on delete cascade,
  constraint fk_mutes_subject foreign key (subject_person_id) references identity.people (id) on delete cascade,
  constraint ck_mutes_somebody check (num_nonnulls(membership_id, subject_person_id) > 0),
  constraint ck_mutes_signal_kind check (signal_kind in (
    'missed-sessions', 'stalled-progress', 'performance-drop', 'progress', 'nutrition-gap', 'plan-ending'))
);
create unique index uidx_mutes_one on intelligence.mutes (membership_id, subject_person_id, signal_kind)
  nulls not distinct;
create index idx_mutes_subject on intelligence.mutes (subject_person_id) where subject_person_id is not null;
comment on table intelligence.mutes is
  '«Do not tell me about this». Without a membership it is the person''s own.';

-- ---------------------------------------------------------------------------
-- What comes out of each signal
-- ---------------------------------------------------------------------------

create table intelligence.gate_outcomes (
  signal_kind text not null,
  audience text not null,
  answer text not null,
  -- What a proposal leaves ready to confirm.
  change text,
  -- Which goes first when a day has room for one.
  priority smallint not null,
  constraint pk_gate_outcomes primary key (signal_kind, audience),
  constraint uq_gate_outcomes_priority unique (audience, priority),
  constraint ck_gate_outcomes_signal_kind check (signal_kind in (
    'missed-sessions', 'stalled-progress', 'performance-drop', 'progress', 'nutrition-gap', 'plan-ending')),
  constraint ck_gate_outcomes_audience check (audience in ('professional', 'attended', 'alone')),
  constraint ck_gate_outcomes_answer check (answer in ('suppress', 'notice', 'proposal')),
  constraint ck_gate_outcomes_change check (
    (answer = 'proposal') = (change is not null)
    and case audience when 'professional' then change in ('prescription', 'observation') else change = 'routine' end),
  -- The assistant does not contradict the coach in front of their client.
  constraint ck_gate_outcomes_attended check (audience <> 'attended' or answer <> 'proposal')
);
comment on table intelligence.gate_outcomes is
  'What comes out of each signal for the professional, for who has one and for who trains alone.';

insert into intelligence.gate_outcomes (audience, priority, signal_kind, answer, change) values
  ('professional', 1, 'performance-drop', 'proposal', 'prescription'),
  ('professional', 2, 'missed-sessions', 'proposal', 'observation'),
  ('professional', 3, 'stalled-progress', 'proposal', 'prescription'),
  ('professional', 4, 'plan-ending', 'notice', null),
  ('professional', 5, 'nutrition-gap', 'notice', null),
  ('professional', 6, 'progress', 'notice', null),
  -- To her, what she has just achieved goes first.
  ('attended', 1, 'progress', 'notice', null),
  ('attended', 2, 'missed-sessions', 'notice', null),
  ('attended', 3, 'nutrition-gap', 'notice', null),
  ('attended', 4, 'performance-drop', 'suppress', null),
  ('attended', 5, 'stalled-progress', 'suppress', null),
  ('attended', 6, 'plan-ending', 'suppress', null),
  ('alone', 1, 'progress', 'notice', null),
  ('alone', 2, 'performance-drop', 'proposal', 'routine'),
  ('alone', 3, 'missed-sessions', 'notice', null),
  ('alone', 4, 'stalled-progress', 'proposal', 'routine'),
  ('alone', 5, 'plan-ending', 'notice', null),
  ('alone', 6, 'nutrition-gap', 'notice', null);

-- ---------------------------------------------------------------------------
-- What was decided and why
-- ---------------------------------------------------------------------------

create table intelligence.gate_decisions (
  id uuid not null default extensions.uuid_generate_v7(),
  signal_id uuid not null,
  subject_person_id uuid not null,
  -- The professional who receives it. Without one, she does.
  relationship_id uuid,
  recipient_membership_id uuid,
  answer text not null,
  reason text not null,
  is_shadow boolean not null,
  -- Since when it holds a place in the day and in the month.
  allowed_at timestamptz,
  decided_at timestamptz not null default clock_timestamp(),
  constraint pk_gate_decisions primary key (id),
  constraint uq_gate_decisions_recipient unique nulls not distinct (signal_id, relationship_id, recipient_membership_id),
  constraint fk_gate_decisions_signal foreign key (signal_id) references intelligence.signals (id) on delete cascade,
  constraint fk_gate_decisions_subject foreign key (subject_person_id) references identity.people (id) on delete cascade,
  constraint fk_gate_decisions_relationship foreign key (relationship_id, subject_person_id) references relationships.service_relationships (id, person_id) on delete restrict,
  constraint fk_gate_decisions_membership foreign key (recipient_membership_id) references organizations.organization_memberships (id) on delete restrict,
  constraint ck_gate_decisions_recipient check ((relationship_id is null) = (recipient_membership_id is null)),
  constraint ck_gate_decisions_answer check (answer in ('suppress', 'notice', 'proposal')),
  constraint ck_gate_decisions_allowed check ((answer = 'suppress') = (allowed_at is null)),
  constraint ck_gate_decisions_reason check (
    case answer
      when 'proposal' then reason = 'allowed'
      when 'notice' then reason in ('allowed', 'level_flags', 'nothing_to_change', 'plan', 'proposals_used')
      else reason in ('plan', 'recipient_left', 'not_for_them', 'not_shared', 'level_off', 'muted',
                      'told_today', 'notices_used', 'already_proposed')
    end)
);
create index idx_gate_decisions_subject on intelligence.gate_decisions (subject_person_id, allowed_at);
create index idx_gate_decisions_relationship on intelligence.gate_decisions (relationship_id) where relationship_id is not null;
create index idx_gate_decisions_membership on intelligence.gate_decisions (recipient_membership_id)
  where recipient_membership_id is not null;
comment on table intelligence.gate_decisions is
  'The last thing the gate decided about a signal for each recipient, and why. It goes with the signal.';

alter table intelligence.settings owner to allfit_owner;
alter table intelligence.settings enable row level security;
alter table intelligence.settings force row level security;
revoke all on intelligence.settings from public, allfit_api;
alter table intelligence.mutes owner to allfit_owner;
alter table intelligence.mutes enable row level security;
alter table intelligence.mutes force row level security;
revoke all on intelligence.mutes from public, allfit_api;
alter table intelligence.gate_outcomes owner to allfit_owner;
alter table intelligence.gate_outcomes enable row level security;
alter table intelligence.gate_outcomes force row level security;
revoke all on intelligence.gate_outcomes from public, allfit_api;
alter table intelligence.gate_decisions owner to allfit_owner;
alter table intelligence.gate_decisions enable row level security;
alter table intelligence.gate_decisions force row level security;
revoke all on intelligence.gate_decisions from public, allfit_api;

create policy gate_outcomes_select_owner on intelligence.gate_outcomes
  for select to allfit_owner using (true);

create policy gate_decisions_all_signals on intelligence.gate_decisions
  for all to allfit_owner
  using (subject_person_id = (select access_control.contract_scope('assistant_signals')::uuid))
  with check (subject_person_id = (select access_control.contract_scope('assistant_signals')::uuid));

create policy settings_select_signals on intelligence.settings
  for select to allfit_owner
  using ((select access_control.contract_scope('assistant_signals')) is not null
         and (person_id is null or person_id = (select access_control.contract_scope('assistant_signals')::uuid)));
create policy mutes_select_signals on intelligence.mutes
  for select to allfit_owner
  using ((select access_control.contract_scope('assistant_signals')) is not null
         and (subject_person_id is null
              or subject_person_id = (select access_control.contract_scope('assistant_signals')::uuid)));

-- Erasing the account of a person, who may be the professional.
create policy settings_all_self on intelligence.settings
  for all to allfit_owner
  using (access_control.is_self(person_id) or exists (
    select 1 from organizations.organization_memberships as membership
    where membership.id = settings.membership_id and access_control.is_self(membership.person_id)));
create policy mutes_all_self on intelligence.mutes
  for all to allfit_owner
  using (access_control.is_self(subject_person_id) or exists (
    select 1 from organizations.organization_memberships as membership
    where membership.id = mutes.membership_id and access_control.is_self(membership.person_id)));

-- Who attends her, what she shares and hid, and who manages her programme.
create policy relationship_professional_assignments_select_signals
  on relationships.relationship_professional_assignments
  for select to allfit_owner
  using (person_id = (select access_control.contract_scope('assistant_signals')::uuid));
create policy data_grants_select_signals on privacy.data_grants
  for select to allfit_owner
  using (person_id = (select access_control.contract_scope('assistant_signals')::uuid));
create policy session_visibility_denials_select_signals on privacy.session_visibility_denials
  for select to allfit_owner
  using (person_id = (select access_control.contract_scope('assistant_signals')::uuid));
create policy assignment_management_periods_select_signals on planning.assignment_management_periods
  for select to allfit_owner
  using (person_id = (select access_control.contract_scope('assistant_signals')::uuid));

-- ---------------------------------------------------------------------------
-- The gate
-- ---------------------------------------------------------------------------

-- The professional who receives what is found about her, one in each gym.
create function intelligence.recipients_of(p_person_id uuid)
returns table (relationship_id uuid, organization_id uuid, membership_id uuid)
language sql
stable
set search_path = pg_catalog
as $function$
  select relationship.id, relationship.organization_id, attending.membership_id
  from relationships.service_relationships as relationship
  join organizations.organizations as organization
    on organization.id = relationship.organization_id and organization.status = 'active'
  cross join lateral (
    select professional.membership_id
    from relationships.relationship_professional_assignments as professional
    join organizations.organization_memberships as membership
      on membership.id = professional.membership_id and membership.status = 'active'
    where professional.relationship_id = relationship.id
      and professional.id = execution.attending_assignment(relationship.id, professional.membership_id)
    order by (professional.kind = 'substitute') desc, professional.id
    limit 1
  ) as attending
  where relationship.person_id = p_person_id
    and relationship.status = 'active'
    and exists (select 1 from access_control.grant_of(relationship.id, 'relationship_training'))
$function$;

/*
 * Whether that professional could open everything the signal was measured with. The rules
 * look back ten weeks at most.
 */
create function intelligence.is_shared(p_signal intelligence.signals, p_relationship_id uuid, p_now timestamptz)
returns boolean
language sql
stable
set search_path = pg_catalog
as $function$
  select case p_signal.subject_kind
    when 'nutrition' then exists (select 1 from access_control.grant_of(p_relationship_id, 'nutrition_intake'))
    when 'assignment' then exists (
      select 1 from planning.assignment_management_periods as managed
      where managed.assignment_id = p_signal.subject_id
        and managed.relationship_id = p_relationship_id and managed.ended_at is null)
    else
      not exists (
        select 1 from execution.executed_sessions as session
        where session.person_id = p_signal.subject_person_id
          and session.execution_status = 'completed'
          and session.annulled_at is null
          and session.started_at between p_now - interval '10 weeks' and p_now
          and session.context_relationship_id is distinct from p_relationship_id
          and not (
            session.is_autonomous
            and exists (select 1 from access_control.grant_of(p_relationship_id, 'prior_training_history'))
            and not exists (
              select 1 from privacy.session_visibility_denials as denial
              where denial.executed_session_id = session.id
                and denial.relationship_id = p_relationship_id and denial.status = 'active')))
      -- What was due counts every programme she follows, also one that is not theirs.
      and (p_signal.subject_kind = 'movement' or not exists (
        select 1 from planning.program_assignments as assignment
        where assignment.person_id = p_signal.subject_person_id
          and assignment.lifecycle in ('active', 'personal')
          and not exists (
            select 1 from planning.assignment_management_periods as managed
            where managed.assignment_id = assignment.id
              and managed.relationship_id = p_relationship_id and managed.ended_at is null)))
  end
$function$;

/*
 * What is told of a signal to one recipient, and why. Without a relationship the recipient
 * is the person. `p_ceilings` carries what her plan allows in a month, null for closed.
 */
create function intelligence.gate(
  p_signal intelligence.signals,
  p_audience text,
  p_relationship_id uuid,
  p_membership_id uuid,
  p_shadow boolean,
  p_proposals integer,
  p_notices integer,
  p_timezone text,
  p_now timestamptz,
  out answer text,
  out reason text
)
language plpgsql
stable
set search_path = pg_catalog
as $function$
declare
  levels constant text[] := array['off', 'flags', 'proposes'];
  today date := intelligence.local_day(p_timezone, p_now);
  outcome intelligence.gate_outcomes%rowtype;
  held intelligence.gate_decisions%rowtype;
  level integer;
  used record;
begin
  answer := 'suppress';
  if p_proposals is null and p_notices is null then
    reason := 'plan';
    return;
  end if;

  select * into strict outcome from intelligence.gate_outcomes as cell
  where cell.signal_kind = p_signal.kind and cell.audience = p_audience;
  if outcome.answer = 'suppress' then
    reason := 'not_for_them';
    return;
  end if;
  if p_relationship_id is not null and not intelligence.is_shared(p_signal, p_relationship_id, p_now) then
    reason := 'not_shared';
    return;
  end if;

  select coalesce(min(array_position(levels, setting.level)), 3) into level
  from intelligence.settings as setting
  where case when p_membership_id is null then setting.person_id = p_signal.subject_person_id
        else setting.membership_id = p_membership_id or setting.organization_id = (
          select membership.organization_id from organizations.organization_memberships as membership
          where membership.id = p_membership_id) end;
  if level = 1 then
    reason := 'level_off';
    return;
  end if;
  if exists (
    select 1 from intelligence.mutes as mute
    where mute.signal_kind = p_signal.kind
      and mute.membership_id is not distinct from p_membership_id
      and (mute.subject_person_id is null or mute.subject_person_id = p_signal.subject_person_id)
  ) then
    reason := 'muted';
    return;
  end if;

  -- What already has its place keeps it, and does not count against itself.
  select * into held from intelligence.gate_decisions as decision
  where decision.signal_id = p_signal.id and decision.is_shadow = p_shadow and decision.allowed_at is not null
    and decision.relationship_id is not distinct from p_relationship_id
    and decision.recipient_membership_id is not distinct from p_membership_id;
  -- Told to the professional and to her, a signal is one thing of the month.
  select
    count(distinct decision.signal_id) filter (where decision.answer = 'proposal' and month.is_this) as proposals,
    count(distinct decision.signal_id) filter (where decision.answer = 'notice' and month.is_this) as notices,
    coalesce(bool_or(
      decision.recipient_membership_id is not distinct from p_membership_id
      and decision.relationship_id is not distinct from p_relationship_id
      and intelligence.local_day(p_timezone, decision.allowed_at) = today), false) as told_today
  into used
  from intelligence.gate_decisions as decision
  cross join lateral (
    select date_trunc('month', intelligence.local_day(p_timezone, decision.allowed_at))
             = date_trunc('month', today) as is_this) as month
  where decision.subject_person_id = p_signal.subject_person_id
    and decision.signal_id <> p_signal.id and decision.is_shadow = p_shadow
    and decision.allowed_at > p_now - interval '33 days';
  if held.id is null and used.told_today then
    reason := 'told_today';
    return;
  end if;

  answer := outcome.answer;
  reason := 'allowed';
  if answer = 'proposal' then
    if level = 2 then
      reason := 'level_flags';
    elsif outcome.change <> 'observation' and not exists (
      select 1 from planning.program_assignments as assignment
      left join planning.assignment_management_periods as managed
        on managed.assignment_id = assignment.id and managed.ended_at is null
      where assignment.person_id = p_signal.subject_person_id
        and assignment.lifecycle in ('active', 'personal')
        and managed.relationship_id is not distinct from p_relationship_id
    ) then
      reason := 'nothing_to_change';
    elsif p_proposals is null then
      reason := 'plan';
    elsif held.answer is distinct from 'proposal' and used.proposals >= p_proposals then
      reason := 'proposals_used';
    elsif p_signal.subject_kind = 'movement' and exists (
      select 1 from intelligence.gate_decisions as decision
      join intelligence.signals as other on other.id = decision.signal_id
      where decision.subject_person_id = p_signal.subject_person_id
        and decision.answer = 'proposal' and decision.is_shadow = p_shadow
        and decision.relationship_id is not distinct from p_relationship_id
        and decision.recipient_membership_id is not distinct from p_membership_id
        and other.id <> p_signal.id and other.closed_at is null
        and other.subject_kind = 'movement' and other.subject_id = p_signal.subject_id
    ) then
      answer := 'suppress';
      reason := 'already_proposed';
      return;
    end if;
    if reason <> 'allowed' then
      answer := 'notice';
    end if;
  end if;
  if answer = 'notice' then
    if p_notices is null then
      answer := 'suppress';
      reason := 'plan';
    elsif held.answer is distinct from 'notice' and used.notices >= p_notices then
      answer := 'suppress';
      reason := 'notices_used';
    end if;
  end if;
end
$function$;

/*
 * Passes through the gate everything open about her that was not told yet, for each of its
 * recipients. The caller holds her lock and her consent.
 */
create function intelligence.decide_signals(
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

  -- Declared with no number is not unlimited: the numbers agreed are 4 and 8.
  select nullif(coalesce(feature.limit_value, 4), 0) into most_proposals
  from payments.feature_for(p_person_id, 'assistant_proposals') as feature
  where feature.declared and feature.enabled;
  select nullif(coalesce(feature.limit_value, 8), 0) into most_notices
  from payments.feature_for(p_person_id, 'assistant_notices') as feature
  where feature.declared and feature.enabled;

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
-- Whoever is measured passes through it
-- ---------------------------------------------------------------------------

-- As in `20261223150000`, and they answer what the gate decided.
drop function intelligence.evaluate_claim(uuid);
drop function intelligence.sweep_next();

create function intelligence.evaluate_claim(p_claim_id uuid)
returns table (opened integer, closed integer, proposals integer, notices integer, silenced integer)
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $function$
#variable_conflict use_column
declare
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
  right_now timestamptz := clock_timestamp();
  subject uuid;
  measured record;
  gated record;
begin
  perform intelligence.open_queue();
  select state.person_id into subject from intelligence.subject_state as state where state.claim_id = p_claim_id;
  if subject is not null then
    perform pg_advisory_xact_lock(hashtextextended('intelligence.signals:' || subject::text, 0));
    -- Her row last: withdrawing takes her consent and then her row.
    if intelligence.hold_subject(subject) and intelligence.claimed_subject(p_claim_id) is not null then
      select * into measured from intelligence.refresh_signals(subject, right_now);
      select * into gated from intelligence.decide_signals(subject, right_now);
      return query select measured.opened, measured.closed, gated.proposals, gated.notices, gated.silenced;
    end if;
  end if;
  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
end
$function$;

create function intelligence.sweep_next()
returns table (
  opened integer, closed integer, proposals integer, notices integer, silenced integer, failed text)
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $function$
#variable_conflict use_column
declare
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
  right_now timestamptz := clock_timestamp();
  subject uuid;
  zone text;
  measured record;
  gated record;
begin
  perform intelligence.open_queue();
  if intelligence.exposure_level() = 'off' then
    perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
    return;
  end if;

  for subject in
    select consent.person_id
    from intelligence.consents as consent
    left join intelligence.subject_state as state on state.person_id = consent.person_id
    where consent.ended_at is null
      and (state.swept_on is null or state.swept_on < intelligence.local_day(state.timezone, right_now))
    order by state.swept_on nulls first, consent.person_id
  loop
    -- Another copy has her, or she withdrew it meanwhile: the next one.
    continue when not pg_try_advisory_xact_lock(hashtextextended('intelligence.signals:' || subject::text, 0));
    continue when not intelligence.hold_subject(subject);
    continue when exists (
      select 1 from intelligence.subject_state as state
      where state.person_id = subject
        and state.swept_on >= intelligence.local_day(state.timezone, right_now));

    opened := 0;
    closed := 0;
    proposals := 0;
    notices := 0;
    silenced := 0;
    failed := null;
    zone := null;
    begin
      perform access_control.open_contract_scope('assistant_signals', subject);
      zone := intelligence.person_timezone(subject, right_now);
      select * into measured from intelligence.refresh_signals(subject, right_now);
      select * into gated from intelligence.decide_signals(subject, right_now);
      opened := measured.opened;
      closed := measured.closed;
      proposals := gated.proposals;
      notices := gated.notices;
      silenced := gated.silenced;
    exception when others then
      -- She waits for her next day. Trying again now would stop everybody after her.
      failed := sqlstate;
    end;

    perform intelligence.open_queue();
    insert into intelligence.subject_state as state (person_id, timezone, swept_on)
    values (subject, zone, intelligence.local_day(zone, right_now))
    on conflict (person_id) do update
    set timezone = coalesce(state.timezone, excluded.timezone),
        swept_on = intelligence.local_day(coalesce(state.timezone, excluded.timezone), right_now);
    return next;
    exit;
  end loop;

  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
end
$function$;

-- As it was, and what she or, if she is a professional, she as one chose.
create or replace function intelligence.erase_person(p_person_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
  delete from intelligence.weekly_summaries where person_id = p_person_id;
  delete from intelligence.settings as setting
  where setting.person_id = p_person_id or setting.membership_id in (
    select membership.id from organizations.organization_memberships as membership
    where membership.person_id = p_person_id);
  delete from intelligence.mutes as mute
  where mute.subject_person_id = p_person_id or mute.membership_id in (
    select membership.id from organizations.organization_memberships as membership
    where membership.person_id = p_person_id);
end
$function$;

do $owners$
declare
  routine text;
begin
  foreach routine in array array[
    'is_let_out(uuid[])', 'recipients_of(uuid)', 'is_shared(intelligence.signals, uuid, timestamptz)',
    'gate(intelligence.signals, text, uuid, uuid, boolean, integer, integer, text, timestamptz)',
    'decide_signals(uuid, timestamptz)', 'evaluate_claim(uuid)', 'sweep_next()'
  ] loop
    execute format('alter function intelligence.%s owner to allfit_owner', routine);
    execute format('revoke all on function intelligence.%s from public, allfit_api', routine);
  end loop;
end
$owners$;

grant execute on function intelligence.evaluate_claim(uuid) to allfit_assistant;
grant execute on function intelligence.sweep_next() to allfit_assistant;
