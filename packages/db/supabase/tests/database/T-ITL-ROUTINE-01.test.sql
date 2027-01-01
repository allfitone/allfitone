-- Whoever trains without a professional confirms a proposal over her own routine
-- (ADR-057, decision 10; HU-SP-130; OP-ITL-010).
--
-- Bea trains alone. Her routine «Fuerza» has a press, drawn as a warm-up and four working
-- sets, and a row; it is in the programme she follows, where Monday is already trained, and
-- in another she keeps, which no proposal touches. The service, played by hand, leaves her
-- two proposals about her press: lower the load and the sets, and more repetitions. Dora is
-- somebody else.
begin;

select plan(65);
grant usage on schema extensions to allfit_assistant;

create function pg_temp.id(family text, n integer) returns uuid language sql immutable as $$
  select ('019f7b00-0000-7000-8000-' || family || lpad(n::text, 9, '0'))::uuid $$;

set local session_replication_role = replica;
insert into identity.people (id, given_name, family_name, status) values
  (pg_temp.id('001', 1), 'Bea', 'Sola', 'active'), (pg_temp.id('001', 2), 'Dora', 'Otra', 'active');
insert into catalog.movements (id, discipline_code, name, normalized_name, content_scope, owner_person_id, status) values
  (pg_temp.id('006', 1), 'test_strength', 'Press de la rutina', 'press de la rutina', 'global', null, 'published'),
  (pg_temp.id('006', 2), 'test_strength', 'Remo de la rutina', 'remo de la rutina', 'global', null, 'published');
insert into catalog.units (id, code, dimension, is_canonical, to_canonical_factor)
values (pg_temp.id('006', 9), 'kg', 'mass', true, 1) on conflict (code) do nothing;
set local session_replication_role = origin;

-- As the API asks for a person: who she is, a request, and its role.
create function pg_temp.act(person uuid) returns void language plpgsql as $$
begin
  perform set_config('app.actor_kind', 'person', true), set_config('app.actor_person_id', person::text, true),
          set_config('app.actor_run_id', '', true), set_config('app.actor_org_id', '', true),
          set_config('app.actor_membership_id', '', true), set_config('app.purpose', '', true),
          set_config('app.contract_scope_purpose', '', true), set_config('app.contract_scope_id', '', true),
          set_config('app.contract_scope_token', '', true),
          set_config('app.request_id', gen_random_uuid()::text, true), set_config('role', 'allfit_api', true);
end $$;
-- One command over her own content, as the API sends it; `:receipt` is its key, command and hash.
create function pg_temp.does(who integer, statement text) returns jsonb language plpgsql as $$
declare answer jsonb; said text;
begin
  perform pg_temp.act(pg_temp.id('001', who));
  execute replace(statement, ':receipt',
    'gen_random_uuid(), gen_random_uuid(), decode(md5(random()::text) || md5(random()::text), ''hex'')') into answer;
  perform set_config('role', 'postgres', true);
  return answer;
exception when others then
  get stacked diagnostics said = pg_exception_detail;
  perform set_config('role', 'postgres', true);
  return jsonb_strip_nulls(jsonb_build_object('error', sqlstate, 'detail', nullif(said, '')));
end $$;

-- What Bea wrote, by name: her routines and her programmes.
create temp table mine (name text primary key, id uuid not null);
create function pg_temp.mine(name text) returns uuid language sql as $$ select id from mine where mine.name = $1 $$;
-- She writes a routine and publishes it; answers its version.
create function pg_temp.writes_routine(name text, steps jsonb) returns uuid language plpgsql as $$
declare bea uuid := pg_temp.id('001', 1); made jsonb; saved jsonb; version jsonb;
begin
  made := pg_temp.does(1, format('select (planning.create_my_session_template(%L, %L, %L, :receipt)).template', bea, 'test_strength', name));
  insert into mine values (name, (made ->> 'id')::uuid);
  saved := pg_temp.does(1, format('select (planning.replace_my_session_template_draft(%L, %L, %L, %L, :receipt)).draft',
    bea, made ->> 'id', made -> 'draft' ->> 'etag', (made -> 'draft' -> 'content') || jsonb_build_object('steps', steps)));
  version := pg_temp.does(1, format('select (planning.publish_my_session_template(%L, %L, %L, :receipt)).version',
    bea, made ->> 'id', saved ->> 'etag'));
  return (version ->> 'id')::uuid;
end $$;
-- She composes a programme with no end out of routine versions, one a day, and publishes it; answers its version.
create function pg_temp.composes(name text, days jsonb) returns uuid language plpgsql as $$
declare bea uuid := pg_temp.id('001', 1); made jsonb; draft jsonb; saved jsonb; version jsonb;
begin
  if pg_temp.mine(name) is null then
    made := pg_temp.does(1, format('select (planning.create_my_program(%L, %L, :receipt)).program', bea, name));
    insert into mine values (name, (made ->> 'id')::uuid);
  end if;
  select planning.program_draft_projection(held.id) into draft from planning.program_drafts as held where held.program_id = pg_temp.mine(name);
  saved := pg_temp.does(1, format('select (planning.replace_my_program_draft(%L, %L, %L, %L, :receipt)).draft',
    bea, pg_temp.mine(name), draft ->> 'etag', jsonb_build_object('title', name, 'notes', null, 'repeats_forever', true, 'sessions', (
      select jsonb_agg(jsonb_build_object('position', day.n, 'week', 1, 'day', (day.value ->> 'day')::integer,
        'template_version_id', day.value ->> 'version') order by day.n)
      from jsonb_array_elements(days) with ordinality as day(value, n)))));
  version := pg_temp.does(1, format('select (planning.publish_my_program(%L, %L, %L, :receipt)).version',
    bea, pg_temp.mine(name), saved ->> 'etag'));
  return (version ->> 'id')::uuid;
end $$;
-- She edits her routine by hand: another title, saved as a draft and published if asked.
create function pg_temp.retitles(name text, title text, publish boolean) returns jsonb language plpgsql as $$
declare bea uuid := pg_temp.id('001', 1); draft jsonb; saved jsonb;
begin
  select planning.session_draft_projection(held.id) into draft from planning.session_template_drafts as held where held.template_id = pg_temp.mine(name);
  saved := pg_temp.does(1, format('select (planning.replace_my_session_template_draft(%L, %L, %L, %L, :receipt)).draft',
    bea, pg_temp.mine(name), draft ->> 'etag', (draft -> 'content') || jsonb_build_object('title', title)));
  if not publish or saved ? 'error' then
    return saved;
  end if;
  return pg_temp.does(1, format('select (planning.publish_my_session_template(%L, %L, %L, :receipt)).version',
    bea, pg_temp.mine(name), saved ->> 'etag'));
