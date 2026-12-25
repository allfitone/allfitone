-- TECH-416 — at most one email a day tells a professional that the assistant left something
-- for them in Studio (ADR-057, decision 11; HU-STUDIO-091, criterion 5; OP-ITL-026).
--
-- Studio is a web app, so there is no phone to tell. What the assistant leaves for a
-- professional waits in Studio's home, and outside it an email says that something waits,
-- how many things, and in which gym. It says nothing of what they are.
--
-- A proposal or an alert opens it, and a note does not. Each one written for a professional
-- and out of shadow enqueues `intelligence.left_for_professional.v1`, with identifiers and
-- nothing of what was written. The platform's notices do not read it: a professional has no
-- bell, and her own keeps saying nothing of what was left for her coach.
--
-- The day is the database's. One row per professional says when the last email was taken and
-- which event took it. The worker asks for each event (`take_daily_email`) and is answered
-- where the email goes and what it may say, or nothing. A day is taken by the statement that
-- finds it free, so two events at once cannot both take it, and the same event asked again
-- finds it taken: a retry sends no second email. Asking and being told no spends no day.
--
-- When the provider refuses the email, the worker gives the day back (`return_daily_email`)
-- and the next event may take it. Only the event that took a day can give it back.
--
-- Nothing is said about a client he may no longer see. The event is answered nothing when
-- what it pointed to no longer waits, when she no longer shares her training or he no longer
-- attends her, when his role does not see training, when he or his gym turned the assistant
-- off, when he turned this email off, or when no address of his was verified. What is counted
-- as waiting is what Studio's home would count, about the clients he still attends.
--
-- He turns it off where he chose his level, in each gym (`OP-ITL-026`). It is a column of
-- that setting, on for whoever never chose, and only a professional's setting can turn it
-- off. A person who works at two gyms is a professional in each, with a day of their own.
--
-- The day goes with the account of the professional it names, as their setting does.

set lock_timeout = '5s';
set statement_timeout = '60s';

-- ---------------------------------------------------------------------------
-- The switch, beside the level
-- ---------------------------------------------------------------------------

alter table intelligence.settings
  add column daily_email boolean not null default true,
  add constraint ck_settings_daily_email check (daily_email or membership_id is not null);
comment on column intelligence.settings.daily_email is
  'Whether a professional is emailed, at most once a day, that something waits in Studio. Only theirs can be off.';

