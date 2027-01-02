-- What the assistant says between two sets (HU-SP-136, HU-STUDIO-096; OP-ITL-030, 031 and
-- 032; TECH-448): what a phone is given to advise with, what is kept of it and who reads it.
--
-- Ana trains at a gym where Camilo is her coach and Dora another coach. Today she trains the
-- gym's plan, and yesterday's session is over. Bea trains alone, in kilograms and in pounds.
begin;

select plan(41);

create function pg_temp.id(family text, n integer) returns uuid language sql immutable as $$
  select ('019f7d00-0000-7000-8000-' || family || lpad(n::text, 9, '0'))::uuid $$;

insert into identity.people (id, given_name, family_name, status) values
  (pg_temp.id('001', 1), 'Ana', 'Alumna', 'active'), (pg_temp.id('001', 2), 'Bea', 'Sola', 'active'),
  (pg_temp.id('001', 11), 'Camilo', 'Coach', 'active'), (pg_temp.id('001', 12), 'Dora', 'Colega', 'active');
insert into organizations.organizations (id, type_code, display_name, responsible_party) values
  (pg_temp.id('002', 1), 'gym', 'Gimnasio del consejo',
   '{"party_kind":"legal_entity","party_name":"Gimnasio del consejo SAS","purpose":"studio_operations"}'),
  (pg_temp.id('002', 2), 'gym', 'Gimnasio de al lado',
   '{"party_kind":"legal_entity","party_name":"Gimnasio de al lado SAS","purpose":"studio_operations"}');
insert into organizations.organization_memberships (id, organization_id, person_id, status) values
  (pg_temp.id('003', 11), pg_temp.id('002', 1), pg_temp.id('001', 11), 'active'),
  (pg_temp.id('003', 12), pg_temp.id('002', 1), pg_temp.id('001', 12), 'active');
insert into organizations.membership_roles (membership_id, role_code) values
  (pg_temp.id('003', 11), 'coach'), (pg_temp.id('003', 12), 'coach');
insert into relationships.service_relationships (id, person_id, organization_id, status, started_at)
values (pg_temp.id('004', 1), pg_temp.id('001', 1), pg_temp.id('002', 1), 'active', clock_timestamp() - interval '200 days');
insert into relationships.relationship_professional_assignments (
  id, relationship_id, person_id, organization_id, membership_id, kind, status)
values (pg_temp.id('005', 11), pg_temp.id('004', 1), pg_temp.id('001', 1), pg_temp.id('002', 1), pg_temp.id('003', 11), 'holder', 'active');
insert into intelligence.exposure (level) values ('internal');
insert into intelligence.consent_versions (version) values ('2099-11-01'), ('2099-10-01');
insert into intelligence.consents (person_id, text_version) values
  (pg_temp.id('001', 1), '2099-11-01'), (pg_temp.id('001', 2), '2099-11-01');

insert into catalog.movements (id, discipline_code, name, normalized_name, content_scope, status)
select pg_temp.id('00e', n), 'test_strength', 'Press de prueba ' || n, 'press de prueba ' || n, 'global', 'published'
from generate_series(1, 3) as n;
create temp table lift as select pg_temp.id('00e', n) as id, 'Press de prueba ' || n as name, n
from generate_series(1, 3) as n;
grant select on lift to allfit_api;
create function pg_temp.lift(which integer) returns uuid language sql as $$ select id from lift where n = which $$;

-- Sessions and what was lifted in them, without the ceremony each has in its own tests.
set local session_replication_role = replica;
insert into privacy.data_grants (person_id, relationship_id, organization_id, scope_definition_id, scope_code,
  consent_event_id, access_level, purpose)
values (pg_temp.id('001', 1), pg_temp.id('004', 1), pg_temp.id('002', 1), extensions.uuid_generate_v7(), 'relationship_training',
  extensions.uuid_generate_v7(), 'read', 'Follow the training');
insert into planning.program_assignments (id, person_id, program_version_id, origin_relationship_id, lifecycle, starts_on, timezone, display_order)
values (pg_temp.id('007', 1), pg_temp.id('001', 1), pg_temp.id('007', 99), pg_temp.id('004', 1), 'active', current_date, 'UTC', 1);
insert into planning.assignment_management_periods (assignment_id, person_id, relationship_id)
values (pg_temp.id('007', 1), pg_temp.id('001', 1), pg_temp.id('004', 1));
insert into planning.planned_sessions (id, person_id, assignment_id, template_version_id, scheduled_at, timezone, week_starts_on, program_day)
values (pg_temp.id('007', 11), pg_temp.id('001', 1), pg_temp.id('007', 1), pg_temp.id('007', 98), now(), 'UTC', date_trunc('week', now())::date, 1);
insert into execution.executed_sessions (
  id, person_id, activity_type_id, result_contract_id, contract_version, is_autonomous, context_relationship_id, context_organization_id,
  started_at, ended_at, timezone, execution_status, validation_status, requested_level, achieved_level, capture_source)
