-- T-PRV-ERASE-06 — OP-PRV-008, whole account: the history she brought goes too (ADR-044).
--
-- The other erasure files erase people who only trained here. Ana also brought her history
-- from another app: one file she imported, another she uploaded and never finished, and a
-- name she said was hers. Her sessions go like any other, imported or not. What an erasure
-- that names its tables one by one would leave is the rest: the import itself, the sessions
-- of the file she left half way, which hold everything she trained, and her choice of names.
-- Her erasure takes all of it. Bruno brought the same and keeps his.
begin;

select plan(6);

create function pg_temp.id(family text, n integer) returns uuid language sql immutable as $$
  select ('019f7a00-0000-7000-8000-' || family || lpad(n::text, 9, '0'))::uuid $$;

set local session_replication_role = replica;
insert into identity.people (id, given_name, family_name, status) values
  (pg_temp.id('001', 1), 'Ana', 'Alumna', 'active'), (pg_temp.id('001', 2), 'Bruno', 'Vecino', 'active');
insert into catalog.movements (id, discipline_code, name, normalized_name, content_scope, owner_person_id, status)
values (pg_temp.id('006', 1), 'test_strength', 'Press que eligieron', 'press que eligieron', 'global', null, 'published');

-- Each of them: an import that finished and the session it became, one left staged, and a name.
insert into execution.history_imports (
  id, person_id, source, model_version, discipline_code, timezone, content_sha256, status,
  session_count, set_count, imported_count, committed_at)
select pg_temp.id('010', who), pg_temp.id('001', who), 'hevy_csv', 1, 'strength', 'America/Bogota',
       decode(repeat('a1', 32), 'hex'), 'committed', 1, 3, 1, clock_timestamp()
from generate_series(1, 2) as who;
insert into execution.history_imports (
  id, person_id, source, model_version, discipline_code, timezone, content_sha256, status,
  session_count, set_count)
select pg_temp.id('011', who), pg_temp.id('001', who), 'hevy_csv', 1, 'strength', 'America/Bogota',
       decode(repeat('a2', 32), 'hex'), 'staged', 1, 3
from generate_series(1, 2) as who;
insert into execution.history_import_sessions (import_id, person_id, position, fingerprint, started_local, payload)
select pg_temp.id('011', who), pg_temp.id('001', who), 1, repeat('b', 64), '2026-03-01 07:00',
       '{"title": "Pierna", "exercises": [{"source_name": "My own press"}]}'::jsonb
from generate_series(1, 2) as who;
insert into execution.executed_sessions (
  id, person_id, activity_type_id, result_contract_id, contract_version,
  started_at, ended_at, timezone, requested_level, capture_source)
select pg_temp.id('012', who), pg_temp.id('001', who),
       '019c0000-0000-7000-8000-000000000011', '019c0000-0000-7000-8000-000000000031', 1,
       clock_timestamp() - interval '30 days', clock_timestamp() - interval '30 days' + interval '1 hour',
       'America/Bogota', 'summary', 'import'
from generate_series(1, 2) as who;
insert into execution.imported_sessions (executed_session_id, person_id, import_id, source, fingerprint, source_title)
select pg_temp.id('012', who), pg_temp.id('001', who), pg_temp.id('010', who), 'hevy_csv', repeat('c', 64), 'Pierna'
from generate_series(1, 2) as who;
insert into execution.person_movement_choices (person_id, source, external_name, movement_id)
select pg_temp.id('001', who), 'hevy_csv', 'my own press', pg_temp.id('006', 1)
from generate_series(1, 2) as who;
set local session_replication_role = origin;

-- How many rows of what they brought are left, by table.
create function pg_temp.brought_by(who integer) returns jsonb language sql as $$
  select jsonb_build_object(
    'imports', (select count(*) from execution.history_imports where person_id = pg_temp.id('001', who)),
    'staged_sessions', (select count(*) from execution.history_import_sessions where person_id = pg_temp.id('001', who)),
    'sessions', (select count(*) from execution.imported_sessions where person_id = pg_temp.id('001', who)),
    'choices', (select count(*) from execution.person_movement_choices where person_id = pg_temp.id('001', who))) $$;
select is(pg_temp.brought_by(1), '{"imports": 2, "staged_sessions": 1, "sessions": 1, "choices": 1}'::jsonb,
  'T-PRV-ERASE-06 Ana imported a history, left another half way and said which exercise a name was');

select set_config('app.actor_kind', 'person', true),
       set_config('app.actor_person_id', pg_temp.id('001', 1)::text, true),
       set_config('app.request_id', gen_random_uuid()::text, true);
select lives_ok(
  format($$ select * from identity.erase_my_account(%L, 'a3980000-0000-4000-8000-000000000061',
    '01a39800-0000-7000-8000-000000000761', decode(repeat('ba', 32), 'hex')) $$, pg_temp.id('001', 1)),
  'T-PRV-ERASE-06 she erases an account she brought a history to');
select is(pg_temp.brought_by(1), '{"imports": 0, "staged_sessions": 0, "sessions": 0, "choices": 0}'::jsonb,
  'T-PRV-ERASE-06 nothing of what she brought is left, finished or half way');
select is((select count(*) from execution.executed_sessions where person_id = pg_temp.id('001', 1)), 0::bigint,
  'T-PRV-ERASE-06 nor the session it became');
select is(pg_temp.brought_by(2), '{"imports": 2, "staged_sessions": 1, "sessions": 1, "choices": 1}'::jsonb,
  'T-PRV-ERASE-06 her neighbour keeps what he brought');
select is((select count(*) from catalog.movements where id = pg_temp.id('006', 1)), 1::bigint,
  'T-PRV-ERASE-06 and the catalogue keeps the movement they chose');

select * from finish();
rollback;
