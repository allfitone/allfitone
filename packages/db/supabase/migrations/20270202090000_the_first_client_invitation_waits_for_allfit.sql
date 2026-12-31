-- The first client's invitation waits with the organization (OP-REL-021, OP-ORG-026).
--
-- Studio's sign-up ends by asking whoever works alone for their first client's address.
-- An organization created in Studio takes no clients until Allfit activates it (TECH-403),
-- so that address had nowhere to go: the coach would have to come back another day and
-- type it again. Now it is held, and activating the organization sends it.
--
-- **Held is not invited.** It is a row of its own, not an invitation in a new state:
-- TECH-403's guards stay as they are, nothing that reads invitations has to learn a new
-- one, and no email exists to be sent by mistake. An organization holds one; leaving
-- another replaces it, which is how a mistyped address is corrected.
--
-- **Sending it re-checks what issuing checks.** Whoever wrote it must still be a member who
-- may invite, the organization must be active with a guest place, and every scope it offers
-- must still be published. If anything fails it is dropped, because an invitation nobody
-- stands behind is worse than none, and the owner's notice does not claim it went.
--
-- **Activating now tells the owner** (`organization.activated.v1`): Studio says «we will
-- write to you when you can take clients», and nothing did. The event carries identifiers
-- and whether an invitation went; the worker asks here where the email goes.
--
-- **It keeps an address of somebody who has not been told**, so it lives as little as it
-- can: it is deleted when it is sent, dropped or replaced, and when its organization closes.

set lock_timeout = '5s';
set statement_timeout = '60s';

-- ---------------------------------------------------------------------------
-- What waits
-- ---------------------------------------------------------------------------

create table identity.held_client_invitations (
  organization_id uuid not null,
  id uuid not null,
  issued_by_membership_id uuid not null,
  contact extensions.citext not null,
  scope_options jsonb not null,
  token_hash bytea not null,
  token_key_version smallint not null,
  created_at timestamptz not null default clock_timestamp(),
  -- One for each organization. `id` is the invitation it becomes: its token comes from it.
  constraint pk_held_client_invitations primary key (organization_id),
  constraint uq_held_client_invitations_id unique (id),
  constraint fk_held_client_invitations_activation foreign key (organization_id) references organizations.organization_activations (organization_id) on delete restrict,
  constraint fk_held_client_invitations_issuer foreign key (issued_by_membership_id, organization_id) references organizations.organization_memberships (id, organization_id) on delete restrict,
  constraint ck_held_client_invitations_uuid_v7 check (extensions.uuid_is_v7(id)),
  constraint ck_held_client_invitations_email check (length(contact::text) between 3 and 254 and contact::text ~ '^[^[:space:]@]+@[^[:space:]@]+$'),
  constraint ck_held_client_invitations_scope_options check (jsonb_typeof(scope_options) = 'array' and jsonb_array_length(scope_options) > 0),
  constraint ck_held_client_invitations_token_hash check (octet_length(token_hash) = 32),
  constraint ck_held_client_invitations_token_key_version check (token_key_version > 0)
);

create index idx_held_client_invitations_issuer
  on identity.held_client_invitations (issued_by_membership_id, organization_id);

alter table identity.held_client_invitations owner to allfit_owner;
alter table identity.held_client_invitations enable row level security;
alter table identity.held_client_invitations force row level security;
create policy held_client_invitations_all_owner
  on identity.held_client_invitations
  for all to allfit_owner
  using (true)
  with check (true);
revoke all on identity.held_client_invitations from public, allfit_api;

comment on table identity.held_client_invitations is
  'A client invitation left ready while its organization waits for Allfit. Activating sends it and deletes the row.';

create function identity.contact_hint(p_contact text)
returns text
language sql
immutable
set search_path = pg_catalog
as $function$
  select left(p_contact, 1) || '***' || substring(p_contact from position('@' in p_contact));
$function$;

-- ---------------------------------------------------------------------------
-- OP-REL-021: leave it ready
-- ---------------------------------------------------------------------------

create function identity.hold_client_invitation(
  p_person_id uuid,
  p_organization_id uuid,
  p_channel text,
  p_contact text,
  p_scope_options jsonb,
  p_token_hash bytea,
  p_token_key_version smallint,
  p_idempotency_key uuid,
  p_command_id uuid,
  p_request_hash bytea
)
returns table (contact_hint text, replayed boolean)
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  receipt record;
  actor_membership_id uuid;
  normalized_contact text := lower(btrim(p_contact));
