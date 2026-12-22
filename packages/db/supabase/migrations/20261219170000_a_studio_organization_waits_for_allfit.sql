-- TECH-403 — an organization created in Studio waits for Allfit before it takes
-- clients (OP-ORG-001, OP-ORG-026).
--
-- Studio's sign-up is public, and `create_organization` made every organization
-- `active`. An active organization's clients get Pro (`payments.resolve_pro`), and its
-- invitation asks them for training, body and health data. So anybody could hand Pro to
-- as many friends as they liked, under any gym's name, and collect what those friends
-- shared. The stories say Allfit creates the gyms; the database did not.
--
-- **Only clients wait.** Kevin decided on 2026-12-18 that a new organization builds its
-- catalogue, programmes, sites and team while it waits. What waits is what gives a
-- person Pro or asks her for data, and both come from one place: a client relationship,
-- which only accepting a client invitation creates, and the consents written in that
-- same step. So `status` stays `active` — a new status would stop the building too,
-- because creating a programme, a movement or a site asks for `status = 'active'` — and
-- the guard sits on two rows: a client invitation's intent and a client relationship.
--
-- **Guards on the rows, not edited functions.** `issue_client_invitation` and
-- `decide_client_invitation` are six hundred lines between them, and the rule belongs to
-- the rows whoever writes them, the way `forbid_membership_before_claim_tg` keeps
-- members off an unclaimed gym. Both refuse with `AF423`, which the API already answers
-- as `409 organization-not-operating` for a stopped gym.
--
-- **Who waits.** Only an organization created from Studio, which now writes a row here.
-- A gym Allfit creates in Backoffice (`create_unclaimed_organization`) and every
-- organization that exists today have none, so they do not wait: Kevin decided the
-- existing ones stay active.
--
-- **Activating is `OP-ORG-026`**, an Allfit admin's command under the duty that suspends
-- and reactivates (`manage_organization_lifecycle`). The row keeps who, with which duty
-- and when, and is never rewritten or deleted. It writes no organization event: the
-- event contracts are closed, nothing consumes one, and the row already answers who.

set lock_timeout = '5s';
set statement_timeout = '60s';

-- ---------------------------------------------------------------------------
-- The record
-- ---------------------------------------------------------------------------

create table organizations.organization_activations (
  organization_id uuid not null,
  requested_at timestamptz not null default clock_timestamp(),
  activated_at timestamptz,
  activated_by_person_id uuid,
  activated_by_duty_assignment_id uuid,
  constraint pk_organization_activations primary key (organization_id),
  constraint fk_organization_activations_organization foreign key (organization_id) references organizations.organizations (id) on delete restrict,
  constraint fk_organization_activations_activated_by foreign key (activated_by_person_id) references identity.people (id) on delete restrict,
  constraint fk_organization_activations_activated_duty foreign key (activated_by_duty_assignment_id) references support.platform_duty_assignments (id) on delete restrict,
  -- Activated is all three columns or none: half an activation would lose who did it.
  constraint ck_organization_activations_activated check (
    (activated_at is null and activated_by_person_id is null
      and activated_by_duty_assignment_id is null)
    or (activated_at is not null and activated_at >= requested_at
      and activated_by_person_id is not null and activated_by_duty_assignment_id is not null)
  )
);

-- The attention panel and the directory ask for the ones still waiting.
create index idx_organization_activations_waiting
  on organizations.organization_activations (requested_at)
  where activated_at is null;

alter table organizations.organization_activations enable row level security;
alter table organizations.organization_activations force row level security;

create policy organization_activations_all_owner
  on organizations.organization_activations
  for all to allfit_owner
  using (true)
  with check (true);

create or replace function organizations.prevent_organization_activation_rewrite()
returns trigger
language plpgsql
set search_path = pg_catalog
as $function$
begin
  if tg_op = 'DELETE' then
    raise exception 'an activation is the record of who let a gym take clients and is never deleted'
      using errcode = '55000';
  end if;
  if old.activated_at is not null then
    raise exception 'an activation is not undone; stopping a gym is suspending it'
      using errcode = '55000';
  end if;
  if new.organization_id is distinct from old.organization_id
     or new.requested_at is distinct from old.requested_at then
    raise exception 'an activation keeps the gym and when it began to wait' using errcode = '55000';
  end if;
  return new;
