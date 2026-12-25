-- TECH-354 — what the assistant leaves for a person reaches her through the platform's own
-- notices: her bell, her phone and her email (ADR-057, decision 11; ADR-054).
--
-- The assistant builds no delivery of its own. It leaves a row and an event, and from there
-- the platform carries it the way it carries an invitation or a correction.
--
-- Three kinds, one category. `assistant_proposal` is a proposal for whoever trains alone;
-- `assistant_alert`, sessions she missed or a drop; `assistant_note`, everything else: a
-- progress, her nutrition, a plan about to end, a change her professional confirmed and,
-- three weeks later, how it went. They share the category `assistant`, which joins her
-- notification preferences with the two channels every category has.
--
-- A kind may stay in the app. Every kind so far could leave it. `assistant_note` is the
-- first that does not, so `identity.resolve_notice_target`, which already says whose an
-- event is, now also says whether its kind leaves. The projection reads it before it writes
-- a push, and the email gate before it lets an email go.
--
-- Four events, raised by the rows themselves. A notice or a proposal written for her, a
-- proposal her professional confirmed and an outcome that was measured each enqueue one
-- event, with identifiers and nothing of what was written. Nothing written in shadow is
-- announced, nor what is written for a professional, who reads it in Studio. An outcome
-- that could not be measured announces nothing. A person is not told of what she confirmed
-- herself, as with every other notice.
--
-- One entry per proposal and kind. The proposal that waits is one entry. The note about a
-- confirmed change is another, and its outcome brings that same one back unread.
--
-- An entry goes away with what it pointed to. A notice holds no words, so one whose note
-- was deleted, or whose proposal was deleted or emptied, would open on nothing: it leaves
-- her bell in the same transaction, with any push that still waited, and its email no
-- longer goes. Only an entry of the assistant can be deleted this way.
--
-- A build reads the kinds it has words for. `identity.list_my_notices` lists and counts the
-- assistant's only when asked, so a build installed before them never receives one.
--
-- The whole set of preferences is every pair of the catalogue, which grows from twelve to
-- fourteen; `put_my_notification_preferences` now counts the catalogue instead of naming a
-- number. Every other function here is the one that stood, with the difference named above.

set lock_timeout = '5s';
set statement_timeout = '60s';

-- ---------------------------------------------------------------------------
-- The catalogue: one category, three kinds, two subjects
-- ---------------------------------------------------------------------------

create or replace function identity.notification_categories()
returns text[]
language sql
immutable
set search_path = pg_catalog
as $function$
  select array['relationship', 'assignment', 'consent', 'correction', 'nutrition', 'assistant', 'security']
$function$;

alter table identity.notification_preferences
  drop constraint ck_notification_preferences_category,
  add constraint ck_notification_preferences_category check (
    category in ('relationship', 'assignment', 'consent', 'correction', 'nutrition', 'assistant', 'security'));

alter table identity.person_notifications
  drop constraint ck_person_notifications_kind,
  add constraint ck_person_notifications_kind check ((kind, category) in (
    ('client_invitation', 'relationship'),
    ('cover_proposed', 'relationship'),
    ('professional_changed', 'relationship'),
    ('relationship_ended', 'relationship'),
    ('plan_paused', 'relationship'),
    ('plan_resumed', 'relationship'),
    ('plan_ended', 'relationship'),
    ('program_assigned', 'assignment'),
    ('correction_proposed', 'correction'),
    ('goal_proposed', 'nutrition'),
    ('password_changed', 'security'),
    ('email_changed', 'security'),
    ('assistant_proposal', 'assistant'),
    ('assistant_alert', 'assistant'),
    ('assistant_note', 'assistant'))),
  drop constraint ck_person_notifications_subject_type,
  add constraint ck_person_notifications_subject_type check (subject_type in (
    'invitation', 'relationship_professional_assignment', 'service_relationship',
    'plan_subscription', 'program_assignment', 'correction_proposal', 'nutrition_goal_version',
    'password_change', 'identity_action_request', 'assistant_proposal', 'assistant_notice'));