create function intelligence.daily_email_of(p_membership_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog
as $function$
  select coalesce((
    select setting.daily_email
    from intelligence.settings as setting
    where setting.membership_id = p_membership_id
  ), true)
$function$;

create function intelligence.write_daily_email(p_membership_id uuid, p_enabled boolean)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
  if intelligence.daily_email_of(p_membership_id) is not distinct from p_enabled then
    return false;
  end if;
  -- No row is the highest level, so a first row says the same and changes only the email.
  insert into intelligence.settings as setting (membership_id, level, daily_email)
  values (p_membership_id, 'proposes', p_enabled)
  on conflict (membership_id) where membership_id is not null
  do update set daily_email = excluded.daily_email, updated_at = now();
  return true;
end
$function$;

create function intelligence.read_professional_daily_email(p_person_id uuid, p_organization_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
  return jsonb_build_object('enabled',
    intelligence.daily_email_of(intelligence.require_member(p_person_id, p_organization_id)));
end
$function$;

create function intelligence.set_professional_daily_email(
  p_person_id uuid, p_organization_id uuid, p_enabled boolean,
  p_idempotency_key uuid, p_command_id uuid, p_request_hash bytea
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  actor_membership_id uuid;
  receipt record;
begin
  actor_membership_id := intelligence.require_member(p_person_id, p_organization_id);
  if p_enabled is null then
    raise exception 'the daily email is on or off' using errcode = '22023';
  end if;

  select * into receipt from system.begin_idempotency(
    p_person_id, 'OP-ITL-026', p_idempotency_key, p_command_id, p_request_hash
  );
  if receipt.claimed then
    perform system.finish_idempotency(
      receipt.receipt_id, 200::smallint,
      case when intelligence.write_daily_email(actor_membership_id, p_enabled)
           then 'assistant-daily-email-kept' else 'assistant-daily-email-unchanged' end,
      'organization_membership', actor_membership_id);
  end if;
  return jsonb_build_object('enabled', intelligence.daily_email_of(actor_membership_id),
                            'replayed', not receipt.claimed);
end
$function$;

-- ---------------------------------------------------------------------------
-- The assistant announces what it leaves for a professional
-- ---------------------------------------------------------------------------

create function intelligence.tell_professional_tg()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
  -- Who it is for and what it points to, and nothing of what it says.
  perform system.enqueue_outbox_event(
    tg_argv[0], new.id, 'intelligence.left_for_professional.v1',
    jsonb_build_object('membership_id', new.recipient_membership_id, 'person_id', new.subject_person_id,
      'relationship_id', new.relationship_id, tg_argv[1], new.id)
  );
  return null;
end
$function$;

create trigger trg_proposals_after_insert_tell_professional
after insert on intelligence.proposals
for each row
when (new.status = 'pending' and new.recipient_membership_id is not null)
execute function intelligence.tell_professional_tg('intelligence_proposal', 'proposal_id');

-- A note waits in Studio's home and opens no email.
create trigger trg_notices_after_insert_tell_professional
after insert on intelligence.notices
for each row
when (not new.is_shadow and new.recipient_membership_id is not null
      and intelligence.notice_kind_of(new.signal_kind) = 'assistant_alert')
execute function intelligence.tell_professional_tg('intelligence_notice', 'notice_id');

-- ---------------------------------------------------------------------------
-- One a day
-- ---------------------------------------------------------------------------

create table intelligence.daily_emails (
  membership_id uuid not null,
  -- The event whose email took the day: asked again, it finds the day taken.
  event_id uuid not null,
  taken_at timestamptz not null,
  constraint pk_daily_emails primary key (membership_id),
  constraint fk_daily_emails_membership foreign key (membership_id) references organizations.organization_memberships (id) on delete cascade
);
comment on table intelligence.daily_emails is
  'The last email taken for each professional in a gym, and the event that took it. At most one every 24 hours.';

alter table intelligence.daily_emails owner to allfit_owner;
alter table intelligence.daily_emails enable row level security;
alter table intelligence.daily_emails force row level security;
revoke all on intelligence.daily_emails from public, allfit_api, allfit_assistant;
create policy daily_emails_all_professional on intelligence.daily_emails
  for all to allfit_owner
  using (membership_id::text = (select access_control.contract_scope('assistant_daily_email')))
  with check (membership_id::text = (select access_control.contract_scope('assistant_daily_email')));
-- Erasing the account of a professional takes the day of their last email with it.
create policy daily_emails_select_self on intelligence.daily_emails
  for select to allfit_owner
  using (exists (
    select 1 from organizations.organization_memberships as membership
    where membership.id = daily_emails.membership_id and access_control.is_self(membership.person_id)));
create policy daily_emails_delete_self on intelligence.daily_emails
  for delete to allfit_owner
  using (exists (
    select 1 from organizations.organization_memberships as membership
    where membership.id = daily_emails.membership_id and access_control.is_self(membership.person_id)));

-- As it was, and the day of the last email of whoever was a professional.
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
  delete from intelligence.daily_emails as day
  where day.membership_id in (
    select membership.id from organizations.organization_memberships as membership
    where membership.person_id = p_person_id);
end
$function$;

-- Whether one thing left for a professional still waits for him. Nothing of what it says is read.
create function intelligence.still_waits_for(
  p_membership_id uuid, p_proposal_id uuid, p_notice_id uuid, p_now timestamptz
)
returns boolean
language sql
stable
set search_path = pg_catalog
as $function$
  select exists (
      select 1 from intelligence.proposals as proposal
      where proposal.id = p_proposal_id and proposal.recipient_membership_id = p_membership_id
        and proposal.status = 'pending' and intelligence.proposal_expiry(proposal.created_at) > p_now)
    or exists (
      select 1 from intelligence.notices as notice
      where notice.id = p_notice_id and notice.recipient_membership_id = p_membership_id
        and not notice.is_shadow and notice.seen_at is null)
$function$;

/*
 * How many things wait for one professional: what Studio's home counts, about the clients he
 * still attends and whose training he may still see.
 */
create function intelligence.waits_for_professional(p_membership_id uuid, p_now timestamptz)
returns integer
language plpgsql
volatile
set search_path = pg_catalog
as $function$
declare
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
  subjects uuid[];
  relationships uuid[];
  counted record;
  total integer := 0;
begin
  -- Every client something was left about for him, read as the queue reads.
  perform access_control.open_contract_scope('assistant_queue', p_membership_id);
  select coalesce(array_agg(about.subject_person_id), '{}'), coalesce(array_agg(about.relationship_id), '{}')
  into subjects, relationships
  from (
    select proposal.subject_person_id, proposal.relationship_id
    from intelligence.proposals as proposal
    where proposal.recipient_membership_id = p_membership_id and proposal.status = 'pending'
    union
    select notice.subject_person_id, notice.relationship_id
    from intelligence.notices as notice
    where notice.recipient_membership_id = p_membership_id and not notice.is_shadow and notice.seen_at is null
  ) as about;

  for nth in 1 .. cardinality(subjects) loop
    perform access_control.open_contract_scope('assistant_signals', subjects[nth]);
    if exists (
      select 1 from intelligence.recipients_of(subjects[nth]) as recipient
      where recipient.relationship_id = relationships[nth] and recipient.membership_id = p_membership_id
    ) then
      select * into counted
      from intelligence.waiting_for(p_membership_id, relationships[nth], subjects[nth], p_now);
      total := total + counted.proposals + counted.notices + counted.missed_proposals + counted.missed_notices;
    end if;
  end loop;

  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
  return total;
end
$function$;

/*
 * The worker asks, for one event, whether its email goes. Answered where and with what, the
 * day is taken; answered nothing, no day is spent.
 */
create function intelligence.take_daily_email(p_event_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
  now_at timestamptz := clock_timestamp();
  told jsonb;
  about_membership uuid;
  about_person uuid;
  about_relationship uuid;
  about_proposal uuid;
  about_notice uuid;
  professional record;
  goes boolean;
  waiting integer;
  taken integer;
  chosen text;
  answer jsonb;
begin
  if access_control.actor_kind() is distinct from 'worker' then
    raise exception 'only the worker asks whether a daily email goes' using errcode = '42501';
  end if;

  select outbox.payload into told
  from system.outbox_events as outbox
  where outbox.id = p_event_id and outbox.event_type = 'intelligence.left_for_professional.v1';
  if told is null then
    return null;
  end if;
  about_membership := (told ->> 'membership_id')::uuid;
  about_person := (told ->> 'person_id')::uuid;
  about_relationship := (told ->> 'relationship_id')::uuid;
  about_proposal := (told ->> 'proposal_id')::uuid;
  about_notice := (told ->> 'notice_id')::uuid;

  -- Who he is and where it goes: a live member whose role sees training, at an address he verified.
  select person.id as person_id, person.contact_email::text as contact,
         organization.id as organization_id, organization.display_name
  into professional
  from organizations.organization_memberships as membership
  join organizations.organizations as organization
    on organization.id = membership.organization_id and organization.status = 'active'
  join identity.people as person
    on person.id = membership.person_id
   and person.contact_email is not null and person.contact_email_verified_at is not null
  where membership.id = about_membership
    and membership.status = 'active'
    and exists (
      select 1
      from organizations.membership_roles as held
      join organizations.role_capabilities as capability
        on capability.role_code = held.role_code and capability.capability_code = 'observe_training'
      where held.membership_id = membership.id and held.valid_to is null);
  if not found then
    return null;
  end if;

  perform access_control.open_contract_scope('assistant_signals', about_person);
  -- It still waits for him, he still attends her, and neither silence was asked for.
  goes := intelligence.still_waits_for(about_membership, about_proposal, about_notice, now_at)
    and exists (select 1 from intelligence.recipients_of(about_person) as recipient
                where recipient.relationship_id = about_relationship and recipient.membership_id = about_membership)
    and intelligence.professional_level(about_membership, professional.organization_id) ->> 'effective_level' <> 'off'
    and intelligence.daily_email_of(about_membership);

  if goes then
    waiting := intelligence.waits_for_professional(about_membership, now_at);
    -- Taken by the statement that finds it free: of two events at once, one is answered nothing.
    perform access_control.open_contract_scope('assistant_daily_email', about_membership);
    insert into intelligence.daily_emails as day (membership_id, event_id, taken_at)
    values (about_membership, p_event_id, now_at)
    on conflict (membership_id) do update set event_id = excluded.event_id, taken_at = excluded.taken_at
    where day.taken_at <= excluded.taken_at - interval '24 hours';
    get diagnostics taken = row_count;
    if taken > 0 then
      perform access_control.open_contract_scope('notice_recipient', professional.person_id);
      select preference.locale into chosen
      from identity.person_preferences as preference
      where preference.person_id = professional.person_id;
      answer := jsonb_build_object(
        'contact', professional.contact, 'locale', coalesce(chosen, 'es'),
        'organization_id', professional.organization_id, 'organization_name', professional.display_name,
        'first', case when about_proposal is not null then 'proposal' else 'alert' end,
        'waiting', waiting);
    end if;
  end if;

  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
  return answer;
end
$function$;

/*
 * The email of this event did not go: its day is free again. An event that took no day
 * frees none.
 */
create function intelligence.return_daily_email(p_event_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
  about_membership uuid;
begin
  if access_control.actor_kind() is distinct from 'worker' then
    raise exception 'only the worker gives a day back' using errcode = '42501';
  end if;

  select (outbox.payload ->> 'membership_id')::uuid into about_membership
  from system.outbox_events as outbox
  where outbox.id = p_event_id and outbox.event_type = 'intelligence.left_for_professional.v1';
  if about_membership is null then
    return;
  end if;

  perform access_control.open_contract_scope('assistant_daily_email', about_membership);
  delete from intelligence.daily_emails as day
  where day.membership_id = about_membership and day.event_id = p_event_id;
  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
end
$function$;

-- ---------------------------------------------------------------------------
-- Ownership and privileges
-- ---------------------------------------------------------------------------

comment on function intelligence.read_professional_daily_email(uuid, uuid) is
  'OP-ITL-026. Whether a professional is emailed, at most once a day, about what waits in a gym.';
comment on function intelligence.set_professional_daily_email(uuid, uuid, boolean, uuid, uuid, bytea) is
  'OP-ITL-026. A professional turns the daily email of one gym on or off.';
comment on function intelligence.take_daily_email(uuid) is
  'For the worker: where the email of one event goes and what it may say, taking the day, or nothing.';
comment on function intelligence.return_daily_email(uuid) is
  'For the worker: frees the day an event took when its email did not go.';

alter function intelligence.daily_email_of(uuid) owner to allfit_owner;
alter function intelligence.write_daily_email(uuid, boolean) owner to allfit_owner;
alter function intelligence.read_professional_daily_email(uuid, uuid) owner to allfit_owner;
alter function intelligence.set_professional_daily_email(uuid, uuid, boolean, uuid, uuid, bytea) owner to allfit_owner;
alter function intelligence.tell_professional_tg() owner to allfit_owner;
alter function intelligence.still_waits_for(uuid, uuid, uuid, timestamptz) owner to allfit_owner;
alter function intelligence.waits_for_professional(uuid, timestamptz) owner to allfit_owner;
alter function intelligence.take_daily_email(uuid) owner to allfit_owner;
alter function intelligence.return_daily_email(uuid) owner to allfit_owner;

revoke all on function intelligence.daily_email_of(uuid) from public, allfit_api, allfit_assistant;
revoke all on function intelligence.write_daily_email(uuid, boolean) from public, allfit_api, allfit_assistant;
revoke all on function intelligence.read_professional_daily_email(uuid, uuid) from public, allfit_assistant;
revoke all on function intelligence.set_professional_daily_email(uuid, uuid, boolean, uuid, uuid, bytea) from public, allfit_assistant;
revoke all on function intelligence.tell_professional_tg() from public, allfit_api, allfit_assistant;
revoke all on function intelligence.still_waits_for(uuid, uuid, uuid, timestamptz) from public, allfit_api, allfit_assistant;
revoke all on function intelligence.waits_for_professional(uuid, timestamptz) from public, allfit_api, allfit_assistant;
revoke all on function intelligence.take_daily_email(uuid) from public, allfit_assistant;
revoke all on function intelligence.return_daily_email(uuid) from public, allfit_assistant;

grant execute on function intelligence.read_professional_daily_email(uuid, uuid) to allfit_api;
grant execute on function intelligence.set_professional_daily_email(uuid, uuid, boolean, uuid, uuid, bytea) to allfit_api;
grant execute on function intelligence.take_daily_email(uuid) to allfit_api;
grant execute on function intelligence.return_daily_email(uuid) to allfit_api;
