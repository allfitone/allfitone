-- T-PRV-ERASE-01 — OP-PRV-008, whole account: a person erases her account (TECH-398).
--
-- What has to be true afterwards is counted, category by category, against what she had:
-- her health, body, meals and training are gone; nothing can sign in as her; the row that
-- stays names nobody; what is kept by obligation is still there, pointing at that row; and
-- the case says, per category, what was done or why not.
--
-- The guards are the part worth staring at. A revision is deleted here, inside the erasure,
-- and refused outside it, in the same database: the exception is the transaction, not a
-- variable anybody could set.

begin;

select plan(35);

insert into identity.people (id, given_name, family_name, status, contact_email, username, biological_sex)
values
  ('01a39800-0000-7000-8000-000000000001', 'Manager', 'Alpha', 'active', null, null, null),
  ('01a39800-0000-7000-8000-000000000002', 'Manager', 'Beta', 'active', null, null, null),
  ('01a39800-0000-7000-8000-000000000011', 'Paula', 'Borrada', 'active', 'paula@example.test', 'paula_b', 'female'),
  ('01a39800-0000-7000-8000-000000000012', 'Olga', 'Dueña', 'active', null, null, null),
  ('01a39800-0000-7000-8000-000000000013', 'Hugo', 'Retenido', 'active', null, null, null),
  ('01a39800-0000-7000-8000-000000000014', 'Otro', 'Testigo', 'active', null, null, null);

insert into identity.access_accounts (id, provider, issuer, subject, person_id)
values
  ('01a39800-0000-7000-8000-000000000031', 'workos', 'https://issuer.test', 'alpha398', null),
  ('01a39800-0000-7000-8000-000000000032', 'workos', 'https://issuer.test', 'beta398', null),
  ('01a39800-0000-7000-8000-000000000033', 'workos', 'https://issuer.test', 'user_paula',
    '01a39800-0000-7000-8000-000000000011'),
  ('01a39800-0000-7000-8000-000000000034', 'workos', 'https://issuer.test', 'user_hugo',
    '01a39800-0000-7000-8000-000000000013');

select support.bootstrap_backoffice_administrators(
  '01a39800-0000-7000-8000-000000000001', 'alpha398',
  '01a39800-0000-7000-8000-000000000002', 'beta398',
  'https://issuer.test', clock_timestamp() + interval '30 days', 'CEREMONY-PRV-ERASE-01'
);

insert into identity.access_sessions (
  access_account_id, provider_session_id, surface, token_hash, token_ciphertext,
  access_token_expires_at
) values
  ('01a39800-0000-7000-8000-000000000033', 'sid_paula', 'studio', decode(repeat('a1', 32), 'hex'),
    'v1.paula', clock_timestamp() + interval '5 minutes');

-- Olga's gym, where Paula is a client and a coach.
insert into organizations.organizations (id, type_code, display_name, responsible_party)
values ('01a39800-0000-7000-8000-000000000401', 'gym', 'Gimnasio de Olga',
  '{"party_kind":"legal_entity","party_name":"Olga SAS","purpose":"studio_operations"}');
insert into organizations.organization_memberships (id, organization_id, person_id, status)
values
  ('01a39800-0000-7000-8000-000000000411', '01a39800-0000-7000-8000-000000000401',
    '01a39800-0000-7000-8000-000000000012', 'active'),
  ('01a39800-0000-7000-8000-000000000412', '01a39800-0000-7000-8000-000000000401',
    '01a39800-0000-7000-8000-000000000011', 'active');
insert into organizations.membership_roles (membership_id, role_code)
values
  ('01a39800-0000-7000-8000-000000000411', 'owner'),
  ('01a39800-0000-7000-8000-000000000412', 'coach');
insert into relationships.service_relationships (id, person_id, organization_id, status, started_at)
values ('01a39800-0000-7000-8000-000000000421', '01a39800-0000-7000-8000-000000000011',
  '01a39800-0000-7000-8000-000000000401', 'active', clock_timestamp() - interval '30 days');

-- What Paula has, one of each.
insert into identity.health_context_claims (id, person_id, context_type, description, provenance, valid_from)
values
  ('01a39800-0000-7000-8000-000000000501', '01a39800-0000-7000-8000-000000000011', 'pain',
    'Rodilla', 'person_declared', clock_timestamp() - interval '3 days'),
  ('01a39800-0000-7000-8000-000000000502', '01a39800-0000-7000-8000-000000000013', 'pain',
    'Espalda', 'person_declared', clock_timestamp() - interval '3 days');
insert into identity.body_progress_records (id, person_id, metric_code, value_numeric, unit_code, measured_on)
values ('01a39800-0000-7000-8000-000000000511', '01a39800-0000-7000-8000-000000000011',
  'body_weight', 61, 'kg', current_date - 1);