select pg_temp.id('006', one.n), pg_temp.id('001', one.who), '019c0000-0000-7000-8000-000000000011',
  '019c0000-0000-7000-8000-000000000031', 1, one.who <> 1, case when one.who = 1 then pg_temp.id('004', 1) end,
  case when one.who = 1 then pg_temp.id('002', 1) end, now() - one.ago, case when one.over then now() - one.ago + interval '1 hour' end,
  'UTC', (case when one.over then 'completed' else 'in_progress' end)::execution.execution_status, 'valid', 'detailed',
  case when one.over then 'detailed'::catalog.completeness_level end, 'manual'
from (values
  (1, 1, interval '10 minutes', false), (2, 1, interval '20 hours', true), (3, 1, interval '9 days', true),
  (21, 2, interval '10 minutes', false), (22, 2, interval '3 days', true), (23, 2, interval '30 days', true),
  (24, 2, interval '1 day', true)) as one(n, who, ago, over);
insert into execution.planned_session_executions (executed_session_id, person_id, planned_session_id, attempt_number)
values (pg_temp.id('006', 1), pg_temp.id('001', 1), pg_temp.id('007', 11), 1);
insert into execution.session_exercises (executed_session_id, position, movement_id) values
  (pg_temp.id('006', 1), 1, pg_temp.lift(1)),
  (pg_temp.id('006', 21), 1, pg_temp.lift(1)), (pg_temp.id('006', 21), 2, pg_temp.lift(2)), (pg_temp.id('006', 21), 3, pg_temp.lift(1));
insert into execution.strength_sets (executed_session_id, movement_id, set_order, achieved_reps, load_value, load_unit_code, kind)
values
  (pg_temp.id('006', 22), pg_temp.lift(1), 1, 15, 20, 'kg', 'warmup'),
  (pg_temp.id('006', 22), pg_temp.lift(1), 2, 8, 60, 'kg', 'normal'),
  (pg_temp.id('006', 22), pg_temp.lift(1), 3, 9, 60, 'kg', 'to_failure'),
  (pg_temp.id('006', 22), pg_temp.lift(1), 4, 12, 50, 'kg', 'drop'),
  (pg_temp.id('006', 23), pg_temp.lift(1), 1, 5, 154.32, 'lb', 'normal'),
  (pg_temp.id('006', 23), pg_temp.lift(1), 2, 9, 55, 'kg', 'normal'),
  (pg_temp.id('006', 23), pg_temp.lift(1), 3, 11, 50, 'kg', 'normal'),
  -- A session with this exercise written and nothing lifted, and one of another exercise.
  (pg_temp.id('006', 24), pg_temp.lift(1), 1, 10, null, null, 'normal'),
  (pg_temp.id('006', 24), pg_temp.lift(3), 2, 10, 30, 'kg', 'normal');
insert into identity.health_context_claims (id, person_id, context_type, description, body_area, valid_from, valid_to, provenance)
select extensions.uuid_generate_v7(), pg_temp.id('001', 2), said.kind, 'Molestia', said.area,
  now() - interval '20 days', said.over, 'person_declared'
from (values ('pain', 'shoulder', null::timestamptz), ('limitation', 'knee', now() - interval '2 days')) as said(kind, area, over);
set local session_replication_role = origin;

create function pg_temp.asked(who integer, statement text) returns jsonb language plpgsql as $$
declare answer jsonb; said text;
begin
  perform set_config('app.actor_kind', 'person', true), set_config('app.actor_person_id', pg_temp.id('001', who)::text, true),
          set_config('app.actor_run_id', '', true), set_config('app.actor_org_id', '', true),
          set_config('app.actor_membership_id', '', true), set_config('app.purpose', '', true),
          set_config('app.contract_scope_purpose', '', true), set_config('app.contract_scope_id', '', true),
          set_config('app.contract_scope_token', '', true),
          set_config('app.request_id', gen_random_uuid()::text, true), set_config('role', 'allfit_api', true);
  execute statement into answer;
  perform set_config('role', 'postgres', true);
  return answer;