begin
  if access_control.actor_kind() <> 'person'
     or access_control.person() is distinct from p_person_id then
    raise exception 'person actor mismatch' using errcode = '42501';
  end if;

  if p_channel is distinct from 'email'
     or normalized_contact is null
     or length(normalized_contact) not between 3 and 254
     or normalized_contact !~ '^[^[:space:]@]+@[^[:space:]@]+$'
     or p_token_hash is null or octet_length(p_token_hash) <> 32
     or coalesce(p_token_key_version, 0) <= 0
     or jsonb_typeof(p_scope_options) is distinct from 'array'
     or jsonb_array_length(p_scope_options) = 0 then
    raise exception 'invalid client invitation' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_scope_options) as offer
    where jsonb_typeof(offer) <> 'object'
       or coalesce(offer->>'scope_code', '') = ''
       or coalesce(offer->>'access_level', '') not in ('read', 'contribute')
       or btrim(coalesce(offer->>'purpose', '')) = ''
       or jsonb_typeof(offer->'presented_snapshot') is distinct from 'object'
  ) then
    raise exception 'invalid client invitation scope option' using errcode = '22023';
  end if;
  if (select count(distinct offer->>'scope_code') from jsonb_array_elements(p_scope_options) as offer)
     <> jsonb_array_length(p_scope_options) then
    raise exception 'a scope may only be offered once' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_scope_options) as offer
    where not exists (
      select 1 from privacy.scope_definitions as scope
      where scope.scope_code = offer->>'scope_code' and scope.status = 'published')
  ) then
    raise exception 'no published scope definition for the offer' using errcode = '22023';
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
    raise exception 'organization membership not found' using errcode = 'P0002';
  end if;
  if not access_control.has_capability(p_organization_id, 'invite_clients') then
    raise exception 'invite_clients capability required' using errcode = '42501';
  end if;

  select * into receipt
  from system.begin_idempotency(
    p_person_id, 'OP-REL-021', p_idempotency_key, p_command_id, p_request_hash
  );
  if not receipt.claimed then
    -- The contact comes from this same request: the receipt already proved it is the same.
    return query select identity.contact_hint(normalized_contact), true;
    return;
  end if;

  -- Held against activating at this moment: one of the two sees the other.
  perform 1
  from organizations.organization_activations as activation
  where activation.organization_id = p_organization_id
    and activation.activated_at is null
  for update;
  if not found then
    raise exception 'the organization no longer waits' using errcode = 'P0004';
  end if;

  insert into identity.held_client_invitations as held (
    organization_id, id, issued_by_membership_id, contact, scope_options, token_hash, token_key_version
  ) values (
    p_organization_id, p_command_id, actor_membership_id, normalized_contact, p_scope_options,
    p_token_hash, p_token_key_version
  )
  on conflict (organization_id) do update
  set id = excluded.id,
      issued_by_membership_id = excluded.issued_by_membership_id,
      contact = excluded.contact,
      scope_options = excluded.scope_options,
      token_hash = excluded.token_hash,
      token_key_version = excluded.token_key_version,
      created_at = excluded.created_at;

  perform system.finish_idempotency(
    receipt.receipt_id, 201::smallint, 'client-invitation-held', 'organization', p_organization_id
  );
  return query select identity.contact_hint(normalized_contact), false;
end
$function$;

-- ---------------------------------------------------------------------------
-- Sending what waited
-- ---------------------------------------------------------------------------

create function identity.release_held_client_invitation(p_organization_id uuid)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  held identity.held_client_invitations%rowtype;
  snapshot jsonb;
  intent_id uuid;
