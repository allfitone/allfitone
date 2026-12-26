-- The assistant hears a history that is brought (ADR-057, decision 2; TECH-453).
--
-- 1 consented and then brings her training from another app: three sessions, the last one
-- eight days ago. 2 brings hers and never consented. 3 consented and brings a history long
-- enough to enter in two calls.
--
-- An import that ends committed having brought something leaves one event, and none for
-- its sessions. Who consented is looked at after the ten quiet minutes, and her day moves
-- to where she is.
--
-- Written before the migration, and seen to fail.
begin;

select plan(16);
grant usage on schema extensions to allfit_assistant;

create function pg_temp.person(n integer) returns uuid language sql immutable as $$
  select ('019f9d00-0000-7000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
insert into identity.people (id, given_name, family_name, status)
select pg_temp.person(n), 'Persona', n::text, 'active' from generate_series(1, 3) as n;
insert into intelligence.consent_versions (version) values ('2099-09-01');

create function pg_temp.act(n integer) returns void language sql as $$
  select set_config('app.actor_kind', 'person', true), set_config('app.actor_person_id', pg_temp.person(n)::text, true),
         set_config('app.request_id', extensions.uuid_generate_v7()::text, true);
$$;
create function pg_temp.assist() returns void language sql as $$
  select set_config('app.actor_kind', 'assistant', true), set_config('app.actor_person_id', '', true),
         set_config('app.actor_run_id', '', true);
$$;
-- So many sessions of one exercise the catalogue does not know, a day apart, the last one
-- so many days ago where she lives.
create function pg_temp.history(letter text, sessions integer, ago integer) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object(
           'fingerprint', lpad(to_hex(n), 64, letter), 'title', 'Day ' || n,
           'started_local', to_char(day.last - (sessions - n), 'YYYY-MM-DD') || 'T09:00',
           'ended_local', to_char(day.last - (sessions - n), 'YYYY-MM-DD') || 'T10:00', 'description', null,
           'exercises', '[{"position":1,"source_name":"Mystery Move","note":null,"superset_group":null,
                           "sets":[{"order":1,"kind":"normal","load_kg":20,"reps":10,"rpe":null}]}]'::jsonb)
         order by n)
  from generate_series(1, sessions) as n,
       (select (clock_timestamp() at time zone 'America/Bogota')::date - ago as last) as day
$$;
create function pg_temp.staged(n integer, sha text, sessions jsonb, command integer) returns uuid language sql as $$
  select (execution.stage_history_import(
    pg_temp.person(n), 'hevy_csv', 1, 'test_strength', 'America/Bogota',
    decode(repeat(sha, 32), 'hex'), sessions, '[]'::jsonb,
    ('f9d00000-0000-4000-8000-' || lpad(command::text, 12, '0'))::uuid,
    ('019f9d00-0000-7000-8000-' || lpad((1000 + command)::text, 12, '0'))::uuid,
    decode(repeat(sha, 32), 'hex')) ->> 'id')::uuid
$$;
create function pg_temp.committed(n integer, import uuid, command integer) returns jsonb language sql as $$
  select execution.commit_history_import(
    pg_temp.person(n), import, 'America/Bogota', '[]'::jsonb,
    ('f9d00000-0000-4000-8000-' || lpad(command::text, 12, '0'))::uuid,
    ('019f9d00-0000-7000-8000-' || lpad((1000 + command)::text, 12, '0'))::uuid,
    extensions.digest('commit' || command, 'sha256'))
$$;
create function pg_temp.announced(import uuid) returns integer language sql as $$
  select count(*)::integer from system.outbox_events
  where event_type = 'execution.history_imported.v1' and aggregate_type = 'history_import' and aggregate_id = import $$;
create function pg_temp.waiting(n integer) returns integer language sql as $$
  select count(*)::integer from intelligence.inbox
  where subject_person_id = pg_temp.person(n) and event_type = 'execution.history_imported.v1' $$;
create function pg_temp.zone(n integer) returns text language sql as $$
  select timezone from intelligence.subject_state where person_id = pg_temp.person(n) $$;
-- As the service runs them.
create function pg_temp.sweep() returns jsonb language plpgsql as $$
declare answer jsonb;
begin
  perform pg_temp.assist();
  perform set_config('role', 'allfit_assistant', true);
  select to_jsonb(row) - array['proposals', 'notices', 'silenced'] into answer from intelligence.sweep_next() as row;
  perform set_config('role', 'postgres', true);
  return answer;
end
$$;
create function pg_temp.hear() returns jsonb language plpgsql as $$
declare answer jsonb; claim uuid;
begin
  perform pg_temp.assist();
  perform set_config('role', 'allfit_assistant', true);
  select claim_id into claim from intelligence.claim_subject();
  select to_jsonb(row) - array['proposals', 'notices', 'silenced'] into answer from intelligence.evaluate_claim(claim) as row;
  if claim is not null then answer := answer || jsonb_build_object('settled', intelligence.settle_claim(claim)); end if;
  perform set_config('role', 'postgres', true);
  return answer;
