-- What the assistant hears: a session that ends or changes, and a consent that is given
-- or withdrawn, each leave one event in the outbox (ADR-057, decision 2; TECH-413).
--
-- One person trains off the plan. She completes a session, corrects it and annuls it; she
-- abandons another; she gives the AI consent, renews it and withdraws it. Every change
-- writes its event once, with identifiers and an instant and nothing of what she lifted.
-- What is refused, repeated or rolled back writes none.
--
-- The accepted correction is proved in `T-EXE-PROPOSAL-DECIDE-01`, where its fixture is.
--
-- Written before the migration, and seen to fail.
begin;

select plan(22);

insert into identity.people (id, given_name, family_name, status)
values ('019f5700-0000-7000-8000-000000000001', 'Quien', 'Entrena', 'active');

insert into intelligence.consent_versions (version) values ('2099-02-01'), ('2099-02-02');

select set_config('app.actor_kind', 'person', true);
select set_config('app.actor_person_id', '019f5700-0000-7000-8000-000000000001', true);

create function pg_temp.started(session uuid, n integer, at timestamptz)
returns void language sql as $$
  select from execution.start_free_session(
    '019f5700-0000-7000-8000-000000000001', 'test_strength', at, 'America/Bogota', 'detailed', 'manual',
    ('f5700000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, session, extensions.digest('start' || n, 'sha256'))
$$;

create function pg_temp.recorded(session uuid, n integer)
returns void language sql as $$
  select from execution.replace_execution_results(
    '019f5700-0000-7000-8000-000000000001', session, 0,
    '[{"family":"strength","set_order":1,"movement_id":null,"achieved_reps":8,"load_value":70,"load_unit_code":"kg","kind":"normal"}]'::jsonb,
    ('f5700000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, extensions.uuid_generate_v7(),
    extensions.digest('record' || n, 'sha256'))
$$;

create function pg_temp.finalized(session uuid, n integer, at timestamptz)
returns void language sql as $$
  select from execution.finalize_execution(
    '019f5700-0000-7000-8000-000000000001', session, at,
    ('f5700000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, extensions.uuid_generate_v7(),
    extensions.digest('finalize' || n, 'sha256'))
$$;

create function pg_temp.abandoned(session uuid, n integer, at timestamptz)
returns void language sql as $$
  select from execution.abandon_execution(
    '019f5700-0000-7000-8000-000000000001', session, at,
    ('f5700000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, extensions.uuid_generate_v7(),
    extensions.digest('abandon' || n, 'sha256'))
$$;

create function pg_temp.revised(session uuid, n integer, revision bigint, at timestamptz)
returns void language sql as $$
  select from execution.revise_execution(
    '019f5700-0000-7000-8000-000000000001', session, revision,
    '[{"family":"strength","set_order":1,"movement_id":null,"achieved_reps":9,"load_value":72,"load_unit_code":"kg","kind":"normal"}]'::jsonb,
    null, at, at + interval '40 minutes',
    ('f5700000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, extensions.uuid_generate_v7(),
    extensions.digest('revise' || n, 'sha256'))
$$;

create function pg_temp.annulled(session uuid, n integer)
returns void language sql as $$
  select from execution.annul_execution(
    '019f5700-0000-7000-8000-000000000001', session, 'Estaba repetida',
    ('f5700000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, extensions.uuid_generate_v7(),
    extensions.digest('annul' || n, 'sha256'))
$$;

create function pg_temp.gave(n integer, version text)
returns void language sql as $$
  select from intelligence.give_consent('019f5700-0000-7000-8000-000000000001', version,
    ('f5700000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
    ('019f5700-0000-7000-8000-' || lpad(n::text, 12, '0'))::uuid, extensions.digest('give' || n, 'sha256'))
$$;

create function pg_temp.withdrew(n integer)
returns void language sql as $$
  select from intelligence.withdraw_consent('019f5700-0000-7000-8000-000000000001',
    ('f5700000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
    ('019f5700-0000-7000-8000-' || lpad(n::text, 12, '0'))::uuid, extensions.digest('withdraw' || n, 'sha256'))
$$;

create function pg_temp.events(aggregate uuid)
returns text[] language sql as $$
  select coalesce(array_agg(event_type order by event_type), '{}')
  from system.outbox_events where aggregate_id = aggregate
$$;

create function pg_temp.of_type(kind text)
returns integer language sql as $$
  select count(*)::integer from system.outbox_events
  where event_type = kind and payload->>'person_id' = '019f5700-0000-7000-8000-000000000001'
$$;

-- ———————————————————————————————— completed

select pg_temp.started('019f5700-0000-7000-8000-000000000801', 101, '2026-08-05 18:00-05');

select throws_ok(
  $$ select pg_temp.finalized('019f5700-0000-7000-8000-000000000801', 102, '2026-08-05 18:45-05') $$,
  '23514', null, 'T-ITL-EVENT-01 a session with nothing recorded does not finish');

select pg_temp.recorded('019f5700-0000-7000-8000-000000000801', 103);

select is(
  pg_temp.events('019f5700-0000-7000-8000-000000000801'), '{}'::text[],
  'T-ITL-EVENT-02 starting, recording and a finish that was refused say nothing');

savepoint before_finishing;
select pg_temp.finalized('019f5700-0000-7000-8000-000000000801', 104, '2026-08-05 18:45-05');
rollback to savepoint before_finishing;

select is(
  pg_temp.events('019f5700-0000-7000-8000-000000000801'), '{}'::text[],
  'T-ITL-EVENT-03 a finish that is rolled back takes its event with it');

select pg_temp.finalized('019f5700-0000-7000-8000-000000000801', 104, '2026-08-05 18:45-05');

select is(
  pg_temp.events('019f5700-0000-7000-8000-000000000801'),
  array['execution.session_completed.v1'],
  'T-ITL-EVENT-04 finishing writes one event');

select results_eq(
  $$ select aggregate_type, payload - 'started_at', (payload->>'started_at')::timestamptz
     from system.outbox_events where aggregate_id = '019f5700-0000-7000-8000-000000000801' $$,
  $$ values ('executed_session',
       '{"executed_session_id": "019f5700-0000-7000-8000-000000000801",
         "person_id": "019f5700-0000-7000-8000-000000000001", "timezone": "America/Bogota"}'::jsonb,
       '2026-08-05 18:00-05'::timestamptz) $$,
  'T-ITL-EVENT-05 it carries who, which session, when and in what time zone, and nothing else');

select pg_temp.finalized('019f5700-0000-7000-8000-000000000801', 104, '2026-08-05 18:45-05');

select is(
  pg_temp.of_type('execution.session_completed.v1'), 1,
  'T-ITL-EVENT-06 finishing again with the same key writes no second event');

-- ———————————————————————————————— revised

select pg_temp.revised('019f5700-0000-7000-8000-000000000801', 105, 2, '2026-08-04 07:00-05');

select is(
  pg_temp.events('019f5700-0000-7000-8000-000000000801'),
  array['execution.session_completed.v1', 'execution.session_revised.v1'],
  'T-ITL-EVENT-07 correcting a finished session writes that it was revised');

select results_eq(
  $$ select payload - 'started_at', (payload->>'started_at')::timestamptz
     from system.outbox_events where event_type = 'execution.session_revised.v1'
       and aggregate_id = '019f5700-0000-7000-8000-000000000801' $$,
  $$ values (
       '{"executed_session_id": "019f5700-0000-7000-8000-000000000801",
         "person_id": "019f5700-0000-7000-8000-000000000001", "timezone": "America/Bogota"}'::jsonb,
       '2026-08-04 07:00-05'::timestamptz) $$,
  'T-ITL-EVENT-08 with the day it holds now, and none of the values that changed');

select pg_temp.revised('019f5700-0000-7000-8000-000000000801', 105, 2, '2026-08-04 07:00-05');

select is(
  pg_temp.of_type('execution.session_revised.v1'), 1,
  'T-ITL-EVENT-09 the same correction again writes no second event');

select throws_ok(
  $$ select pg_temp.revised('019f5700-0000-7000-8000-000000000801', 106, 2, '2026-08-04 07:00-05') $$,
  '40001', null, 'T-ITL-EVENT-10 a correction over an old revision is refused');

select is(
  pg_temp.of_type('execution.session_revised.v1'), 1,
  'T-ITL-EVENT-11 and writes none');

-- ———————————————————————————————— annulled

select pg_temp.annulled('019f5700-0000-7000-8000-000000000801', 107);
select pg_temp.annulled('019f5700-0000-7000-8000-000000000801', 107);

select is(
  pg_temp.events('019f5700-0000-7000-8000-000000000801'),
  array['execution.session_annulled.v1', 'execution.session_completed.v1', 'execution.session_revised.v1'],
  'T-ITL-EVENT-12 annulling writes one event, however many times it is asked');

select is(
  (select payload - 'started_at' from system.outbox_events
   where event_type = 'execution.session_annulled.v1'
     and aggregate_id = '019f5700-0000-7000-8000-000000000801'),
  '{"executed_session_id": "019f5700-0000-7000-8000-000000000801",
    "person_id": "019f5700-0000-7000-8000-000000000001", "timezone": "America/Bogota"}'::jsonb,
  'T-ITL-EVENT-13 and it does not carry the reason she gave');

-- ———————————————————————————————— abandoned

select pg_temp.started('019f5700-0000-7000-8000-000000000802', 111, '2026-08-07 18:00-05');
select pg_temp.recorded('019f5700-0000-7000-8000-000000000802', 112);
select pg_temp.abandoned('019f5700-0000-7000-8000-000000000802', 113, '2026-08-07 18:10-05');

select is(
  pg_temp.events('019f5700-0000-7000-8000-000000000802'),
  array['execution.session_abandoned.v1'],
  'T-ITL-EVENT-14 abandoning writes that it was abandoned, and not that it was completed');

select pg_temp.abandoned('019f5700-0000-7000-8000-000000000802', 113, '2026-08-07 18:10-05');
select pg_temp.abandoned('019f5700-0000-7000-8000-000000000802', 114, '2026-08-07 18:12-05');

select is(
  pg_temp.of_type('execution.session_abandoned.v1'), 1,
  'T-ITL-EVENT-15 abandoning what is already abandoned changes nothing, whatever the key');

-- ———————————————————————————————— the consent

savepoint before_consenting;
select pg_temp.gave(201, '2099-02-01');
rollback to savepoint before_consenting;

select is(
  pg_temp.of_type('intelligence.consent_given.v1'), 0,
  'T-ITL-EVENT-16 a consent that is rolled back says nothing');

select pg_temp.gave(201, '2099-02-01');
select pg_temp.gave(201, '2099-02-01');
select pg_temp.gave(202, '2099-02-01');

select results_eq(
  $$ select aggregate_type, aggregate_id, payload - 'accepted_at',
            (payload->>'accepted_at')::timestamptz = (
              select accepted_at from intelligence.consents where id = aggregate_id)
     from system.outbox_events where event_type = 'intelligence.consent_given.v1'
       and payload->>'person_id' = '019f5700-0000-7000-8000-000000000001' $$,
  $$ values ('intelligence_consent', '019f5700-0000-7000-8000-000000000201'::uuid,
       '{"consent_id": "019f5700-0000-7000-8000-000000000201",
         "person_id": "019f5700-0000-7000-8000-000000000001"}'::jsonb, true) $$,
  'T-ITL-EVENT-17 giving the consent writes one event, and giving what she already holds none');

select pg_temp.gave(203, '2099-02-02');

select is(
  array[pg_temp.of_type('intelligence.consent_given.v1'), pg_temp.of_type('intelligence.consent_withdrawn.v1')],
  array[2, 0],
  'T-ITL-EVENT-18 accepting a later text is a consent given, never one withdrawn');

select pg_temp.withdrew(204);
select pg_temp.withdrew(204);
select pg_temp.withdrew(205);

select results_eq(
  $$ select aggregate_id, payload - 'ended_at',
            (payload->>'ended_at')::timestamptz = (
              select ended_at from intelligence.consents where id = aggregate_id)
     from system.outbox_events where event_type = 'intelligence.consent_withdrawn.v1'
       and payload->>'person_id' = '019f5700-0000-7000-8000-000000000001' $$,
  $$ values ('019f5700-0000-7000-8000-000000000203'::uuid,
       '{"consent_id": "019f5700-0000-7000-8000-000000000203",
         "person_id": "019f5700-0000-7000-8000-000000000001"}'::jsonb, true) $$,
  'T-ITL-EVENT-19 withdrawing writes one event, and withdrawing what is not in force none');

-- ———————————————————————————————— who hears

select is(
  (select count(*)::integer from identity.person_notifications
   where person_id = '019f5700-0000-7000-8000-000000000001'), 0,
  'T-ITL-EVENT-20 none of them is a notice to her');

select is(
  (select count(*)::integer from system.outbox_events
   where payload->>'person_id' = '019f5700-0000-7000-8000-000000000001'
     and (published_at is not null or attempt_count > 0 or dead_lettered_at is not null)), 0,
  'T-ITL-EVENT-21 they wait, untouched, for whoever consumes them');

set local role allfit_api;
select throws_ok(
  $$ select execution.announce_session_change_tg() $$,
  '42501', null, 'T-ITL-EVENT-22 the runtime role cannot announce a change by itself');
reset role;

select * from finish();
rollback;