begin
  delete from identity.held_client_invitations as waiting
  where waiting.organization_id = p_organization_id
  returning waiting.* into held;
  if held.id is null then
    return false;
  end if;

  select organization.responsible_party into snapshot
  from organizations.organizations as organization
  join organizations.organization_memberships as membership
    on membership.id = held.issued_by_membership_id
   and membership.organization_id = organization.id
   and membership.status = 'active'
  where organization.id = p_organization_id
    and organization.status = 'active'
    and exists (
      select 1
      from organizations.membership_roles as role
      join organizations.role_capabilities as capability
        on capability.role_code = role.role_code and capability.capability_code = 'invite_clients'
      where role.membership_id = membership.id and role.valid_to is null);
  if snapshot is null
     or organizations.guest_places_exhausted(p_organization_id, 0)
     or exists (
       select 1 from jsonb_array_elements(held.scope_options) as offer
       where not exists (
         select 1 from privacy.scope_definitions as scope
         where scope.scope_code = offer->>'scope_code' and scope.status = 'published')) then
    return false;
  end if;

  insert into identity.invitations (
    id, organization_id, issued_by_membership_id, channel, contact, token_hash,
    token_key_version, proposal_hash, responsible_party, expires_at
  ) values (
    held.id, p_organization_id, held.issued_by_membership_id, 'email', held.contact,
    held.token_hash, held.token_key_version,
    identity.client_proposal_hash(
      p_organization_id, 'email', held.contact::text,
      (select array_agg(offer->>'scope_code' order by offer->>'scope_code')
       from jsonb_array_elements(held.scope_options) as offer),
      null, null),
    snapshot, clock_timestamp() + interval '7 days'
  );
  insert into identity.invitation_intents (invitation_id, kind)
  values (held.id, 'service_relationship')
  returning id into intent_id;

  insert into privacy.invitation_scope_options (
    invitation_intent_id, scope_definition_id, scope_code, offered_access_level, purpose,
    presented_snapshot
  )
  select intent_id, definition.id, offer->>'scope_code',
         (offer->>'access_level')::privacy.access_level, btrim(offer->>'purpose'),
         offer->'presented_snapshot'
  from jsonb_array_elements(held.scope_options) as offer
  join lateral (
    select scope.id
    from privacy.scope_definitions as scope
    where scope.scope_code = offer->>'scope_code' and scope.status = 'published'
    order by scope.version_number desc
    limit 1
  ) as definition on true;

  perform system.enqueue_outbox_event(
    'invitation', held.id, 'relationship.client_invited.v1',
    jsonb_build_object('invitation_id', held.id)
  );
  return true;
end
$function$;

create function identity.drop_held_client_invitation_tg()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
  delete from identity.held_client_invitations as held where held.organization_id = new.id;
  return null;
end
$function$;

create trigger trg_organizations_after_close_drop_held_invitation
after update of status on organizations.organizations
for each row
when (new.status in ('closed', 'cancelled') and old.status is distinct from new.status)
execute function identity.drop_held_client_invitation_tg();

-- ---------------------------------------------------------------------------
-- OP-ORG-026: activating sends what waited and tells the owner
-- ---------------------------------------------------------------------------

-- The body is `20261219170000`'s with the event added; nothing else changed.
create or replace function organizations.activate_organization(
  p_actor_person_id uuid,
  p_actor_session_id uuid,
  p_organization_id uuid,
  p_idempotency_key uuid,
  p_command_id uuid,
  p_request_hash bytea
)
returns table (result jsonb, replayed boolean)
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  duty_id uuid;
  receipt record;
  target organizations.organizations%rowtype;
  waiting organizations.organization_activations%rowtype;
begin
  duty_id := organizations.require_organization_lifecycle_duty(
    p_actor_person_id, p_actor_session_id
  );

  select organization.* into target
  from organizations.organizations as organization
  where organization.id = p_organization_id
  for update;
  if target.id is null then
    raise exception 'organization not found' using errcode = 'P0002';
  end if;

  select * into receipt
  from system.begin_idempotency(
    p_actor_person_id, 'backoffice'::system.command_surface, 'backoffice',
    'OP-ORG-026', p_idempotency_key, p_command_id, p_request_hash
  );
  if not receipt.claimed then
    return query
    select organizations.organization_activation_projection(receipt.aggregate_id), true;
    return;
  end if;

  select activation.* into waiting
  from organizations.organization_activations as activation
  where activation.organization_id = p_organization_id
    and activation.activated_at is null
  for update;

  -- A gym that never waited, or one already activated, is already where this leads.
  if waiting.organization_id is not null then
    update organizations.organization_activations
    set activated_at = clock_timestamp(),
        activated_by_person_id = p_actor_person_id,
        activated_by_duty_assignment_id = duty_id
    where organization_id = p_organization_id;

    perform system.enqueue_outbox_event(
      'organization', p_organization_id, 'organization.activated.v1',
      jsonb_build_object(
        'organization_id', p_organization_id,
        'client_invited', identity.release_held_client_invitation(p_organization_id)
      )
    );
  end if;

  perform system.finish_idempotency(
    receipt.receipt_id, 200::smallint, 'organization-activated',
    'organization', p_organization_id
  );
  return query
  select organizations.organization_activation_projection(p_organization_id), false;
end
$function$;

