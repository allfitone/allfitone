-- A gym asks a client it already has for more, and she decides (TECH-452).
--
-- What a person shares with a gym was settled once, when she accepted its invitation,
-- and could only shrink afterwards. A gym that invited her without a program was given
-- `read` on her training and had no way to ever assign her one, short of ending the
-- relationship and inviting her again. An organization could not come back and ask.
--
-- This adds that conversation and keeps what the old rule protected, which was her
-- acceptance of a gym never turning into acceptance of whatever it asks next:
--
--   · `privacy.scope_requests` and `privacy.scope_request_options`: what a gym asks of
--     one live relationship. An option names a category and a level and carries the
--     catalogue's wording as it stood, frozen the way an invitation freezes it. The
--     caller sends neither the wording nor the purpose.
--   · `request_scopes` (`OP-PRV-026`): only the professional who attends her asks, with
--     `invite_clients`, and only for more than she shares. One request waits at a time
--     and lapses in seven days. A category she declined or took back cannot be asked
--     again for thirty days.
--   · `read_scope_requests` (`OP-PRV-027`): what could be asked of her and what was. It
--     reads no fitness data, so it writes no access event, like `OP-PRV-023`.
--   · `list_my_scope_requests` (`OP-PRV-028`) and `decide_my_scope_request`
--     (`OP-PRV-029`): she answers each category on its own. Until she does, nothing
--     changes; a no leaves what she shares exactly as it was.
--
-- A yes to a higher level raises the grant she already has instead of closing it and
-- opening another. It stays one row, in force since the day she first shared, so
-- nothing that hangs from it (a proposal her assistant left waiting, an open case) is
-- told she stopped sharing. `privacy.consent_events` keeps both answers, and the grant
-- points at the one it now stands on.
--
-- `consent_events` therefore learns a second origin: an answer is to an invitation's
-- option or to a request's, never to both. `list_my_consents` prefers the answer a live
-- grant stands on, so declining a raise does not read as no longer sharing.
--
-- Both events are written for a future notice and have no consumer yet.

set lock_timeout = '5s';
set statement_timeout = '120s';

-- ———————————————————————————————————————— what a gym asks

create type privacy.scope_request_status as enum ('pending', 'decided', 'expired');
alter type privacy.scope_request_status owner to allfit_owner;

create table privacy.scope_requests (
  id uuid not null default extensions.uuid_generate_v7(),
  relationship_id uuid not null,
  person_id uuid not null,
  organization_id uuid not null,
  requested_by_membership_id uuid not null,
  status privacy.scope_request_status not null default 'pending',
  expires_at timestamptz not null,
  decided_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  constraint pk_scope_requests primary key (id),
  constraint fk_scope_requests_relationship foreign key (relationship_id, person_id, organization_id) references relationships.service_relationships(id, person_id, organization_id) on delete restrict,
  constraint fk_scope_requests_requester_carrier foreign key (requested_by_membership_id, organization_id) references organizations.organization_memberships(id, organization_id) on delete restrict,
  constraint ck_scope_requests_decided check ((status = 'decided') = (decided_at is not null)),
  constraint ck_scope_requests_expiry check (expires_at > created_at)
);

-- One request waits per relationship: a second one would be asking while she decides.
create unique index uidx_scope_requests_pending
  on privacy.scope_requests (relationship_id)
  where status = 'pending';
create index idx_scope_requests_relationship_created
  on privacy.scope_requests (relationship_id, created_at desc);
create index idx_scope_requests_person_status
  on privacy.scope_requests (person_id, status);
create index idx_scope_requests_organization_created
  on privacy.scope_requests (organization_id, created_at desc);
create index idx_scope_requests_requester
  on privacy.scope_requests (requested_by_membership_id);

alter table privacy.scope_requests owner to allfit_owner;

create trigger trg_scope_requests_before_update_timestamp
before update on privacy.scope_requests
for each row execute function access_control.set_updated_at();

-- A request only closes. Reopening one would put a question back she already answered.
create function privacy.enforce_scope_request_transition()
returns trigger
language plpgsql
set search_path = pg_catalog
as $function$
begin
  if old.status <> 'pending' and new.status is distinct from old.status then
    raise exception 'a closed scope request cannot change' using errcode = '23514';
  end if;
  if new.relationship_id is distinct from old.relationship_id
     or new.person_id is distinct from old.person_id
     or new.organization_id is distinct from old.organization_id then
    raise exception 'a scope request stays with its relationship' using errcode = '23514';
  end if;
  return new;
