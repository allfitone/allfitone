-- TECH-398, OP-PRV-008 (whole-account scope) — a person erases her account from Space.
--
-- Google Play and the App Store require it, Law 1581 gives the right, and nothing did it.
-- Kevin decided on 2026-12-18 what goes and what stays, and each answer is a versioned
-- retention policy, the way `HU-SP-035` asks:
--
-- * **Deleted:** health, body (records and photos), nutrition (meals and goals) and
--   training (sessions, assignments, her own programs and movements).
-- * **Anonymized:** her identity. The row in `identity.people` stays as a shell with no
--   name, contact, username or sex, and nothing to sign in with: 110 foreign keys point
--   at it, all `restrict`, and what is kept below has to point somewhere.
-- * **Kept, restricted, ten years:** payments, the relationships and memberships they
--   belong to (operational), and the evidence of what she authorized, the access log and
--   the account's security log (audit). They point at the shell, which names nobody. The
--   append-only logs are not rewritten: anonymizing the person they point at is enough.
--
-- **It is immediate.** One transaction does everything, after a confirmation the app asks
-- twice. A category under a live legal hold is suspended instead, with its data intact,
-- and the case stays open until the hold ends.
--
-- **Refused, changing nothing:** the owner of an organization, who transfers or closes it
-- first so nobody else loses anything; and a person with a platform role, whose access is
-- withdrawn by another administrator rather than erased from Space. Both answer `AF412`,
-- the detail naming which.
--
-- **Getting past the guards without weakening them.** Executions, goal decisions and
-- published planning content refuse to be deleted, twice: a trigger raises, and row
-- security gives the owner no DELETE policy, so a delete silently finds nothing. Both now
-- yield to a DELETE, never an UPDATE, only inside the transaction of an erasure: the one
-- that wrote its row in `privacy.account_erasures`, which only this command writes. A
-- session variable would not do, because the runtime role can set one.
--
-- **The identity provider** is told through the outbox (`identity.account_erased.v1`),
-- never inside this request: AGENTS.md, cross-system writes.
--
-- **Out of this migration:** the route and the worker that deletes the provider user, and
-- the sweep that deletes what is retained once its ten years end.

set lock_timeout = '5s';
set statement_timeout = '60s';

-- ---------------------------------------------------------------------------
-- The policies Kevin decided
-- ---------------------------------------------------------------------------

insert into privacy.retention_policies (
  data_classification_code, jurisdiction, version_number, default_action, retention_period, trigger
) values
  ('training', 'CO', 1, 'delete', interval '0', 'owner_request'),
  ('identity_pii', 'CO', 1, 'anonymize', interval '0', 'owner_request'),
  ('operational', 'CO', 1, 'retain_restricted', interval '10 years', 'owner_request'),
  ('audit', 'CO', 1, 'retain_restricted', interval '10 years', 'owner_request');

-- ---------------------------------------------------------------------------
-- An item may stand for a whole category of an account
-- ---------------------------------------------------------------------------

alter table privacy.disposition_items
  drop constraint ck_disposition_items_target_kind,
  add constraint ck_disposition_items_target_kind check (
    target_kind in ('body_progress', 'health_context', 'nutrition_meal', 'account_category')
  ),
  drop constraint ck_disposition_items_target,
  add constraint ck_disposition_items_target check (
    case
      when target_kind = 'account_category' then
        num_nonnulls(target_body_progress_id, target_health_context_id, target_nutrition_meal_id) = 0
      when status = 'executed' and action = 'delete' then
        num_nonnulls(target_body_progress_id, target_health_context_id, target_nutrition_meal_id) = 0
      else
        num_nonnulls(target_body_progress_id, target_health_context_id, target_nutrition_meal_id) = 1
        and case target_kind
          when 'body_progress' then target_body_progress_id is not null
          when 'health_context' then target_health_context_id is not null
          when 'nutrition_meal' then target_nutrition_meal_id is not null
          else false
        end
    end
  );

-- ---------------------------------------------------------------------------
-- The record of an erasure, and what the guards ask
-- ---------------------------------------------------------------------------

create table privacy.account_erasures (
  id uuid not null default extensions.uuid_generate_v7(),
  person_id uuid not null,
  disposition_case_id uuid not null,
  transaction_id bigint not null default txid_current(),
  erased_at timestamptz not null default clock_timestamp(),
  constraint pk_account_erasures primary key (id),
  constraint uq_account_erasures_person unique (person_id),
  constraint fk_account_erasures_person foreign key (person_id) references identity.people (id) on delete restrict,
  constraint fk_account_erasures_case foreign key (disposition_case_id) references privacy.disposition_cases (id) on delete restrict
);