exception when others then
  perform set_config('role', 'postgres', true);
  return jsonb_build_object('error', sqlstate, 'message', sqlerrm);
end $$;
create function pg_temp.reads(who integer, session integer, version text default '2099-11-01', whose integer default null) returns jsonb language sql as $$
  select pg_temp.asked(who, format('select intelligence.read_session_tips(%L, %L, %L)',
    pg_temp.id('001', coalesce(whose, who)), pg_temp.id('006', session), version)) $$;
create function pg_temp.keeps(who integer, session integer, tips jsonb, key integer, version text default '2099-11-01', whose integer default null)
returns jsonb language sql as $$
  select pg_temp.asked(who, format('select intelligence.keep_session_tips(%L, %L, %L, %L, %L, gen_random_uuid(), decode(repeat(''a1'', 32), ''hex''))',
    pg_temp.id('001', coalesce(whose, who)), pg_temp.id('006', session), version, tips, pg_temp.id('0f3', key))) $$;
create function pg_temp.coach(who integer, session integer, gym integer default 1) returns jsonb language sql as $$
  select pg_temp.asked(who, format('select intelligence.list_client_session_tips(%L, %L, %L, %L)',
    pg_temp.id('001', who), pg_temp.id('002', gym), pg_temp.id('001', 1), pg_temp.id('006', session))) $$;