end
$function$;

alter function privacy.enforce_scope_request_transition() owner to allfit_owner;
revoke all on function privacy.enforce_scope_request_transition() from public, allfit_api;

create trigger trg_scope_requests_enforce_transition
before update on privacy.scope_requests
for each row execute function privacy.enforce_scope_request_transition();

create table privacy.scope_request_options (
  id uuid not null default extensions.uuid_generate_v7(),
  scope_request_id uuid not null,
  scope_definition_id uuid not null,
  scope_code text not null,
  offered_access_level privacy.access_level not null,
  purpose text not null,
  presented_snapshot_schema_version smallint not null default 1,
  presented_snapshot jsonb not null,
  decision privacy.consent_decision,
  decided_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  constraint pk_scope_request_options primary key (id),
  constraint fk_scope_request_options_request foreign key (scope_request_id) references privacy.scope_requests(id) on delete cascade,
  -- IX-06: the option carries the exact scope version it was asked under.
  constraint fk_scope_request_options_scope foreign key (scope_definition_id, scope_code) references privacy.scope_definitions(id, scope_code) on delete restrict,
  constraint uq_scope_request_options_scope unique (scope_request_id, scope_code),
  constraint uq_scope_request_options_carrier unique (id, scope_definition_id, scope_code),
  constraint ck_scope_request_options_decision check ((decision is null) = (decided_at is null)),
  constraint ck_scope_request_options_purpose check (btrim(purpose) <> ''),
  constraint ck_scope_request_options_snapshot_version check (presented_snapshot_schema_version = 1),
  constraint ck_scope_request_options_snapshot check (jsonb_typeof(presented_snapshot) = 'object')
);

alter table privacy.scope_request_options owner to allfit_owner;

create trigger trg_scope_request_options_before_update_timestamp
before update on privacy.scope_request_options
for each row execute function access_control.set_updated_at();

/*
 * The same three rules `privacy.enforce_invitation_scope_option` keeps for an
 * invitation: the version asked under is published, no level is stored above what
 * that version admits, and an answered option is evidence that cannot be edited.
 */
create function privacy.enforce_scope_request_option()
returns trigger
language plpgsql
set search_path = pg_catalog
as $function$
declare
  scope_status catalog.publication_status;
begin
  select status into scope_status
  from privacy.scope_definitions
  where id = new.scope_definition_id;

  if scope_status is distinct from 'published' then
    raise exception 'IX-06 scope definition is not published' using errcode = '23514';
  end if;

  if new.offered_access_level = 'contribute'
     and (tg_op = 'INSERT'
          or new.offered_access_level is distinct from old.offered_access_level
          or new.scope_definition_id is distinct from old.scope_definition_id)
     and not exists (
       select 1
       from privacy.scope_resource_rules as rule
       where rule.scope_definition_id = new.scope_definition_id
         and rule.max_action = 'contribute'
         and not rule.is_excluded
     ) then
    raise exception 'IX-06 the published scope version admits no contribute'
      using errcode = '23514', detail = '["scopes"]';
  end if;

  if tg_op = 'UPDATE' and old.decision is not null then
    if new.scope_code is distinct from old.scope_code
       or new.scope_definition_id is distinct from old.scope_definition_id
       or new.offered_access_level is distinct from old.offered_access_level
       or new.purpose is distinct from old.purpose
       or new.presented_snapshot is distinct from old.presented_snapshot
       or new.decision is distinct from old.decision
       or new.decided_at is distinct from old.decided_at then
      raise exception 'IX-06 a decided scope option cannot change' using errcode = '23514';
    end if;
  end if;

  return new;
end
$function$;

alter function privacy.enforce_scope_request_option() owner to allfit_owner;
revoke all on function privacy.enforce_scope_request_option() from public, allfit_api;

create trigger trg_scope_request_options_enforce
before insert or update on privacy.scope_request_options
for each row execute function privacy.enforce_scope_request_option();

/*
 * She reads what is asked of her and the organization reads what it asked. Knowing a
 * request exists is not reading what it would open: the data keeps its own conditions.
 */
alter table privacy.scope_requests enable row level security;
alter table privacy.scope_requests force row level security;
alter table privacy.scope_request_options enable row level security;
alter table privacy.scope_request_options force row level security;

