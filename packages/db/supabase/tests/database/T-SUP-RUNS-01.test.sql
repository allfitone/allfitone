-- T-SUP-RUNS-01 — the Backoffice reads what the assistant did and wrote in shadow (`HU-BO-039`).
--
-- Fourteen days of runs, what the phase asks of them, and the last texts kept in shadow. A text
-- leaves without its person, and reading it leaves a line in her access log.
--
-- Runs are written by hand here, with keys switched off: how a run comes to be is T-ITL-RUN-01.
-- A database that already has runs would be counted too, so this one starts without any.

begin;

select plan(40);

create function pg_temp.id(n integer) returns uuid language sql immutable as $$
  select ('019f6200-0000-7000-8000-' || lpad(n::text, 12, '0'))::uuid
$$;
create function pg_temp.today() returns date language sql as $$
  select (clock_timestamp() at time zone 'America/Bogota')::date
$$;
-- Early in the day of Bogotá `back` days ago, so that today's is never in the future.
create function pg_temp.at(back integer, n integer default 0) returns timestamptz language sql as $$
  select (pg_temp.today() - back)::timestamp at time zone 'America/Bogota' + make_interval(secs => n)
$$;

-- The team: 1 and 2 are the administrators of the ceremony, 3 is the one who reads, 4 is nobody.
-- Ana (5) trains with a professional and Bea (6) alone.
insert into identity.people (id, given_name, family_name, status)
select pg_temp.id(n), 'Equipo', n::text, 'active' from generate_series(1, 6) as n;

insert into identity.access_accounts (id, provider, issuer, subject, person_id)
values
  (pg_temp.id(11), 'workos', 'https://issuer.test', 'one_runs', null),
  (pg_temp.id(12), 'workos', 'https://issuer.test', 'two_runs', null),
  (pg_temp.id(13), 'workos', 'https://issuer.test', 'three_runs', pg_temp.id(3)),
  (pg_temp.id(14), 'workos', 'https://issuer.test', 'four_runs', pg_temp.id(4));

select support.bootstrap_backoffice_administrators(
  pg_temp.id(1), 'one_runs', pg_temp.id(2), 'two_runs',
  'https://issuer.test', clock_timestamp() + interval '30 days', 'CEREMONY-SUP-RUNS-01');

insert into identity.access_sessions (
  id, access_account_id, provider_session_id, surface, token_hash, token_ciphertext,
  access_token_expires_at, assurance_level, authentication_method,
  assurance_verified_at, last_activity_at, absolute_expires_at)
select pg_temp.id(20 + n), pg_temp.id(10 + n), 'sid_runs_' || n, 'backoffice', decode(repeat('d' || n, 32), 'hex'),
  'v1.runs' || n, clock_timestamp() + interval '5 minutes', 2, 'password_totp',
  clock_timestamp(), clock_timestamp(), clock_timestamp() + interval '8 hours'
from unnest(array[1, 3, 4]) as n;

select support.assign_platform_role(
  pg_temp.id(1), pg_temp.id(21), pg_temp.id(3), 'allfit_admin',
  '019f6200-0000-7000-8000-000000000103', '019f6200-0000-7000-8000-000000000203', decode(repeat('72', 32), 'hex'));

select set_config('app.actor_kind', 'support', true), set_config('app.actor_person_id', pg_temp.id(3)::text, true);

set local session_replication_role = replica;
delete from intelligence.proposal_changes;
delete from intelligence.proposals;
delete from intelligence.notices;
delete from intelligence.run_steps;
delete from intelligence.runs where capability = 'signal-response';
set local session_replication_role = origin;

create function pg_temp.read_it() returns jsonb language sql as $$
  select support.read_assistant_runs(pg_temp.id(3), pg_temp.id(23))
$$;
create function pg_temp.text_of(p_id integer) returns jsonb language sql as $$
  select entry from jsonb_array_elements(pg_temp.read_it() -> 'texts') as entry where entry ->> 'id' = pg_temp.id(p_id)::text
$$;
create function pg_temp.logged() returns bigint language sql as $$
  select count(*) from privacy.access_events where purpose = 'assistant_shadow_review'
$$;

-- A run that ended `back` days ago. An attended one is Ana's, for her professional.
create function pg_temp.ran(n integer, back integer, p_outcome text, p_reason text default null,
  attended boolean default false, p_capability text default 'signal-response') returns uuid