create or replace function identity.put_my_notification_preferences(
  p_provider text,
  p_issuer text,
  p_subject text,
  p_preferences jsonb,
  p_idempotency_key uuid,
  p_command_id uuid,
  p_request_hash bytea
)
returns table (preferences jsonb, replayed boolean)
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  person uuid;
  receipt record;
  written integer;
  whole integer := 2 * cardinality(identity.notification_categories());
begin
  person := identity.require_space_person(p_provider, p_issuer, p_subject);

  -- The whole set, every pair of the catalogue exactly once and nothing else.
  if jsonb_typeof(p_preferences) is distinct from 'array'
     or jsonb_array_length(p_preferences) <> whole
     or exists (
       select 1 from jsonb_array_elements(p_preferences) as item
       where jsonb_typeof(item) <> 'object'
          or item - 'category' - 'channel' - 'enabled' <> '{}'::jsonb
          or jsonb_typeof(item -> 'enabled') is distinct from 'boolean'
          or not coalesce(item ->> 'category' = any (identity.notification_categories()), false)
          or not coalesce(item ->> 'channel' in ('email', 'push'), false))
     or (select count(distinct (item ->> 'category', item ->> 'channel'))
         from jsonb_array_elements(p_preferences) as item) <> whole then
    raise exception 'the set names every category and channel once' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_preferences) as item
    where item ->> 'category' = 'security' and not (item ->> 'enabled')::boolean) then
    raise exception 'security notices cannot be turned off' using errcode = '22023';
  end if;

  select * into receipt
  from system.begin_idempotency(
    person, 'space'::system.command_surface, 'space',
    'OP-IDN-024', p_idempotency_key, p_command_id, p_request_hash
  );
  if not receipt.claimed then
    return query select identity.notification_preferences_document(person), true;
    return;
  end if;

  -- Turning on is off before and on now; what she already has is never refused.
  if exists (
    select 1
    from jsonb_array_elements(p_preferences) as item
    join identity.notification_preferences as stored
      on stored.person_id = person
     and stored.category = item ->> 'category'
     and stored.channel = item ->> 'channel'
    where (item ->> 'enabled')::boolean
      and not stored.enabled
      and not identity.notification_channel_available(person, item ->> 'channel')) then
    raise exception 'a channel that cannot deliver cannot be turned on' using errcode = '22023';
  end if;

  insert into identity.notification_preferences as stored (person_id, category, channel, enabled)
  select person, item ->> 'category', item ->> 'channel', (item ->> 'enabled')::boolean
  from jsonb_array_elements(p_preferences) as item
  on conflict on constraint uq_notification_preferences_channel do update
    set enabled = excluded.enabled
    where stored.enabled is distinct from excluded.enabled;
  get diagnostics written = row_count;

  perform system.finish_idempotency(
    receipt.receipt_id, 200::smallint,
    case when written > 0 then 'notification-preferences-kept' else 'notification-preferences-unchanged' end,
    'person', person
  );

  return query select identity.notification_preferences_document(person), false;
end
$function$;

-- ---------------------------------------------------------------------------
-- Whose an event is, and whether its kind leaves the app
-- ---------------------------------------------------------------------------

-- The answer gains a column, which a function cannot do in place.
drop function identity.resolve_notice_target(text, jsonb);

create function identity.resolve_notice_target(p_event_type text, p_payload jsonb)
returns table (
  kind text,
  category text,
  subject_type text,
  subject_id uuid,
  recipient uuid,
  organization_id uuid,
  leaves_app boolean
)
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  notice_kind text;
  notice_category text;
  notice_subject_type text;
  notice_subject uuid;
  person uuid;
  organization uuid;
  leaves boolean := true;
