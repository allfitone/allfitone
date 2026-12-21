-- TECH-410 — an erased account does not come back through its provider user.
--
-- Erasing an account deletes its access account at once (`identity.close_access`); the
-- worker deletes the provider user afterwards, through the outbox. Until it does, that user
-- can still sign in, and `identity.resolve_or_create_access_account` created a new, empty
-- account for it. It happened in production on 2026-12-19, while the worker was down: an
-- erased account signed in again and reached the onboarding. It needs no outage either: a
-- second phone holding a token that is still valid does the same on its next request.
--
-- The database now remembers the provider users of erased accounts and refuses to open an
-- account for them (`AF432`, answered `403 account-closed`). The list keeps the provider's
-- identifier and never the person: once the provider deletes the user it leads to nobody,
-- and the erasure's outbox event already holds it. It is kept for good (decided on
-- 2026-12-21). It is keyed like that event and like the provider's own delete, by provider
-- and subject, because a provider's user id is unique across its issuers.
--
-- The erasures that already happened are filled in from their events, and the empty
-- accounts they left behind are deleted with what hangs from them: sessions, factors,
-- receipts and an onboarding attempt. None can belong to anybody, having no person.

set lock_timeout = '5s';
set statement_timeout = '60s';

create table identity.erased_provider_subjects (
  provider text not null,
  subject text not null,
  erased_at timestamptz not null default clock_timestamp(),
  constraint pk_erased_provider_subjects primary key (provider, subject)
);

alter table identity.erased_provider_subjects owner to allfit_owner;
alter table identity.erased_provider_subjects enable row level security;
alter table identity.erased_provider_subjects force row level security;

create policy erased_provider_subjects_all_owner
  on identity.erased_provider_subjects
  for all to allfit_owner
  using (true)
  with check (true);

comment on table identity.erased_provider_subjects is
  'Provider users of erased accounts. None may open an account again; it names nobody.';

-- Nothing left to sign in with, and nothing to sign in with again.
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

  insert into identity.erased_provider_subjects (provider, subject)
  select account.provider, account.subject
  from identity.access_accounts as account
  where account.person_id = p_person_id
  on conflict do nothing;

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

create or replace function identity.resolve_or_create_access_account(
  p_provider text,
  p_issuer text,
  p_subject text
)
returns table (account_id uuid, person_id uuid)
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
  if p_provider <> 'workos' or btrim(p_issuer) = '' or btrim(p_subject) = '' then
    raise exception 'invalid external identity' using errcode = '22023';
  end if;

  insert into identity.access_accounts (provider, issuer, subject)
  values (p_provider, p_issuer, p_subject)
  on conflict (provider, issuer, subject) do nothing;

  -- Asked after the insert, on a fresh snapshot: an erasure that committed meanwhile is
  -- seen, and raising takes the insert back with it.
  if exists (
    select 1
    from identity.erased_provider_subjects as erased
    where erased.provider = p_provider
      and erased.subject = p_subject
  ) then
    raise exception 'an erased account does not come back' using errcode = 'AF432';
  end if;

  return query
  select account.id, account.person_id
  from identity.access_accounts as account
  where account.provider = p_provider
    and account.issuer = p_issuer
    and account.subject = p_subject;
end
$function$;

-- ---------------------------------------------------------------------------
-- The erasures that already happened
-- ---------------------------------------------------------------------------

insert into identity.erased_provider_subjects (provider, subject, erased_at)
select event.payload ->> 'provider', erased.subject, event.occurred_at
from system.outbox_events as event
cross join lateral jsonb_array_elements_text(event.payload -> 'subjects') as erased (subject)
where event.event_type = 'identity.account_erased.v1'
on conflict do nothing;

do $cleanup$
declare
  leftovers uuid[];
begin
  select coalesce(array_agg(account.id), '{}') into leftovers
  from identity.access_accounts as account
  join identity.erased_provider_subjects as erased
    on erased.provider = account.provider
   and erased.subject = account.subject
  where account.person_id is null;

  delete from identity.access_sessions where access_account_id = any (leftovers);
  delete from identity.access_account_mfa_factors where access_account_id = any (leftovers);
  delete from identity.password_reset_receipts where access_account_id = any (leftovers);
  delete from identity.onboarding_attempts where account_id = any (leftovers);
  delete from identity.access_accounts where id = any (leftovers);

  raise notice 'empty accounts left by erasures, deleted: %', cardinality(leftovers);
end
$cleanup$;