end
$function$;

create trigger trg_organization_activations_guard
before update or delete on organizations.organization_activations
for each row execute function organizations.prevent_organization_activation_rewrite();

comment on table organizations.organization_activations is
  'An organization created in Studio, waiting for Allfit before it takes clients, and who activated it.';

create or replace function organizations.organization_awaits_activation(p_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog
as $function$
  select exists (
    select 1
    from organizations.organization_activations as activation
    where activation.organization_id = p_organization_id
      and activation.activated_at is null
  );
$function$;

create or replace function organizations.organization_activation_projection(p_organization_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = pg_catalog
as $function$
  select jsonb_build_object(
    'organization_id', asked.id,
    'awaiting_activation', activation.organization_id is not null and activation.activated_at is null,
    'requested_at', activation.requested_at,
    'activated_at', activation.activated_at
  )
  from (select p_organization_id as id) as asked
  left join organizations.organization_activations as activation
    on activation.organization_id = asked.id;
$function$;

-- ---------------------------------------------------------------------------
-- No clients while it waits
-- ---------------------------------------------------------------------------

create or replace function organizations.forbid_client_invitation_before_activation_tg()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
  if organizations.organization_awaits_activation((
    select invitation.organization_id
    from identity.invitations as invitation
    where invitation.id = new.invitation_id
  )) then
    raise exception 'an organization waiting for Allfit takes no clients' using errcode = 'AF423';
  end if;
  return new;
end
$function$;

-- The intent, not the invitation: a staff invitation shares the table and is allowed.
create trigger trg_invitation_intents_before_insert_activation
before insert on identity.invitation_intents
for each row
when (new.kind = 'service_relationship')
execute function organizations.forbid_client_invitation_before_activation_tg();

create or replace function organizations.forbid_client_before_activation_tg()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
  if organizations.organization_awaits_activation(new.organization_id) then
    raise exception 'an organization waiting for Allfit takes no clients' using errcode = 'AF423';
  end if;
  return new;
end
$function$;

create trigger trg_service_relationships_before_insert_activation
before insert on relationships.service_relationships
for each row execute function organizations.forbid_client_before_activation_tg();

-- ---------------------------------------------------------------------------
-- OP-ORG-001: made in Studio, it begins to wait
-- ---------------------------------------------------------------------------

-- The body is `20260809210000`'s with the waiting row added after the organization;
-- nothing else changed.
create or replace function organizations.create_organization(
  p_person_id uuid,
  p_display_name text,
  p_type_code text,
  p_responsible_party_kind text,
  p_responsible_party_name text,
  p_idempotency_key uuid,
  p_command_id uuid,
  p_request_hash bytea
)
returns table (
  organization_id uuid,
  membership_id uuid,
  display_name text,
  type_code text,
  role_code text
)
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  receipt record;
  created_organization_id uuid;
  created_membership_id uuid;
  person_active boolean;
  person_display_name text;
begin
  if access_control.actor_kind() <> 'person' or access_control.person() <> p_person_id then
    raise exception 'organization creator does not match the authenticated actor' using errcode = '42501';
  end if;
  if btrim(p_display_name) = '' or btrim(p_responsible_party_name) = '' then
    raise exception 'organization and responsible party names are required' using errcode = '22023';
  end if;
  if p_responsible_party_kind not in ('natural_person', 'legal_entity') then
    raise exception 'unsupported responsible party kind' using errcode = '22023';
  end if;

  select person.status = 'active', person.display_name
  into person_active, person_display_name
  from identity.people as person
  where person.id = p_person_id;

  if person_active is distinct from true then
    raise exception 'active person required' using errcode = '42501';
  end if;
  if not exists (
    select 1
    from organizations.organization_types as organization_type
    where organization_type.code = p_type_code
      and organization_type.active
  ) then
    raise exception 'unsupported organization type' using errcode = '22023';
  end if;

  select * into receipt
  from system.begin_idempotency(
    p_person_id,
    'OP-ORG-001',
    p_idempotency_key,
    p_command_id,
    p_request_hash
  );

  if not receipt.claimed then
    return query
    select
      organization.id,
      membership.id,
      organization.display_name,
      organization.type_code,
      'owner'::text
    from organizations.organizations as organization
    join organizations.organization_memberships as membership
      on membership.organization_id = organization.id
     and membership.person_id = p_person_id
     and membership.status = 'active'
    where organization.id = receipt.aggregate_id;
    return;
  end if;

  insert into organizations.organizations (
    type_code,
    legal_name,
    display_name,
    responsible_party
  ) values (
    p_type_code,
    case when p_responsible_party_kind = 'legal_entity' then btrim(p_responsible_party_name) else null end,
    btrim(p_display_name),
    jsonb_build_object(
      'party_kind', p_responsible_party_kind,
      'party_name', case
        when p_responsible_party_kind = 'natural_person' then person_display_name
        else btrim(p_responsible_party_name)
      end,
      'purpose', 'studio_operations'
    )
  )
  returning id into created_organization_id;

  insert into organizations.organization_activations (organization_id)
  values (created_organization_id);

  insert into organizations.organization_memberships (organization_id, person_id)
  values (created_organization_id, p_person_id)
  returning id into created_membership_id;

  insert into organizations.membership_roles (membership_id, role_code)
  values (created_membership_id, 'owner');

  insert into organizations.organization_events (
    organization_id,
    event_type,
    after_snapshot,
    actor_membership_id
  ) values (
    created_organization_id,
    'organization.created.v1',
    jsonb_build_object(
      'type_code', p_type_code,
      'display_name', btrim(p_display_name),
      'status', 'active'
    ),
    created_membership_id
  );

  perform system.finish_idempotency(
    receipt.receipt_id,
    201::smallint,
    'organization-created',
    'organization',
    created_organization_id
  );

  return query
  select
    created_organization_id,
    created_membership_id,
    btrim(p_display_name),
    p_type_code,
    'owner'::text;
end
$function$;

-- ---------------------------------------------------------------------------
-- OP-ORG-026: Allfit activates it
-- ---------------------------------------------------------------------------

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
  end if;

  perform system.finish_idempotency(
    receipt.receipt_id, 200::smallint, 'organization-activated',
    'organization', p_organization_id
  );
  return query
  select organizations.organization_activation_projection(p_organization_id), false;
end
$function$;

-- ---------------------------------------------------------------------------
-- Ownership and privileges
-- ---------------------------------------------------------------------------

alter table organizations.organization_activations owner to allfit_owner;
revoke all on organizations.organization_activations from public, allfit_api;

alter function organizations.prevent_organization_activation_rewrite() owner to allfit_owner;
alter function organizations.organization_awaits_activation(uuid) owner to allfit_owner;
alter function organizations.organization_activation_projection(uuid) owner to allfit_owner;
alter function organizations.forbid_client_invitation_before_activation_tg() owner to allfit_owner;
alter function organizations.forbid_client_before_activation_tg() owner to allfit_owner;
alter function organizations.activate_organization(uuid, uuid, uuid, uuid, uuid, bytea)
  owner to allfit_owner;

revoke all on function organizations.prevent_organization_activation_rewrite() from public;
revoke all on function organizations.organization_awaits_activation(uuid) from public;
revoke all on function organizations.organization_activation_projection(uuid) from public;
revoke all on function organizations.forbid_client_invitation_before_activation_tg() from public;
revoke all on function organizations.forbid_client_before_activation_tg() from public;
revoke all on function organizations.activate_organization(uuid, uuid, uuid, uuid, uuid, bytea)
  from public;

grant execute on function organizations.activate_organization(uuid, uuid, uuid, uuid, uuid, bytea)
  to allfit_api;