language sql as $$
  insert into intelligence.runs (id, capability, actor_person_id, subject_person_id, contract, week_starts_on,
    started_at, finished_at, outcome, model, relationship_id, recipient_membership_id, asked_for, is_shadow,
    attempt, outcome_reason)
  select pg_temp.id(100 + n), p_capability, case when p_capability = 'weekly-summary' then pg_temp.id(6) end,
    pg_temp.id(case when attended then 5 else 6 end),
    p_capability || '/1', case when p_capability = 'weekly-summary' then date_trunc('week', pg_temp.today())::date end,
    pg_temp.at(back, n), case when p_outcome is not null then pg_temp.at(back, n + 5) end, p_outcome,
    case when p_outcome = 'answered' then 'bedrock/us.anthropic.claude-sonnet-4-6' end,
    case when attended then pg_temp.id(40) end, case when attended then pg_temp.id(41) end,
    case when p_capability = 'signal-response' then 'proposal' end,
    case when p_capability = 'signal-response' then true end, 1, p_reason
  returning id
$$;
-- A request of that run to a model, in the order given.
create function pg_temp.asked(n integer, p_position integer, p_outcome text, p_cost bigint) returns void
language sql as $$
  insert into intelligence.run_steps (run_id, position, subject_person_id, attempt, kind, outcome, model,
    cost_micro_usd, duration_ms, finished_at)
  select run.id, p_position, run.subject_person_id, 1, 'request', p_outcome,
    'bedrock/us.anthropic.claude-sonnet-4-6', p_cost, 900, run.finished_at
  from intelligence.runs as run where run.id = pg_temp.id(100 + n)
$$;
create function pg_temp.proposed(n integer, p_status text default 'shadow') returns void language sql as $$
  insert into intelligence.proposals (id, run_id, subject_person_id, relationship_id, recipient_membership_id,
    signal_kind, movement_id, change, assignment_id, status, language, message, for_person, figures, created_at)
  select pg_temp.id(200 + n), run.id, run.subject_person_id, run.relationship_id, run.recipient_membership_id,
    'stalled-progress', pg_temp.id(51), case when run.relationship_id is null then 'routine' else 'prescription' end,
    pg_temp.id(60), p_status, 'es', '{person} no mejora en {m1}. Propongo {q1} esta semana.',
    case when run.relationship_id is not null then 'Esta semana bajamos la carga en {m1}.' end,
    '{"q1": {"kind": "load", "value": 75, "unit": "kg"}}', run.finished_at
  from intelligence.runs as run where run.id = pg_temp.id(100 + n)
$$;
create function pg_temp.noticed(n integer, p_by text, p_movement integer default null, p_shadow boolean default true)
returns void language sql as $$
  insert into intelligence.notices (id, run_id, subject_person_id, relationship_id, recipient_membership_id,
    signal_kind, movement_id, written_by, language, message, figures, is_shadow, created_at)
  select pg_temp.id(300 + n), run.id, run.subject_person_id, run.relationship_id, run.recipient_membership_id,
    case when p_movement is null then 'missed-sessions' else 'stalled-progress' end,
    case when p_movement is not null then pg_temp.id(p_movement) end, p_by, 'es',
    'Llevas {q1} semanas sin mejorar.', '{"q1": {"kind": "count", "value": 3, "of": "weeks"}}', p_shadow,
    run.finished_at
  from intelligence.runs as run where run.id = pg_temp.id(100 + n)
$$;

-- ---------------------------------------------------------------------------
-- Who reads
-- ---------------------------------------------------------------------------

select throws_ok(
  $$ select support.read_assistant_runs(pg_temp.id(4), pg_temp.id(24)) $$, '42501', null,
  'T-SUP-RUNS-01 somebody without the duty does not read it');
select throws_ok(
  $$ select support.read_assistant_runs(pg_temp.id(3), pg_temp.id(24)) $$, '42501', null,
  'T-SUP-RUNS-02 nor with the session of another');
select ok(not has_function_privilege('allfit_assistant', 'support.read_assistant_runs(uuid, uuid)', 'execute')
  and not has_function_privilege('public', 'support.read_assistant_runs(uuid, uuid)', 'execute')
  and has_function_privilege('allfit_api', 'support.read_assistant_runs(uuid, uuid)', 'execute'),
  'T-SUP-RUNS-03 only the API executes it');

