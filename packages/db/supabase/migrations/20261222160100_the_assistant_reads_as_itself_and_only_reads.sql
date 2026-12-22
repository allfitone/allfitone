-- The assistant reads as itself, and only reads (ADR-057, decision 1; TECH-412).
--
-- Until now only a person with a session could read somebody's data, and the access log
-- asked for a person as the author of every line. The assistant works with no session, so
-- it gets an identity of its own, locked in the database and not in its code:
--
--   · **A role that reaches nothing.** `allfit_assistant` holds no privilege over a table
--     and no domain command. It executes the reads named here, one by one.
--   · **A run it answers for.** Each transaction declares `app.actor_kind = 'assistant'`
--     and `app.actor_run_id`. A run is about one person and for one recipient: the
--     professional of one relationship or, without a relationship, the person herself.
--   · **Five checks in every read:** the run is open, the consent is in force, the
--     category is shared with the recipient, the limits hold, and the access log has its
--     line. The first two raise. What is not shared answers `not_available` instead, so
--     the refused attempt stays written down.
--
-- **It never reads for somebody what they could not open.** `can_access` is the rule
-- Studio already uses, and it learns to answer the assistant: for the relationship of its
-- run, while the recipient attends her, and only `read`. The sessions she hid are left out
-- by the same `session_screening` policy that leaves them out for the coach; nothing here
-- repeats that rule.
--
-- **She sees it.** A line of the access log is written by a person or by a run, never by
-- both. Her own list compared the author with herself, which drops a line without a person
-- in silence; it now shows the assistant, for whom it read and under which category.
--
-- The policies ask for the kind of actor inside a scalar subquery: it runs once per
-- statement, and for a person it costs that comparison and nothing per row (TECH-394).
--
-- `read_exercise_history` is the first read because the rule needs one to be proved. The
-- other four arrive with the run that asks for them. Nothing creates a run of this kind
-- yet, and the role has no password until its service is deployed.

set lock_timeout = '5s';
set statement_timeout = '60s';

-- ---------------------------------------------------------------------------
-- The role
-- ---------------------------------------------------------------------------

do $roles$
begin
  if not exists (select 1 from pg_catalog.pg_roles where rolname = 'allfit_assistant') then
    create role allfit_assistant login noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls;
  end if;
  -- As with `allfit_api`: whoever migrates can take the role, which the tests need.
  execute format('grant allfit_assistant to %I', current_user);
  if exists (select 1 from pg_catalog.pg_roles where rolname = 'postgres') then
    grant allfit_assistant to postgres;
  end if;
end
$roles$;

grant usage on schema intelligence to allfit_assistant;

-- ---------------------------------------------------------------------------
-- A run says for whom it is
-- ---------------------------------------------------------------------------

alter table intelligence.runs
  alter column actor_person_id drop not null,
  add column relationship_id uuid,
  add column recipient_membership_id uuid,
  drop constraint ck_runs_capability,
  add constraint ck_runs_capability check (capability in ('weekly-summary', 'signal-response')),
  -- Nobody asks for a run of the assistant: it is its own author.
  add constraint ck_runs_actor check ((capability = 'signal-response') = (actor_person_id is null)),
  add constraint ck_runs_recipient check (
    (relationship_id is null) = (recipient_membership_id is null)
    and (relationship_id is null or capability = 'signal-response')
  ),
  add constraint fk_runs_relationship foreign key (relationship_id, subject_person_id) references relationships.service_relationships (id, person_id) on delete restrict,
  add constraint fk_runs_recipient_membership foreign key (recipient_membership_id) references organizations.organization_memberships (id) on delete restrict;

create index idx_runs_relationship on intelligence.runs (relationship_id)
  where relationship_id is not null;
create index idx_runs_recipient_membership on intelligence.runs (recipient_membership_id)
  where recipient_membership_id is not null;

-- As in `20261222120000`, and the recipient does not change either.
create or replace function intelligence.reject_run_rewrite()
returns trigger
language plpgsql
set search_path = pg_catalog
as $function$
begin
  if tg_op = 'UPDATE'
     and old.outcome is null and new.outcome is not null
     and new.id = old.id and new.capability = old.capability
     and new.actor_person_id is not distinct from old.actor_person_id
     and new.subject_person_id = old.subject_person_id
     and new.relationship_id is not distinct from old.relationship_id
     and new.recipient_membership_id is not distinct from old.recipient_membership_id
     and new.contract = old.contract
     and new.week_starts_on is not distinct from old.week_starts_on
     and new.started_at = old.started_at then
    return new;
  end if;
  raise exception 'intelligence.runs keeps what happened: a run only ends, once'
    using errcode = '42501';