begin
  case p_event_type
    when 'relationship.client_invited.v1' then
      notice_kind := 'client_invitation';
      notice_category := 'relationship';
      notice_subject_type := 'invitation';
      notice_subject := (p_payload ->> 'invitation_id')::uuid;
      -- Only an address a person has verified as hers. The citext operator is named:
      -- under this search path `=` would compare case-sensitively.
      select candidate.id, invitation.organization_id into person, organization
      from identity.invitations as invitation
      join identity.people as candidate
        on candidate.contact_email operator(extensions.=) invitation.contact
       and candidate.contact_email_verified_at is not null
      where invitation.id = notice_subject
        and exists (
          select 1 from identity.invitation_intents as intent
          where intent.invitation_id = invitation.id and intent.kind = 'service_relationship');
    when 'relationship.substitution_proposed.v1', 'relationship.professional_reassigned.v1' then
      notice_kind := case p_event_type
        when 'relationship.substitution_proposed.v1' then 'cover_proposed' else 'professional_changed' end;
      notice_category := 'relationship';
      notice_subject_type := 'relationship_professional_assignment';
      notice_subject := (p_payload ->> 'assignment_id')::uuid;
      person := (p_payload ->> 'person_id')::uuid;
      organization := (p_payload ->> 'organization_id')::uuid;
    when 'relationship.terminated.v1' then
      notice_kind := 'relationship_ended';
      notice_category := 'relationship';
      notice_subject_type := 'service_relationship';
      notice_subject := (p_payload ->> 'relationship_id')::uuid;
      perform access_control.open_contract_scope('notice_subject', notice_subject);
      select relationship.person_id, relationship.organization_id into person, organization
      from relationships.service_relationships as relationship
      where relationship.id = notice_subject;
    when 'payments.subscription_suspended.v1', 'payments.subscription_reactivated.v1',
         'payments.subscription_ended.v1' then
      notice_kind := case p_event_type
        when 'payments.subscription_suspended.v1' then 'plan_paused'
        when 'payments.subscription_reactivated.v1' then 'plan_resumed'
        else 'plan_ended' end;
      notice_category := 'relationship';
      notice_subject_type := 'plan_subscription';
      notice_subject := (p_payload ->> 'subscription_id')::uuid;
      person := (p_payload ->> 'person_id')::uuid;
      organization := (p_payload ->> 'organization_id')::uuid;
    when 'planning.assignment_created.v1' then
      notice_kind := 'program_assigned';
      notice_category := 'assignment';
      notice_subject_type := 'program_assignment';
      notice_subject := (p_payload ->> 'assignment_id')::uuid;
      person := (p_payload ->> 'person_id')::uuid;
      if p_payload ->> 'relationship_id' is not null then
        perform access_control.open_contract_scope('notice_subject', (p_payload ->> 'relationship_id')::uuid);
        select relationship.organization_id into organization
        from relationships.service_relationships as relationship
        where relationship.id = (p_payload ->> 'relationship_id')::uuid;
      end if;
    when 'execution.correction_proposed.v1' then
      notice_kind := 'correction_proposed';
      notice_category := 'correction';
      notice_subject_type := 'correction_proposal';
      notice_subject := (p_payload ->> 'proposal_id')::uuid;
      perform access_control.open_contract_scope('notice_subject', notice_subject);
      select proposal.person_id, proposal.organization_id into person, organization
      from execution.correction_proposals as proposal
      where proposal.id = notice_subject;
    when 'nutrition.goal_version_proposed.v1' then
      notice_kind := 'goal_proposed';
      notice_category := 'nutrition';
      notice_subject_type := 'nutrition_goal_version';
      notice_subject := (p_payload ->> 'goal_version_id')::uuid;
      person := (p_payload ->> 'person_id')::uuid;
      organization := (p_payload ->> 'organization_id')::uuid;
    when 'identity.password_changed.v1' then
      notice_kind := 'password_changed';
      notice_category := 'security';
      notice_subject_type := 'password_change';
      notice_subject := (p_payload ->> 'change_id')::uuid;
      select change.person_id into person
      from identity.password_changes as change
      where change.id = notice_subject;
    when 'identity.contact_verified.v1' then
      notice_kind := 'email_changed';
      notice_category := 'security';
      notice_subject_type := 'identity_action_request';
      notice_subject := (p_payload ->> 'request_id')::uuid;
      select request.person_id into person
      from identity.identity_action_requests as request
      where request.id = notice_subject and request.action_kind = 'email_change';
    -- What the assistant wrote for her. A proposal and an alert may leave the app.
    when 'intelligence.proposal_written.v1' then
      notice_kind := 'assistant_proposal';
      notice_category := 'assistant';
      notice_subject_type := 'assistant_proposal';
      notice_subject := (p_payload ->> 'proposal_id')::uuid;
      person := (p_payload ->> 'person_id')::uuid;
    when 'intelligence.notice_written.v1' then
      notice_kind := case p_payload ->> 'notice_kind'
        when 'assistant_alert' then 'assistant_alert' else 'assistant_note' end;
      notice_category := 'assistant';
      notice_subject_type := 'assistant_notice';
      notice_subject := (p_payload ->> 'notice_id')::uuid;
      person := (p_payload ->> 'person_id')::uuid;
      leaves := notice_kind = 'assistant_alert';
    -- A change her professional confirmed, and later how it went: one note about the proposal.
    when 'intelligence.proposal_confirmed.v1', 'intelligence.outcome_measured.v1' then
      notice_kind := 'assistant_note';
      notice_category := 'assistant';
      notice_subject_type := 'assistant_proposal';
      notice_subject := (p_payload ->> 'proposal_id')::uuid;
      person := (p_payload ->> 'person_id')::uuid;
      leaves := false;
      if p_payload ->> 'relationship_id' is not null then
        perform access_control.open_contract_scope('notice_subject', (p_payload ->> 'relationship_id')::uuid);
        select relationship.organization_id into organization
        from relationships.service_relationships as relationship
        where relationship.id = (p_payload ->> 'relationship_id')::uuid;
      end if;
    else
      return;
  end case;

  return query select notice_kind, notice_category, notice_subject_type, notice_subject,
                      person, organization, leaves;