-- ---------------------------------------------------------------------------
-- Before anything ran
-- ---------------------------------------------------------------------------

select is(pg_temp.read_it() -> 'summary',
  '{"days_counted": 0, "runs": 0, "by_model": 0, "by_rule": 0, "cancelled": 0, "broken": 0,
    "without_model_share": null, "drafts": 0, "refused_share": null, "proposals_in_shadow": 0,
    "cost_usd": 0.0000, "verdict": "waiting"}'::jsonb,
  'T-SUP-RUNS-04 with nothing it waits, and no share is a zero');
select is(jsonb_array_length(pg_temp.read_it() -> 'days'), 14, 'T-SUP-RUNS-05 it answers fourteen days, also the empty ones');
select is(pg_temp.read_it() -> 'days' -> 0 ->> 'day', pg_temp.today()::text, 'T-SUP-RUNS-06 today first, as the day of Bogotá');
select is((pg_temp.read_it() -> 'texts') || (pg_temp.read_it() -> 'reasons'), '[]'::jsonb, 'T-SUP-RUNS-07 and no text or reason');
select is(pg_temp.logged(), 0::bigint, 'T-SUP-RUNS-08 reading nobody logs nothing');

-- ---------------------------------------------------------------------------
-- Four runs in the window, and what stays out of it
-- ---------------------------------------------------------------------------

set local session_replication_role = replica;
insert into catalog.movements (id, discipline_code, name, normalized_name, content_scope, owner_person_id, status) values
  (pg_temp.id(51), 'test_strength', 'Press de las ejecuciones', 'press de las ejecuciones', 'global', null, 'published'),
  (pg_temp.id(52), 'test_strength', 'El press de mi prima', 'el press de mi prima', 'person', pg_temp.id(6), 'published');

-- Today a model proposed to Ana's professional; it read first and then answered.
select pg_temp.ran(1, 0, 'answered', null, true);
select pg_temp.asked(1, 1, 'calls', 3000), pg_temp.asked(1, 2, 'final', 9000);
select pg_temp.proposed(1);
insert into intelligence.proposal_changes (proposal_id, subject_person_id, kind, planned_step_id, from_value, to_value, unit)
values (pg_temp.id(201), pg_temp.id(5), 'target_load', pg_temp.id(61), 80, 75, 'kg');
-- Yesterday three drafts for Bea were refused and a rule wrote, about a movement she named.
select pg_temp.ran(2, 1, 'fallback', 'answer-refused');
select pg_temp.asked(2, n, 'refused', 4000) from generate_series(1, 3) as n;
select pg_temp.noticed(2, 'rule', 52);
-- Two days ago a signal was over before anything was written.
select pg_temp.ran(3, 2, 'cancelled', 'signal-over', true);
-- Three days ago a model wrote Bea a notice about no movement.
select pg_temp.ran(4, 3, 'answered');
select pg_temp.asked(4, 1, 'final', 8000);
select pg_temp.noticed(4, 'model');
-- Out of it: a run broken twenty days ago, one still open, and a weekly summary of today.
select pg_temp.ran(5, 20, 'failed', 'attempts');
select pg_temp.asked(5, 1, 'unavailable', 500);
select pg_temp.ran(6, 0, null);
select pg_temp.ran(7, 0, 'answered', null, false, 'weekly-summary');
-- And what already reaches somebody: a proposal waiting for its professional and a notice told.
select pg_temp.ran(8, 4, 'answered', null, true), pg_temp.ran(9, 4, 'answered');
select pg_temp.asked(8, 1, 'final', 0), pg_temp.asked(9, 1, 'final', 0);
select pg_temp.proposed(8, 'pending');
insert into intelligence.proposal_changes (proposal_id, subject_person_id, kind, planned_step_id, from_value, to_value, unit)
values (pg_temp.id(208), pg_temp.id(5), 'target_load', pg_temp.id(61), 80, 75, 'kg');
select pg_temp.noticed(9, 'model', null, false);
set local session_replication_role = origin;

