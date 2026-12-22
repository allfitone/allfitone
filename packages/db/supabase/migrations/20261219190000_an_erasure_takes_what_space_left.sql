-- TECH-398, OP-PRV-008 — an erasure takes what Space left behind.
--
-- The first real erasure in production failed and changed nothing: the transaction rolled
-- back on a foreign key. `20261219180000` was tested with routines built by hand; Space
-- builds them differently, and two of its commands leave rows the erasure never named.
--
-- * **A programme she took.** Taking one copies its routines into her own, and each copy
--   keeps a draft derived from its own new version (`20260919240000`). Deleting her
--   versions then trips over `fk_session_template_drafts_derivation`, which is `restrict`.
--   Her drafts now go first; they would have gone with their template anyway.
-- * **A password change and an email change.** Both are records about her access account
--   (`identity.password_changes`, `identity.identity_action_requests`), both point at it
--   with `restrict`, and both refuse deletes. They go with the account, as the password
--   reset receipts already did in `20261219180000`: a record of how an account that no
--   longer exists was signed into has nothing left to prove.
--
-- The two guards yield the way the others did: to a DELETE, never an UPDATE, and only
-- inside the transaction of an erasure (`privacy.erasing_in_this_transaction()`).

set lock_timeout = '5s';
set statement_timeout = '60s';

create or replace function identity.reject_password_change_rewrite()
returns trigger
language plpgsql
set search_path = pg_catalog
as $function$
begin
  -- An erased account takes the record of its password changes with it (TECH-398).
  if tg_op = 'DELETE' and privacy.erasing_in_this_transaction() then
    return old;
  end if;
  raise exception 'the password change record is append-only' using errcode = '55000';
end
$function$;

create or replace function identity.identity_action_request_transition_tg()
returns trigger
language plpgsql
set search_path = pg_catalog
as $function$
begin
  if tg_op = 'DELETE' then
    -- An erased account takes the requests made about it (TECH-398).
    if privacy.erasing_in_this_transaction() then
      return old;
    end if;
    raise exception 'an identity action request is never deleted' using errcode = '55000';
  end if;

  if new.id is distinct from old.id
     or new.person_id is distinct from old.person_id
     or new.access_account_id is distinct from old.access_account_id
     or new.action_kind is distinct from old.action_kind
     or new.initiated_by_kind is distinct from old.initiated_by_kind
     or new.initiated_by_person_id is distinct from old.initiated_by_person_id
     or new.initiated_by_duty_assignment_id is distinct from old.initiated_by_duty_assignment_id
     or new.case_reference is distinct from old.case_reference
     or new.delivery_channel is distinct from old.delivery_channel
     or new.contact_fingerprint is distinct from old.contact_fingerprint
     or new.contact_hint is distinct from old.contact_hint
     or new.proposed_email is distinct from old.proposed_email
     or new.created_at is distinct from old.created_at then
    raise exception 'an identity action request keeps its subject, destination and author'
      using errcode = '55000';
  end if;

  if old.status not in ('initiated', 'awaiting_verification', 'applying') then
    raise exception 'a finished identity action request never changes' using errcode = '55000';
  end if;
  if old.status = 'awaiting_verification' and new.status = 'initiated' then
    raise exception 'a delivered request does not return to initiated' using errcode = '55000';
  end if;
  if old.status = 'applying' and new.status not in ('applying', 'confirmed', 'failed') then
    raise exception 'an applying request only finishes' using errcode = '55000';
  end if;

  new.updated_at := clock_timestamp();
  return new;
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

  -- A routine of a programme she took keeps a draft derived from its own version.
  delete from planning.session_template_drafts where template_id = any (owned_templates);

  -- A version takes its sessions, steps, sets and targets with it, by cascade.
  delete from planning.program_versions where program_id = any (owned_programs);
  delete from planning.programs where id = any (owned_programs);
  delete from planning.session_template_versions where template_id = any (owned_templates);
  delete from planning.session_templates where id = any (owned_templates);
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
  delete from identity.password_changes as change
  using identity.access_accounts as account
  where change.access_account_id = account.id
    and account.person_id = p_person_id;
  delete from identity.identity_action_requests as request
  using identity.access_accounts as account
  where request.access_account_id = account.id
    and account.person_id = p_person_id;
  delete from identity.access_accounts where person_id = p_person_id;

  update identity.people set status = 'closed' where id = p_person_id;
  return subjects;
end
$function$;