insert into identity.body_photos (id, person_id, taken_on, media_ref)
values ('01a39800-0000-7000-8000-000000000512', '01a39800-0000-7000-8000-000000000011',
  current_date - 1, 'body/01a39800-0000-7000-8000-000000000011/1.jpg');
insert into identity.fitness_profile_claims (id, person_id, attribute_code, value_text, provenance, captured_by_kind)
values ('01a39800-0000-7000-8000-000000000521', '01a39800-0000-7000-8000-000000000011',
  'primary_training_goal', 'build_muscle', 'person_declared', 'person');
insert into identity.person_push_devices (id, person_id, platform, push_token)
values ('01a39800-0000-7000-8000-000000000531', '01a39800-0000-7000-8000-000000000011',
  'android', 'token-paula');
-- Pinned at noon in Bogotá: from the clock, the day differed in UTC every evening there.
insert into nutrition.meals (id, person_id, occurred_at, timezone, local_date, meal_type, media_ref, has_media)
values ('01a39800-0000-7000-8000-000000000541', '01a39800-0000-7000-8000-000000000011',
  timestamptz '2026-12-01 17:00:00+00', 'America/Bogota', date '2026-12-01', 'lunch',
  'nutrition/01a39800-0000-7000-8000-000000000011/1.jpg', true);
insert into execution.executed_sessions (
  id, person_id, activity_type_id, result_contract_id, contract_version,
  started_at, ended_at, timezone, requested_level, capture_source
) values
  ('01a39800-0000-7000-8000-000000000551', '01a39800-0000-7000-8000-000000000011',
    '019c0000-0000-7000-8000-000000000011', '019c0000-0000-7000-8000-000000000031', 1,
    clock_timestamp() - interval '1 day', clock_timestamp() - interval '23 hours',
    'America/Bogota', 'summary', 'manual'),
  ('01a39800-0000-7000-8000-000000000552', '01a39800-0000-7000-8000-000000000014',
    '019c0000-0000-7000-8000-000000000011', '019c0000-0000-7000-8000-000000000031', 1,
    clock_timestamp() - interval '1 day', clock_timestamp() - interval '23 hours',
    'America/Bogota', 'summary', 'manual');
insert into execution.execution_revisions (
  executed_session_id, person_id, revision_from, revision_to, actor_person_id, reason, before, after
) values
  ('01a39800-0000-7000-8000-000000000551', '01a39800-0000-7000-8000-000000000011', 0, 1,
    '01a39800-0000-7000-8000-000000000011', 'correction', '{}', '{}'),
  ('01a39800-0000-7000-8000-000000000552', '01a39800-0000-7000-8000-000000000014', 0, 1,
    '01a39800-0000-7000-8000-000000000014', 'correction', '{}', '{}');

-- What is kept by obligation.
insert into intelligence.consent_versions (version) values ('2026-12-01');
insert into intelligence.consents (person_id, text_version)
values ('01a39800-0000-7000-8000-000000000011', '2026-12-01');
insert into privacy.access_events (
  actor_person_id, subject_person_id, resource, resource_id, purpose, result, request_id, access_mode
) values (
  '01a39800-0000-7000-8000-000000000011', '01a39800-0000-7000-8000-000000000011',
  'identity.health_context_claims', '01a39800-0000-7000-8000-000000000501', 'self_service',
  'allowed', gen_random_uuid(), 'live'::privacy.access_mode
);

-- Hugo's health is under a legal hold.
insert into privacy.legal_holds (
  id, scope_description, reason_code, case_reference, valid_from, valid_to, status,
  applied_by_person_id, subject_person_id
) values (
  '01a39800-0000-7000-8000-000000000601', 'Proceso judicial', 'judicial_order', 'RAD-2026-398',
  clock_timestamp() - interval '1 day', clock_timestamp() + interval '1 year', 'active',
  '01a39800-0000-7000-8000-000000000001', '01a39800-0000-7000-8000-000000000013'
);
insert into privacy.legal_hold_categories (legal_hold_id, data_classification_code)
values ('01a39800-0000-7000-8000-000000000601', 'health');

-- ---------------------------------------------------------------------------
-- Who may not
-- ---------------------------------------------------------------------------

select set_config('app.actor_kind', 'person', true),
       set_config('app.actor_person_id', '01a39800-0000-7000-8000-000000000012', true),
       set_config('app.request_id', gen_random_uuid()::text, true);

select throws_ok(
  $$ select * from identity.erase_my_account('01a39800-0000-7000-8000-000000000012',
    'a3980000-0000-4000-8000-000000000001', '01a39800-0000-7000-8000-000000000701',
    decode(repeat('b1', 32), 'hex')) $$,
  'AF412',
  'an owner transfers or closes the organization before erasing the account',
  'the owner of a gym is refused until she transfers it'
);