create policy scope_requests_select_actor
  on privacy.scope_requests
  for select to allfit_owner
  using (
    person_id = access_control.person()
    or organization_id = access_control.org()
  );

-- The organization writes its own request, and nobody writes one in its name.
create policy scope_requests_insert_organization
  on privacy.scope_requests
  for insert to allfit_owner
  with check (organization_id = access_control.org());

-- She closes it by answering; the organization only lets it lapse.
create policy scope_requests_update_party
  on privacy.scope_requests
  for update to allfit_owner
  using (
    person_id = access_control.person()
    or organization_id = access_control.org()
  )
  with check (
    person_id = access_control.person()
    or organization_id = access_control.org()
  );

-- An option is seen by whoever sees its request: the subquery runs under that policy.
create policy scope_request_options_select_actor
  on privacy.scope_request_options
  for select to allfit_owner
  using (
    exists (
      select 1
      from privacy.scope_requests as request
      where request.id = scope_request_options.scope_request_id
    )
  );

create policy scope_request_options_insert_organization
  on privacy.scope_request_options
  for insert to allfit_owner
  with check (
    exists (
      select 1
      from privacy.scope_requests as request
      where request.id = scope_request_options.scope_request_id
        and request.organization_id = access_control.org()
    )
  );

-- Only she answers: the organization that asked cannot fill in her answer.
create policy scope_request_options_update_person
  on privacy.scope_request_options
  for update to allfit_owner
  using (
    exists (
      select 1
      from privacy.scope_requests as request
      where request.id = scope_request_options.scope_request_id
        and request.person_id = access_control.person()
    )
  )
  with check (
    exists (
      select 1
      from privacy.scope_requests as request
      where request.id = scope_request_options.scope_request_id
        and request.person_id = access_control.person()
    )
  );

revoke all on privacy.scope_requests, privacy.scope_request_options from public, allfit_api;

-- ———————————————————————————————————————— an answer has one origin

alter table privacy.consent_events
  alter column invitation_scope_option_id drop not null,
  add column scope_request_option_id uuid,
  add constraint fk_consent_events_request_option foreign key (scope_request_option_id, scope_definition_id, scope_code) references privacy.scope_request_options(id, scope_definition_id, scope_code) on delete restrict,
  add constraint ck_consent_events_origin check (num_nonnulls(invitation_scope_option_id, scope_request_option_id) = 1);

create index idx_consent_events_request_option
  on privacy.consent_events (scope_request_option_id)
  where scope_request_option_id is not null;

-- ———————————————————————————————————————— who asks, and what can be asked

-- The caller is a live member who attends this client, as `OP-PLN-010` requires.
create function privacy.require_attending_professional(
  p_person_id uuid,
  p_organization_id uuid,
  p_relationship_id uuid,
  p_capability text
)
returns uuid
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $function$
declare
  actor_membership_id uuid;
begin
  if access_control.actor_kind() is distinct from 'person'
     or access_control.person() is distinct from p_person_id then
    raise exception 'person actor mismatch' using errcode = '42501';
  end if;

  select membership.id into actor_membership_id
  from organizations.organization_memberships as membership
  join organizations.organizations as organization on organization.id = membership.organization_id
  where membership.organization_id = p_organization_id
    and membership.person_id = p_person_id
    and membership.status = 'active'
    and organization.status = 'active';
  if actor_membership_id is null then
    raise exception 'a live membership is required' using errcode = '42501';
  end if;

  perform set_config('app.actor_org_id', p_organization_id::text, true);
  perform set_config('app.actor_membership_id', actor_membership_id::text, true);

  if p_capability is not null
     and not access_control.has_capability(p_organization_id, p_capability) then
    raise exception 'this action requires %', p_capability using errcode = '42501';
  end if;

  -- Somebody else's client reads as one who does not exist.
  if not exists (
       select 1 from relationships.service_relationships as relationship
       where relationship.id = p_relationship_id
         and relationship.organization_id = p_organization_id
     )
     or not relationships.actor_is_assigned(p_relationship_id) then
    raise exception 'relationship not found' using errcode = 'P0002';
  end if;

  return actor_membership_id;
end
$function$;

/*
 * Per published category: what she shares in this relationship, the levels above it
 * that the published version admits, and until when her last no holds a new request
 * back. Thirty days from the latest of a declined answer and a grant she took back.
 */
