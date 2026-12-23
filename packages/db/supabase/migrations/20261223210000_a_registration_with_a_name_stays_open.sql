-- TECH-420 — whoever leaves the registration halfway comes back to it, however long she
-- took (HU-SP-006, criterion 2).
--
-- An attempt lives 24 hours. That is right while it holds nothing: once it is over, she
-- starts another one. But giving a name creates the person and links her to the account,
-- and the deadline kept running. A day later the read returned nothing, every step was
-- refused, and `start_onboarding_attempt` refused a new attempt because the account
-- already had a person: the account, its email and its username were lost.
--
-- So the deadline ends when the person begins. The attempt that carries her stays open
-- until she activates her Fitness ID or erases her account.
--
-- **A rule on the row, not five edited functions.** The read and every step compare
-- `expires_at` on their own. Moving the date keeps them, the contract and the installed
-- apps as they are.

set lock_timeout = '5s';
set statement_timeout = '60s';

create or replace function identity.keep_named_registration_open()
returns trigger
language plpgsql
set search_path = pg_catalog
as $function$
begin
  -- A date and not 'infinity' or null: the contract promises a date to Space and Studio.
  new.expires_at := timestamptz '9999-12-31 00:00:00+00';
  return new;
end
$function$;

alter function identity.keep_named_registration_open() owner to allfit_owner;
revoke all on function identity.keep_named_registration_open() from public;

create trigger trg_onboarding_attempts_before_person_keep_open
before insert or update of person_id on identity.onboarding_attempts
for each row
when (new.person_id is not null and new.status = 'open')
execute function identity.keep_named_registration_open();

comment on column identity.onboarding_attempts.expires_at is
  'A day from the start while there is no person. From the moment there is one, 9999-12-31: the attempt no longer expires.';

-- The registrations already left halfway. Writing the same person fires the rule above.
do $reopen$
declare
  locked_out integer;
  kept_open integer;
begin
  select count(*) into locked_out
  from identity.onboarding_attempts as attempt
  join identity.people as person on person.id = attempt.person_id
  where attempt.status = 'open'
    and person.status = 'pending_activation'
    and attempt.expires_at <= clock_timestamp();

  update identity.onboarding_attempts as attempt
  set person_id = attempt.person_id
  from identity.people as person
  where person.id = attempt.person_id
    and attempt.status = 'open'
    and person.status = 'pending_activation';
  get diagnostics kept_open = row_count;

  raise notice 'registrations left halfway, kept open: % (of them locked out: %)', kept_open, locked_out;
end
$reopen$;
