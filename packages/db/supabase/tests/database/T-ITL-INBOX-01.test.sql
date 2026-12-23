-- What the assistant heard waits in its inbox (ADR-057, decision 2; TECH-343).
--
-- Ana consented and Bruno did not. Camilo coaches Ana and trains with no consent of his
-- own. Each event the assistant cares about leaves one row for Ana, and none for anybody
-- else; after ten quiet minutes her events are claimed together, once.
--
-- Written before the migration, and seen to fail.
begin;

select plan(48);
grant usage on schema extensions to allfit_assistant;

insert into identity.people (id, given_name, family_name, status)
values ('019f5900-0000-7000-8000-000000000001', 'Ana', 'Entrena', 'active'),
       ('019f5900-0000-7000-8000-000000000002', 'Bruno', 'Entrena', 'active'),
       ('019f5900-0000-7000-8000-000000000003', 'Camilo', 'Coach', 'active');
insert into intelligence.consent_versions (version) values ('2099-05-01'), ('2099-05-02');

create function pg_temp.person(n integer) returns uuid language sql immutable as $$
  select ('019f5900-0000-7000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.act(n integer) returns void language sql as $$
  select set_config('app.actor_kind', case when n is null then 'worker' else 'person' end, true),
         set_config('app.actor_person_id', coalesce(pg_temp.person(n)::text, ''), true),
         set_config('app.request_id', extensions.uuid_generate_v7()::text, true);
$$;
create function pg_temp.assist() returns void language sql as $$
  select set_config('app.actor_kind', 'assistant', true), set_config('app.actor_person_id', '', true),
         set_config('app.actor_run_id', '', true);
$$;
create function pg_temp.said(kind text, payload jsonb) returns uuid language sql as $$
  select system.enqueue_outbox_event('test', extensions.uuid_generate_v7(), kind, payload) $$;
create function pg_temp.of(n integer) returns jsonb language sql as $$
  select jsonb_build_object('person_id', pg_temp.person(n)) $$;
create function pg_temp.gave(n integer, version text, command integer) returns void language sql as $$
  select from intelligence.give_consent(pg_temp.person(n), version,
    ('f5900000-0000-4000-8000-' || lpad(command::text, 12, '0'))::uuid,
    ('f5900000-0000-7000-8000-' || lpad(command::text, 12, '0'))::uuid, extensions.digest('c' || command, 'sha256')) $$;
create function pg_temp.withdrew(n integer, command integer) returns void language sql as $$
  select from intelligence.withdraw_consent(pg_temp.person(n),
    ('f5900000-0000-4000-8000-' || lpad(command::text, 12, '0'))::uuid,
    ('f5900000-0000-7000-8000-' || lpad(command::text, 12, '0'))::uuid, extensions.digest('w' || command, 'sha256')) $$;
create function pg_temp.waiting(n integer) returns integer language sql as $$
  select count(*)::integer from intelligence.inbox where subject_person_id = pg_temp.person(n) $$;
-- As if so many minutes had gone by.
create function pg_temp.later(minutes integer) returns void language sql as $$
  update intelligence.inbox set run_after = run_after - make_interval(mins => minutes) where settled_at is null;
  update intelligence.subject_state set claimed_until = claimed_until - make_interval(mins => minutes);
$$;
create function pg_temp.outcomes(n integer) returns text[] language sql as $$
  select coalesce(array_agg(coalesce(outcome, 'waiting') order by occurred_at, event_id), '{}')
  from intelligence.inbox where subject_person_id = pg_temp.person(n) $$;

-- ---------------------------------------------------------------------------
-- Closed
-- ---------------------------------------------------------------------------

select is(intelligence.exposure_level(), 'off', 'T-ITL-INBOX-01 it ships closed');
select pg_temp.act(1);
select pg_temp.gave(1, '2099-05-01', 1);
select pg_temp.said('execution.session_completed.v1', pg_temp.of(1));
select is(pg_temp.waiting(1), 0, 'T-ITL-INBOX-02 closed, not even who consented leaves a row');

insert into intelligence.exposure (level) values ('shadow');
select is(intelligence.exposure_level(), 'shadow', 'T-ITL-INBOX-03 the newest level counts');

-- ---------------------------------------------------------------------------
-- What is copied
-- ---------------------------------------------------------------------------

select pg_temp.said('execution.session_completed.v1', pg_temp.of(1) || '{"timezone": "America/Bogota"}') as heard \gset
select is(
  (select jsonb_build_object('type', event_type, 'who', subject_person_id, 'zone', payload->>'timezone',
     'quiet', run_after between clock_timestamp() + interval '9 minutes' and clock_timestamp() + interval '10 minutes')
   from intelligence.inbox where event_id = :'heard'),
  jsonb_build_object('type', 'execution.session_completed.v1', 'who', pg_temp.person(1), 'zone', 'America/Bogota', 'quiet', true),
  'T-ITL-INBOX-04 an event of hers waits ten minutes, with what it said');
select is((select timezone from intelligence.subject_state where person_id = pg_temp.person(1)), 'America/Bogota',
  'T-ITL-INBOX-05 and her time zone is the one of what she did last');

delete from intelligence.inbox;
select pg_temp.said(kind, pg_temp.of(1)) from unnest(array[
  'execution.session_completed.v1', 'execution.session_revised.v1', 'execution.session_annulled.v1',
  'execution.session_abandoned.v1', 'planning.prescription_revised.v1', 'planning.assignment_created.v1',
  'planning.assignment_cancelled.v1', 'planning.assignment_detached.v1', 'planning.assignment_ended.v1']) as kind;
select is(pg_temp.waiting(1), 9, 'T-ITL-INBOX-06 the nine types that name her are heard');
select is((select timezone from intelligence.subject_state where person_id = pg_temp.person(1)), 'America/Bogota',
  'T-ITL-INBOX-07 one that carries no time zone does not take hers away');

delete from intelligence.inbox;
select pg_temp.said(kind, '{"meal_id": "019f5900-0000-7000-8000-0000000000f1"}') from unnest(array[
  'nutrition.meal_recorded.v1', 'nutrition.meal_deleted.v1', 'privacy.grant_revoked.v1',
  'privacy.session_visibility_denied.v1', 'privacy.session_visibility_restored.v1']) as kind;
select is(pg_temp.waiting(1), 5, 'T-ITL-INBOX-08 and the five that only she can cause are hers without naming her');

delete from intelligence.inbox;
insert into planning.session_templates (id, owner_person_id, author_person_id, discipline_code, content_scope)
values ('019f5900-0000-7000-8000-0000000000a1', pg_temp.person(1), pg_temp.person(1), 'test_strength', 'person');
select pg_temp.said('planning.session_template_version_published.v1', '{"template_id": "019f5900-0000-7000-8000-0000000000a1"}');
select is(pg_temp.waiting(1), 1, 'T-ITL-INBOX-09 her own routine, published again, is heard');
select pg_temp.said('planning.session_template_version_published.v1', '{"template_id": "019f5900-0000-7000-8000-0000000000a9"}');
select is((select count(*)::integer from intelligence.inbox), 1,
  'T-ITL-INBOX-10 a routine that is nobody''s own is not laid on whoever published it');

select pg_temp.said('planning.program_discarded.v1', pg_temp.of(1));
select pg_temp.said('intelligence.consent_withdrawn.v1', pg_temp.of(1));
select is((select count(*)::integer from intelligence.inbox), 1, 'T-ITL-INBOX-11 no other type is copied');

select pg_temp.act(3);
select pg_temp.said('planning.prescription_revised.v1', pg_temp.of(1));
select is(pg_temp.waiting(1), 2, 'T-ITL-INBOX-12 what her coach changes in her plan is heard as hers');
select is(pg_temp.waiting(3), 0, 'T-ITL-INBOX-13 and not as the coach''s');

select pg_temp.act(null);
select pg_temp.said('nutrition.meal_deleted.v1', '{"meal_id": "019f5900-0000-7000-8000-0000000000f1"}');
select is((select count(*)::integer from intelligence.inbox), 2,
  'T-ITL-INBOX-14 what the platform disposes of is nobody''s event');

-- ---------------------------------------------------------------------------
-- Only of who said yes
-- ---------------------------------------------------------------------------

select pg_temp.act(2);
select pg_temp.said('execution.session_completed.v1', pg_temp.of(2));
select is(
  (select count(*)::integer from intelligence.inbox where subject_person_id = pg_temp.person(2))
  + (select count(*)::integer from intelligence.subject_state where person_id = pg_temp.person(2)),
  0, 'T-ITL-INBOX-15 of who never consented there is no row, in either table');
select pg_temp.gave(2, '2099-05-01', 2);
select is(
  (select array_agg(event_type) from intelligence.inbox where subject_person_id = pg_temp.person(2)),
  array['intelligence.consent_given.v1'], 'T-ITL-INBOX-16 giving it is the first thing heard');
select pg_temp.gave(2, '2099-05-02', 3);
select pg_temp.said('execution.session_completed.v1', pg_temp.of(2));
select is(pg_temp.waiting(2), 3, 'T-ITL-INBOX-17 accepting a later text keeps what was waiting');
select pg_temp.withdrew(2, 4);
select is(
  (select count(*)::integer from intelligence.inbox where subject_person_id = pg_temp.person(2))
  + (select count(*)::integer from intelligence.subject_state where person_id = pg_temp.person(2)),
  0, 'T-ITL-INBOX-18 withdrawing it takes away what was waiting');
select pg_temp.said('execution.session_completed.v1', pg_temp.of(2));
select is(pg_temp.waiting(2), 0, 'T-ITL-INBOX-19 and nothing comes in after');
select is(pg_temp.waiting(1), 2, 'T-ITL-INBOX-20 what is Ana''s stays');

-- ---------------------------------------------------------------------------
-- Who may work it
-- ---------------------------------------------------------------------------

set local role allfit_api;
select throws_ok($$ select * from intelligence.claim_subject() $$, '42501', null,
  'T-ITL-INBOX-21 the API does not claim');
select throws_ok($$ select count(*) from intelligence.inbox $$, '42501', null,
  'T-ITL-INBOX-22 nor read the inbox');
reset role;
set local role allfit_assistant;
select throws_ok($$ select * from intelligence.claim_subject() $$, '42501', null,
  'T-ITL-INBOX-23 the role alone is not enough: it says who it is');
select pg_temp.assist();
select throws_ok($$ select count(*) from intelligence.inbox $$, '42501', null,
  'T-ITL-INBOX-24 and it reaches the inbox only by claiming');
select throws_ok($$ select * from intelligence.forget_subject('019f5900-0000-7000-8000-000000000001') $$, '42501', null,
  'T-ITL-INBOX-25 it cannot make a person disappear');
reset role;
set local role allfit_owner;
select is((select count(*)::integer from intelligence.inbox) + (select count(*)::integer from intelligence.subject_state), 0,
  'T-ITL-INBOX-26 the policies show no row to a function that did not open the queue');
reset role;

-- ---------------------------------------------------------------------------
-- A claim
-- ---------------------------------------------------------------------------

create temp table claims (n integer, claim_id uuid, person_id uuid, timezone text, claimed_until timestamptz, events jsonb);
grant all on claims to allfit_assistant;

set local role allfit_assistant;
select is((select count(*)::integer from intelligence.claim_subject()), 0, 'T-ITL-INBOX-27 inside the ten minutes nobody is claimed');
reset role;
select pg_temp.later(9);
select pg_temp.said('execution.session_revised.v1', pg_temp.of(1));
select pg_temp.later(5);
set local role allfit_assistant;
select is((select count(*)::integer from intelligence.claim_subject()), 0,
  'T-ITL-INBOX-28 each event of hers starts the wait again');
reset role;
select pg_temp.later(5);
set local role allfit_assistant;
insert into claims select 1, * from intelligence.claim_subject();
select is((select count(*)::integer from intelligence.claim_subject()), 0, 'T-ITL-INBOX-29 claimed, she is not claimed again');
reset role;
select is(
  (select jsonb_build_object('who', person_id, 'zone', timezone, 'last', events->-1->>'event_type', 'n', jsonb_array_length(events)) from claims where n = 1),
  jsonb_build_object('who', pg_temp.person(1), 'zone', 'America/Bogota', 'last', 'execution.session_revised.v1', 'n', 3),
  'T-ITL-INBOX-30 a claim brings all she had waiting, oldest first');

-- Something of hers arrives while she is being looked at.
select pg_temp.said('execution.session_annulled.v1', pg_temp.of(1));
set local role allfit_assistant;
select is((select intelligence.settle_claim(claim_id) from claims where n = 1), 3, 'T-ITL-INBOX-31 the claim is settled whole');
select is((select intelligence.settle_claim(claim_id) from claims where n = 1), 0, 'T-ITL-INBOX-32 and only once');
reset role;
select is(pg_temp.outcomes(1), array['coalesced', 'coalesced', 'evaluated', 'waiting'],
  'T-ITL-INBOX-33 one evaluation for the three, and what came meanwhile still waits');

-- The same outbox row twice: the key of the inbox refuses the second.
select throws_ok(
  $$ insert into intelligence.inbox (event_id, event_type, subject_person_id, payload, occurred_at, run_after)
     select event_id, event_type, subject_person_id, payload, occurred_at, run_after from intelligence.inbox limit 1 $$,
  '23505', null, 'T-ITL-INBOX-34 an event is in the inbox once');

-- ---------------------------------------------------------------------------
-- When it fails
-- ---------------------------------------------------------------------------

select pg_temp.later(11);
set local role allfit_assistant;
insert into claims select 2, * from intelligence.claim_subject();
select throws_ok($$ select intelligence.release_claim((select claim_id from claims where n = 2), 'Something odd') $$, '22023', null,
  'T-ITL-INBOX-35 a failure says a code, never a text');
select is((select intelligence.release_claim(claim_id, 'rule_failed') from claims where n = 2), 0, 'T-ITL-INBOX-36 a first failure kills nothing');
select is((select count(*)::integer from intelligence.claim_subject()), 0, 'T-ITL-INBOX-37 it waits before trying again');
reset role;
select pg_temp.later(1);
set local role allfit_assistant;
insert into claims select 3, * from intelligence.claim_subject();
reset role;
select is((select (events->0->>'attempt')::integer from claims where n = 3), 2, 'T-ITL-INBOX-38 and then it is the second attempt');

-- The service dies holding her: the claim ends by itself.
select pg_temp.later(6);
set local role allfit_assistant;
insert into claims select 4, * from intelligence.claim_subject();
select is((select intelligence.settle_claim(claim_id) from claims where n = 3), 0,
  'T-ITL-INBOX-39 who lost the claim settles nothing when it comes back');
select is((select intelligence.release_claim(claim_id, 'rule_failed') from claims where n = 4), 0, 'T-ITL-INBOX-40 third');
reset role;
select pg_temp.later(4);
set local role allfit_assistant;
select is((select intelligence.release_claim(claim_id, 'rule_failed') from intelligence.claim_subject()), 0, 'T-ITL-INBOX-41 fourth');
reset role;
select pg_temp.later(8);
set local role allfit_assistant;
select is((select intelligence.release_claim(claim_id, 'rule_failed') from intelligence.claim_subject()), 1,
  'T-ITL-INBOX-42 the fifth failure is the last');
select results_eq($$ select pending, late_seconds, dead_last_day from intelligence.inbox_health() $$, $$ values (0, 0, 1) $$,
  'T-ITL-INBOX-43 what died is counted for the alarm');
reset role;

-- The fifth attempt may also end with the service.
select pg_temp.said('execution.session_completed.v1', pg_temp.of(1));
update intelligence.inbox set attempt_count = 5, run_after = clock_timestamp() - interval '3 minutes' where settled_at is null;
set local role allfit_assistant;
select is((select count(*)::integer from intelligence.claim_subject()), 0, 'T-ITL-INBOX-44 there is no sixth attempt');
reset role;
select is((select array_agg(last_error_code order by last_error_code) from intelligence.inbox where outcome = 'dead'),
  array['claim_expired', 'rule_failed'], 'T-ITL-INBOX-45 and it says how it died');

-- Turned off with work waiting.
select pg_temp.said('execution.session_completed.v1', pg_temp.of(1));
select pg_temp.later(11);
insert into intelligence.exposure (level) values ('off');
set local role allfit_assistant;
select is((select count(*)::integer from intelligence.claim_subject()), 0, 'T-ITL-INBOX-46 turned off, it stops claiming at once');
reset role;

select pg_temp.act(1);
insert into intelligence.exposure (level) values ('shadow');
update identity.people set status = 'closed' where id = pg_temp.person(1);
select is(
  (select count(*)::integer from intelligence.inbox) + (select count(*)::integer from intelligence.subject_state), 0,
  'T-ITL-INBOX-47 closing her account takes the inbox with it');
select pg_temp.said('execution.session_completed.v1', pg_temp.of(1));
select is(pg_temp.waiting(1), 0, 'T-ITL-INBOX-52 and nothing comes in after, though her consent stays as evidence');

select * from finish();
rollback;