create function privacy.requestable_scopes(p_relationship_id uuid)
returns table (
  scope_definition_id uuid,
  scope_code text,
  version_number integer,
  display_name text,
  description text,
  default_purpose text,
  shared_access_level privacy.access_level,
  requestable_access_levels text[],
  blocked_until timestamptz
)
language sql
stable
security definer
set search_path = pg_catalog
as $function$
  select definition.id,
         definition.scope_code,
         definition.version_number,
         presentation.display_name,
         presentation.description,
         presentation.default_purpose,
         shared.access_level,
         case
           when shared.access_level = 'contribute' then '{}'::text[]
           when shared.access_level = 'read' and admits.contribute then array['contribute']
           when shared.access_level = 'read' then '{}'::text[]
           when admits.contribute then array['read', 'contribute']
           else array['read']
         end,
         case
           when refusal.at + interval '30 days' > clock_timestamp()
           then refusal.at + interval '30 days'
         end
  from (
    select distinct on (scope.scope_code) scope.id, scope.scope_code, scope.version_number
    from privacy.scope_definitions as scope
    where scope.status = 'published'
    order by scope.scope_code, scope.version_number desc
  ) as definition
  join privacy.scope_presentations as presentation
    on presentation.scope_code = definition.scope_code
  left join privacy.data_grants as shared
    on shared.relationship_id = p_relationship_id
   and shared.scope_code = definition.scope_code
   and shared.status = 'active'
  cross join lateral (
    select exists (
      select 1
      from privacy.scope_resource_rules as rule
      where rule.scope_definition_id = definition.id
        and rule.max_action = 'contribute'
        and not rule.is_excluded
    ) as contribute
  ) as admits
  cross join lateral (
    select greatest(
      (select max(consent.decided_at)
       from privacy.consent_events as consent
       where consent.relationship_id = p_relationship_id
         and consent.scope_code = definition.scope_code
         and consent.decision = 'rejected'),
      (select max(closed.revoked_at)
       from privacy.data_grants as closed
       where closed.relationship_id = p_relationship_id
         and closed.scope_code = definition.scope_code
         and closed.status = 'revoked')
    ) as at
  ) as refusal
$function$;