select is(pg_temp.read_it() -> 'summary',
  '{"days_counted": 14, "runs": 6, "by_model": 4, "by_rule": 1, "cancelled": 1, "broken": 0,
    "without_model_share": 0.200, "drafts": 7, "refused_share": 0.429, "proposals_in_shadow": 1,
    "cost_usd": 0.0320, "verdict": "exceeded"}'::jsonb,
  'T-SUP-RUNS-09 it counts what ended in the fourteen days, of this capability, and what its requests cost');
select is(pg_temp.read_it() -> 'days' -> 1,
  jsonb_build_object('day', pg_temp.today() - 1, 'runs', 1, 'by_model', 0, 'by_rule', 1, 'cancelled', 0,
    'broken', 0, 'cost_usd', 0.0120),
  'T-SUP-RUNS-10 a day says how its runs ended and what it cost');
select is(pg_temp.read_it() -> 'reasons',
  '[{"reason": "answer-refused", "runs": 1}, {"reason": "signal-over", "runs": 1}]'::jsonb,
  'T-SUP-RUNS-11 and why a run did not end in a text of a model, without the broken one of before');

-- ---------------------------------------------------------------------------
-- The texts
-- ---------------------------------------------------------------------------

select is((select jsonb_agg(entry -> 'id') from jsonb_array_elements(pg_temp.read_it() -> 'texts') as entry),
  jsonb_build_array(pg_temp.id(201), pg_temp.id(302), pg_temp.id(304)),
  'T-SUP-RUNS-12 only what is in shadow, the newest first');
select is(pg_temp.text_of(201),
  jsonb_build_object('id', pg_temp.id(201), 'kind', 'proposal', 'written_by', 'model', 'written_on', pg_temp.today(),
    'signal_kind', 'stalled-progress', 'recipient', 'professional', 'language', 'es',
    'message', '{person} no mejora en {m1}. Propongo {q1} esta semana.',
    'for_person', 'Esta semana bajamos la carga en {m1}.',
    'figures', '{"q1": {"kind": "load", "value": 75, "unit": "kg"}}'::jsonb,
    'movement', '{"name": "Press de las ejecuciones"}'::jsonb,
    'changes', '[{"kind": "target_load", "from": 80.000, "to": 75.000, "unit": "kg"}]'::jsonb),
  'T-SUP-RUNS-13 a proposal carries its words, its figures and what it would change');
select is(pg_temp.text_of(302) - 'figures' - 'message',
  jsonb_build_object('id', pg_temp.id(302), 'kind', 'notice', 'written_by', 'rule', 'written_on', pg_temp.today() - 1,
    'signal_kind', 'stalled-progress', 'recipient', 'self', 'language', 'es', 'for_person', null,
    'movement', '{"name": null}'::jsonb, 'changes', '[]'::jsonb),
  'T-SUP-RUNS-14 a movement somebody named is told to exist, and not named');
select is(pg_temp.text_of(304) -> 'movement', 'null'::jsonb, 'T-SUP-RUNS-15 and a text about no movement has none');
select ok(pg_temp.read_it()::text !~ '-(0000000000(05|06|40|41|60|61)|00000000010[0-9])"',
  'T-SUP-RUNS-16 no person, relationship, plan or run leaves with them');

-- ---------------------------------------------------------------------------
-- The access log
-- ---------------------------------------------------------------------------

select set_config('app.request_id', pg_temp.id(900)::text, true);
select is(jsonb_array_length(pg_temp.read_it() -> 'texts'), 3, 'T-SUP-RUNS-17 one more reading, with a request of its own');
select is((select jsonb_agg(jsonb_build_array(seen.actor_person_id, seen.subject_person_id, seen.resource, seen.result, seen.access_mode)
                            order by seen.resource desc)
           from privacy.access_events as seen where seen.request_id = pg_temp.id(900)),
  jsonb_build_array(
    jsonb_build_array(pg_temp.id(3), pg_temp.id(5), 'intelligence.proposals', 'allowed', 'support_metadata'),
    jsonb_build_array(pg_temp.id(3), pg_temp.id(6), 'intelligence.notices', 'allowed', 'support_metadata')),
  'T-SUP-RUNS-18 it logs each person it read about, once for what was read, and who read');
select is((select count(*) from privacy.access_events
           where purpose = 'assistant_shadow_review' and subject_person_id not in (pg_temp.id(5), pg_temp.id(6))), 0::bigint,
  'T-SUP-RUNS-19 and nobody whose text was not shown');