end $$;

-- Her press, a warm-up and four working sets of eight at 80 kg, and her row, written as three sets of ten.
create function pg_temp.press() returns jsonb language sql as $$
  select jsonb_build_object('position', 1, 'movement_id', pg_temp.id('006', 1), 'target', jsonb_build_object(
    'family', 'strength', 'target_rest_seconds', 120, 'sets', (
      select jsonb_agg(jsonb_build_object('set_order', n, 'kind', case when n = 1 then 'warmup' else 'normal' end,
        'target_reps', case when n = 1 then 15 else 8 end, 'target_load_value', case when n = 1 then 40 else 80 end,
        'target_load_unit_code', 'kg') order by n)
      from generate_series(1, 5) as n))) $$;
create function pg_temp.pull(place integer) returns jsonb language sql as $$
  select jsonb_build_object('position', place, 'movement_id', pg_temp.id('006', 2), 'target', jsonb_build_object(
    'family', 'strength', 'target_sets', 3, 'target_reps', 10, 'target_load_value', 50, 'target_load_unit_code', 'kg')) $$;
select pg_temp.writes_routine('Fuerza', jsonb_build_array(pg_temp.press(), pg_temp.pull(2))) as strength \gset
select pg_temp.writes_routine('Tirón', jsonb_build_array(pg_temp.pull(1))) as pull \gset
select pg_temp.composes('El que sigo', jsonb_build_array(jsonb_build_object('day', 1, 'version', :'strength'), jsonb_build_object('day', 7, 'version', :'strength'))) as followed \gset
select pg_temp.composes('El que guardo', jsonb_build_array(jsonb_build_object('day', 3, 'version', :'strength'), jsonb_build_object('day', 5, 'version', :'pull'))) as kept \gset
select (pg_temp.does(1, format('select to_jsonb(planning.self_assign_program(%L, %L, %L, :receipt, false))', pg_temp.id('001', 1), :'followed', 'UTC')) #>> '{}') as assignment \gset
select planned.id as press_step from planning.planned_steps as planned where planned.template_version_id = :'strength' and planned.position = 1 \gset

-- Monday is trained: a finished session of her press, on her own.
set local session_replication_role = replica;
insert into execution.executed_sessions (
  id, person_id, activity_type_id, result_contract_id, contract_version, is_autonomous, context_relationship_id, context_organization_id,
  started_at, ended_at, timezone, execution_status, validation_status, requested_level, achieved_level, capture_source)
values (pg_temp.id('031', 1), pg_temp.id('001', 1), '019c0000-0000-7000-8000-000000000011', '019c0000-0000-7000-8000-000000000031', 1,
  true, null, null, clock_timestamp() - interval '2 hours', clock_timestamp() - interval '1 hour', 'UTC', 'completed', 'valid', 'detailed', 'detailed', 'manual');
insert into execution.strength_sets (executed_session_id, movement_id, set_order, achieved_reps, load_value, load_unit_code, rpe, kind) values
  (pg_temp.id('031', 1), pg_temp.id('006', 1), 1, 15, 40, 'kg', null, 'warmup'),
  (pg_temp.id('031', 1), pg_temp.id('006', 1), 2, 8, 80, 'kg', 9, 'normal'),
  (pg_temp.id('031', 1), pg_temp.id('006', 1), 3, 6, 80, 'kg', 10, 'normal');
insert into execution.planned_session_executions (planned_session_id, executed_session_id, person_id, attempt_number, is_primary)
select session.id, pg_temp.id('031', 1), pg_temp.id('001', 1), 1, true
from planning.planned_sessions as session where session.assignment_id = :'assignment' and session.program_day = 1;
-- Assigned on a Sunday, both days fall on that same instant: what she trained came before.
update planning.planned_sessions set scheduled_at = scheduled_at - interval '1 day'
where assignment_id = :'assignment' and program_day = 1;
update planning.planned_sessions set status = 'completed' where assignment_id = :'assignment' and program_day = 1;

insert into intelligence.consent_versions (version) values ('2099-06-04');
insert into intelligence.consents (person_id, text_version) values (pg_temp.id('001', 1), '2099-06-04');
insert into intelligence.exposure (level) values ('on');
insert into intelligence.signals (id, subject_person_id, kind, subject_kind, subject_id, rule_version, evidence) values
  (pg_temp.id('011', 1), pg_temp.id('001', 1), 'performance-drop', 'movement', pg_temp.id('006', 1), 1, '{}'),
  (pg_temp.id('011', 2), pg_temp.id('001', 1), 'stalled-progress', 'movement', pg_temp.id('006', 1), 1, '{}');
insert into intelligence.gate_decisions (signal_id, subject_person_id, relationship_id, recipient_membership_id, answer, reason, is_shadow, allowed_at)
select pg_temp.id('011', n), pg_temp.id('001', 1), null, null, 'proposal', 'allowed', false, clock_timestamp() - make_interval(mins => 10 - n)
from generate_series(1, 2) as n;
set local session_replication_role = origin;

-- As the service asks: its role, its kind and the run it holds, kept in `held`.
create temp table held (n integer primary key, run_id uuid, lease_id uuid);
create function pg_temp.assistant(run uuid) returns void language plpgsql as $$
begin
  perform set_config('app.actor_kind', 'assistant', true), set_config('app.actor_person_id', '', true),
          set_config('app.actor_run_id', coalesce(run::text, ''), true),
          set_config('app.request_id', gen_random_uuid()::text, true), set_config('role', 'allfit_assistant', true);
end $$;
-- It takes up the next run and ends it with what it wrote.
create function pg_temp.writes(n integer, changes jsonb) returns text language plpgsql as $$
declare begun record; answer text;
begin
  perform pg_temp.assistant(null);
  select * into begun from intelligence.begin_run('signal-response/2');
  perform pg_temp.assistant(begun.run_id);
  perform intelligence.record_step(begun.run_id, begun.lease_id, 'request', 'final', 900, begun.model, '{"input": 100, "output": 10}', null);
  answer := intelligence.finish_run(begun.run_id, begun.lease_id, 'answered', null, jsonb_build_object(
    'language', 'es', 'message', 'Llevas {q1} semanas igual. Propongo {q2}.', 'for_person', null,
    'figures', '{"q1": {"kind": "count", "value": 3, "of": "weeks"}, "q2": {"kind": "load", "value": 75, "unit": "kg"}}'::jsonb,
    'changes', changes));
  perform set_config('role', 'postgres', true);
  insert into held values (n, begun.run_id, begun.lease_id);
  return answer;
end $$;
create function pg_temp.proposal(n integer) returns intelligence.proposals language sql as $$
  select proposal from intelligence.proposals as proposal where proposal.run_id = (select run_id from held where held.n = proposal.n) $$;
create function pg_temp.said(n integer) returns text language sql as $$
  select concat_ws(' ', proposal.status, proposal.reason) from pg_temp.proposal(n) as proposal where proposal.id is not null $$;
-- A confirmation as the API sends it. A failure answers its code and its detail, and leaves nothing behind.
create function pg_temp.confirms(who integer, n integer, changes jsonb, key integer, body integer default 1, asks_as integer default null)
returns jsonb language plpgsql as $$
declare answer jsonb; said text; target uuid := (select id from pg_temp.proposal(n));
begin
  perform pg_temp.act(pg_temp.id('001', coalesce(asks_as, who)));
  answer := intelligence.confirm_my_proposal(pg_temp.id('001', who), target, changes,
    pg_temp.id('0f3', key), gen_random_uuid(), decode(repeat(lpad(body::text, 2, '0'), 32), 'hex'));
  perform set_config('role', 'postgres', true);
  return answer - 'id' - 'created_at' - 'expires_at' - 'settled_at';
exception when others then
  get stacked diagnostics said = pg_exception_detail;
  perform set_config('role', 'postgres', true);
  return jsonb_strip_nulls(jsonb_build_object('error', sqlstate, 'detail', nullif(said, '')));
end $$;
create function pg_temp.card(n integer) returns jsonb language plpgsql as $$
declare answer jsonb; target uuid := (select id from pg_temp.proposal(n));
begin
  perform pg_temp.act(pg_temp.id('001', 1));
  answer := intelligence.list_my_proposals(pg_temp.id('001', 1));
  perform set_config('role', 'postgres', true);
  return (select card from jsonb_array_elements(answer -> 'proposals') as card where (card ->> 'id')::uuid = target);
end $$;

-- The versions of one of her routines, oldest first.
create function pg_temp.versions(name text) returns uuid[] language sql as $$
  select array_agg(version.id order by version.version_number) from planning.session_template_versions as version
  where version.template_id = pg_temp.mine(name) $$;
-- What a version draws at a step: each set as its kind, its repetitions and its load.
create function pg_temp.draws(version uuid, place integer) returns text[] language sql as $$
  select array_agg(concat(planned.kind, ' ', planned.target_reps, '@', trim_scale(planned.target_load_value)) order by planned.set_order)
  from planning.planned_steps as step join planning.planned_sets as planned on planned.planned_step_id = step.id
  where step.template_version_id = version and step.position = place $$;
-- Whether the draft of a routine says what its latest version says.
create function pg_temp.draft_is_published(name text) returns boolean language sql as $$
  select extensions.digest(convert_to(planning.canonical_session_content(draft.content)::text, 'UTF8'), 'sha256') = (
    select version.content_hash from planning.session_template_versions as version
    where version.template_id = draft.template_id order by version.version_number desc limit 1)
  from planning.session_template_drafts as draft where draft.template_id = pg_temp.mine(name) $$;
-- The latest version of a programme and the routine versions it holds, and what its draft holds.
create function pg_temp.holds(name text) returns text language sql as $$
  select concat('v', latest.version_number, ': ', (
      select string_agg(concat(routine.title, ' v', routine.version_number), ', ' order by composed.position)
      from planning.program_version_sessions as composed
      join planning.session_template_versions as routine on routine.id = composed.template_version_id
      where composed.program_version_id = latest.id), ' | draft: ', (
      select string_agg(concat(routine.title, ' v', routine.version_number), ', ' order by (session ->> 'position')::integer)
      from planning.program_drafts as draft, jsonb_array_elements(draft.content -> 'sessions') as session
      join planning.session_template_versions as routine on routine.id = (session ->> 'template_version_id')::uuid
      where draft.program_id = latest.program_id))
  from planning.program_versions as latest where latest.program_id = pg_temp.mine(name)
  order by latest.version_number desc limit 1 $$;
-- Her week: each day with how it stands and the version of the routine it asks.
create function pg_temp.week() returns text[] language sql as $$
  select array_agg(concat('day ', session.program_day, ' ', session.status, ' v', routine.version_number) order by session.program_day)
  from planning.planned_sessions as session
  join planning.session_template_versions as routine on routine.id = session.template_version_id
  where session.person_id = pg_temp.id('001', 1) $$;
-- What her plan asks at a step today, and how many sets it draws. Read as Bea, whose plan it is.
create function pg_temp.asks(step uuid) returns jsonb language plpgsql as $$
declare answer jsonb;
begin
  perform pg_temp.act(pg_temp.id('001', 1));
  perform set_config('role', 'postgres', true);
  select to_jsonb(asked) - 'drawn' || jsonb_build_object('drawn', jsonb_array_length(asked.drawn)) into answer
  from intelligence.step_prescription((select id from planning.program_assignments where person_id = pg_temp.id('001', 1)), step) as asked;
  return answer;
end $$;
create function pg_temp.events(kind text) returns bigint language sql as $$
  select count(*) from system.outbox_events as event where event.event_type = kind $$;
create function pg_temp.sqlstate(statement text) returns text language plpgsql as $$
begin
  execute statement;
  return 'no error';
exception when others then return sqlstate;
end $$;
\set down '[{"kind": "target_load", "to": 75}, {"kind": "target_sets", "to": 3}]'
\set more '[{"kind": "target_reps", "to": 10}]'

select is(array[pg_temp.writes(1, :'down'), pg_temp.writes(2, :'more')], array['proposal', 'proposal'],
  'T-ITL-ROUTINE-01 two are written for Bea');
select is((select array_agg(concat_ws(' ', proposal.status, proposal.change, (proposal.assignment_id = :'assignment')::text) order by held.n)
           from held cross join lateral pg_temp.proposal(held.n) as proposal),
  array['pending routine true', 'pending routine true'], 'T-ITL-ROUTINE-02 and both wait, over the programme she follows');
select is(array[pg_temp.draws(:'strength', 1)::text, pg_temp.asks(:'press_step')::text],
  array['{"warmup 15@40","normal 8@80","normal 8@80","normal 8@80","normal 8@80"}',
        '{"reps": 8, "sets": 4, "drawn": 5, "load_unit": "kg", "load_value": 80}'],
  'T-ITL-ROUTINE-03 her press is a warm-up and four working sets of eight at 80 kg');
select is(array[pg_temp.holds('El que sigo'), pg_temp.holds('El que guardo'), pg_temp.week()::text],
  array['v1: Fuerza v1, Fuerza v1 | draft: Fuerza v1, Fuerza v1', 'v1: Fuerza v1, Tirón v1 | draft: Fuerza v1, Tirón v1',
        '{"day 1 completed v1","day 7 scheduled v1"}'],
  'T-ITL-ROUTINE-04 two programmes hold that routine, and Monday is trained');
create temp table at_first as select pg_temp.events('planning.session_template_version_published.v1') as routines,
  pg_temp.events('planning.program_version_published.v1') as programmes;

-- ---------------------------------------------------------------------------
-- Who may not
-- ---------------------------------------------------------------------------

select is(array[pg_temp.confirms(2, 1, null, 1) ->> 'error', pg_temp.confirms(1, 1, null, 2, 1, 2) ->> 'error'], array['P0002', '42501'],
  'T-ITL-ROUTINE-RLS-01 Dora finds no proposal of hers to confirm, and cannot ask as Bea');
select is(array[has_function_privilege('allfit_api', 'intelligence.confirm_my_proposal(uuid, uuid, jsonb, uuid, uuid, bytea)', 'execute'),
    has_function_privilege('allfit_assistant', 'intelligence.confirm_my_proposal(uuid, uuid, jsonb, uuid, uuid, bytea)', 'execute'),
    has_function_privilege('allfit_api', 'intelligence.confirm_routine(intelligence.proposals, uuid, jsonb)', 'execute'),
    has_function_privilege('allfit_api', 'planning.revise_my_routine(uuid, uuid, uuid, jsonb, uuid)', 'execute'),
    has_function_privilege('allfit_api', 'planning.hold_my_routine(uuid, uuid, uuid)', 'execute'),
    has_function_privilege('allfit_api', 'planning.publish_session_content(uuid, text, jsonb, uuid, uuid)', 'execute'),
    has_function_privilege('allfit_api', 'planning.adopt_session_version(uuid, uuid, uuid, uuid)', 'execute')],
  array[true, false, false, false, false, false, false],
  'T-ITL-ROUTINE-RLS-02 the API confirms through one function, and reaches none of what it is made of');

savepoint for_a_professional;
set local session_replication_role = replica;
update intelligence.proposals set relationship_id = gen_random_uuid(), recipient_membership_id = gen_random_uuid(),
  change = 'prescription', for_person = 'Bajamos un poco.' where id = (select id from pg_temp.proposal(1));
update intelligence.proposals set status = 'shadow' where id = (select id from pg_temp.proposal(2));
set local session_replication_role = origin;
select is(array[pg_temp.confirms(1, 1, null, 3) ->> 'error', pg_temp.confirms(1, 2, null, 4) ->> 'error'], array['P0002', 'P0002'],
  'T-ITL-ROUTINE-RLS-03 what was written for a professional is not hers to confirm, and nobody confirms one in shadow');
rollback to savepoint for_a_professional;

select is(array[pg_temp.confirms(1, 1, '{"kind": "target_load"}', 5), pg_temp.confirms(1, 1, '[{"kind": "target_reps", "value": 9}]', 6),
    pg_temp.confirms(1, 1, '[{"kind": "target_load", "value": 0}]', 7), pg_temp.confirms(1, 1, '[{"kind": "target_sets", "value": 2.5}]', 8)],
  array['{"error": "22023", "detail": "[\"changes\"]"}'::jsonb, '{"error": "22023", "detail": "[\"changes\"]"}',
        '{"error": "22023", "detail": "[\"changes\"]"}', '{"error": "22023", "detail": "[\"changes\"]"}'],
  'T-ITL-ROUTINE-05 it takes a list of values for the changes it brings, each a number its kind takes');
select is(pg_temp.confirms(1, 1, '[{"kind": "target_load", "value": 80}, {"kind": "target_sets", "value": 4}]', 9),
  '{"error": "22023", "detail": "[\"changes\"]"}'::jsonb, 'T-ITL-ROUTINE-06 and values that leave her routine as it is confirm nothing');
select is(array[pg_temp.said(1), pg_temp.said(2), cardinality(pg_temp.versions('Fuerza'))::text], array['pending', 'pending', '1'],
  'T-ITL-ROUTINE-07 after every refusal both wait and her routine has the version it had');

-- ---------------------------------------------------------------------------
-- What she did is not stepped on
-- ---------------------------------------------------------------------------

savepoint half_written;
select is(pg_temp.retitles('Fuerza', 'Fuerza de lunes', false) ? 'etag', true, 'T-ITL-ROUTINE-08 Bea starts editing her routine and leaves it as a draft');
select is(pg_temp.confirms(1, 1, null, 10), '{"error": "55000", "detail": "unpublished_changes"}'::jsonb,
  'T-ITL-ROUTINE-INT-01 a routine with changes she has not published takes no confirmation');
select is(array[pg_temp.said(1), cardinality(pg_temp.versions('Fuerza'))::text,
    (select draft.content ->> 'title' from planning.session_template_drafts as draft where draft.template_id = pg_temp.mine('Fuerza'))],
  array['pending', '1', 'Fuerza de lunes'], 'T-ITL-ROUTINE-INT-02 the proposal waits, and her draft is as she left it');
rollback to savepoint half_written;

savepoint republished;
select is(pg_temp.retitles('Fuerza', 'Fuerza de lunes', true) ->> 'version_number', '2', 'T-ITL-ROUTINE-09 Bea publishes her routine again by hand');
select is(pg_temp.confirms(1, 1, null, 11), '{"status": "superseded", "reason": "plan_changed", "replayed": false}'::jsonb,
  'T-ITL-ROUTINE-INT-03 confirming finds her routine changed and ends the proposal as superseded');
select is(array[cardinality(pg_temp.versions('Fuerza'))::text, pg_temp.holds('El que sigo'), pg_temp.week()::text],
  array['2', 'v1: Fuerza v1, Fuerza v1 | draft: Fuerza v1, Fuerza v1', '{"day 1 completed v1","day 7 scheduled v1"}'],
  'T-ITL-ROUTINE-INT-04 and it wrote nothing over what she did');
select is(pg_temp.confirms(1, 1, null, 11), '{"status": "superseded", "reason": "plan_changed", "replayed": true}'::jsonb,
  'T-ITL-ROUTINE-IDEM-01 and sent again it answers the same');
select is((select concat_ws(' ', receipt.http_status, receipt.outcome_code) from system.idempotency_keys as receipt
           where receipt.key = pg_temp.id('0f3', 11)), '409 proposal-superseded',
  'T-ITL-ROUTINE-10 its receipt says conflict');
rollback to savepoint republished;

savepoint another_routine;
select pg_temp.composes('El que sigo', jsonb_build_array(jsonb_build_object('day', 1, 'version', :'strength'), jsonb_build_object('day', 7, 'version', :'pull'))) as recomposed \gset
select is(array[pg_temp.does(1, format('select to_jsonb(planning.restate_my_program_assignment(%L, %L, :receipt))', pg_temp.id('001', 1), :'recomposed')) #>> '{}',
    pg_temp.holds('El que sigo')],
  array[:'assignment', 'v2: Fuerza v1, Tirón v1 | draft: Fuerza v1, Tirón v1'],
  'T-ITL-ROUTINE-11 Bea changes a day of her programme by hand, and her assignment follows');
select is(array[pg_temp.confirms(1, 1, null, 12) ->> 'status', pg_temp.holds('El que sigo')],
  array['confirmed', 'v3: Fuerza v2, Tirón v1 | draft: Fuerza v2, Tirón v1'],
  'T-ITL-ROUTINE-INT-05 a programme she changed still takes it, while it holds that routine as it was');
rollback to savepoint another_routine;

savepoint let_go;
select pg_temp.composes('El que sigo', jsonb_build_array(jsonb_build_object('day', 7, 'version', :'pull'))) as recomposed \gset
select is(array[pg_temp.does(1, format('select to_jsonb(planning.restate_my_program_assignment(%L, %L, :receipt))', pg_temp.id('001', 1), :'recomposed')) #>> '{}',
    pg_temp.holds('El que sigo'), pg_temp.said(1)],
  array[:'assignment', 'v2: Tirón v1 | draft: Tirón v1', 'pending'],
  'T-ITL-ROUTINE-12 Bea takes that routine out of the programme she follows, and the proposal still waits');
select is(array[pg_temp.confirms(1, 1, null, 13)::text, cardinality(pg_temp.versions('Fuerza'))::text],
  array['{"reason": "plan_changed", "status": "superseded", "replayed": false}', '1'],
  'T-ITL-ROUTINE-INT-06 a programme that no longer holds the routine supersedes the proposal, and nothing is written');
rollback to savepoint let_go;

savepoint published_again;
select pg_temp.composes('El que sigo', jsonb_build_array(jsonb_build_object('day', 1, 'version', :'strength'), jsonb_build_object('day', 7, 'version', :'strength'),
  jsonb_build_object('day', 4, 'version', :'pull'))) as recomposed \gset
select is(array[pg_temp.holds('El que sigo'), pg_temp.confirms(1, 1, null, 16)::text, cardinality(pg_temp.versions('Fuerza'))::text],
  array['v2: Fuerza v1, Fuerza v1, Tirón v1 | draft: Fuerza v1, Fuerza v1, Tirón v1', '{"reason": "plan_changed", "status": "superseded", "replayed": false}', '1'],
  'T-ITL-ROUTINE-INT-07 a programme she published again and does not follow yet supersedes it: what she trains is not its latest');
rollback to savepoint published_again;

savepoint no_longer_hers_to_train;
set local session_replication_role = replica;
update planning.program_assignments set lifecycle = 'ended' where id = :'assignment';
set local session_replication_role = origin;
select is(array[pg_temp.confirms(1, 1, null, 17)::text, cardinality(pg_temp.versions('Fuerza'))::text],
  array['{"reason": "plan_changed", "status": "superseded", "replayed": false}', '1'],
  'T-ITL-ROUTINE-INT-08 a programme she no longer follows supersedes it');
rollback to savepoint no_longer_hers_to_train;

savepoint put_away;
set local session_replication_role = replica;
update planning.session_templates set status = 'archived' where id = pg_temp.mine('Fuerza');
set local session_replication_role = origin;
select is(array[pg_temp.confirms(1, 1, null, 18)::text, cardinality(pg_temp.versions('Fuerza'))::text],
  array['{"reason": "plan_changed", "status": "superseded", "replayed": false}', '1'],
  'T-ITL-ROUTINE-INT-09 and so does a routine she put away');
rollback to savepoint put_away;

savepoint left_by_a_gym;
set local session_replication_role = replica;
update planning.session_templates set owner_person_id = pg_temp.id('001', 2) where id = pg_temp.mine('Fuerza');
set local session_replication_role = origin;
select is(array[pg_temp.confirms(1, 1, null, 14)::text, pg_temp.said(1)],
  array['{"error": "55000", "detail": "not_own_routine"}', 'pending'],
  'T-ITL-ROUTINE-INT-10 a routine that is not hers takes no confirmation: the proposal can only be dismissed');
rollback to savepoint left_by_a_gym;

savepoint in_a_programme_not_hers;
set local session_replication_role = replica;
update planning.programs set owner_person_id = pg_temp.id('001', 2) where id = pg_temp.mine('El que sigo');
set local session_replication_role = origin;
select is(array[pg_temp.confirms(1, 1, null, 19)::text, pg_temp.said(1), cardinality(pg_temp.versions('Fuerza'))::text],
  array['{"error": "55000", "detail": "not_own_program"}', 'pending', '1'],
  'T-ITL-ROUTINE-INT-11 nor does a programme that is not hers: nobody else''s programme is published for them');
rollback to savepoint in_a_programme_not_hers;

-- ---------------------------------------------------------------------------
-- Only what she may change is proposed to her (TECH-451)
-- ---------------------------------------------------------------------------

savepoint about_her_row;
set local session_replication_role = replica;
insert into intelligence.signals (id, subject_person_id, kind, subject_kind, subject_id, rule_version, evidence) values
  (pg_temp.id('011', 3), pg_temp.id('001', 1), 'performance-drop', 'movement', pg_temp.id('006', 2), 1, '{}');
insert into intelligence.gate_decisions (signal_id, subject_person_id, relationship_id, recipient_membership_id, answer, reason, is_shadow, allowed_at)
values (pg_temp.id('011', 3), pg_temp.id('001', 1), null, null, 'proposal', 'allowed', false, clock_timestamp());
set local session_replication_role = origin;
-- The service drafts about her row: whether its context names a step, and what the run leaves.
create function pg_temp.drafts(changes jsonb) returns text language plpgsql as $$
declare begun record; context jsonb; answer text;
begin
  perform pg_temp.assistant(null);
  select * into begun from intelligence.begin_run('signal-response/2');
  perform pg_temp.assistant(begun.run_id);
  context := intelligence.read_signal(begun.run_id);
  perform intelligence.record_step(begun.run_id, begun.lease_id, 'request', 'final', 900, begun.model, '{"input": 100, "output": 10}', null);
  answer := intelligence.finish_run(begun.run_id, begun.lease_id, 'answered', null, jsonb_build_object(
    'language', 'es', 'message', 'Tu remo bajó en {q1} semanas.', 'for_person', null,
    'figures', '{"q1": {"kind": "count", "value": 2, "of": "weeks"}}'::jsonb, 'changes', changes));
  perform set_config('role', 'postgres', true);
  return concat(case when jsonb_typeof(context -> 'step') = 'object' then 'a step' else 'no step' end, ', ', answer);
end $$;
create function pg_temp.waiting() returns bigint language sql as $$
  select count(*) from intelligence.proposals as proposal
  where proposal.subject_person_id = pg_temp.id('001', 1) and proposal.status = 'pending' $$;
\set lighter '[{"kind": "target_load", "to": 45}]'

savepoint her_own;
select is(array[pg_temp.drafts(:'lighter'), pg_temp.waiting()::text], array['a step, proposal', '3'],
  'T-ITL-ROUTINE-35 over a routine and a programme of her own a change is proposed, as before');
rollback to savepoint her_own;

savepoint a_routine_a_gym_left;
set local session_replication_role = replica;
update planning.session_templates set owner_person_id = pg_temp.id('001', 2) where id = pg_temp.mine('Fuerza');
set local session_replication_role = origin;
savepoint told;
select is(array[pg_temp.drafts('[]'), pg_temp.waiting()::text], array['no step, notice', '2'],
  'T-ITL-ROUTINE-36 over a routine that is not hers the draft sees no step: she is told, and nothing is proposed');
rollback to savepoint told;
select is(array[pg_temp.drafts(:'lighter'), pg_temp.waiting()::text], array['no step, cancelled', '2'],
  'T-ITL-ROUTINE-37 and a change chosen over it leaves nothing');
rollback to savepoint a_routine_a_gym_left;

savepoint a_programme_a_gym_left;
set local session_replication_role = replica;
update planning.programs set owner_person_id = pg_temp.id('001', 2) where id = pg_temp.mine('El que sigo');
set local session_replication_role = origin;
select is(array[pg_temp.drafts('[]'), pg_temp.waiting()::text], array['no step, notice', '2'],
  'T-ITL-ROUTINE-38 nor is one proposed over a programme that is not hers');
rollback to savepoint a_programme_a_gym_left;
rollback to savepoint about_her_row;

-- What already waited over a plan like that ends, and no longer shows as waiting.
select is(array[intelligence.end_waiting_proposals(pg_temp.id('001', 1), 'plan_not_own', null)::text, pg_temp.said(1), pg_temp.said(2)],
  array['0', 'pending', 'pending'], 'T-ITL-ROUTINE-39 nothing that waits over her own routine is ended for whose it is');
savepoint waited_over_a_gym_s;
set local session_replication_role = replica;
update planning.session_templates set owner_person_id = pg_temp.id('001', 2) where id = pg_temp.mine('Fuerza');
set local session_replication_role = origin;
select is(array[intelligence.end_waiting_proposals(pg_temp.id('001', 1), 'plan_not_own', null)::text, pg_temp.said(1), pg_temp.said(2),
                pg_temp.card(1) ->> 'status'],
  array['2', 'cancelled plan_not_own', 'cancelled plan_not_own', 'cancelled'],
  'T-ITL-ROUTINE-40 what waited over a routine that is not hers is cancelled, with its reason');
rollback to savepoint waited_over_a_gym_s;
savepoint waited_in_a_gym_s;
set local session_replication_role = replica;
update planning.programs set owner_person_id = pg_temp.id('001', 2) where id = pg_temp.mine('El que sigo');
set local session_replication_role = origin;
select is(array[intelligence.end_waiting_proposals(pg_temp.id('001', 1), 'plan_not_own', null)::text, pg_temp.said(1)],
  array['2', 'cancelled plan_not_own'], 'T-ITL-ROUTINE-41 and so is what waited over a programme that is not hers');
rollback to savepoint waited_in_a_gym_s;

savepoint overdue;
set local session_replication_role = replica;
update intelligence.proposals set created_at = clock_timestamp() - interval '15 days' where id = (select id from pg_temp.proposal(1));
set local session_replication_role = origin;
select is(pg_temp.confirms(1, 1, null, 15), '{"error": "55000", "detail": "expired"}'::jsonb,
  'T-ITL-ROUTINE-13 one that waited more than fourteen days is not confirmed');
rollback to savepoint overdue;

-- ---------------------------------------------------------------------------
-- With her values
-- ---------------------------------------------------------------------------

savepoint her_values;
select is(pg_temp.confirms(1, 1, '[{"kind": "target_load", "value": 72.5}, {"kind": "target_sets", "value": 6}]', 20) ->> 'status', 'confirmed',
  'T-ITL-ROUTINE-14 Bea confirms with another load, and more sets than she had');
select is(array[pg_temp.draws((pg_temp.versions('Fuerza'))[2], 1)::text, pg_temp.card(1) -> 'changes' #>> '{}'],
  array['{"warmup 15@40","normal 8@72.5","normal 8@72.5","normal 8@72.5","normal 8@72.5","normal 8@72.5","normal 8@72.5"}',
        '[{"to": 75.000, "from": 80.000, "kind": "target_load", "unit": "kg", "confirmed": 72.500}, {"to": 3.000, "from": 4.000, "kind": "target_sets", "unit": null, "confirmed": 6.000}]'],
  'T-ITL-ROUTINE-15 her routine draws what she said, and the card keeps it next to what was proposed');
rollback to savepoint her_values;

savepoint more_reps;
select is(array[pg_temp.confirms(1, 2, null, 21) ->> 'status', pg_temp.draws((pg_temp.versions('Fuerza'))[2], 1)::text],
  array['confirmed', '{"warmup 15@40","normal 10@80","normal 10@80","normal 10@80","normal 10@80"}'],
  'T-ITL-ROUTINE-16 more repetitions change her working sets and leave the warm-up');
rollback to savepoint more_reps;

select is(array[
    planning.with_working_sets('{"family": "strength", "target_sets": 3, "target_reps": 10, "target_load_value": 50, "target_load_unit_code": "kg"}', 'target_load', 47.500),
    planning.with_working_sets('{"family": "strength", "target_sets": 3, "target_reps": 10, "target_load_value": 50, "target_load_unit_code": "kg"}', 'target_sets', 4),
    planning.with_working_sets('{"family": "strength", "target_sets": 3, "target_reps": 10}', 'target_reps', 12),
    planning.with_working_sets('{"family": "strength", "target_sets": 3, "target_reps": 10}', 'target_load', 40),
    planning.with_working_sets('{"family": "endurance", "target_duration_seconds": 600}', 'target_sets', 2)],
  array['{"family": "strength", "target_sets": 3, "target_reps": 10, "target_load_value": 47.5, "target_load_unit_code": "kg"}'::jsonb,
        '{"family": "strength", "target_sets": 4, "target_reps": 10, "target_load_value": 50, "target_load_unit_code": "kg"}',
        '{"family": "strength", "target_sets": 3, "target_reps": 12}', null, null],
  'T-ITL-ROUTINE-17 a step written as so many sets changes in its figures, and a load needs a unit already there');
select is(array[
    planning.with_working_sets('{"family": "strength", "target_sets": 3, "target_reps": 8, "target_load_value": 80, "target_load_unit_code": "kg", "sets": [
      {"set_order": 1, "kind": "warmup", "target_reps": 15}, {"set_order": 2, "kind": "normal", "target_reps": 8, "target_load_value": 80, "target_load_unit_code": "kg"},
      {"set_order": 3, "kind": "normal", "target_reps": 8, "target_load_value": 80, "target_load_unit_code": "kg"}]}', 'target_sets', 1),
    planning.with_working_sets('{"family": "strength", "sets": [{"set_order": 1, "kind": "normal", "target_reps": 8}]}', 'target_load', 40)],
  array['{"family": "strength", "target_load_value": 80, "target_load_unit_code": "kg", "sets": [
      {"set_order": 1, "kind": "warmup", "target_reps": 15}, {"set_order": 2, "kind": "normal", "target_reps": 8, "target_load_value": 80, "target_load_unit_code": "kg"}]}'::jsonb, null],
  'T-ITL-ROUTINE-18 drawn set by set it keeps the warm-up and counts again, and a set with no load takes none');