-- Where that email goes: the member who has owned it longest, at an address they verified.
create function organizations.activation_notice(p_event_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
  told jsonb;
  owner record;
  chosen text;
begin
  if access_control.actor_kind() is distinct from 'worker' then
    raise exception 'only the worker asks where an email goes' using errcode = '42501';
  end if;

  select outbox.payload into told
  from system.outbox_events as outbox
  where outbox.id = p_event_id and outbox.event_type = 'organization.activated.v1';
  if told is null then
    return null;
  end if;

  select person.id as person_id, person.contact_email::text as contact,
         organization.id as organization_id, organization.display_name
  into owner
  from organizations.organizations as organization
  join organizations.organization_memberships as membership
    on membership.organization_id = organization.id and membership.status = 'active'
  join organizations.membership_roles as role
    on role.membership_id = membership.id and role.role_code = 'owner' and role.valid_to is null
  join identity.people as person
    on person.id = membership.person_id
   and person.contact_email is not null and person.contact_email_verified_at is not null
  where organization.id = (told->>'organization_id')::uuid
    and organization.status = 'active'
  order by role.valid_from, membership.id
  limit 1;
  if not found then
    return null;
  end if;

  perform access_control.open_contract_scope('notice_recipient', owner.person_id);
  select preference.locale into chosen
  from identity.person_preferences as preference
  where preference.person_id = owner.person_id;
  perform set_config('app.contract_scope_purpose', coalesce(previous_purpose, ''), true);
  perform set_config('app.contract_scope_id', coalesce(previous_id, ''), true);
  perform set_config('app.contract_scope_token', coalesce(previous_token, ''), true);

  return jsonb_build_object(
    'contact', owner.contact,
    'locale', coalesce(chosen, 'es'),
    'organization_id', owner.organization_id,
    'organization_name', owner.display_name,
    'client_invited', (told->>'client_invited')::boolean
  );
end
$function$;

-- ---------------------------------------------------------------------------
-- What Studio's home needs to know on the first day
-- ---------------------------------------------------------------------------

create function organizations.read_studio_setup(p_person_id uuid, p_organization_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog
as $function$
declare
  actor_membership_id uuid;
begin
  if access_control.actor_kind() <> 'person'
     or access_control.person() is distinct from p_person_id then
    raise exception 'person actor mismatch' using errcode = '42501';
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

  return jsonb_build_object(
    'awaiting_activation', organizations.organization_awaits_activation(p_organization_id),
    -- Nothing to assign and nobody to assign it to: the first thing is a session.
    'first_day', not exists (
        select 1 from planning.session_templates as template
        where template.owner_organization_id = p_organization_id)
      and not exists (
        select 1 from relationships.service_relationships as relationship
        where relationship.organization_id = p_organization_id),
    -- The same reach as the invitations of today: the directory, or only your own.
    'held_client_invitation', (
      select jsonb_build_object('contact_hint', identity.contact_hint(held.contact::text))
      from identity.held_client_invitations as held
      where held.organization_id = p_organization_id
        and access_control.has_capability(p_organization_id, 'invite_clients')
        and (held.issued_by_membership_id = actor_membership_id
             or access_control.has_capability(p_organization_id, 'view_directory')))
  );
end
$function$;

-- ---------------------------------------------------------------------------
-- Ownership and privileges
-- ---------------------------------------------------------------------------

alter function identity.contact_hint(text) owner to allfit_owner;
alter function identity.hold_client_invitation(uuid, uuid, text, text, jsonb, bytea, smallint, uuid, uuid, bytea)
  owner to allfit_owner;
alter function identity.release_held_client_invitation(uuid) owner to allfit_owner;
alter function identity.drop_held_client_invitation_tg() owner to allfit_owner;
alter function organizations.activation_notice(uuid) owner to allfit_owner;
alter function organizations.read_studio_setup(uuid, uuid) owner to allfit_owner;

revoke all on function identity.contact_hint(text) from public, allfit_api;
revoke all on function identity.hold_client_invitation(uuid, uuid, text, text, jsonb, bytea, smallint, uuid, uuid, bytea)
  from public;
revoke all on function identity.release_held_client_invitation(uuid) from public, allfit_api;
revoke all on function identity.drop_held_client_invitation_tg() from public, allfit_api;
revoke all on function organizations.activation_notice(uuid) from public;
revoke all on function organizations.read_studio_setup(uuid, uuid) from public;

grant execute on function identity.hold_client_invitation(uuid, uuid, text, text, jsonb, bytea, smallint, uuid, uuid, bytea)
  to allfit_api;
grant execute on function organizations.activation_notice(uuid) to allfit_api;
grant execute on function organizations.read_studio_setup(uuid, uuid) to allfit_api;