end
$function$;

create or replace function identity.project_notice_from_event()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  saved_purpose text := current_setting('app.contract_scope_purpose', true);
  saved_id text := current_setting('app.contract_scope_id', true);
  saved_token text := current_setting('app.contract_scope_token', true);
  target record;
  created uuid;
begin
  select * into target from identity.resolve_notice_target(new.event_type, new.payload);

  -- Nobody is told what she did herself, except about her security; nobody who does not
  -- exist is told anything.
  if target.recipient is not null
     and (target.category = 'security' or target.recipient is distinct from access_control.person())
     and exists (select 1 from identity.people as person where person.id = target.recipient) then
    perform access_control.open_contract_scope('notice_recipient', target.recipient);

    if target.kind in ('client_invitation', 'cover_proposed', 'correction_proposed', 'goal_proposed',
                       'assistant_proposal', 'assistant_note') then
      update identity.person_notifications as notice
      set source_event_id = new.id,
          occurred_at = greatest(new.occurred_at, notice.occurred_at),
          read_at = null
      where notice.person_id = target.recipient
        and notice.kind = target.kind
        and notice.subject_id = target.subject_id
      returning notice.id into created;
    end if;

    if created is null then
      insert into identity.person_notifications (
        person_id, source_event_id, kind, category, subject_type, subject_id, organization_id, occurred_at
      )
      values (
        target.recipient, new.id, target.kind, target.category, target.subject_type,
        target.subject_id, target.organization_id, new.occurred_at
      )
      returning id into created;
    end if;

    -- A kind that stays in the app has no push. Security always goes; the rest follows her
    -- push preference, a missing row reading as on.
    if target.leaves_app and (target.category = 'security' or coalesce((
      select preference.enabled from identity.notification_preferences as preference
      where preference.person_id = target.recipient
        and preference.category = target.category
        and preference.channel = 'push'), true)) then
      insert into system.notification_deliveries (notification_id, device_id)
      select created, device.id
      from identity.person_push_devices as device
      where device.person_id = target.recipient
        and device.retired_at is null
        and not exists (
          select 1 from system.notification_deliveries as delivered
          where delivered.notification_id = created and delivered.device_id = device.id);
    end if;
  end if;

  perform set_config('app.contract_scope_purpose', coalesce(saved_purpose, ''), true);
  perform set_config('app.contract_scope_id', coalesce(saved_id, ''), true);
  perform set_config('app.contract_scope_token', coalesce(saved_token, ''), true);
  return null;