-- ---------------------------------------------------------------------------
-- As it was written
-- ---------------------------------------------------------------------------

select is(pg_temp.confirms(1, 1, null, 30), '{"status": "confirmed", "reason": null, "replayed": false}'::jsonb,
  'T-ITL-ROUTINE-19 Bea confirms the lower load and the fewer sets as they were written');
select (pg_temp.versions('Fuerza'))[2] as revised \gset
select is(array[cardinality(pg_temp.versions('Fuerza'))::text, pg_temp.draws(:'strength', 1)::text, pg_temp.draws(:'revised', 1)::text,
    pg_temp.draws(:'revised', 2)::text],
  array['2', '{"warmup 15@40","normal 8@80","normal 8@80","normal 8@80","normal 8@80"}',
        '{"warmup 15@40","normal 8@75","normal 8@75","normal 8@75"}', '{"normal 10@50","normal 10@50","normal 10@50"}'],
  'T-ITL-ROUTINE-20 her routine gains a version with three working sets at 75 kg; the one before and her row are as they were');
select is((select array[version.proposal_id = (select id from pg_temp.proposal(1)), version.status = 'published',
                        (select count(*) from planning.session_template_versions as other where other.proposal_id is not null) = 1]
           from planning.session_template_versions as version where version.id = :'revised'),
  array[true, true, true], 'T-ITL-ROUTINE-21 that version says which proposal it came from, and no other does');