select set_config('app.actor_person_id', '01a39800-0000-7000-8000-000000000001', true);
select throws_ok(
  $$ select * from identity.erase_my_account('01a39800-0000-7000-8000-000000000001',
    'a3980000-0000-4000-8000-000000000002', '01a39800-0000-7000-8000-000000000702',
    decode(repeat('b2', 32), 'hex')) $$,
  'AF412',
  'a platform role is withdrawn by another administrator, not erased',
  'an administrator is refused'
);

select set_config('app.actor_person_id', '01a39800-0000-7000-8000-000000000014', true);
select throws_ok(
  $$ select * from identity.erase_my_account('01a39800-0000-7000-8000-000000000011',
    'a3980000-0000-4000-8000-000000000003', '01a39800-0000-7000-8000-000000000703',
    decode(repeat('b3', 32), 'hex')) $$,
  '42501',
  'person actor mismatch',
  'nobody erases another person'
);

-- Outside an erasure the guard is what it was.
select throws_ok(
  $$ delete from execution.execution_revisions
     where executed_session_id = '01a39800-0000-7000-8000-000000000552' $$,
  '42501',
  'a revision is never rewritten',
  'outside an erasure a revision still cannot be deleted'
);

-- ---------------------------------------------------------------------------
-- Paula erases her account
-- ---------------------------------------------------------------------------

select set_config('app.actor_person_id', '01a39800-0000-7000-8000-000000000011', true);

create temporary table erased as
select * from identity.erase_my_account('01a39800-0000-7000-8000-000000000011',
  'a3980000-0000-4000-8000-000000000004', '01a39800-0000-7000-8000-000000000704',
  decode(repeat('b4', 32), 'hex'));

select is((select replayed from erased), false, 'the first erasure is not a replay');

select is(
  (select count(*) from identity.health_context_claims where person_id = '01a39800-0000-7000-8000-000000000011'),
  0::bigint, 'her health is gone');
select is(
  (select count(*) from identity.body_progress_records where person_id = '01a39800-0000-7000-8000-000000000011')
  + (select count(*) from identity.body_photos where person_id = '01a39800-0000-7000-8000-000000000011'),
  0::bigint, 'her body records and photos are gone');
select is(
  (select count(*) from identity.body_photo_disposals where media_ref = 'body/01a39800-0000-7000-8000-000000000011/1.jpg'),
  1::bigint, 'and the photo file is queued for purging');
select is(
  (select count(*) from nutrition.meals where person_id = '01a39800-0000-7000-8000-000000000011'),
  0::bigint, 'her meals are gone');
select is(
  (select count(*) from nutrition.media_disposals where media_ref = 'nutrition/01a39800-0000-7000-8000-000000000011/1.jpg'),
  1::bigint, 'and the meal photo is queued for purging');
select is(
  (select count(*) from execution.executed_sessions where person_id = '01a39800-0000-7000-8000-000000000011')
  + (select count(*) from execution.execution_revisions where person_id = '01a39800-0000-7000-8000-000000000011'),
  0::bigint, 'her sessions and their history are gone');
select is(
  (select count(*) from execution.execution_revisions where person_id = '01a39800-0000-7000-8000-000000000014'),
  1::bigint, 'somebody else''s history is untouched');
select is(
  (select count(*) from identity.fitness_profile_claims where person_id = '01a39800-0000-7000-8000-000000000011')
  + (select count(*) from identity.person_push_devices where person_id = '01a39800-0000-7000-8000-000000000011'),
  0::bigint, 'her training profile and her devices are gone');

select is(
  (select display_name || '|' || coalesce(contact_email::text, '-') || '|' || coalesce(username::text, '-')
     || '|' || coalesce(biological_sex::text, '-') || '|' || status::text
   from identity.people where id = '01a39800-0000-7000-8000-000000000011'),
  'Persona eliminada|-|-|-|closed',
  'the row that stays names nobody and is closed');
select is(
  (select count(*) from identity.access_accounts where person_id = '01a39800-0000-7000-8000-000000000011'),
  0::bigint, 'nothing can sign in as her');
select is(
  (select count(*) from identity.access_sessions where provider_session_id = 'sid_paula'),
  0::bigint, 'and her open session is gone');
-- TECH-410: her provider user lives on until the worker deletes it.
select throws_ok(
  $$ select * from identity.resolve_or_create_access_account('workos', 'https://issuer.test', 'user_paula') $$,
  'AF432', 'an erased account does not come back',
  'signing in with her provider user opens no new account');
select isnt_empty(
  $$ select * from identity.resolve_or_create_access_account('workos', 'https://issuer.test', 'user_otra') $$,
  'anybody else still gets an account');

select is(
  (select status::text from relationships.service_relationships where id = '01a39800-0000-7000-8000-000000000421'),
  'terminated', 'her relationship with the gym ended, and its record is kept');