end
$function$;

drop trigger trg_outbox_events_after_insert_project_notice on system.outbox_events;

create trigger trg_outbox_events_after_insert_project_notice
after insert on system.outbox_events
for each row
when (new.event_type in (
  'relationship.client_invited.v1',
  'relationship.substitution_proposed.v1',
  'relationship.professional_reassigned.v1',
  'relationship.terminated.v1',
  'payments.subscription_suspended.v1',
  'payments.subscription_reactivated.v1',
  'payments.subscription_ended.v1',
  'planning.assignment_created.v1',
  'execution.correction_proposed.v1',
  'nutrition.goal_version_proposed.v1',
  'identity.password_changed.v1',
  'identity.contact_verified.v1',
  'intelligence.proposal_written.v1',
  'intelligence.notice_written.v1',
  'intelligence.proposal_confirmed.v1',
  'intelligence.outcome_measured.v1'))
execute function identity.project_notice_from_event();

-- ---------------------------------------------------------------------------
-- Whether a proposal of the assistant still waits on her
-- ---------------------------------------------------------------------------

create function intelligence.proposal_waits(
  p_proposal_id uuid,
  out awaiting boolean,
  out expires_at timestamptz
)
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
  reader uuid := access_control.person();
begin
  awaiting := false;
  -- Only her own, and only one written for her: what her professional decides is his.
  if reader is null or access_control.actor_kind() is distinct from 'person' then
    return;
  end if;
  perform access_control.open_contract_scope('assistant_signals', reader);
  select true, intelligence.proposal_expiry(proposal.created_at) into awaiting, expires_at
  from intelligence.proposals as proposal
  where proposal.id = p_proposal_id
    and proposal.subject_person_id = reader
    and proposal.relationship_id is null
    and proposal.status = 'pending'
    and intelligence.proposal_expiry(proposal.created_at) > clock_timestamp();
  awaiting := coalesce(awaiting, false);
  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
end
$function$;

create or replace function identity.notice_decision(p_kind text, p_subject_id uuid)
returns table (awaiting boolean, expires_at timestamptz)
language sql
stable
security definer
set search_path = pg_catalog
as $function$
  select count(*) > 0, max(pending.expiry)
  from (
    select invitation.expires_at as expiry
    from identity.invitations as invitation
    where p_kind = 'client_invitation'
      and invitation.id = p_subject_id
      and invitation.status = 'pending'
      and invitation.expires_at > clock_timestamp()
      and exists (
        select 1 from identity.invitation_intents as intent
        where intent.invitation_id = invitation.id
          and intent.kind = 'service_relationship'
          and intent.status = 'pending')
    union all
    -- Decidable through its last day, as `relationships.decide_substitution` judges it.
    select (cover.ends_on + 1)::timestamptz
    from relationships.relationship_professional_assignments as cover
    join relationships.service_relationships as relationship on relationship.id = cover.relationship_id
    where p_kind = 'cover_proposed'
      and cover.id = p_subject_id
      and cover.kind = 'substitute'
      and cover.status = 'proposed'
      and cover.ends_on >= current_date
      and relationship.status = 'active'
    union all
    select proposal.expires_at
    from execution.correction_proposals as proposal
    where p_kind = 'correction_proposed'
      and proposal.id = p_subject_id
      and proposal.status = 'pending'
      and proposal.expires_at > clock_timestamp()
    union all
    -- A proposed goal has no expiry of its own.
    select null::timestamptz
    from nutrition.goal_versions as goal
    where p_kind = 'goal_proposed'
      and goal.id = p_subject_id
      and goal.status = 'proposed'
    union all
    -- A proposal of the assistant waits fourteen days, and only on whoever trains alone.
    select waiting.expires_at
    from intelligence.proposal_waits(p_subject_id) as waiting
    where p_kind = 'assistant_proposal'
      and waiting.awaiting
  ) as pending