select is(array[pg_temp.draft_is_published('Fuerza')::text,
    (select string_agg(concat(one ->> 'kind', ' ', one ->> 'target_reps', '@', one ->> 'target_load_value'), ', ' order by (one ->> 'set_order')::integer)
     from planning.session_template_drafts as draft, jsonb_array_elements(draft.content -> 'steps' -> 0 -> 'target' -> 'sets') as one
     where draft.template_id = pg_temp.mine('Fuerza'))],
  array['true', 'warmup 15@40, normal 8@75, normal 8@75, normal 8@75'],
  'T-ITL-ROUTINE-22 and her draft says the same, so the next edit by hand starts from it');
select is(array[pg_temp.holds('El que sigo'), pg_temp.holds('El que guardo')],
  array['v2: Fuerza v2, Fuerza v2 | draft: Fuerza v2, Fuerza v2', 'v1: Fuerza v1, Tirón v1 | draft: Fuerza v1, Tirón v1'],
  'T-ITL-ROUTINE-23 the programme she follows gains a version with the new one, and the one she keeps is as it was');
select is(array[(select concat('v', version.version_number) from planning.program_assignments as assignment
                 join planning.program_versions as version on version.id = assignment.program_version_id where assignment.id = :'assignment'),
    pg_temp.week()::text],
  array['v2', '{"day 1 completed v1","day 7 scheduled v2"}'],
  'T-ITL-ROUTINE-24 her assignment follows it: what she trained stays, and what is left asks the change');
