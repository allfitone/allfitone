-- T-IDN-STUDIO-EMAIL-01 — a person who signs up from Studio keeps the email she proved
-- (DT-016, `OP-IDN-003`).
--
-- The API sets the address the provider verified. Without it the sign-up still completes,
-- and an address somebody else holds never moves.

begin;

select plan(4);

insert into identity.access_accounts (id, provider, issuer, subject)
values
  ('019f6000-0000-7000-8000-000000000001', 'workos', 'https://issuer.test', 'studio_email_1'),
  ('019f6000-0000-7000-8000-000000000002', 'workos', 'https://issuer.test', 'studio_email_2'),
  ('019f6000-0000-7000-8000-000000000003', 'workos', 'https://issuer.test', 'studio_email_3');

set local role allfit_api;
select set_config('app.actor_kind', 'account', true);

select set_config('app.actor_account_id', '019f6000-0000-7000-8000-000000000001', true);
select set_config('app.actor_verified_email', ' Ada@Example.TEST ', true);
create temporary table attempt_1 as
select * from identity.start_onboarding_attempt(
  '019f6000-0000-7000-8000-000000000001', '22222221-1111-4111-8111-111111111111', '22222221-1111-4111-8111-111111111112',
  decode(repeat('11', 32), 'hex')
);
select identity.record_adult_eligibility(
  '019f6000-0000-7000-8000-000000000001', (select attempt_id from attempt_1), true,
  '22222221-1111-4111-8111-111111111121', '22222221-1111-4111-8111-111111111122',
  decode(repeat('12', 32), 'hex')
);
create temporary table person_1 as
select identity.activate_person(
  '019f6000-0000-7000-8000-000000000001', (select attempt_id from attempt_1), 'Ada', 'Tester', true, true,
  '22222221-1111-4111-8111-111111111131', '22222221-1111-4111-8111-111111111132',
  decode(repeat('13', 32), 'hex')
) as person_id;

select set_config('app.actor_account_id', '019f6000-0000-7000-8000-000000000002', true);
select set_config('app.actor_verified_email', '', true);
create temporary table attempt_2 as
select * from identity.start_onboarding_attempt(
  '019f6000-0000-7000-8000-000000000002', '22222222-1111-4111-8111-111111111111', '22222222-1111-4111-8111-111111111112',
  decode(repeat('21', 32), 'hex')
);
select identity.record_adult_eligibility(
  '019f6000-0000-7000-8000-000000000002', (select attempt_id from attempt_2), true,
  '22222222-1111-4111-8111-111111111121', '22222222-1111-4111-8111-111111111122',
  decode(repeat('22', 32), 'hex')
);
create temporary table person_2 as
select identity.activate_person(
  '019f6000-0000-7000-8000-000000000002', (select attempt_id from attempt_2), 'Bea', 'Tester', true, true,
  '22222222-1111-4111-8111-111111111131', '22222222-1111-4111-8111-111111111132',
  decode(repeat('23', 32), 'hex')
) as person_id;

select set_config('app.actor_account_id', '019f6000-0000-7000-8000-000000000003', true);
select set_config('app.actor_verified_email', 'ada@example.test', true);
create temporary table attempt_3 as
select * from identity.start_onboarding_attempt(
  '019f6000-0000-7000-8000-000000000003', '22222223-1111-4111-8111-111111111111', '22222223-1111-4111-8111-111111111112',
  decode(repeat('31', 32), 'hex')
);
select identity.record_adult_eligibility(
  '019f6000-0000-7000-8000-000000000003', (select attempt_id from attempt_3), true,
  '22222223-1111-4111-8111-111111111121', '22222223-1111-4111-8111-111111111122',
  decode(repeat('32', 32), 'hex')
);
create temporary table person_3 as
select identity.activate_person(
  '019f6000-0000-7000-8000-000000000003', (select attempt_id from attempt_3), 'Cleo', 'Tester', true, true,
  '22222223-1111-4111-8111-111111111131', '22222223-1111-4111-8111-111111111132',
  decode(repeat('33', 32), 'hex')
) as person_id;

reset role;

select results_eq(
  $$ select contact_email::text, contact_email_verified_at is not null, status::text
     from identity.people where id = (select person_id from person_1) $$,
  $$ values ('ada@example.test', true, 'active') $$,
  'the verified address is hers, trimmed, lower-cased and verified'
);
select results_eq(
  $$ select contact_email::text, contact_email_verified_at is null, status::text
     from identity.people where id = (select person_id from person_2) $$,
  $$ values (null::text, true, 'active') $$,
  'without an address the sign-up still completes'
);
select results_eq(
  $$ select contact_email::text, status::text
     from identity.people where id = (select person_id from person_3) $$,
  $$ values (null::text, 'active') $$,
  'an address somebody else holds is not taken, and the sign-up goes on'
);
select is(
  (select count(*) from identity.people where contact_email = 'ada@example.test'),
  1::bigint,
  'the address still has one owner'
);

select * from finish();
rollback;
