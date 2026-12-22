-- T-PRV-ERASE-03 — OP-PRV-008, whole account: what Space leaves behind (TECH-398).
--
-- The first real erasure in production failed: taking a programme copies its routines
-- into her own, and each copy keeps a draft derived from its own new version, which the
-- version's delete then trips over. T-PRV-ERASE-02 built routines without that draft.
-- Two more Space commands leave rows that point at her access account and refuse
-- deletion: a password change and an email change. Each is built here as Space writes
-- it, and outside an erasure both records still refuse to be deleted.

begin;

select plan(7);

insert into identity.people (id, given_name, family_name, status)
values ('01a39800-0000-7000-8000-000000000041', 'Paula', 'Tomadora', 'active');
insert into identity.access_accounts (id, provider, issuer, subject, person_id)
values ('01a39800-0000-7000-8000-000000000042', 'workos', 'https://issuer.test', 'user_tomadora',
  '01a39800-0000-7000-8000-000000000041');

-- A routine of a programme she took: hers, published, and its draft derived from it.
insert into planning.session_templates (id, discipline_code, content_scope, owner_person_id, author_person_id)
values ('01a39800-0000-7000-8000-000000000911', 'test_strength', 'person',
  '01a39800-0000-7000-8000-000000000041', '01a39800-0000-7000-8000-000000000041');
insert into planning.session_template_versions (
  id, template_id, version_number, discipline_code, activity_type_id, title, content_hash, status, published_at
) values ('01a39800-0000-7000-8000-000000000921', '01a39800-0000-7000-8000-000000000911', 1, 'test_strength',
  '019c0000-0000-7000-8000-000000000011', 'Torso', decode(repeat('e1', 32), 'hex'),
  'published', clock_timestamp());
insert into planning.session_template_drafts (template_id, content, derived_from_version_id)
values ('01a39800-0000-7000-8000-000000000911',
  jsonb_build_object('title', 'Torso', 'activity_type_id', '019c0000-0000-7000-8000-000000000011',
    'steps', jsonb_build_array()),
  '01a39800-0000-7000-8000-000000000921');

-- Her password changed from Space, and an email change she asked for.
insert into identity.password_changes (id, person_id, access_account_id, outcome, keep_session_id)
values ('01a39800-0000-7000-8000-000000000931', '01a39800-0000-7000-8000-000000000041',
  '01a39800-0000-7000-8000-000000000042', 'changed', 'session_tomadora');
insert into identity.identity_action_requests (
  id, person_id, access_account_id, action_kind, initiated_by_kind, initiated_by_person_id,
  delivery_channel, contact_fingerprint, contact_hint, proposed_email, expires_at
) values ('01a39800-0000-7000-8000-000000000941', '01a39800-0000-7000-8000-000000000041',
  '01a39800-0000-7000-8000-000000000042', 'email_change', 'person',
  '01a39800-0000-7000-8000-000000000041', 'email', decode(repeat('f1', 32), 'hex'),
  'p***@example.test', 'paula.nueva@example.test', clock_timestamp() + interval '15 minutes');

select throws_ok(
  $$ delete from identity.password_changes where id = '01a39800-0000-7000-8000-000000000931' $$,
  '55000', 'the password change record is append-only',
  'outside an erasure a password change cannot be deleted'
);
select throws_ok(
  $$ delete from identity.identity_action_requests where id = '01a39800-0000-7000-8000-000000000941' $$,
  '55000', 'an identity action request is never deleted',
  'outside an erasure an email change request cannot be deleted'
);

select set_config('app.actor_kind', 'person', true),
       set_config('app.actor_person_id', '01a39800-0000-7000-8000-000000000041', true),
       set_config('app.request_id', gen_random_uuid()::text, true);

select lives_ok(
  $$ select * from identity.erase_my_account('01a39800-0000-7000-8000-000000000041',
    'a3980000-0000-4000-8000-000000000041', '01a39800-0000-7000-8000-000000000741',
    decode(repeat('b7', 32), 'hex')) $$,
  'she erases an account that took a programme and changed its password and email'
);

select is(
  (select count(*) from planning.session_templates where owner_person_id = '01a39800-0000-7000-8000-000000000041')
  + (select count(*) from planning.session_template_drafts where template_id = '01a39800-0000-7000-8000-000000000911'),
  0::bigint, 'the routine she took is gone, draft and all');
select is(
  (select count(*) from identity.password_changes where person_id = '01a39800-0000-7000-8000-000000000041'),
  0::bigint, 'her password changes go with the account they changed');
select is(
  (select count(*) from identity.identity_action_requests where person_id = '01a39800-0000-7000-8000-000000000041'),
  0::bigint, 'her email change request goes with the account it would have changed');
select is(
  (select count(*) from identity.access_accounts where person_id = '01a39800-0000-7000-8000-000000000041'),
  0::bigint, 'nothing is left to sign in with');

select * from finish();
rollback;