create function pg_temp.tip(extra jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('movement_id', pg_temp.lift(1), 'kind', 'lower', 'after_set', 2, 'load_value', 60,
    'suggested_load_value', 55, 'load_unit_code', 'kg', 'target_reps', 8, 'achieved_reps', 6, 'answer', 'used') || extra $$;

-- ---------------------------------------------------------------------------
-- What a phone is given (OP-ITL-030)
-- ---------------------------------------------------------------------------

select is(pg_temp.reads(2, 21) ->> 'enabled', 'true', 'T-ITL-TIP-01 whoever authorized it is advised');
select is(pg_temp.reads(2, 21) ->> 'managed', 'false', 'T-ITL-TIP-02 and trains by herself');
select is(pg_temp.reads(2, 21) -> 'discomforts', '["shoulder"]'::jsonb,
  'T-ITL-TIP-03 what hurts today is an area, and what stopped hurting is not said');
select is(jsonb_array_length(pg_temp.reads(2, 21) -> 'movements'), 1,
  'T-ITL-TIP-04 an exercise listed twice comes once, and one never lifted does not come');
select is(pg_temp.reads(2, 21) #> '{movements,0,last_sets}',
  '[{"load_value":60.00,"load_unit_code":"kg","reps":8},{"load_value":60.00,"load_unit_code":"kg","reps":9}]'::jsonb,
  'T-ITL-TIP-05 last time is the last one with a load: no warmup, no drop set');
select is((pg_temp.reads(2, 21) #>> '{movements,0,last_trained_at}')::timestamptz::date, (now() - interval '3 days')::date,
  'T-ITL-TIP-06 and says when it was');
select is(pg_temp.reads(2, 21) #> '{movements,0,best_sets}',
  '[{"load_kg":70.00,"reps":5},{"load_kg":60.00,"reps":9},{"load_kg":50.00,"reps":11}]'::jsonb,
  'T-ITL-TIP-07 her best sets are in kilograms, without the load a heavier one matched');
select is(pg_temp.reads(1, 1) ->> 'managed', 'true', 'T-ITL-TIP-08 a plan her gym manages is said to be managed');
select is(pg_temp.reads(1, 1) -> 'movements', '[]'::jsonb, 'T-ITL-TIP-09 a first time brings no history');

select is(pg_temp.reads(2, 21, '2099-10-01'),
  '{"enabled":false,"managed":false,"discomforts":[],"movements":[]}'::jsonb,
  'T-ITL-TIP-10 without the consent in force nothing of hers is read');
insert into intelligence.settings (person_id, level) values (pg_temp.id('001', 2), 'off');
select is(pg_temp.reads(2, 21) ->> 'enabled', 'false', 'T-ITL-TIP-11 nor with the assistant turned off');
update intelligence.settings set level = 'flags' where person_id = pg_temp.id('001', 2);
select is(pg_temp.reads(2, 21) ->> 'enabled', 'true', 'T-ITL-TIP-12 being told only is being advised too');
insert into intelligence.settings (organization_id, level) values (pg_temp.id('002', 2), 'off');
select is(pg_temp.reads(1, 1) ->> 'enabled', 'true', 'T-ITL-TIP-13 what another gym chose says nothing of her');
insert into intelligence.settings (organization_id, level) values (pg_temp.id('002', 1), 'off');
select is(pg_temp.reads(1, 1) ->> 'enabled', 'false', 'T-ITL-TIP-14 her gym turned it off, so its plan is trained without it');
delete from intelligence.settings where organization_id = pg_temp.id('002', 1);
insert into intelligence.settings (membership_id, level) values (pg_temp.id('003', 12), 'off');
select is(pg_temp.reads(1, 1) ->> 'enabled', 'true', 'T-ITL-TIP-15 a colleague who does not attend her decides nothing');
insert into intelligence.settings (membership_id, level) values (pg_temp.id('003', 11), 'off');
select is(pg_temp.reads(1, 1) ->> 'enabled', 'false', 'T-ITL-TIP-16 and her own coach does');
delete from intelligence.settings where membership_id is not null;
insert into intelligence.exposure (level, set_at) values ('off', clock_timestamp() + interval '1 second');
select is(pg_temp.reads(2, 21) ->> 'enabled', 'false', 'T-ITL-TIP-17 with the assistant off for everybody, nobody is advised');
insert into intelligence.exposure (level, set_at) values ('internal', clock_timestamp() + interval '2 seconds');

select is(pg_temp.reads(1, 21) ->> 'error', 'P0002', 'T-ITL-TIP-18 the session of somebody else does not exist');
select is(pg_temp.reads(1, 21, '2099-11-01', 2) ->> 'error', '42501', 'T-ITL-TIP-19 and nobody asks as somebody else');
select is(pg_temp.reads(2, 22) ->> 'error', 'P0002', 'T-ITL-TIP-20 a session that is over is not advised');

-- ---------------------------------------------------------------------------
-- What is kept (OP-ITL-031)
-- ---------------------------------------------------------------------------

select is(pg_temp.keeps(1, 1, jsonb_build_array(pg_temp.tip(), pg_temp.tip('{"kind":"record","suggested_load_value":null,"answer":null,"after_set":3}')), 1),
  '{"replayed":false}'::jsonb, 'T-ITL-TIP-21 what was advised is kept with the session');
select is((select array_agg(kind || ':' || coalesce(answer, '-') order by position) from intelligence.session_tips
  where executed_session_id = pg_temp.id('006', 1)), array['lower:used', 'record:-'], 'T-ITL-TIP-22 in its order, with what she answered');
select is(pg_temp.keeps(1, 1, '[]', 1), '{"replayed":true}'::jsonb, 'T-ITL-TIP-23 the same command again changes nothing');
select is(pg_temp.keeps(1, 1, jsonb_build_array(pg_temp.tip('{"answer":"kept"}')), 2), '{"replayed":false}'::jsonb,
  'T-ITL-TIP-24 a later save');
select is((select array_agg(kind || ':' || answer) from intelligence.session_tips where executed_session_id = pg_temp.id('006', 1)),
  array['lower:kept'], 'T-ITL-TIP-25 replaces the whole list');
select is(pg_temp.keeps(1, 2, jsonb_build_array(pg_temp.tip()), 3), '{"replayed":false}'::jsonb,
  'T-ITL-TIP-26 the last save may land after the session ended');
select is(pg_temp.keeps(1, 3, jsonb_build_array(pg_temp.tip()), 4) ->> 'error', 'P0002', 'T-ITL-TIP-27 and not nine days later');
select is(pg_temp.keeps(1, 21, jsonb_build_array(pg_temp.tip()), 5) ->> 'error', 'P0002', 'T-ITL-TIP-28 nor on the session of somebody else');
select is(pg_temp.keeps(1, 1, jsonb_build_array(pg_temp.tip()), 6, '2099-10-01') ->> 'error', 'AF432', 'T-ITL-TIP-29 nothing is kept without her consent');
select is(array[
    pg_temp.keeps(1, 1, jsonb_build_array(pg_temp.tip('{"suggested_load_value":65}')), 7) ->> 'error',
    pg_temp.keeps(1, 1, jsonb_build_array(pg_temp.tip('{"kind":"raise"}')), 8) ->> 'error',
    pg_temp.keeps(1, 1, jsonb_build_array(pg_temp.tip('{"kind":"raise","suggested_load_value":null,"answer":null}')), 9) ->> 'error',
    pg_temp.keeps(1, 1, jsonb_build_array(pg_temp.tip('{"kind":"hold"}')), 10) ->> 'error'],
  array['23514', '23514', '23514', '23514'], 'T-ITL-TIP-30 lowering goes down, raising goes up, and holding moves nothing');

select is(pg_temp.keeps(1, 1, jsonb_build_array(
    pg_temp.tip('{"kind":"aim","after_set":0,"suggested_load_value":null,"target_reps":null,"achieved_reps":null,"answer":null}'),
    pg_temp.tip('{"kind":"improved","after_set":1,"suggested_load_value":null,"target_reps":null,"achieved_reps":11,"answer":null}')), 13),
  '{"replayed":false}'::jsonb, 'T-ITL-TIP-40 what to aim for before a set, and the good news after it, are kept');
select is(array[
    pg_temp.keeps(1, 1, jsonb_build_array(pg_temp.tip('{"kind":"aim"}')), 14) ->> 'error',
    pg_temp.keeps(1, 1, jsonb_build_array(pg_temp.tip('{"kind":"improved"}')), 15) ->> 'error',
    pg_temp.keeps(1, 1, jsonb_build_array(pg_temp.tip('{"kind":"improved","suggested_load_value":null}')), 16) ->> 'error',
    pg_temp.keeps(1, 1, jsonb_build_array(pg_temp.tip('{"kind":"faster","suggested_load_value":null,"answer":null}')), 17) ->> 'error'],
  array['23514', '23514', '23514', '23514'], 'T-ITL-TIP-41 neither moves a load or takes an answer, and no other kind is');

-- ---------------------------------------------------------------------------
-- What her coach reads (OP-ITL-032)
-- ---------------------------------------------------------------------------

select is(pg_temp.coach(11, 2) -> 'tips',
  jsonb_build_array(pg_temp.tip() || jsonb_build_object('movement_name', (select name from lift where n = 1), 'load_value', 60.00, 'suggested_load_value', 55.00)),
  'T-ITL-TIP-31 her coach reads what was advised in a session she shares, and what she did with it');
select is(pg_temp.coach(12, 2) ->> 'error', 'P0002', 'T-ITL-TIP-32 a coach who does not attend her finds nothing');
select is(pg_temp.coach(11, 1) ->> 'error', 'P0002', 'T-ITL-TIP-33 nor does hers while the session goes on');
set local session_replication_role = replica;
update privacy.data_grants set status = 'revoked', revoked_at = clock_timestamp() where person_id = pg_temp.id('001', 1);
set local session_replication_role = origin;
select is(pg_temp.coach(11, 2) ->> 'outcome', 'scope_required', 'T-ITL-TIP-34 once she stops sharing her training it is closed');

-- ---------------------------------------------------------------------------
-- What ends them, and who may touch them
-- ---------------------------------------------------------------------------

select ok(not has_table_privilege('allfit_api', 'intelligence.session_tips', 'select')
  and not has_table_privilege('allfit_api', 'intelligence.session_tips', 'insert')
  and not has_table_privilege('allfit_assistant', 'intelligence.session_tips', 'select'),
  'T-ITL-TIP-35 the table is reached only through its functions');
select ok((select relrowsecurity and relforcerowsecurity from pg_class where oid = 'intelligence.session_tips'::regclass),
  'T-ITL-TIP-36 with row security forced');
select is(pg_temp.keeps(2, 21, jsonb_build_array(pg_temp.tip()), 11), '{"replayed":false}'::jsonb, 'T-ITL-TIP-37 Bea keeps one too');
select pg_temp.asked(1, format('select to_jsonb(done) from intelligence.withdraw_consent(%L, %L, gen_random_uuid(), decode(repeat(''a2'', 32), ''hex'')) as done',
  pg_temp.id('001', 1), pg_temp.id('0f3', 12))) \gset gone_
select is((select array_agg(distinct person_id) from intelligence.session_tips), array[pg_temp.id('001', 2)],
  'T-ITL-TIP-38 taking the consent back takes hers, and nobody else''s');
set local session_replication_role = replica;
update intelligence.session_tips set created_at = clock_timestamp() - interval '13 months';
set local session_replication_role = origin;
select set_config('app.actor_kind', 'assistant', true), set_config('app.actor_person_id', '', true) \gset sys_
select intelligence.purge() \gset
select is((select count(*)::integer from intelligence.session_tips), 0, 'T-ITL-TIP-39 and at twelve months the purge takes the rest');

select * from finish();
rollback;