select is(array[(select to_jsonb(found) - 'planned_step_id' - 'template_version_id' - 'assignment_id' || jsonb_build_object(
                   'of_the_new_version', found.template_version_id = :'revised')
                 from intelligence.current_step(pg_temp.id('001', 1), null, pg_temp.id('006', 1), clock_timestamp()) as found)],
  array['{"sets": 3, "reps": 8, "load_value": 75, "load_unit": "kg", "of_the_new_version": true}'::jsonb],
  'T-ITL-ROUTINE-25 her plan asks three sets of eight at 75 kg, at the step of the new version');

-- Taken on a Sunday, her whole week falls on one instant.
savepoint one_instant;
set local session_replication_role = replica;
update planning.planned_sessions set scheduled_at = now() - interval '1 hour', status = case when program_day = 1 then 'completed' else 'scheduled' end
where assignment_id = :'assignment';
select is((select session.program_day::integer from intelligence.current_step(pg_temp.id('001', 1), null, pg_temp.id('006', 1), clock_timestamp()) as found
           join planning.planned_sessions as session on session.assignment_id = found.assignment_id
            and session.template_version_id = found.template_version_id), 7,
  'T-ITL-ROUTINE-85 with her week on one instant, the step is of what she has not trained');
update planning.planned_sessions set scheduled_at = now() - interval '1 hour', status = case when program_day = 7 then 'completed' else 'scheduled' end
where assignment_id = :'assignment';
select is((select session.program_day::integer from intelligence.current_step(pg_temp.id('001', 1), null, pg_temp.id('006', 1), clock_timestamp()) as found
           join planning.planned_sessions as session on session.assignment_id = found.assignment_id
            and session.template_version_id = found.template_version_id), 1,
  'T-ITL-ROUTINE-86 whichever day that is');