create index idx_account_erasures_case on privacy.account_erasures (disposition_case_id);
create index idx_account_erasures_transaction on privacy.account_erasures (transaction_id);

alter table privacy.account_erasures enable row level security;
alter table privacy.account_erasures force row level security;

create policy account_erasures_all_owner
  on privacy.account_erasures
  for all to allfit_owner
  using (true)
  with check (true);

comment on table privacy.account_erasures is
  'One row per erased account. Its transaction is the only one where the guards let her data go.';

-- Written only by `identity.erase_my_account`, so the runtime cannot make it true.
create or replace function privacy.erasing_in_this_transaction()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog
as $function$
  select exists (
    select 1
    from privacy.account_erasures as erasure
    where erasure.transaction_id = txid_current()
  );
$function$;

-- ---------------------------------------------------------------------------
-- Four guards accept a delete inside an erasure, and only a delete
-- ---------------------------------------------------------------------------

create or replace function execution.refuse_revision_change()
returns trigger
language plpgsql
set search_path = pg_catalog
as $function$
begin
  -- An erased account takes its sessions, and their history goes with them (TECH-398).
  if tg_op = 'DELETE' and privacy.erasing_in_this_transaction() then
    return old;
  end if;
  raise exception 'a revision is never rewritten' using errcode = '42501';
end
$function$;

create or replace function nutrition.refuse_decision_change()
returns trigger
language plpgsql
set search_path = pg_catalog
as $function$
begin
  if tg_op = 'DELETE' and privacy.erasing_in_this_transaction() then
    return old;
  end if;
  raise exception 'a goal decision is never rewritten' using errcode = '42501';
end
$function$;

create or replace function planning.prevent_immutable_child_mutation()
returns trigger
language plpgsql
set search_path = pg_catalog
as $function$
begin
  if tg_op = 'DELETE' and privacy.erasing_in_this_transaction() then
    return old;
  end if;
  raise exception 'published content is immutable' using errcode = '55000';
end
$function$;

create or replace function planning.prevent_published_mutation()
returns trigger
language plpgsql
set search_path = pg_catalog
as $function$
begin
  if tg_op = 'UPDATE'
     and old.status = 'published'
     and new.status = 'deprecated'
     and (to_jsonb(new) - 'status') = (to_jsonb(old) - 'status') then
    return new;
  end if;
  if tg_op = 'DELETE' and privacy.erasing_in_this_transaction() then
    return old;
  end if;
  raise exception 'published content is immutable' using errcode = '55000';
end
$function$;

-- ---------------------------------------------------------------------------
-- Row security yields the same way: inside an erasure, the owner sees and deletes
-- ---------------------------------------------------------------------------

-- Seeing matters: a delete only finds what the SELECT policies show, and a person cannot
-- see, for example, what a coach wrote about her.
do $policies$
declare
  target text;
begin
  foreach target in array array[
    'catalog.movement_revisions', 'execution.correction_proposals',
    'execution.execution_revisions', 'execution.observation_revisions',
    'execution.professional_observations', 'identity.notification_preferences',
    'identity.person_notifications', 'identity.person_preferences',
    'identity.person_push_devices',
    'identity.surface_preferences', 'planning.assignment_management_periods',
    'planning.planned_session_reschedules', 'planning.prescription_revisions'
  ] loop
    execute format(
      'create policy %I on %s for select to allfit_owner using (privacy.erasing_in_this_transaction())',
      split_part(target, '.', 2) || '_select_on_erasure', target
    );
    execute format(
      'create policy %I on %s for delete to allfit_owner using (privacy.erasing_in_this_transaction())',
      split_part(target, '.', 2) || '_delete_on_erasure', target
    );
  end loop;
end
$policies$;

-- ---------------------------------------------------------------------------
-- Each domain deletes its own
-- ---------------------------------------------------------------------------