$function$;

-- ---------------------------------------------------------------------------
-- Her bell, for a build that reads the assistant's kinds and for one that does not
-- ---------------------------------------------------------------------------

-- One more argument with a default: a call with the seven it had answers as it always did.
drop function identity.list_my_notices(text, text, text, text, integer, timestamptz, uuid);

create function identity.list_my_notices(
  p_provider text,
  p_issuer text,
  p_subject text,
  p_filter text,
  p_limit integer,
  p_before_occurred_at timestamptz,
  p_before_id uuid,
  p_with_assistant boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  person uuid;
  page jsonb;
begin
  person := identity.require_space_person(p_provider, p_issuer, p_subject);

  if p_filter is null or p_filter not in ('all', 'awaiting')
     or p_limit is null or p_limit < 1 or p_limit > 100
     or (p_before_occurred_at is null) <> (p_before_id is null) then
    raise exception 'unknown filter or page' using errcode = '22023';
  end if;

  with mine as (
    select notice.id, notice.occurred_at, notice.read_at, decision.awaiting
    from identity.person_notifications as notice
    cross join lateral identity.notice_decision(notice.kind, notice.subject_id) as decision
    where notice.person_id = person
      -- A build with no words for the assistant's kinds is listed and counted none.
      and (coalesce(p_with_assistant, false) or notice.category <> 'assistant')
  ),
  chosen as (
    select mine.id, mine.occurred_at
    from mine
    where (p_filter = 'all' or mine.awaiting)
      and (p_before_occurred_at is null
           or (mine.occurred_at, mine.id) < (p_before_occurred_at, p_before_id))
    order by mine.occurred_at desc, mine.id desc
    limit p_limit + 1
  ),
  numbered as (
    select chosen.id, chosen.occurred_at,
           row_number() over (order by chosen.occurred_at desc, chosen.id desc) as position
    from chosen
  )
  select jsonb_build_object(
    'items', coalesce((
      select jsonb_agg(identity.notice_document(numbered.id) order by numbered.position)
      from numbered where numbered.position <= p_limit), '[]'::jsonb),
    'has_more', (select count(*) > p_limit from numbered),
    'awaiting_count', (select count(*) from mine where mine.awaiting),
    'unread_count', (select count(*) from mine where mine.read_at is null)
  ) into page;

  return page;
end
$function$;

-- ---------------------------------------------------------------------------
-- The email: whether it may go, and to which address
-- ---------------------------------------------------------------------------

create or replace function identity.email_allowed_for_event(p_event_id uuid)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  saved_purpose text := current_setting('app.contract_scope_purpose', true);
  saved_id text := current_setting('app.contract_scope_id', true);
  saved_token text := current_setting('app.contract_scope_token', true);
  event record;
  target record;
  allowed boolean := true;
begin
  if access_control.actor_kind() is distinct from 'worker' then
    raise exception 'only the worker asks whether an email may go' using errcode = '42501';
  end if;

  select outbox.event_type, outbox.payload into event
  from system.outbox_events as outbox
  where outbox.id = p_event_id;
  if event.event_type is null then
    return true;
  end if;

  select * into target from identity.resolve_notice_target(event.event_type, event.payload);
  if target.leaves_app is false then
    allowed := false;
  elsif target.recipient is not null and target.category is distinct from 'security' then
    perform access_control.open_contract_scope('notice_recipient', target.recipient);
    allowed := coalesce((
      select preference.enabled from identity.notification_preferences as preference
      where preference.person_id = target.recipient
        and preference.category = target.category
        and preference.channel = 'email'), true);
    -- What the assistant wrote may be gone by now, and its entry with it.
    if allowed and target.category = 'assistant' then
      allowed := exists (
        select 1 from identity.person_notifications as notice
        where notice.person_id = target.recipient and notice.source_event_id = p_event_id);
    end if;
  end if;

  perform set_config('app.contract_scope_purpose', coalesce(saved_purpose, ''), true);
  perform set_config('app.contract_scope_id', coalesce(saved_id, ''), true);
  perform set_config('app.contract_scope_token', coalesce(saved_token, ''), true);
  return allowed;
end
$function$;

create function identity.email_contact_for_event(p_event_id uuid)
returns text
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  saved_purpose text := current_setting('app.contract_scope_purpose', true);
  saved_id text := current_setting('app.contract_scope_id', true);
  saved_token text := current_setting('app.contract_scope_token', true);
  event record;
  target record;
  address text;
begin
  if access_control.actor_kind() is distinct from 'worker' then
    raise exception 'only the worker asks where an email goes' using errcode = '42501';
  end if;

  select outbox.event_type, outbox.payload into event
  from system.outbox_events as outbox
  where outbox.id = p_event_id;

  -- Only for what the assistant wrote: every other event carries the address it was told.
  select * into target from identity.resolve_notice_target(event.event_type, event.payload);
  if target.category = 'assistant' then
    select person.contact_email::text into address
    from identity.people as person
    where person.id = target.recipient
      and person.contact_email is not null
      and person.contact_email_verified_at is not null;
  end if;

  perform set_config('app.contract_scope_purpose', coalesce(saved_purpose, ''), true);
  perform set_config('app.contract_scope_id', coalesce(saved_id, ''), true);
  perform set_config('app.contract_scope_token', coalesce(saved_token, ''), true);
  return address;
end
$function$;

-- ---------------------------------------------------------------------------
-- An entry goes away with what it pointed to
-- ---------------------------------------------------------------------------

-- A notice is kept as it was written. Only one of the assistant leaves, and only this way.
create policy person_notifications_delete_assistant on identity.person_notifications
  for delete to allfit_owner
  using (category = 'assistant'
    and person_id::text = (select access_control.contract_scope('notice_recipient')));

create function identity.forget_assistant_notices(p_person_id uuid, p_subject_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  saved_purpose text := current_setting('app.contract_scope_purpose', true);
  saved_id text := current_setting('app.contract_scope_id', true);
  saved_token text := current_setting('app.contract_scope_token', true);
begin
  perform access_control.open_contract_scope('notice_recipient', p_person_id);
  -- Its pushes go with it, by the foreign key.
  delete from identity.person_notifications as notice
  where notice.person_id = p_person_id
    and notice.subject_id = p_subject_id
    and notice.category = 'assistant';
  perform set_config('app.contract_scope_purpose', coalesce(saved_purpose, ''), true);
  perform set_config('app.contract_scope_id', coalesce(saved_id, ''), true);
  perform set_config('app.contract_scope_token', coalesce(saved_token, ''), true);
end
$function$;

-- ---------------------------------------------------------------------------
-- The assistant announces what it leaves for her
-- ---------------------------------------------------------------------------

create function intelligence.notice_kind_of(p_signal_kind text)
returns text
language sql
immutable
set search_path = pg_catalog
as $function$
  select case when p_signal_kind in ('missed-sessions', 'performance-drop')
    then 'assistant_alert' else 'assistant_note' end
$function$;

create function intelligence.announce_notice_tg()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
  -- Which kind of news it is, and nothing of what it says.
  perform system.enqueue_outbox_event(
    'intelligence_notice', new.id, 'intelligence.notice_written.v1',
    jsonb_build_object('notice_id', new.id, 'person_id', new.subject_person_id,
      'notice_kind', intelligence.notice_kind_of(new.signal_kind))
  );
  return null;
end
$function$;

create function intelligence.announce_proposal_tg()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
  perform system.enqueue_outbox_event(
    'intelligence_proposal', new.id, tg_argv[0],
    jsonb_strip_nulls(jsonb_build_object('proposal_id', new.id, 'person_id', new.subject_person_id,
      'relationship_id', new.relationship_id))
  );
  return null;
end
$function$;

create function intelligence.forget_announced_tg()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
  perform identity.forget_assistant_notices(old.subject_person_id, old.id);
  return null;
end
$function$;

-- Written for her and out of shadow. What is written for a professional is read in Studio.
create trigger trg_notices_after_insert_announce
after insert on intelligence.notices
for each row
when (not new.is_shadow and new.recipient_membership_id is null)
execute function intelligence.announce_notice_tg();

create trigger trg_proposals_after_insert_announce
after insert on intelligence.proposals
for each row
when (new.status = 'pending' and new.relationship_id is null)
execute function intelligence.announce_proposal_tg('intelligence.proposal_written.v1');

-- Her own confirmation is announced to nobody: she was there.
create trigger trg_proposals_after_confirmation_announce
after update on intelligence.proposals
for each row
when (old.status = 'pending' and new.status = 'confirmed' and new.relationship_id is not null)
execute function intelligence.announce_proposal_tg('intelligence.proposal_confirmed.v1');

-- `unknown` has nothing to read: one side had no set.
create trigger trg_proposals_after_outcome_announce
after update on intelligence.proposals
for each row
when (old.outcome is null and new.outcome in ('improved', 'flat', 'declined'))
execute function intelligence.announce_proposal_tg('intelligence.outcome_measured.v1');

create trigger trg_notices_after_delete_forget_announced
after delete on intelligence.notices
for each row
when (not old.is_shadow and old.recipient_membership_id is null)
execute function intelligence.forget_announced_tg();

create trigger trg_proposals_after_delete_forget_announced
after delete on intelligence.proposals
for each row
when (old.status <> 'shadow')
execute function intelligence.forget_announced_tg();

create trigger trg_proposals_after_emptying_forget_announced
after update on intelligence.proposals
for each row
when (old.message is not null and new.message is null)
execute function intelligence.forget_announced_tg();

-- ---------------------------------------------------------------------------
-- Ownership and privileges
-- ---------------------------------------------------------------------------

comment on function identity.list_my_notices(text, text, text, text, integer, timestamptz, uuid, boolean) is
  'OP-IDN-074. Her notices, newest first. The kinds of the assistant are listed and counted only when asked for.';

alter function identity.resolve_notice_target(text, jsonb) owner to allfit_owner;
alter function identity.list_my_notices(text, text, text, text, integer, timestamptz, uuid, boolean) owner to allfit_owner;
alter function identity.email_contact_for_event(uuid) owner to allfit_owner;
alter function identity.forget_assistant_notices(uuid, uuid) owner to allfit_owner;
alter function intelligence.proposal_waits(uuid) owner to allfit_owner;
alter function intelligence.notice_kind_of(text) owner to allfit_owner;
alter function intelligence.announce_notice_tg() owner to allfit_owner;
alter function intelligence.announce_proposal_tg() owner to allfit_owner;
alter function intelligence.forget_announced_tg() owner to allfit_owner;

revoke all on function identity.resolve_notice_target(text, jsonb) from public, allfit_api, allfit_assistant;
revoke all on function identity.list_my_notices(text, text, text, text, integer, timestamptz, uuid, boolean) from public, allfit_assistant;
revoke all on function identity.email_contact_for_event(uuid) from public, allfit_assistant;
revoke all on function identity.forget_assistant_notices(uuid, uuid) from public, allfit_api, allfit_assistant;
revoke all on function intelligence.proposal_waits(uuid) from public, allfit_api, allfit_assistant;
revoke all on function intelligence.notice_kind_of(text) from public, allfit_api, allfit_assistant;
revoke all on function intelligence.announce_notice_tg() from public, allfit_api, allfit_assistant;
revoke all on function intelligence.announce_proposal_tg() from public, allfit_api, allfit_assistant;
revoke all on function intelligence.forget_announced_tg() from public, allfit_api, allfit_assistant;

grant execute on function identity.list_my_notices(text, text, text, text, integer, timestamptz, uuid, boolean) to allfit_api;
grant execute on function identity.email_contact_for_event(uuid) to allfit_api;