update planning.planned_sessions set scheduled_at = now() - interval '1 hour', status = 'scheduled'
where assignment_id = :'assignment';
select is((select session.program_day::integer from intelligence.current_step(pg_temp.id('001', 1), null, pg_temp.id('006', 1), clock_timestamp()) as found
           join planning.planned_sessions as session on session.assignment_id = found.assignment_id
            and session.template_version_id = found.template_version_id), 7,
  'T-ITL-ROUTINE-87 and with nothing trained, of the latest day');
rollback to savepoint one_instant;
select is(pg_temp.card(1) - 'id' - 'created_at' - 'expires_at' - 'settled_at' - 'sessions' - 'movement' - 'figures' - 'message' - 'language',
  '{"status": "confirmed", "reason": null, "signal_kind": "performance-drop", "change": "routine", "for_person": null, "changes": [
     {"kind": "target_load", "from": 80.000, "to": 75.000, "unit": "kg", "confirmed": 75.000},
     {"kind": "target_sets", "from": 4.000, "to": 3.000, "unit": null, "confirmed": 3.000}], "outcome": null}'::jsonb,
  'T-ITL-ROUTINE-26 the card says it is confirmed, and what entered next to what was proposed');
select is(array[pg_temp.events('planning.session_template_version_published.v1') - (select routines from at_first),
                pg_temp.events('planning.program_version_published.v1') - (select programmes from at_first)],
  array[1::bigint, 1::bigint], 'T-ITL-ROUTINE-27 it is told as publishing by hand is: one routine version and one programme version');