-- A request as both sides read it. A pending one past its time reads as lapsed.
create function privacy.scope_request_projection(p_scope_request_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = pg_catalog
as $function$
  select jsonb_build_object(
    'id', request.id,
    'relationship_id', request.relationship_id,
    'status', case
                when request.status = 'pending' and request.expires_at <= clock_timestamp()
                then 'expired'
                else request.status::text
              end,
    'requested_at', request.created_at,
    'expires_at', request.expires_at,
    'decided_at', request.decided_at,
    'options', (
      select jsonb_agg(
               jsonb_build_object(
                 'scope_code', asked.scope_code,
                 'display_name', asked.presented_snapshot ->> 'display_name',
                 'access_level', asked.offered_access_level,
                 'decision', asked.decision
               )
               order by asked.scope_code
             )
      from privacy.scope_request_options as asked
      where asked.scope_request_id = request.id
    )
  )
  from privacy.scope_requests as request
  where request.id = p_scope_request_id
$function$;

-- ———————————————————————————————————————— the gym asks

create function privacy.request_scopes(
  p_person_id uuid,
  p_organization_id uuid,
  p_relationship_id uuid,
  p_scope_options jsonb,
  p_idempotency_key uuid,
  p_command_id uuid,
  p_request_hash bytea
)
returns table (result jsonb, replayed boolean)
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $function$
declare
  receipt record;
  actor_membership_id uuid;
  subject record;
  offer jsonb;
  candidate record;
  asked_codes text[];
  asked_at timestamptz;
  request_id uuid;
begin
  actor_membership_id := privacy.require_attending_professional(
    p_person_id, p_organization_id, p_relationship_id, 'invite_clients'
  );

  if jsonb_typeof(p_scope_options) is distinct from 'array'
     or jsonb_array_length(p_scope_options) = 0 then
    raise exception 'a request names at least one category'
      using errcode = '22023', detail = '["scopes"]';
  end if;
  for offer in select value from jsonb_array_elements(p_scope_options) loop
    if jsonb_typeof(offer) <> 'object'
       or coalesce(offer ->> 'scope_code', '') = ''
       or coalesce(offer ->> 'access_level', '') not in ('read', 'contribute') then
      raise exception 'invalid scope request option'
        using errcode = '22023', detail = '["scopes"]';
    end if;
  end loop;

  select array_agg(value ->> 'scope_code' order by value ->> 'scope_code')
  into asked_codes
  from jsonb_array_elements(p_scope_options);
  if array_length(asked_codes, 1) <> (
    select count(distinct code) from unnest(asked_codes) as code
  ) then
    raise exception 'a category is asked once' using errcode = '22023', detail = '["scopes"]';
  end if;

  select * into receipt
  from system.begin_idempotency(
    p_person_id, 'OP-PRV-026', p_idempotency_key, p_command_id, p_request_hash
  );
  if not receipt.claimed then
    if receipt.aggregate_id is null then
      raise exception 'idempotent scope request not found' using errcode = '40001';
    end if;
    return query select privacy.scope_request_projection(receipt.aggregate_id), true;
    return;
  end if;

  -- Held to the end: the relationship cannot end while it is being asked.
  select relationship.status, relationship.person_id into subject
  from relationships.service_relationships as relationship
  where relationship.id = p_relationship_id
  for share;
  if subject.status is distinct from 'active' then
    raise exception 'only a live relationship is asked for more' using errcode = '55000';
  end if;

  update privacy.scope_requests as lapsed
  set status = 'expired'
  where lapsed.relationship_id = p_relationship_id
    and lapsed.status = 'pending'
    and lapsed.expires_at <= clock_timestamp();
  if exists (
    select 1 from privacy.scope_requests as waiting
    where waiting.relationship_id = p_relationship_id
      and waiting.status = 'pending'
  ) then
    raise exception 'a request already waits for her answer' using errcode = 'AF409';
  end if;

  for candidate in
    select asked.value ->> 'scope_code' as scope_code,
           asked.value ->> 'access_level' as access_level,
           scope.scope_definition_id,
           scope.requestable_access_levels,
           scope.blocked_until
    from jsonb_array_elements(p_scope_options) as asked
    left join privacy.requestable_scopes(p_relationship_id) as scope
      on scope.scope_code = asked.value ->> 'scope_code'
    order by 1
  loop
    if candidate.scope_definition_id is null then
      raise exception 'no published scope definition for the request'
        using errcode = '22023', detail = '["scopes"]';
    end if;
    if not candidate.access_level = any (candidate.requestable_access_levels) then
      raise exception 'she shares this already, or the published version admits no such level'
        using errcode = '22023', detail = '["scopes"]';
    end if;
    if candidate.blocked_until is not null then
      raise exception 'she said no to this less than thirty days ago'
        using errcode = 'AF429', detail = candidate.scope_code;
    end if;
  end loop;

  asked_at := clock_timestamp();
  begin
    insert into privacy.scope_requests (
      relationship_id, person_id, organization_id, requested_by_membership_id,
      expires_at, created_at
    ) values (
      p_relationship_id, subject.person_id, p_organization_id, actor_membership_id,
      asked_at + interval '7 days', asked_at
    )
    returning id into request_id;
  exception when unique_violation then
    -- Two members asked at once: the second finds the first already waiting.
    raise exception 'a request already waits for her answer' using errcode = 'AF409';
  end;

  -- The wording and the purpose are the catalogue's, frozen as they stand now.
  insert into privacy.scope_request_options (
    scope_request_id, scope_definition_id, scope_code,
    offered_access_level, purpose, presented_snapshot
  )
  select request_id,
         scope.scope_definition_id,
         scope.scope_code,
         (asked.value ->> 'access_level')::privacy.access_level,
         scope.default_purpose,
         jsonb_build_object(
           'display_name', scope.display_name,
           'description', scope.description,
           'version_number', scope.version_number
         )
  from jsonb_array_elements(p_scope_options) as asked
  join privacy.requestable_scopes(p_relationship_id) as scope
    on scope.scope_code = asked.value ->> 'scope_code';

  -- The categories and nothing they cover.
  perform system.enqueue_outbox_event(
    'scope_request',
    request_id,
    'privacy.scopes_requested.v1',
    jsonb_build_object(
      'scope_request_id', request_id,
      'relationship_id', p_relationship_id,
      'organization_id', p_organization_id,
      'scope_codes', to_jsonb(asked_codes),
      'expires_at', asked_at + interval '7 days'
    )
  );

  perform system.finish_idempotency(
    receipt.receipt_id, 201::smallint, 'scope-request-created', 'scope_request', request_id
  );

  return query select privacy.scope_request_projection(request_id), false;
end
$function$;

create function privacy.read_scope_requests(
  p_person_id uuid,
  p_organization_id uuid,
  p_relationship_id uuid
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $function$
begin
  perform privacy.require_attending_professional(
    p_person_id, p_organization_id, p_relationship_id, null
  );
  if not exists (
    select 1 from relationships.service_relationships as relationship
    where relationship.id = p_relationship_id
      and relationship.status = 'active'
  ) then
    raise exception 'only a live relationship is asked for more' using errcode = '55000';
  end if;

  return jsonb_build_object(
    'relationship_id', p_relationship_id,
    'scopes', coalesce((
      select jsonb_agg(
               jsonb_build_object(
                 'scope_code', scope.scope_code,
                 'display_name', scope.display_name,
                 'description', scope.description,
                 'purpose', scope.default_purpose,
                 'shared_access_level', scope.shared_access_level,
                 'requestable_access_levels', to_jsonb(scope.requestable_access_levels),
                 'blocked_until', scope.blocked_until
               )
               order by scope.scope_code
             )
      from privacy.requestable_scopes(p_relationship_id) as scope
    ), '[]'::jsonb),
    'pending', (
      select privacy.scope_request_projection(waiting.id)
      from privacy.scope_requests as waiting
      where waiting.relationship_id = p_relationship_id
        and waiting.status = 'pending'
        and waiting.expires_at > clock_timestamp()
    ),
    'last_answered', (
      select privacy.scope_request_projection(answered.id)
      from privacy.scope_requests as answered
      where answered.relationship_id = p_relationship_id
        and answered.status = 'decided'
      order by answered.decided_at desc
      limit 1
    )
  );
end
$function$;

-- ———————————————————————————————————————— she answers

create function privacy.list_my_scope_requests(p_person_id uuid)
returns table (
  scope_request_id uuid,
  relationship_id uuid,
  organization_id uuid,
  organization_name text,
  requested_at timestamptz,
  expires_at timestamptz,
  options jsonb
)
language plpgsql
stable
security definer
set search_path = pg_catalog
as $function$
begin
  if access_control.actor_kind() is distinct from 'person'
     or access_control.person() is distinct from p_person_id then
    raise exception 'person actor mismatch' using errcode = '42501';
  end if;

  -- What waits for her: not answered, not lapsed, and of a relationship still live.
  return query
  select request.id,
         request.relationship_id,
         request.organization_id,
         organization.display_name::text,
         request.created_at,
         request.expires_at,
         (
           select jsonb_agg(
                    jsonb_build_object(
                      'scope_code', asked.scope_code,
                      'offered_access_level', asked.offered_access_level,
                      'purpose', asked.purpose,
                      'presented_snapshot_schema_version', asked.presented_snapshot_schema_version,
                      'presented_snapshot', asked.presented_snapshot,
                      'shared_access_level', shared.access_level
                    )
                    order by asked.scope_code
                  )
           from privacy.scope_request_options as asked
           left join privacy.data_grants as shared
             on shared.relationship_id = request.relationship_id
            and shared.scope_code = asked.scope_code
            and shared.status = 'active'
           where asked.scope_request_id = request.id
         )
  from privacy.scope_requests as request
  join relationships.service_relationships as relationship
    on relationship.id = request.relationship_id
  join organizations.organizations as organization
    on organization.id = request.organization_id
  where request.person_id = p_person_id
    and request.status = 'pending'
    and request.expires_at > statement_timestamp()
    and relationship.status = 'active'
  order by request.created_at desc;
end
$function$;

create function privacy.decide_my_scope_request(
  p_person_id uuid,
  p_scope_request_id uuid,
  p_scope_decisions jsonb,
  p_idempotency_key uuid,
  p_command_id uuid,
  p_request_hash bytea
)
returns table (
  scope_request_id uuid,
  status text,
  relationship_id uuid,
  organization_id uuid,
  granted_scope_codes text[],
  replayed boolean
)
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $function$
declare
  receipt record;
  target record;
  asked record;
  live record;
  answer privacy.consent_decision;
  decision_time timestamptz;
  consent_id uuid;
  accepted text[] := '{}'::text[];
  rejected text[] := '{}'::text[];
begin
  if access_control.actor_kind() is distinct from 'person'
     or access_control.person() is distinct from p_person_id then
    raise exception 'person actor mismatch' using errcode = '42501';
  end if;

  -- Hers, or nothing: somebody else's request reads as one that does not exist.
  select request.id, request.status, request.expires_at,
         request.relationship_id, request.organization_id
    into target
  from privacy.scope_requests as request
  where request.id = p_scope_request_id
    and request.person_id = p_person_id
  for update of request;
  if not found then
    raise exception 'scope request not found' using errcode = 'P0002';
  end if;

  if jsonb_typeof(p_scope_decisions) is distinct from 'object'
     or exists (
       select 1
       from jsonb_each_text(p_scope_decisions) as given
       where given.value not in ('accepted', 'rejected')
          or not exists (
            select 1 from privacy.scope_request_options as named
            where named.scope_request_id = p_scope_request_id
              and named.scope_code = given.key
          )
     ) then
    raise exception 'an answer names what was asked, each with a yes or a no'
      using errcode = '22023', detail = '["scopes"]';
  end if;

  select * into receipt
  from system.begin_idempotency(
    p_person_id, 'OP-PRV-029', p_idempotency_key, p_command_id, p_request_hash
  );
  if not receipt.claimed then
    return query
    select request.id,
           request.status::text,
           request.relationship_id,
           request.organization_id,
           coalesce((
             select array_agg(decided.scope_code order by decided.scope_code)
             from privacy.scope_request_options as decided
             where decided.scope_request_id = request.id
               and decided.decision = 'accepted'
           ), '{}'::text[]),
           true
    from privacy.scope_requests as request
    where request.id = p_scope_request_id;
    return;
  end if;

  if target.status <> 'pending' or target.expires_at <= clock_timestamp() then
    raise exception 'the scope request is no longer open' using errcode = '23514';
  end if;

  -- Held to the end, so an ending relationship freezes whatever this grants.
  perform 1
  from relationships.service_relationships as relationship
  where relationship.id = target.relationship_id
    and relationship.status = 'active'
  for share;
  if not found then
    raise exception 'only a live relationship is asked for more' using errcode = '55000';
  end if;

  decision_time := clock_timestamp();
  for asked in
    select pending.id, pending.scope_definition_id, pending.scope_code,
           pending.offered_access_level, pending.purpose, pending.presented_snapshot
    from privacy.scope_request_options as pending
    where pending.scope_request_id = p_scope_request_id
      and pending.decision is null
    order by pending.scope_code
  loop
    -- A category she does not name is a no, as on an invitation.
    answer := case
      when coalesce(p_scope_decisions ->> asked.scope_code, 'rejected') = 'accepted'
        then 'accepted'::privacy.consent_decision
      else 'rejected'::privacy.consent_decision
    end;

    update privacy.scope_request_options as decided
    set decision = answer, decided_at = decision_time
    where decided.id = asked.id;

    insert into privacy.consent_events (
      person_id, relationship_id, organization_id, scope_request_option_id,
      scope_definition_id, scope_code, decision, presented_snapshot, decided_at
    ) values (
      p_person_id, target.relationship_id, target.organization_id, asked.id,
      asked.scope_definition_id, asked.scope_code, answer,
      asked.presented_snapshot, decision_time
    )
    returning id into consent_id;

    if answer = 'rejected' then
      rejected := rejected || asked.scope_code;
      continue;
    end if;
    accepted := accepted || asked.scope_code;

    select shared.id, shared.access_level into live
    from privacy.data_grants as shared
    where shared.relationship_id = target.relationship_id
      and shared.scope_code = asked.scope_code
      and shared.status = 'active'
    for update of shared;

    if not found then
      insert into privacy.data_grants (
        person_id, relationship_id, organization_id, scope_definition_id, scope_code,
        consent_event_id, access_level, purpose, status, granted_at
      ) values (
        p_person_id, target.relationship_id, target.organization_id,
        asked.scope_definition_id, asked.scope_code, consent_id,
        asked.offered_access_level, asked.purpose, 'active', decision_time
      );
    elsif live.access_level = 'read' and asked.offered_access_level = 'contribute' then
      -- Raised where it stands; it now rests on this answer and the version she read.
      update privacy.data_grants as raised
      set access_level = 'contribute',
          consent_event_id = consent_id,
          scope_definition_id = asked.scope_definition_id,
          purpose = asked.purpose
      where raised.id = live.id;
    end if;
  end loop;

  update privacy.scope_requests as request
  set status = 'decided', decided_at = decision_time
  where request.id = p_scope_request_id;

  -- The categories and her answer to each, never what they cover.
  perform system.enqueue_outbox_event(
    'scope_request',
    p_scope_request_id,
    'privacy.scope_request_decided.v1',
    jsonb_build_object(
      'scope_request_id', p_scope_request_id,
      'relationship_id', target.relationship_id,
      'organization_id', target.organization_id,
      'accepted_scope_codes', to_jsonb(accepted),
      'rejected_scope_codes', to_jsonb(rejected),
      'decided_at', decision_time
    )
  );

  perform system.finish_idempotency(
    receipt.receipt_id, 200::smallint, 'scope-request-decided', 'scope_request',
    p_scope_request_id
  );

  return query
  select p_scope_request_id, 'decided'::text, target.relationship_id,
         target.organization_id, accepted, false;
end
$function$;

-- ———————————————————————————————————————— what she shares, after a second answer

create or replace function privacy.list_my_consents(p_person_id uuid)
returns table (
  relationship_id uuid,
  organization_id uuid,
  organization_name text,
  relationship_status text,
  started_at timestamptz,
  ended_at timestamptz,
  scope_code text,
  presented_snapshot jsonb,
  decision text,
  decided_at timestamptz,
  grant_id uuid,
  grant_status text,
  access_level text,
  granted_at timestamptz,
  frozen_at timestamptz,
  revoked_at timestamptz
)
language plpgsql
stable
security definer
set search_path = pg_catalog
as $function$
begin
  if access_control.actor_kind() <> 'person'
     or access_control.person() is distinct from p_person_id then
    raise exception 'person actor mismatch' using errcode = '42501';
  end if;

  -- Per relationship and category: the answer a live grant stands on, else her latest.
  return query
  select distinct on (consent.relationship_id, consent.scope_code)
         consent.relationship_id,
         consent.organization_id,
         organization.display_name::text,
         relationship.status::text,
         relationship.started_at,
         relationship.ended_at,
         consent.scope_code,
         consent.presented_snapshot,
         consent.decision::text,
         consent.decided_at,
         grant_row.id,
         grant_row.status::text,
         grant_row.access_level::text,
         grant_row.granted_at,
         grant_row.frozen_at,
         grant_row.revoked_at
  from privacy.consent_events as consent
  join relationships.service_relationships as relationship
    on relationship.id = consent.relationship_id
  join organizations.organizations as organization
    on organization.id = consent.organization_id
  left join privacy.data_grants as grant_row
    on grant_row.consent_event_id = consent.id
  where consent.person_id = p_person_id
  order by consent.relationship_id,
           consent.scope_code,
           (grant_row.status in ('active', 'frozen')) is true desc,
           consent.decided_at desc;
end
$function$;

-- ———————————————————————————————————————— who runs what

alter function privacy.require_attending_professional(uuid, uuid, uuid, text) owner to allfit_owner;
revoke all on function privacy.require_attending_professional(uuid, uuid, uuid, text) from public, allfit_api;
alter function privacy.requestable_scopes(uuid) owner to allfit_owner;
revoke all on function privacy.requestable_scopes(uuid) from public, allfit_api;
alter function privacy.scope_request_projection(uuid) owner to allfit_owner;
revoke all on function privacy.scope_request_projection(uuid) from public, allfit_api;

alter function privacy.request_scopes(uuid, uuid, uuid, jsonb, uuid, uuid, bytea) owner to allfit_owner;
revoke all on function privacy.request_scopes(uuid, uuid, uuid, jsonb, uuid, uuid, bytea) from public;
grant execute on function privacy.request_scopes(uuid, uuid, uuid, jsonb, uuid, uuid, bytea) to allfit_api;
alter function privacy.read_scope_requests(uuid, uuid, uuid) owner to allfit_owner;
revoke all on function privacy.read_scope_requests(uuid, uuid, uuid) from public;
grant execute on function privacy.read_scope_requests(uuid, uuid, uuid) to allfit_api;
alter function privacy.list_my_scope_requests(uuid) owner to allfit_owner;
revoke all on function privacy.list_my_scope_requests(uuid) from public;
grant execute on function privacy.list_my_scope_requests(uuid) to allfit_api;
alter function privacy.decide_my_scope_request(uuid, uuid, jsonb, uuid, uuid, bytea) owner to allfit_owner;
revoke all on function privacy.decide_my_scope_request(uuid, uuid, jsonb, uuid, uuid, bytea) from public;
grant execute on function privacy.decide_my_scope_request(uuid, uuid, jsonb, uuid, uuid, bytea) to allfit_api;