select is(
  (select status::text from organizations.organization_memberships where id = '01a39800-0000-7000-8000-000000000412'),
  'terminated', 'she left the gym''s team');
select is(
  (select count(*) from intelligence.consents where person_id = '01a39800-0000-7000-8000-000000000011'),
  1::bigint, 'the evidence of what she authorized is kept');
select is(
  (select count(*) from privacy.access_events where subject_person_id = '01a39800-0000-7000-8000-000000000011'),
  1::bigint, 'the access log is kept, pointing at a row that names nobody');

select is(
  (select string_agg(data_classification_code || ':' || action || ':' || status, ',' order by data_classification_code)
   from privacy.disposition_items as item
   join privacy.account_erasures as erasure on erasure.disposition_case_id = item.disposition_case_id
   where erasure.person_id = '01a39800-0000-7000-8000-000000000011'),
  'audit:retain_restricted:executed,body:delete:executed,health:delete:executed,'
    || 'identity_pii:anonymize:executed,nutrition:delete:executed,operational:retain_restricted:executed,'
    || 'training:delete:executed',
  'the case says, per category, what was done');
select ok(
  (select bool_and(item.due_at > clock_timestamp() + interval '9 years 11 months')
   from privacy.disposition_items as item
   join privacy.account_erasures as erasure on erasure.disposition_case_id = item.disposition_case_id
   where erasure.person_id = '01a39800-0000-7000-8000-000000000011'
     and item.action = 'retain_restricted'),
  'what is kept is kept for ten years');
select is(
  (select dcase.status from privacy.disposition_cases as dcase
   join privacy.account_erasures as erasure on erasure.disposition_case_id = dcase.id
   where erasure.person_id = '01a39800-0000-7000-8000-000000000011'),
  'closed', 'with nothing held, the case is closed');
select is(
  (select jsonb_array_length(result) > 0 from erased), true,
  'the answer is the resolution by category');

select is(
  (select payload from system.outbox_events
   where event_type = 'identity.account_erased.v1'
     and aggregate_id = '01a39800-0000-7000-8000-000000000011'),
  '{"provider": "workos", "subjects": ["user_paula"]}'::jsonb,
  'the identity provider is told through the outbox');

select is(
  (select replayed from identity.erase_my_account('01a39800-0000-7000-8000-000000000011',
    'a3980000-0000-4000-8000-000000000004', '01a39800-0000-7000-8000-000000000704',
    decode(repeat('b4', 32), 'hex'))),
  true, 'the same command again is answered from its receipt');

-- ---------------------------------------------------------------------------
-- A category under a legal hold is suspended, with its data
-- ---------------------------------------------------------------------------

select set_config('app.actor_person_id', '01a39800-0000-7000-8000-000000000013', true);
select * from identity.erase_my_account('01a39800-0000-7000-8000-000000000013',
  'a3980000-0000-4000-8000-000000000005', '01a39800-0000-7000-8000-000000000705',
  decode(repeat('b5', 32), 'hex'));

select is(
  (select count(*) from identity.health_context_claims where person_id = '01a39800-0000-7000-8000-000000000013'),
  1::bigint, 'what a legal hold names is not deleted');
select is(
  (select item.status::text from privacy.disposition_items as item
   join privacy.account_erasures as erasure on erasure.disposition_case_id = item.disposition_case_id
   where erasure.person_id = '01a39800-0000-7000-8000-000000000013'
     and item.data_classification_code = 'health'),
  'suspended', 'its category is suspended');
select is(
  (select dcase.status from privacy.disposition_cases as dcase
   join privacy.account_erasures as erasure on erasure.disposition_case_id = dcase.id
   where erasure.person_id = '01a39800-0000-7000-8000-000000000013'),
  'open', 'and the case stays open until the hold ends');
select is(
  (select count(*) from identity.access_accounts where person_id = '01a39800-0000-7000-8000-000000000013'),
  0::bigint, 'the account is closed all the same');

-- ---------------------------------------------------------------------------
-- Only the command writes the record the guards trust
-- ---------------------------------------------------------------------------

select ok(
  not has_table_privilege('allfit_api', 'privacy.account_erasures', 'insert')
  and not has_table_privilege('allfit_api', 'privacy.account_erasures', 'select'),
  'the runtime role can neither write nor read the erasure record');
select ok(
  not has_table_privilege('allfit_api', 'identity.erased_provider_subjects', 'select'),
  'nor the list of erased provider users');
select ok(
  has_function_privilege('allfit_api', 'identity.erase_my_account(uuid, uuid, uuid, bytea)', 'execute')
  and not has_function_privilege('allfit_api', 'execution.erase_person(uuid)', 'execute'),
  'it runs the command, never the parts behind it');

select * from finish();
rollback;