select is(pg_temp.confirms(1, 1, null, 30), '{"status": "confirmed", "reason": null, "replayed": true}'::jsonb,
  'T-ITL-ROUTINE-IDEM-02 confirming again with the same key answers the same');
select is(pg_temp.confirms(1, 1, '[{"kind": "target_load", "value": 60}]', 30, 2) ->> 'error', '23505',
  'T-ITL-ROUTINE-IDEM-03 the same key for another request is refused');
select is(array[cardinality(pg_temp.versions('Fuerza'))::text, pg_temp.holds('El que sigo')],
  array['2', 'v2: Fuerza v2, Fuerza v2 | draft: Fuerza v2, Fuerza v2'], 'T-ITL-ROUTINE-IDEM-04 and the change was made once');
select is(pg_temp.confirms(1, 1, null, 31), '{"error": "55000", "detail": "confirmed"}'::jsonb,
  'T-ITL-ROUTINE-28 with another key it no longer waits');
select is(array[pg_temp.said(2), pg_temp.confirms(1, 2, null, 32)::text, cardinality(pg_temp.versions('Fuerza'))::text],
  array['superseded plan_changed', '{"error": "55000", "detail": "superseded"}', '2'],
  'T-ITL-ROUTINE-INT-12 the other one, written over her routine as it was, was superseded with it and takes no confirmation');

