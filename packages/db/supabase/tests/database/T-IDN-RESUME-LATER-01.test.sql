-- HU-SP-006, criterion 2: whoever leaves the registration halfway comes back to the
-- same one. The attempt's 24 hours ran past the creation of the person, and then the
-- read came back empty and a new attempt was refused: the account was lost (TECH-420).
begin;

select plan(9);

insert into identity.access_accounts (id, provider, issuer, subject)
values
  ('019f4200-0000-7000-8000-000000000001', 'workos', 'https://issuer.test', 'later_named'),
  ('019f4200-0000-7000-8000-000000000002', 'workos', 'https://issuer.test', 'later_unnamed');

set local role allfit_api;
select set_config('app.actor_kind', 'account', true);
select set_config('app.actor_account_id', '019f4200-0000-7000-8000-000000000001', true);

create temporary table named as
select attempt_id, expires_at from identity.start_onboarding_attempt(
  '019f4200-0000-7000-8000-000000000001',
  '42000000-0000-4000-8000-000000000001',
  '42000000-0000-4000-8000-000000000002',
  decode(repeat('a1', 32), 'hex'));

select identity.record_adult_eligibility(
  '019f4200-0000-7000-8000-000000000001', (select attempt_id from named), true,
  '42000000-0000-4000-8000-000000000003',
  '42000000-0000-4000-8000-000000000004',
  decode(repeat('a2', 32), 'hex'));

create temporary table named_person as
select person_id from identity.declare_fitness_id(
  '019f4200-0000-7000-8000-000000000001', (select attempt_id from named),
  'Ada', 'Lovelace', 'ada_later', 'ada.later@example.test', true,
  '42000000-0000-4000-8000-000000000005',
  '42000000-0000-4000-8000-000000000006',
  decode(repeat('a3', 32), 'hex'));

-- The neighbour stops before giving a name, so no person exists.
select set_config('app.actor_account_id', '019f4200-0000-7000-8000-000000000002', true);

create temporary table unnamed as
select attempt_id, expires_at from identity.start_onboarding_attempt(
  '019f4200-0000-7000-8000-000000000002',
  '42000000-0000-4000-8000-000000000011',
  '42000000-0000-4000-8000-000000000012',
  decode(repeat('b1', 32), 'hex'));

-- 25 hours go by: every date of both attempts moves back, whatever the deadline is.
reset role;
update identity.onboarding_attempts
set created_at = created_at - interval '25 hours',
    expires_at = expires_at - interval '25 hours'
where account_id in ('019f4200-0000-7000-8000-000000000001', '019f4200-0000-7000-8000-000000000002');
set local role allfit_api;

select set_config('app.actor_account_id', '019f4200-0000-7000-8000-000000000001', true);

select results_eq(
  $$ select attempt_id, status, eligibility_status, answers #>> '{identity,value,username}'
     from identity.read_current_onboarding('019f4200-0000-7000-8000-000000000001') $$,
  $$ select attempt_id, 'open', 'pass', 'ada_later' from named $$,
  'a day later the read returns the same attempt, with her age and her name');

select ok(
  (select expires_at > clock_timestamp()
     from identity.read_current_onboarding('019f4200-0000-7000-8000-000000000001')),
  'and its deadline is ahead, which is what Studio looks at');

-- Every step that asks for an open attempt takes the answer.
select lives_ok(
  $$ select identity.declare_fitness_id(
       '019f4200-0000-7000-8000-000000000001', (select attempt_id from named),
       'Ada', 'Byron', 'ada_later', 'ada.later@example.test', true,
       '42000000-0000-4000-8000-000000000007',
       '42000000-0000-4000-8000-000000000008',
       decode(repeat('a4', 32), 'hex')) $$,
  'she corrects her name');

select lives_ok(
  $$ select identity.declare_biological_sex(
       '019f4200-0000-7000-8000-000000000001', (select attempt_id from named), 'female',
       '42000000-0000-4000-8000-000000000009',
       '42000000-0000-4000-8000-00000000000a',
       decode(repeat('a5', 32), 'hex')) $$,
  'she answers the next step');

select lives_ok(
  $$ select identity.skip_onboarding_step(
       '019f4200-0000-7000-8000-000000000001', (select attempt_id from named), 'body_measures') $$,
  'she skips one');

select is(
  identity.activate_person(
    '019f4200-0000-7000-8000-000000000001', (select attempt_id from named),
    'Ada', 'Byron', true, true,
    '42000000-0000-4000-8000-00000000000b',
    '42000000-0000-4000-8000-00000000000c',
    decode(repeat('a6', 32), 'hex')),
  (select person_id from named_person),
  'and she finishes with the Fitness ID she had');

-- Without a person the 24 hours still count: nothing is lost by starting over.
select set_config('app.actor_account_id', '019f4200-0000-7000-8000-000000000002', true);

select is(
  (select expires_at - clock_timestamp() between interval '23 hours' and interval '24 hours' from unnamed),
  true,
  'an attempt without a person has a day');

select is_empty(
  $$ select 1 from identity.read_current_onboarding('019f4200-0000-7000-8000-000000000002') $$,
  'and after it the read is empty');

select isnt(
  (select attempt_id from identity.start_onboarding_attempt(
     '019f4200-0000-7000-8000-000000000002',
     '42000000-0000-4000-8000-000000000013',
     '42000000-0000-4000-8000-000000000014',
     decode(repeat('b2', 32), 'hex'))),
  (select attempt_id from unnamed),
  'so she starts another one');

select * from finish();
rollback;