select is(access_control.contract_scope('assistant_review'), null::text, 'T-SUP-RUNS-20 it leaves its scope closed behind it');

-- ---------------------------------------------------------------------------
-- What the phase asks
-- ---------------------------------------------------------------------------

-- Without the refused drafts nothing is over a limit, and one proposal is not thirty.
set local session_replication_role = replica;
delete from intelligence.run_steps where run_id = pg_temp.id(102);
delete from intelligence.notices where run_id = pg_temp.id(102);
delete from intelligence.runs where id = pg_temp.id(102);
set local session_replication_role = origin;
select is((pg_temp.read_it() -> 'summary') - 'cost_usd',
  '{"days_counted": 14, "runs": 5, "by_model": 4, "by_rule": 0, "cancelled": 1, "broken": 0,
    "without_model_share": 0.000, "drafts": 4, "refused_share": 0.000, "proposals_in_shadow": 1,
    "verdict": "waiting"}'::jsonb,
  'T-SUP-RUNS-21 under its limits it waits for thirty proposals');

set local session_replication_role = replica;
select pg_temp.ran(20 + n, 5, 'answered', null, true), pg_temp.asked(20 + n, 1, 'final', 1000), pg_temp.proposed(20 + n)
from generate_series(1, 29) as n;
set local session_replication_role = origin;
select is(pg_temp.read_it() -> 'summary' ->> 'verdict', 'met', 'T-SUP-RUNS-22 with thirty and fourteen days it is met');
select is(pg_temp.read_it() -> 'summary' -> 'proposals_in_shadow', '30'::jsonb, 'T-SUP-RUNS-23 thirty in shadow');

-- The phase asks for under 15 %: six drafts refused of forty is not under it.
set local session_replication_role = replica;
select pg_temp.ran(90, 5, 'answered');
select pg_temp.asked(90, n, 'refused', 0) from generate_series(1, 6) as n;
select pg_temp.asked(90, 7, 'final', 0);
set local session_replication_role = origin;
select is(jsonb_build_array(pg_temp.read_it() -> 'summary' -> 'refused_share', pg_temp.read_it() -> 'summary' -> 'verdict'),
  '[0.150, "exceeded"]'::jsonb, 'T-SUP-RUNS-39 drafts refused at the limit itself are over it');
set local session_replication_role = replica;
delete from intelligence.run_steps where run_id = pg_temp.id(190);
delete from intelligence.runs where id = pg_temp.id(190);
set local session_replication_role = origin;

set local session_replication_role = replica;
select pg_temp.ran(60, 6, 'fallback', 'model-unavailable'), pg_temp.noticed(60, 'rule')
union all select pg_temp.ran(60 + n, 6, 'fallback', 'no-model'), pg_temp.noticed(60 + n, 'rule') from generate_series(1, 8) as n;
set local session_replication_role = origin;
select is(pg_temp.read_it() -> 'summary' -> 'without_model_share', '0.214'::jsonb, 'T-SUP-RUNS-24 nine by rule of forty-two written');
select is(pg_temp.read_it() -> 'summary' ->> 'verdict', 'exceeded', 'T-SUP-RUNS-25 more than one in five without a model is over');
select is(pg_temp.read_it() -> 'reasons' -> 0, '{"reason": "no-model", "runs": 8}'::jsonb, 'T-SUP-RUNS-26 the commonest reason first');
select is(jsonb_array_length(pg_temp.read_it() -> 'texts'), 40, 'T-SUP-RUNS-27 every text in shadow, while they are fifty or fewer');

-- And under 20 %: with three more by a model, nine by rule of forty-five is not under it.
set local session_replication_role = replica;
select pg_temp.ran(90 + n, 5, 'answered') from generate_series(1, 3) as n;
set local session_replication_role = origin;
select is(jsonb_build_array(pg_temp.read_it() -> 'summary' -> 'without_model_share', pg_temp.read_it() -> 'summary' -> 'verdict'),
  '[0.200, "exceeded"]'::jsonb, 'T-SUP-RUNS-40 written without a model at the limit itself is over it');
set local session_replication_role = replica;
delete from intelligence.runs where id in (pg_temp.id(191), pg_temp.id(192), pg_temp.id(193));
set local session_replication_role = origin;