end
$function$;

-- ---------------------------------------------------------------------------
-- The run of this transaction
-- ---------------------------------------------------------------------------

create function access_control.run()
returns uuid
language sql
stable
parallel safe
as $function$
  select nullif(pg_catalog.current_setting('app.actor_run_id', true), '')::pg_catalog.uuid
$function$;

-- Whom the declared run is about, open or not: what the consent policy needs to look.
create function access_control.assistant_subject()
returns uuid
language sql
stable
security definer
set search_path = pg_catalog
as $function$
  select run.subject_person_id
  from intelligence.runs as run
  where access_control.actor_kind() = 'assistant'
    and run.id = access_control.run()
$function$;

-- The run the assistant may read for now: declared, its own, open, and with consent.
create function access_control.assistant_run()
returns table (
  run_id uuid,
  subject_person_id uuid,
  relationship_id uuid,
  recipient_membership_id uuid
)
language sql
stable
security definer
set search_path = pg_catalog
as $function$
  select run.id, run.subject_person_id, run.relationship_id, run.recipient_membership_id
  from intelligence.runs as run
  where access_control.actor_kind() = 'assistant'
    and run.id = access_control.run()
    and run.capability = 'signal-response'
    and run.finished_at is null
    and exists (
      select 1 from intelligence.consents as consent
      where consent.person_id = run.subject_person_id and consent.ended_at is null
    )
$function$;

create function access_control.assistant_relationship()
returns uuid
language sql
stable
security definer
set search_path = pg_catalog
as $function$
  select reading.relationship_id from access_control.assistant_run() as reading
$function$;

-- The person it reads everything of: only when the run is for herself.
create function access_control.assistant_reads_for_herself()
returns uuid
language sql
stable
security definer
set search_path = pg_catalog
as $function$
  select reading.subject_person_id
  from access_control.assistant_run() as reading
  where reading.relationship_id is null
$function$;

