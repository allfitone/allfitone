-- Her no may become a yes while the request lives (TECH-454).
--
-- The first request a gym made in production was answered with a no eighteen seconds
-- after it was asked. The screen arrived with «No» chosen for every category and its
-- button sent that, and from there the gym could not ask again for thirty days and she
-- had no way to say yes: only a request raises what she shares.
--
-- Two rules change, and the thirty days stay what they were, a limit on the gym:
--
--   · Silence is not an answer. A first answer names every category that was asked;
--     one it leaves out is no longer read as a no. `decide_my_scope_request`
--     (`OP-PRV-029`) refuses it as it refuses a category nobody asked.
--   · A no may become a yes. Until the request lapses, seven days after it was asked,
--     and while the relationship lives, she may answer it again to accept what she
--     declined. It does what a first yes does: the consent is kept, the grant is raised
--     or opened, and the gym is told. A yes is still final here; she takes it back
--     from what she shares, as before.
--
-- `privacy.consent_events` keeps both answers against the same option, so the option
-- itself may now move from `rejected` to `accepted` and nowhere else.
-- `list_my_scope_requests` (`OP-PRV-028`) therefore also lists a request she answered
-- with a no while it can still change, and says what she answered to each category.
-- `requestable_scopes` stops counting a no she later turned into a yes.

set lock_timeout = '5s';
set statement_timeout = '120s';

-- ———————————————————————————————————————— an answered option moves one way

/*
 * As before: the version asked under is published, no level is stored above what it
 * admits, and what was asked never changes under an answer. New: her no may become a
 * yes, later than the no it replaces. A yes, and the wording she read, stay as they are.
 */
create or replace function privacy.enforce_scope_request_option()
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
       or new.presented_snapshot is distinct from old.presented_snapshot then
      raise exception 'IX-06 a decided scope option cannot change' using errcode = '23514';
    end if;

    -- `is not true` so that emptying an answer is refused too, not read as unknown.
    if (new.decision is distinct from old.decision
        or new.decided_at is distinct from old.decided_at)
       and (old.decision = 'rejected'
            and new.decision = 'accepted'
            and new.decided_at > old.decided_at) is not true then
      raise exception 'IX-06 a decided scope option cannot change' using errcode = '23514';
    end if;
  end if;

  return new;
end
$function$;

-- ———————————————————————————————————————— what can be asked

/*
 * Per published category: what she shares in this relationship, the levels above it
 * that the published version admits, and until when her last no holds a new request
 * back. Thirty days from the latest of a declined answer and a grant she took back,
 * unless she said yes to that category after it.
 */
create or replace function privacy.requestable_scopes(p_relationship_id uuid)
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
            and (agreed.at > refusal.at) is not true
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
  -- Her latest yes to the category: a no she turned into a yes holds nothing back.
  cross join lateral (
    select max(consent.decided_at) as at
    from privacy.consent_events as consent
    where consent.relationship_id = p_relationship_id
      and consent.scope_code = definition.scope_code
      and consent.decision = 'accepted'
  ) as agreed
$function$;

-- ———————————————————————————————————————— what is hers to open

-- Its row gains her answers, and a returned row cannot change shape in place.
drop function privacy.list_my_scope_requests(uuid);

create function privacy.list_my_scope_requests(p_person_id uuid)
returns table (
  scope_request_id uuid,
  relationship_id uuid,
  organization_id uuid,
  organization_name text,
  status text,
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

  -- One that waits, or one she answered with a no she may still change. Never one
  -- that lapsed, nor one of a relationship that ended.
  return query
  select request.id,
         request.relationship_id,
         request.organization_id,
         organization.display_name::text,
         request.status::text,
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
                      'shared_access_level', shared.access_level,
                      'decision', asked.decision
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
    and request.expires_at > statement_timestamp()
    and relationship.status = 'active'
    and (request.status = 'pending'
         or (request.status = 'decided'
             and exists (
               select 1
               from privacy.scope_request_options as declined
               where declined.scope_request_id = request.id
                 and declined.decision = 'rejected'
             )))
  order by request.created_at desc;
end
$function$;

alter function privacy.list_my_scope_requests(uuid) owner to allfit_owner;
revoke all on function privacy.list_my_scope_requests(uuid) from public;
grant execute on function privacy.list_my_scope_requests(uuid) to allfit_api;

-- ———————————————————————————————————————— she answers, and may answer again

create or replace function privacy.decide_my_scope_request(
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
  first_answer boolean;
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

  if target.status not in ('pending', 'decided') or target.expires_at <= clock_timestamp() then
    raise exception 'the scope request is no longer open' using errcode = '23514';
  end if;
  first_answer := target.status = 'pending';

  if first_answer then
    -- Silence is not a no: every category asked is named.
    if exists (
      select 1
      from privacy.scope_request_options as unnamed
      where unnamed.scope_request_id = p_scope_request_id
        and not p_scope_decisions ? unnamed.scope_code
    ) then
      raise exception 'a first answer names every category that was asked'
        using errcode = '22023', detail = '["scopes"]';
    end if;
  elsif exists (
    select 1
    from privacy.scope_request_options as kept
    where kept.scope_request_id = p_scope_request_id
      and kept.decision = 'accepted'
      and p_scope_decisions ->> kept.scope_code = 'rejected'
  ) or not exists (
    select 1
    from privacy.scope_request_options as declined
    where declined.scope_request_id = p_scope_request_id
      and declined.decision = 'rejected'
      and p_scope_decisions ->> declined.scope_code = 'accepted'
  ) then
    -- A yes is taken back from what she shares, and a repeated no changes nothing.
    raise exception 'only a no changes, and only into a yes' using errcode = '23514';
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
  -- A first answer takes every option; a later one, the noes she now accepts.
  for asked in
    select waiting.id, waiting.scope_definition_id, waiting.scope_code,
           waiting.offered_access_level, waiting.purpose, waiting.presented_snapshot
    from privacy.scope_request_options as waiting
    where waiting.scope_request_id = p_scope_request_id
      and (waiting.decision is null
           or (waiting.decision = 'rejected'
               and p_scope_decisions ->> waiting.scope_code = 'accepted'))
    order by waiting.scope_code
  loop
    answer := (p_scope_decisions ->> asked.scope_code)::privacy.consent_decision;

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

  if first_answer then
    update privacy.scope_requests as request
    set status = 'decided', decided_at = decision_time
    where request.id = p_scope_request_id;
  end if;

  -- The categories this answer moved, never what they cover.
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

  -- Everything she accepts in this request by now, as a replay of it reads.
  return query
  select p_scope_request_id, 'decided'::text, target.relationship_id,
         target.organization_id,
         coalesce((
           select array_agg(decided.scope_code order by decided.scope_code)
           from privacy.scope_request_options as decided
           where decided.scope_request_id = p_scope_request_id
             and decided.decision = 'accepted'
         ), '{}'::text[]),
         false;
end
$function$;
