-- A person who signs up from Studio keeps the email she proved (DT-016, `OP-IDN-003`).
--
-- Space records it when the name is given (`create_pending_person`). Studio creates and
-- activates the person in one call, and that branch never wrote it: the person had no
-- contact email, so Space showed her address as unconfirmed, a change of email could not
-- be applied, and no notice that asks for a verified contact reached her.
--
-- The address arrives in `app.actor_verified_email`, the setting the invitations already
-- read, so the signature stays: an API that does not send it yet works as before, and one
-- that sends it to a database without this migration does too.
--
-- People who already exist are not touched here: their address is the provider's, and
-- PostgreSQL cannot ask for it.

set lock_timeout = '5s';
set statement_timeout = '60s';

create or replace function identity.activate_person(
  p_account_id uuid,
  p_attempt_id uuid,
  p_given_name text,
  p_family_name text,
  p_terms_accepted boolean,
  p_privacy_notice_accepted boolean,
  p_idempotency_key uuid,
  p_command_id uuid,
  p_request_hash bytea,
  p_store text default null
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  receipt record;
  account_person_id uuid;
  person_status identity.person_status;
  attempt identity.onboarding_attempts%rowtype;
  result_person_id uuid;
  eligibility identity.eligibility_result;
  -- What the provider verified, set by the API from the provider and never from the client.
  verified_email text := lower(btrim(nullif(current_setting('app.actor_verified_email', true), '')));
begin
  if access_control.actor_kind() <> 'account' or access_control.account() <> p_account_id then
    raise exception 'onboarding account does not match the authenticated actor' using errcode = '42501';
  end if;
  if not p_terms_accepted or not p_privacy_notice_accepted then
    raise exception 'legal acceptances are required' using errcode = '23514';
  end if;
  if p_store is not null and p_store not in ('app_store', 'google_play') then
    raise exception 'unknown store' using errcode = '22023';
  end if;

  select * into receipt
  from system.begin_idempotency(
    p_account_id,
    'OP-IDN-003',
    p_idempotency_key,
    p_command_id,
    p_request_hash
  );

  if not receipt.claimed then
    return receipt.aggregate_id;
  end if;

  select access_account.person_id into account_person_id
  from identity.access_accounts as access_account
  where access_account.id = p_account_id
  for update;

  if not found then
    raise exception 'access account does not exist' using errcode = '42501';
  end if;

  select * into attempt
  from identity.onboarding_attempts
  where id = p_attempt_id
    and account_id = p_account_id
  for update;

  if attempt.id is null then
    raise exception 'onboarding attempt is not owned by the account' using errcode = '42501';
  end if;

  if account_person_id is not null then
    if attempt.person_id is not null and attempt.person_id <> account_person_id then
      raise exception 'access account is linked to a different person' using errcode = '23514';
    end if;

    select people.status into person_status
    from identity.people as people
    where people.id = account_person_id
    for update;

    result_person_id := account_person_id;

    -- Already active: idempotent, and activated_at is never re-stamped.
    if person_status = 'pending_activation' then
      if attempt.status <> 'open' or attempt.expires_at <= clock_timestamp() then
        raise exception 'onboarding attempt is not open' using errcode = '23514';
      end if;

      select evidence.result into eligibility
      from identity.eligibility_evidence as evidence
      where evidence.onboarding_attempt_id = p_attempt_id
      order by evidence.evaluated_at desc, evidence.id desc
      limit 1;

      if eligibility is distinct from 'pass' then
        raise exception 'adult eligibility is required' using errcode = '23514';
      end if;

      update identity.people
      set status = 'active',
          activated_at = clock_timestamp()
      where id = result_person_id;

      update identity.onboarding_attempts
      set status = 'activated',
          terms_version = 'platform_terms_v1',
          terms_accepted_at = clock_timestamp(),
          privacy_notice_version = 'privacy_notice_v1',
          privacy_notice_accepted_at = clock_timestamp(),
          activation_store = p_store
      where id = p_attempt_id;

      perform system.enqueue_outbox_event(
        'person', result_person_id, 'identity.person_activated.v1',
        jsonb_build_object('person_id', result_person_id)
      );
    end if;
  else
    -- Studio: the provider brought the name and there is no person yet, so this
    -- call both creates and activates, exactly as it did before.
    if btrim(p_given_name) = '' or btrim(p_family_name) = '' then
      raise exception 'given name and family name are required' using errcode = '22023';
    end if;
    if attempt.status <> 'open' or attempt.expires_at <= clock_timestamp() then
      raise exception 'onboarding attempt is not open' using errcode = '23514';
    end if;

    select evidence.result into eligibility
    from identity.eligibility_evidence as evidence
    where evidence.onboarding_attempt_id = p_attempt_id
    order by evidence.evaluated_at desc, evidence.id desc
    limit 1;

    if eligibility is distinct from 'pass' then
      raise exception 'adult eligibility is required' using errcode = '23514';
    end if;

    -- An address another person already holds stays with her: the sign-up goes on without it.
    if exists (
      select 1 from identity.people as other
      where other.contact_email = verified_email::extensions.citext
    ) then
      verified_email := null;
    end if;

    insert into identity.people (
      given_name, family_name, contact_email, contact_email_verified_at, status, activated_at
    ) values (
      btrim(p_given_name),
      btrim(p_family_name),
      verified_email::extensions.citext,
      case when verified_email is not null then clock_timestamp() end,
      'active',
      clock_timestamp()
    )
    returning id into result_person_id;

    update identity.access_accounts
    set person_id = result_person_id
    where id = p_account_id
      and person_id is null;

    if not found then
      raise exception 'access account was linked concurrently' using errcode = '40001';
    end if;

    update identity.onboarding_attempts
    set person_id = result_person_id,
        status = 'activated',
        terms_version = 'platform_terms_v1',
        terms_accepted_at = clock_timestamp(),
        privacy_notice_version = 'privacy_notice_v1',
        privacy_notice_accepted_at = clock_timestamp(),
        activation_store = p_store
    where id = p_attempt_id;

    perform system.enqueue_outbox_event(
      'person', result_person_id, 'identity.person_activated.v1',
      jsonb_build_object('person_id', result_person_id)
    );
  end if;

  perform system.finish_idempotency(
    receipt.receipt_id,
    200::smallint,
    'person-activated',
    'person',
    result_person_id
  );
  return result_person_id;
end
$function$;