end
$$;

insert into intelligence.consents (person_id, text_version)
select pg_temp.person(n), '2099-09-01' from unnest(array[1, 3]) as n;
insert into intelligence.exposure (level) values ('shadow');

-- Both are looked at before they wrote anything, so their day is the UTC it falls back on.
select pg_temp.sweep(), pg_temp.sweep();

-- ---------------------------------------------------------------------------
-- She brings her history
-- ---------------------------------------------------------------------------

select pg_temp.act(1);
select pg_temp.staged(1, 'a1', pg_temp.history('a', 3, 8), 1) as first \gset
select pg_temp.committed(1, :'first', 2);

select is(pg_temp.announced(:'first'), 1, 'T-ITL-EVENT-25 an import that brought sessions leaves one event');
select is(
  (select payload from system.outbox_events where event_type = 'execution.history_imported.v1' and aggregate_id = :'first'),
  (select jsonb_build_object('history_import_id', import.id, 'person_id', import.person_id,
     'committed_at', import.committed_at, 'timezone', 'America/Bogota')
   from execution.history_imports as import where import.id = :'first'),
  'T-ITL-EVENT-26 with identifiers, the instant and the zone, and nothing of what she lifted');
select is(
  (select count(*)::integer from system.outbox_events
   where aggregate_type = 'executed_session' and payload ->> 'person_id' = pg_temp.person(1)::text),
  0, 'T-ITL-EVENT-27 and its sessions, which did not happen now, leave none');
select is(pg_temp.waiting(1), 1, 'T-ITL-INBOX-55 the import of who consented waits in her inbox, once');
select is(pg_temp.zone(1), 'America/Bogota', 'T-ITL-INBOX-56 and her day moves at once to where she is');

select pg_temp.committed(1, :'first', 2);
select is(pg_temp.announced(:'first'), 1, 'T-ITL-EVENT-28 a retry of the commit announces nothing more');

select pg_temp.staged(1, 'a2', pg_temp.history('a', 3, 8), 3) as again \gset
select pg_temp.committed(1, :'again', 4);
select is(pg_temp.announced(:'again'), 0, 'T-ITL-EVENT-29 a file that brings nothing new says nothing');

select is((select count(*)::integer from intelligence.signals where subject_person_id = pg_temp.person(1)), 0,
  'T-ITL-SIGNAL-85 within the ten minutes nothing of it is measured');
update intelligence.inbox set run_after = clock_timestamp() - interval '1 minute' where settled_at is null;
select is(pg_temp.hear(), '{"opened":1,"closed":0,"settled":1}'::jsonb,
  'T-ITL-SIGNAL-86 when the quiet ends, what her history holds opens');
select is(
  (select array_agg(kind order by kind) from intelligence.signals
   where subject_person_id = pg_temp.person(1) and closed_at is null),
  array['missed-sessions'], 'T-ITL-SIGNAL-87 a week without training, as her history says');

-- ---------------------------------------------------------------------------
-- Who never consented, and a history that enters in two calls
-- ---------------------------------------------------------------------------

select pg_temp.act(2);
select pg_temp.staged(2, 'b1', pg_temp.history('b', 3, 8), 5) as unheard \gset
select pg_temp.committed(2, :'unheard', 6);
select is(pg_temp.announced(:'unheard'), 1, 'T-ITL-EVENT-30 the import of who never consented is announced all the same');
select is(pg_temp.waiting(2) + (select count(*)::integer from intelligence.subject_state where person_id = pg_temp.person(2)), 0,
  'T-ITL-INBOX-57 and nothing of hers waits, nor is her day kept');

select pg_temp.act(3);
select pg_temp.staged(3, 'c1', pg_temp.history('c', 30, 40), 7) as long \gset
select pg_temp.committed(3, :'long', 8) ->> 'status' as half \gset
select is(jsonb_build_array(:'half', pg_temp.announced(:'long')), '["committing",0]'::jsonb,
  'T-ITL-EVENT-31 a long history says nothing while it is entering');
select pg_temp.committed(3, :'long', 9) ->> 'status' as whole \gset
select is(jsonb_build_array(:'whole', pg_temp.announced(:'long')), '["committed",1]'::jsonb,
  'T-ITL-EVENT-32 and is announced once, when its last call ends');
select is(pg_temp.waiting(3), 1, 'T-ITL-INBOX-58 so it waits once in her inbox');

select pg_temp.act(1);
select from execution.undo_history_import(pg_temp.person(1), :'first',
  'f9d00000-0000-4000-8000-000000000010', '019f9d00-0000-7000-8000-000000001010', extensions.digest('undo10', 'sha256'));
select is(pg_temp.announced(:'first'), 1, 'T-ITL-EVENT-33 undoing it does not announce the import again');

select * from finish();
rollback;