-- What in privacy points at rows the other domains are about to delete.
create or replace function privacy.release_for_erasure(p_person_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
  update privacy.disposition_items
  set status = 'executed', executed_at = clock_timestamp(),
      target_body_progress_id = null, target_health_context_id = null,
      target_nutrition_meal_id = null
  where subject_person_id = p_person_id
    and status <> 'executed'
    and action = 'delete'
    and target_kind <> 'account_category';

  delete from privacy.session_visibility_denials
  where person_id = p_person_id;
end
$function$;

create or replace function execution.erase_person(p_person_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
  delete from execution.observation_revisions where person_id = p_person_id;
  delete from execution.professional_observations where person_id = p_person_id;
  delete from execution.correction_proposals where person_id = p_person_id;
  delete from execution.execution_revisions where person_id = p_person_id;
  -- Sets, exercises, results, segments and the link to a planned session go by cascade.
  delete from execution.executed_sessions where person_id = p_person_id;
end
$function$;

create or replace function planning.erase_person(p_person_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  owned_programs uuid[];
  owned_templates uuid[];
begin
  delete from planning.prescription_revisions where person_id = p_person_id;
  delete from planning.planned_session_reschedules where person_id = p_person_id;
  delete from planning.assignment_management_periods where person_id = p_person_id;
  -- Her planned sessions go by cascade.
  delete from planning.program_assignments where person_id = p_person_id;

  -- Her own programs and routines, not the ones she authored for an organization.
  select coalesce(array_agg(program.id), '{}') into owned_programs
  from planning.programs as program
  where program.owner_person_id = p_person_id;
  select coalesce(array_agg(template.id), '{}') into owned_templates
  from planning.session_templates as template
  where template.owner_person_id = p_person_id;

  -- A version takes its sessions, steps, sets and targets with it, by cascade.
  delete from planning.program_versions where program_id = any (owned_programs);
  delete from planning.programs where id = any (owned_programs);
  delete from planning.session_template_versions where template_id = any (owned_templates);
  delete from planning.session_templates where id = any (owned_templates);
end
$function$;

create or replace function catalog.erase_person(p_person_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
  delete from catalog.movement_revisions as revision
  using catalog.movements as movement
  where revision.movement_id = movement.id
    and movement.owner_person_id = p_person_id;
  delete from catalog.movements where owner_person_id = p_person_id;
end
$function$;

create or replace function nutrition.erase_person(p_person_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
  -- A photo goes through the queue that already purges one when a meal is deleted.
  insert into nutrition.media_disposals (person_id, media_ref)
  select meal.person_id, meal.media_ref
  from nutrition.meals as meal
  where meal.person_id = p_person_id
    and meal.media_ref is not null;
  delete from nutrition.meals where person_id = p_person_id;

  -- Her goals, not the ones she wrote for somebody else as a coach.
  delete from nutrition.goal_decisions where person_id = p_person_id;
  delete from nutrition.goal_versions where person_id = p_person_id;
  delete from nutrition.goal_sets where person_id = p_person_id;
  delete from nutrition.meal_recognitions where person_id = p_person_id;
end
$function$;

create or replace function identity.erase_body(p_person_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
  insert into identity.body_photo_disposals (person_id, media_ref)
  select photo.person_id, photo.media_ref
  from identity.body_photos as photo
  where photo.person_id = p_person_id
    and photo.media_ref is not null;
  delete from identity.body_photos where person_id = p_person_id;
  delete from identity.body_photo_days where person_id = p_person_id;
  delete from identity.body_progress_records where person_id = p_person_id;
end
$function$;

create or replace function identity.erase_health(p_person_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
  delete from identity.health_context_claims where person_id = p_person_id;
end
$function$;

create or replace function identity.erase_training_profile(p_person_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
  delete from identity.fitness_profile_claims where person_id = p_person_id;
end
$function$;

-- Her identity: what names, reaches or signs her in. The row stays, naming nobody.
create or replace function identity.anonymize_person(p_person_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
  delete from identity.onboarding_attempts where person_id = p_person_id;
  delete from identity.surface_preferences where person_id = p_person_id;
  delete from identity.person_preferences where person_id = p_person_id;
  delete from identity.notification_preferences where person_id = p_person_id;
  delete from identity.person_push_devices where person_id = p_person_id;
  delete from identity.person_notifications where person_id = p_person_id;
  delete from waitlist.signups where person_id = p_person_id;

  update identity.people
  set given_name = 'Persona',
      family_name = 'eliminada',
      contact_email = null,
      contact_email_verified_at = null,
      contact_phone = null,
      contact_phone_verified_at = null,
      username = null,
      biological_sex = null,
      founding_member_number = null
  where id = p_person_id;
end
$function$;

-- Nothing left to sign in with. Runs whatever the holds say: an erased account is closed.
create or replace function identity.close_access(p_person_id uuid)
returns text[]
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  subjects text[];
begin
  select coalesce(array_agg(account.subject order by account.subject), '{}') into subjects
  from identity.access_accounts as account
  where account.person_id = p_person_id;

  delete from identity.access_sessions as session
  using identity.access_accounts as account
  where session.access_account_id = account.id
    and account.person_id = p_person_id;
  delete from identity.access_account_mfa_factors as factor
  using identity.access_accounts as account
  where factor.access_account_id = account.id
    and account.person_id = p_person_id;
  delete from identity.password_reset_receipts as receipt
  using identity.access_accounts as account
  where receipt.access_account_id = account.id
    and account.person_id = p_person_id;
  delete from identity.access_accounts where person_id = p_person_id;

  update identity.people set status = 'closed' where id = p_person_id;
  return subjects;
end
$function$;

-- ---------------------------------------------------------------------------
-- OP-PRV-008, whole account
-- ---------------------------------------------------------------------------

create or replace function identity.erase_my_account(
  p_person_id uuid,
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
  receipt record;
  person_status identity.person_status;
  case_id uuid;
  subjects text[];
  ending_relationship record;
  leaving record;
  category record;
  hold_id uuid;
  held text[] := array[]::text[];
begin
  if access_control.actor_kind() <> 'person' or access_control.person() <> p_person_id then
    raise exception 'person actor mismatch' using errcode = '42501';
  end if;

  select * into receipt
  from system.begin_idempotency(
    p_person_id, 'OP-PRV-008', p_idempotency_key, p_command_id, p_request_hash
  );
  if not receipt.claimed then
    return query select privacy.erasure_request_categories(receipt.aggregate_id), true;
    return;
  end if;

  select person.status into person_status
  from identity.people as person
  where person.id = p_person_id
  for update;
  if person_status is distinct from 'active' then
    raise exception 'active person required' using errcode = '42501';
  end if;

  if exists (
    select 1
    from organizations.organization_memberships as membership
    join organizations.membership_roles as role
      on role.membership_id = membership.id
     and role.role_code = 'owner'
     and role.valid_to is null
    join organizations.organizations as organization
      on organization.id = membership.organization_id
    where membership.person_id = p_person_id
      and membership.status = 'active'
      and organization.status not in ('closed', 'cancelled')
  ) then
    raise exception 'an owner transfers or closes the organization before erasing the account'
      using errcode = 'AF412', detail = 'organization_owner';
  end if;
  if exists (
    select 1
    from support.platform_role_assignments as assignment
    where assignment.person_id = p_person_id
      and assignment.status = 'active'
  ) then
    raise exception 'a platform role is withdrawn by another administrator, not erased'
      using errcode = 'AF412', detail = 'platform_staff';
  end if;

  insert into privacy.disposition_cases (subject_person_id, origin, requested_by_person_id)
  values (p_person_id, 'request', p_person_id)
  returning id into case_id;
  -- From here on this transaction is an erasure, and the guards know it.
  insert into privacy.account_erasures (person_id, disposition_case_id)
  values (p_person_id, case_id);

  -- Operational, kept: what she had with a gym ends, through the commands that end it.
  for ending_relationship in
    select service.id
    from relationships.service_relationships as service
    where service.person_id = p_person_id
      and service.status = 'active'
  loop
    perform relationships.end_my_relationship(
      p_person_id, ending_relationship.id, 'account_erased',
      extensions.uuid_generate_v4(), extensions.uuid_generate_v7(),
      extensions.digest(p_command_id::text || ending_relationship.id::text, 'sha256')
    );
  end loop;
  for leaving in
    select member.organization_id
    from organizations.organization_memberships as member
    where member.person_id = p_person_id
      and member.status = 'active'
  loop
    perform organizations.resign_membership(
      p_person_id, leaving.organization_id,
      extensions.uuid_generate_v4(), extensions.uuid_generate_v7(),
      extensions.digest(p_command_id::text || leaving.organization_id::text, 'sha256')
    );
  end loop;

  perform privacy.release_for_erasure(p_person_id);

  for category in
    select code from privacy.data_classifications order by code
  loop
    hold_id := privacy.live_hold_over(p_person_id, category.code);
    if hold_id is not null then
      held := held || category.code;
      continue;
    end if;
    case category.code
      when 'health' then perform identity.erase_health(p_person_id);
      when 'body' then perform identity.erase_body(p_person_id);
      when 'nutrition' then perform nutrition.erase_person(p_person_id);
      when 'training' then
        perform execution.erase_person(p_person_id);
        perform planning.erase_person(p_person_id);
        perform catalog.erase_person(p_person_id);
        perform identity.erase_training_profile(p_person_id);
      when 'identity_pii' then perform identity.anonymize_person(p_person_id);
      else null;
    end case;
  end loop;

  subjects := identity.close_access(p_person_id);

  -- One item per category, under the policy in force: what was done, or why not.
  insert into privacy.disposition_items (
    disposition_case_id, subject_person_id, data_classification_code, retention_policy_id,
    action, status, due_at, target_kind, executed_at
  )
  select
    case_id, p_person_id, policy.data_classification_code, policy.id, policy.default_action,
    case when policy.data_classification_code = any (held) then 'suspended' else 'executed' end::privacy.disposition_status,
    clock_timestamp() + policy.retention_period,
    'account_category',
    case when policy.data_classification_code = any (held) then null else clock_timestamp() end
  from privacy.retention_policies as policy
  where policy.trigger = 'owner_request'
    and policy.jurisdiction = 'CO'
    and policy.version_number = (
      select max(latest.version_number)
      from privacy.retention_policies as latest
      where latest.data_classification_code = policy.data_classification_code
        and latest.jurisdiction = policy.jurisdiction
        and latest.trigger = policy.trigger
    );

  if cardinality(held) = 0 then
    update privacy.disposition_cases
    set status = 'closed', closed_at = clock_timestamp()
    where id = case_id;
  end if;

  -- The provider deletes the credential outside this transaction (AGENTS.md).
  if cardinality(subjects) > 0 then
    perform system.enqueue_outbox_event(
      'person', p_person_id, 'identity.account_erased.v1',
      jsonb_build_object('provider', 'workos', 'subjects', to_jsonb(subjects))
    );
  end if;

  perform system.finish_idempotency(
    receipt.receipt_id, 200::smallint, 'account-erased', 'disposition_case', case_id
  );
  return query select privacy.erasure_request_categories(case_id), false;
end
$function$;

-- ---------------------------------------------------------------------------
-- Ownership and privileges
-- ---------------------------------------------------------------------------

alter table privacy.account_erasures owner to allfit_owner;
revoke all on privacy.account_erasures from public, allfit_api;

alter function privacy.erasing_in_this_transaction() owner to allfit_owner;
alter function privacy.release_for_erasure(uuid) owner to allfit_owner;
alter function execution.erase_person(uuid) owner to allfit_owner;
alter function planning.erase_person(uuid) owner to allfit_owner;
alter function catalog.erase_person(uuid) owner to allfit_owner;
alter function nutrition.erase_person(uuid) owner to allfit_owner;
alter function identity.erase_body(uuid) owner to allfit_owner;
alter function identity.erase_health(uuid) owner to allfit_owner;
alter function identity.erase_training_profile(uuid) owner to allfit_owner;
alter function identity.anonymize_person(uuid) owner to allfit_owner;
alter function identity.close_access(uuid) owner to allfit_owner;
alter function identity.erase_my_account(uuid, uuid, uuid, bytea) owner to allfit_owner;

revoke all on function privacy.erasing_in_this_transaction() from public;
revoke all on function privacy.release_for_erasure(uuid) from public;
revoke all on function execution.erase_person(uuid) from public;
revoke all on function planning.erase_person(uuid) from public;
revoke all on function catalog.erase_person(uuid) from public;
revoke all on function nutrition.erase_person(uuid) from public;
revoke all on function identity.erase_body(uuid) from public;
revoke all on function identity.erase_health(uuid) from public;
revoke all on function identity.erase_training_profile(uuid) from public;
revoke all on function identity.anonymize_person(uuid) from public;
revoke all on function identity.close_access(uuid) from public;
revoke all on function identity.erase_my_account(uuid, uuid, uuid, bytea) from public;

grant execute on function identity.erase_my_account(uuid, uuid, uuid, bytea) to allfit_api;

-- The answer is the resolution the Backoffice already reads; that function was left owned
-- by the migrating role, so the owner is granted it rather than it being moved here.
grant execute on function privacy.erasure_request_categories(uuid) to allfit_owner;
