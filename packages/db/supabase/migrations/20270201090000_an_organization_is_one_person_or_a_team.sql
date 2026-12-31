-- An organization is one person or a team (OP-ORG-001, OP-ORG-002).
--
-- Studio asked whoever signed up to choose between «Gimnasio» and «Estudio», and nothing
-- in the product told them apart: the same roles, the same screens, two labels. The owner
-- decided on 2026-12-31 to ask what does change something: whether you work alone or with
-- a team. A box, a boxing club or a pilates studio is a team, and says so with its name.
--
-- **`gym` keeps its code and takes the name «Equipo».** `studio` leaves the way `academy`
-- and `clinic` did: inactive, never deleted, so what already names it still resolves.
-- Its organizations become `gym`, each with the event an update from Studio would write
-- and no member as its author, because Allfit made the change.
--
-- **Who works alone is born a coach too.** `owner` does not assign programmes or see
-- training (`role_capabilities`), so a coach on their own could create an organization and
-- then not train anybody in it until they found Equipo and gave themselves the role.

set lock_timeout = '5s';
set statement_timeout = '60s';

update organizations.organization_types
set name = 'Equipo'
where code = 'gym';

-- ---------------------------------------------------------------------------
-- Every `studio` becomes a team
-- ---------------------------------------------------------------------------

-- Open only while this migration runs; it closes below with the type.
insert into organizations.organization_type_transitions (from_type_code, to_type_code)
values ('studio', 'gym');

do $move$
declare
  moved record;
begin
  for moved in
    select organization.*
    from organizations.organizations as organization
    where organization.type_code = 'studio'
    order by organization.id
    for update
  loop
    update organizations.organizations
    set type_code = 'gym',
        revision_number = moved.revision_number + 1
    where id = moved.id;

    insert into organizations.organization_events (
      organization_id, event_type, before_snapshot, after_snapshot
    ) values (
      moved.id,
      'organization.updated.v1',
      jsonb_build_object(
        'display_name', moved.display_name,
        'legal_name', moved.legal_name,
        'type_code', moved.type_code,
        'status', moved.status,
        'revision_number', moved.revision_number
      ),
      jsonb_build_object(
        'display_name', moved.display_name,
        'legal_name', moved.legal_name,
        'type_code', 'gym',
        'status', moved.status,
        'revision_number', moved.revision_number + 1
      )
    );
  end loop;
end
$move$;

update organizations.organization_type_transitions
set status = 'inactive'
where 'studio' in (from_type_code, to_type_code);

update organizations.organization_types
set active = false
where code = 'studio';

do $validation$
begin
  if exists (
    select 1 from organizations.organizations as organization
    where organization.type_code = 'studio'
  ) or (
    select array_agg(organization_type.code || ':' || organization_type.name
                     order by organization_type.code)
    from organizations.organization_types as organization_type
    where organization_type.active
  ) is distinct from array['gym:Equipo', 'professional_practice:Profesional independiente'] then
    raise exception 'organization type catalogue did not reach the expected active state'
      using errcode = '23514';
  end if;
end
$validation$;

-- ---------------------------------------------------------------------------
-- OP-ORG-001: who works alone also trains
-- ---------------------------------------------------------------------------

-- The body is `20261219170000`'s with the coach role added; nothing else changed.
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

  -- Who works alone trains the clients: `owner` manages, and only `coach` assigns.
  if p_type_code = 'professional_practice' then
    insert into organizations.membership_roles (membership_id, role_code)
    values (created_membership_id, 'coach');
  end if;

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