-- The recipient of the run attends her now, as Studio asks of a coach who opens her card.
create function access_control.assistant_recipient_attends(p_relationship_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog
as $function$
  select exists (
    select 1
    from access_control.assistant_run() as reading
    join relationships.service_relationships as relationship
      on relationship.id = reading.relationship_id
    join organizations.organizations as organization
      on organization.id = relationship.organization_id
    join organizations.organization_memberships as membership
      on membership.id = reading.recipient_membership_id
     and membership.organization_id = relationship.organization_id
    where relationship.id = p_relationship_id
      and relationship.status = 'active'
      and organization.status = 'active'
      and membership.status = 'active'
      and execution.attending_assignment(relationship.id, membership.id) is not null
  )
$function$;

alter function access_control.run() owner to allfit_owner;
alter function access_control.assistant_subject() owner to allfit_owner;
alter function access_control.assistant_run() owner to allfit_owner;
alter function access_control.assistant_relationship() owner to allfit_owner;
alter function access_control.assistant_reads_for_herself() owner to allfit_owner;
alter function access_control.assistant_recipient_attends(uuid) owner to allfit_owner;
revoke all on function access_control.run() from public, allfit_api;
revoke all on function access_control.assistant_subject() from public, allfit_api;
revoke all on function access_control.assistant_run() from public, allfit_api;
revoke all on function access_control.assistant_relationship() from public, allfit_api;
revoke all on function access_control.assistant_reads_for_herself() from public, allfit_api;
revoke all on function access_control.assistant_recipient_attends(uuid) from public, allfit_api;

-- ---------------------------------------------------------------------------
-- The rule Studio uses answers the assistant too
-- ---------------------------------------------------------------------------

/*
 * V1_RLS_MATRIX §5.1, as in `20261105101100` for a person. For the assistant the
 * relationship and the recipient come from its run, and `contribute` is never granted.
 */
create or replace function access_control.can_access(
  p_relationship_id uuid,
  p_scope_code text,
  p_level privacy.access_level
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog
as $function$
  select coalesce(
    case access_control.actor_kind()
      when 'person' then
        exists (
          select 1
          from relationships.service_relationships as relationship
          join organizations.organizations as organization
            on organization.id = relationship.organization_id
          where relationship.id = p_relationship_id
            and relationship.organization_id = access_control.org()
            and relationship.status = 'active'
            and organization.status = 'active'
        )
        and relationships.actor_is_assigned(p_relationship_id)
        and exists (
          select 1
          from access_control.grant_of(p_relationship_id, p_scope_code) as shared
          where p_level = 'read' or shared.access_level = 'contribute'
        )
        -- Reading never asks. Contributing stops while a block bars it (HU-SP-083).
        and case
              when p_level = 'contribute' then not access_control.has_service_block(p_relationship_id)
              else true
            end
      when 'assistant' then
        p_level = 'read'
        and access_control.assistant_recipient_attends(p_relationship_id)
        and exists (select 1 from access_control.grant_of(p_relationship_id, p_scope_code))
    end,
    false
  )
$function$;

-- ---------------------------------------------------------------------------
-- What its reads may see, inside the functions that run as the owner
-- ---------------------------------------------------------------------------

create policy runs_select_assistant on intelligence.runs
  for select to allfit_owner
  using (id = (select case when access_control.actor_kind() = 'assistant' then access_control.run() end));
create policy consents_select_assistant on intelligence.consents
  for select to allfit_owner
  using (person_id = (select case when access_control.actor_kind() = 'assistant'
                                  then access_control.assistant_subject() end));
create policy service_relationships_select_assistant on relationships.service_relationships
  for select to allfit_owner
  using (id = (select case when access_control.actor_kind() = 'assistant'
                           then access_control.assistant_relationship() end));
create policy relationship_professional_assignments_select_assistant
  on relationships.relationship_professional_assignments
  for select to allfit_owner
  using (relationship_id = (select case when access_control.actor_kind() = 'assistant'
                                        then access_control.assistant_relationship() end));
create policy data_grants_select_assistant on privacy.data_grants
  for select to allfit_owner
  using (relationship_id = (select case when access_control.actor_kind() = 'assistant'
                                        then access_control.assistant_relationship() end));
create policy scope_definitions_select_assistant on privacy.scope_definitions
  for select to allfit_owner
  using (status = 'published' and (select access_control.actor_kind() = 'assistant'));
create policy units_select_assistant on catalog.units
  for select to allfit_owner
  using ((select access_control.actor_kind() = 'assistant'));
-- For herself only. For a professional it sees a session through the screening or not at all.
create policy executed_sessions_select_assistant on execution.executed_sessions
  for select to allfit_owner
  using (person_id = (select case when access_control.actor_kind() = 'assistant'
                                  then access_control.assistant_reads_for_herself() end));

-- ---------------------------------------------------------------------------
-- The access log: a person or a run
-- ---------------------------------------------------------------------------

alter table privacy.access_events
  alter column actor_person_id drop not null,
  add column actor_run_id uuid,
  add constraint fk_access_events_actor_run foreign key (actor_run_id) references intelligence.runs (id) on delete restrict,
  add constraint ck_access_events_actor_xor check (num_nonnulls(actor_person_id, actor_run_id) = 1);

create function privacy.log_assistant_access_event(
  p_relationship_id uuid,
  p_data_grant_id uuid,
  p_scope_code text,
  p_scope_version integer,
  p_resource text,
  p_result text
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  reading record;
  request_id uuid := nullif(current_setting('app.request_id', true), '')::uuid;
  access_event_id uuid;
begin
  select * into reading from access_control.assistant_run();
  if reading.run_id is null or request_id is null then
    raise exception 'invalid access event context' using errcode = '22023';
  end if;

  insert into privacy.access_events (
    subject_person_id, actor_run_id, relationship_id, data_grant_id, scope_code, scope_version,
    purpose, access_mode, resource, request_id, result
  ) values (
    reading.subject_person_id, reading.run_id, p_relationship_id, p_data_grant_id, p_scope_code, p_scope_version,
    case when reading.relationship_id is null then 'assistant_for_person' else 'assistant_for_professional' end,
    'live', p_resource, request_id, p_result
  )
  returning id into access_event_id;

  return access_event_id;
end
$function$;

alter function privacy.log_assistant_access_event(uuid, uuid, text, integer, text, text) owner to allfit_owner;
revoke all on function privacy.log_assistant_access_event(uuid, uuid, text, integer, text, text)
  from public, allfit_api;

-- ---------------------------------------------------------------------------
-- She sees the assistant in her log (OP-PRV-015)
-- ---------------------------------------------------------------------------

-- Dropped because it answers one column more: what the assistant read it for.
drop function privacy.list_my_access_events(uuid, text, integer, timestamptz, uuid);

create function privacy.list_my_access_events(
  p_person_id uuid,
  p_scope_code text,
  p_limit integer,
  p_before_occurred_at timestamptz,
  p_before_id uuid
)
returns table (
  id uuid,
  occurred_at timestamptz,
  actor_kind text,
  actor_display_name text,
  organization_id uuid,
  organization_display_name text,
  attendance text,
  access_mode text,
  scope_code text,
  scope_version integer,
  resource text,
  result text,
  purpose text
)
language plpgsql
stable
security definer
set search_path = pg_catalog
as $function$
declare
  -- A constant for the statement, so partitions older than the horizon are pruned.
  horizon timestamptz := now() - interval '24 months';
begin
  if access_control.actor_kind() <> 'person'
     or access_control.person() is distinct from p_person_id then
    raise exception 'person actor mismatch' using errcode = '42501';
  end if;

  if p_limit is null or p_limit not between 1 and 101 then
    raise exception 'invalid page limit' using errcode = '22023';
  end if;

  if (p_before_occurred_at is null) <> (p_before_id is null) then
    raise exception 'invalid access log cursor' using errcode = '22023';
  end if;

  if p_scope_code is not null and p_scope_code <> all (array[
       'relationship_training', 'prior_training_history', 'body_progress', 'health_context',
       'nutrition_intake', 'nutrition_guidance', 'nutrition_media']) then
    raise exception 'unknown scope' using errcode = '22023';
  end if;

  return query
  select
    event.id,
    event.occurred_at,
    case when event.actor_run_id is not null then 'assistant'
         when event.access_mode in ('break_glass', 'support_metadata') then 'allfit_team'
         else 'professional' end,
    reader.display_name,
    organization.id,
    organization.display_name,
    (
      select case assignment.kind when 'holder' then 'holder' else 'substitute' end
      from relationships.relationship_professional_assignments as assignment
      where assignment.relationship_id = event.relationship_id
        and assignment.membership_id = event.actor_membership_id
        and assignment.status in ('active', 'ended')
        and (assignment.kind = 'holder' or assignment.accepted_by_person_at is not null)
        and assignment.valid_from <= event.occurred_at
        and (assignment.valid_to is null or assignment.valid_to > event.occurred_at)
      order by (assignment.kind = 'holder') desc
      limit 1
    ),
    event.access_mode::text,
    event.scope_code,
    event.scope_version,
    event.resource,
    event.result,
    case when event.actor_run_id is not null then event.purpose end
  from privacy.access_events as event
  left join identity.people as reader on reader.id = event.actor_person_id
  left join organizations.organization_memberships as membership
    on membership.id = event.actor_membership_id
  left join relationships.service_relationships as link
    on link.id = event.relationship_id
  left join organizations.organizations as organization
    on organization.id = coalesce(membership.organization_id, link.organization_id)
  where event.subject_person_id = p_person_id
    and event.actor_person_id is distinct from p_person_id
    and event.occurred_at >= horizon
    and (p_scope_code is null or event.scope_code = p_scope_code)
    and (p_before_occurred_at is null
         or (event.occurred_at, event.id) < (p_before_occurred_at, p_before_id))
  order by event.occurred_at desc, event.id desc
  limit p_limit;
end
$function$;

alter function privacy.list_my_access_events(uuid, text, integer, timestamptz, uuid)
  owner to allfit_owner;
revoke all on function privacy.list_my_access_events(uuid, text, integer, timestamptz, uuid)
  from public;
grant execute on function privacy.list_my_access_events(uuid, text, integer, timestamptz, uuid)
  to allfit_api;

-- ---------------------------------------------------------------------------
-- What every read asks first
-- ---------------------------------------------------------------------------

create function intelligence.require_open_run(p_run_id uuid)
returns table (
  subject_person_id uuid,
  relationship_id uuid
)
language plpgsql
stable
security definer
set search_path = pg_catalog
as $function$
begin
  if access_control.actor_kind() is distinct from 'assistant'
     or p_run_id is null
     or access_control.run() is distinct from p_run_id then
    raise exception 'only the assistant reads here, for the run it declared' using errcode = '42501';
  end if;

  return query
  select reading.subject_person_id, reading.relationship_id
  from access_control.assistant_run() as reading;
  if not found then
    raise exception 'the run is over, or she has not consented' using errcode = '42501';
  end if;

  if nullif(current_setting('app.request_id', true), '') is null then
    raise exception 'request id required for audited read' using errcode = '22023';
  end if;
end
$function$;

alter function intelligence.require_open_run(uuid) owner to allfit_owner;
revoke all on function intelligence.require_open_run(uuid) from public, allfit_api;

-- ---------------------------------------------------------------------------
-- The history of one movement
-- ---------------------------------------------------------------------------

/*
 * Up to twelve weeks of one movement, a line per finished session, newest first and forty
 * at most: how many working sets, the heaviest load in kilograms, the repetitions done
 * with it and the highest effort. Never a note, a name or a value of her body.
 */
create function intelligence.read_exercise_history(
  p_run_id uuid,
  p_movement_id uuid,
  p_weeks integer
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  reading record;
  category record;
  shared boolean := false;
  document jsonb;
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
begin
  select * into reading from intelligence.require_open_run(p_run_id);
  if p_movement_id is null or p_weeks is null or p_weeks not between 1 and 12 then
    raise exception 'a history is of one movement, over 1 to 12 weeks' using errcode = '22023';
  end if;

  if reading.relationship_id is null then
    perform privacy.log_assistant_access_event(
      null, null, null, null, 'execution.executed_sessions', 'allowed');
  else
    for category in
      select scope.code, held.grant_id, held.scope_version
      from unnest(array['relationship_training', 'prior_training_history']) as scope(code)
      cross join lateral execution.shared_category(reading.relationship_id, scope.code) as held
      where access_control.can_access(reading.relationship_id, scope.code, 'read')
    loop
      shared := true;
      perform privacy.log_assistant_access_event(
        reading.relationship_id, category.grant_id, category.code, category.scope_version,
        'execution.executed_sessions', 'allowed');
    end loop;
    if not shared then
      perform privacy.log_assistant_access_event(
        reading.relationship_id, null, null, null, 'execution.executed_sessions', 'denied');
      return jsonb_build_object('outcome', 'not_available');
    end if;
    perform access_control.open_contract_scope('session_screening', reading.relationship_id);
  end if;

  with
  work as (
    select session.id, session.started_at, session.timezone, sets.achieved_reps, sets.rpe,
           round(sets.load_value * unit.to_canonical_factor, 2) as load_kg
    from execution.executed_sessions as session
    join execution.strength_sets as sets on sets.executed_session_id = session.id
    left join catalog.units as unit on unit.code = sets.load_unit_code and unit.dimension = 'mass'
    where session.person_id = reading.subject_person_id
      and session.execution_status = 'completed'
      and session.validation_status <> 'annulled'
      and session.annulled_at is null
      and session.started_at >= clock_timestamp() - make_interval(weeks => p_weeks)
      and sets.movement_id = p_movement_id
      and sets.kind <> 'warmup'
  ),
  per_session as (
    select work.id, work.started_at,
           (work.started_at at time zone work.timezone)::date as trained_on,
           count(*)::integer as sets,
           max(work.load_kg) as best_load_kg,
           (array_agg(work.achieved_reps order by work.load_kg desc nulls last, work.achieved_reps desc nulls last))[1]
             as best_reps,
           max(work.rpe) as top_rpe
    from work
    group by work.id, work.started_at, work.timezone
    order by work.started_at desc, work.id desc
    limit 40
  )
  select jsonb_build_object(
    'outcome', 'found',
    'weeks', p_weeks,
    'sessions', coalesce(jsonb_agg(jsonb_build_object(
      'session_id', seen.id,
      'trained_on', seen.trained_on,
      'sets', seen.sets,
      'best_load_kg', seen.best_load_kg,
      'best_reps', seen.best_reps,
      'top_rpe', seen.top_rpe
    ) order by seen.started_at desc, seen.id desc), '[]'::jsonb)
  ) into document
  from per_session as seen;

  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
  return document;
end
$function$;

alter function intelligence.read_exercise_history(uuid, uuid, integer) owner to allfit_owner;
revoke all on function intelligence.read_exercise_history(uuid, uuid, integer) from public, allfit_api;
grant execute on function intelligence.read_exercise_history(uuid, uuid, integer) to allfit_assistant;