-- ---------------------------------------------------------------------------
-- A version stays as it was published
-- ---------------------------------------------------------------------------

select is(array[
    pg_temp.sqlstate(format('update planning.session_template_versions set title = %L where id = %L', 'Otra', :'revised')),
    pg_temp.sqlstate(format('update planning.session_template_versions set proposal_id = %L where id = %L', (select id from pg_temp.proposal(2)), :'revised')),
    pg_temp.sqlstate(format('update planning.session_template_versions set proposal_id = %L where id = %L', (select id from pg_temp.proposal(2)), :'strength')),
    pg_temp.sqlstate(format('update planning.session_template_versions set proposal_id = null, title = %L where id = %L', 'Otra', :'revised'))],
  array['55000', '55000', '55000', '55000'],
  'T-ITL-ROUTINE-INT-13 a published version is not rewritten, nor given to another proposal');

savepoint withdrawn;
select set_config('app.actor_kind', 'person', true), set_config('app.actor_person_id', pg_temp.id('001', 1)::text, true),
       set_config('app.request_id', gen_random_uuid()::text, true);
select lives_ok(format($$ select intelligence.withdraw_consent(%L, 'f7b00000-0000-4000-8000-000000000001', 'f7b00000-0000-7000-8000-000000000001',
  decode(repeat('d1', 32), 'hex')) $$, pg_temp.id('001', 1)), 'T-ITL-ROUTINE-29 Bea takes back her consent');
select is(array[(select concat_ws(' ', proposal.status, (proposal.message is null)::text) from pg_temp.proposal(1) as proposal),
    (select (version.proposal_id is not null)::text from planning.session_template_versions as version where version.id = :'revised'),
    pg_temp.draws(:'revised', 1)::text],
  array['confirmed true', 'true', '{"warmup 15@40","normal 8@75","normal 8@75","normal 8@75"}'],
  'T-ITL-ROUTINE-30 what was confirmed keeps its row and none of its words, and her routine is as she confirmed it');
rollback to savepoint withdrawn;

savepoint gone;
create temp table before_it as
select to_jsonb(version) - 'proposal_id' as version from planning.session_template_versions as version where version.id = :'revised';
delete from intelligence.proposals where subject_person_id = pg_temp.id('001', 1);
select is(array[(select to_jsonb(version) - 'proposal_id' from planning.session_template_versions as version where version.id = :'revised')
                  = (select version from before_it),
    (select version.proposal_id is null from planning.session_template_versions as version where version.id = :'revised')],
  array[true, true], 'T-ITL-ROUTINE-INT-14 when a proposal is deleted her routine stays as it was, and only the pointer to it goes');
drop table before_it;
rollback to savepoint gone;

-- ---------------------------------------------------------------------------
-- By hand, as before
-- ---------------------------------------------------------------------------

select is(pg_temp.retitles('Fuerza', 'Fuerza de lunes', true) ->> 'version_number', '3',
  'T-ITL-ROUTINE-31 publishing by hand works as it did');
select is(array[(select (version.proposal_id is null)::text from planning.session_template_versions as version
                 where version.template_id = pg_temp.mine('Fuerza') and version.version_number = 3),
    pg_temp.draws((pg_temp.versions('Fuerza'))[3], 1)::text, pg_temp.holds('El que sigo')],
  array['true', '{"warmup 15@40","normal 8@75","normal 8@75","normal 8@75"}', 'v2: Fuerza v2, Fuerza v2 | draft: Fuerza v2, Fuerza v2'],
  'T-ITL-ROUTINE-32 it starts from what she confirmed, points to no proposal, and her programme moves only when she says');

-- ---------------------------------------------------------------------------
-- Her account
-- ---------------------------------------------------------------------------

select set_config('app.actor_kind', 'person', true), set_config('app.actor_person_id', pg_temp.id('001', 1)::text, true),
       set_config('app.request_id', gen_random_uuid()::text, true);
select lives_ok(format($$ select * from identity.erase_my_account(%L, 'f7b00000-0000-4000-8000-000000000002', 'f7b00000-0000-7000-8000-000000000002',
  decode(repeat('d2', 32), 'hex')) $$, pg_temp.id('001', 1)), 'T-ITL-ROUTINE-33 Bea erases her account, with a routine she confirmed a change over');
select is(array[(select count(*) from intelligence.proposals where subject_person_id = pg_temp.id('001', 1)),
                (select count(*) from planning.session_template_versions as version
                 join planning.session_templates as template on template.id = version.template_id
                 where template.author_person_id = pg_temp.id('001', 1) or template.owner_person_id = pg_temp.id('001', 1))],
  array[0::bigint, 0::bigint], 'T-ITL-ROUTINE-34 and none of it is left');

select * from finish();
rollback;