set local session_replication_role = replica;
delete from intelligence.notices where run_id in (select id from intelligence.runs where outcome = 'fallback');
delete from intelligence.runs where outcome = 'fallback';
select pg_temp.ran(80, 13, 'failed', 'attempts');
set local session_replication_role = origin;
select is(pg_temp.read_it() -> 'summary' ->> 'verdict', 'exceeded', 'T-SUP-RUNS-28 one broken run in the fourteen days is over');
select is(pg_temp.read_it() -> 'summary' -> 'broken', '1'::jsonb, 'T-SUP-RUNS-29 and it is counted');

set local session_replication_role = replica;
select pg_temp.ran(400 + n, 7, 'answered'), pg_temp.noticed(400 + n, 'model') from generate_series(1, 30) as n;
set local session_replication_role = origin;
select is(jsonb_array_length(pg_temp.read_it() -> 'texts'), 50, 'T-SUP-RUNS-30 never more than fifty texts');

-- ---------------------------------------------------------------------------
-- The scope it reads with
-- ---------------------------------------------------------------------------

create function pg_temp.sees() returns jsonb language sql as $$
  select jsonb_build_object(
    'runs', (select count(*) from intelligence.runs),
    'summaries', (select count(*) from intelligence.runs where capability = 'weekly-summary'),
    'steps', (select count(*) from intelligence.run_steps),
    'proposals', (select count(*) from intelligence.proposals),
    'pending', (select count(*) from intelligence.proposals where status <> 'shadow'),
    'notices', (select count(*) from intelligence.notices),
    'told', (select count(*) from intelligence.notices where not is_shadow),
    'changes', (select count(*) from intelligence.proposal_changes))
$$;
create function pg_temp.rewrites() returns bigint language sql as $$
  with changed as (update intelligence.proposals set message = 'Otra cosa' returning 1) select count(*) from changed
$$;
create function pg_temp.deletes_steps() returns bigint language sql as $$
  with gone as (delete from intelligence.run_steps returning 1) select count(*) from gone
$$;
create function pg_temp.deletes_notices() returns bigint language sql as $$
  with gone as (delete from intelligence.notices returning 1) select count(*) from gone
$$;
grant usage on schema extensions to allfit_owner;
set local role allfit_owner;
select is(pg_temp.sees(),
  '{"runs": 0, "summaries": 0, "steps": 0, "proposals": 0, "pending": 0, "notices": 0, "told": 0, "changes": 0}'::jsonb,
  'T-SUP-RUNS-31 without the scope nothing of the assistant is read');
select access_control.open_contract_scope('assistant_review', pg_temp.id(3));
select is(pg_temp.sees(),
  '{"runs": 67, "summaries": 0, "steps": 35, "proposals": 30, "pending": 0, "notices": 31, "told": 0, "changes": 1}'::jsonb,
  'T-SUP-RUNS-32 with it, the runs of this capability and only what is in shadow');
select throws_ok(
  $$ insert into intelligence.notices (run_id, subject_person_id, signal_kind, written_by, language, message, figures, is_shadow)
     values (pg_temp.id(101), pg_temp.id(5), 'progress', 'rule', 'es', 'Hola', '{}', true) $$,
  '42501', null, 'T-SUP-RUNS-33 it writes no notice');
select throws_ok(
  $$ insert into intelligence.proposal_changes (proposal_id, subject_person_id, kind, planned_step_id, from_value, to_value)
     values (pg_temp.id(201), pg_temp.id(5), 'target_sets', pg_temp.id(61), 4, 3) $$,
  '42501', null, 'T-SUP-RUNS-34 nor a change');
select is(pg_temp.rewrites(), 0::bigint, 'T-SUP-RUNS-35 it rewrites no proposal');
select is(pg_temp.deletes_steps(), 0::bigint, 'T-SUP-RUNS-36 and deletes no step');
select is(pg_temp.deletes_notices(), 0::bigint, 'T-SUP-RUNS-37 nor a notice');
select planning.resume_contract_scope(null, null, null);
select is(pg_temp.sees() -> 'runs', '0'::jsonb, 'T-SUP-RUNS-38 closed, it reads nothing again');
reset role;

select * from finish();
rollback;
