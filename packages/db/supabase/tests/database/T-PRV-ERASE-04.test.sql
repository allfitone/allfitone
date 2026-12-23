-- T-PRV-ERASE-04 — OP-PRV-008, whole account: what the assistant wrote about her.
--
-- Ana holds a weekly summary and has a second run still waiting for the model when she
-- erases her account. The summary goes, and the answer that arrives afterwards is not
-- kept. Her runs stay as figures and her consent as evidence. Berta's training is under a
-- legal hold, so her summary, which retells it, stays too. The neighbour loses nothing.
-- What was waiting in the inbox goes for both: it is work to do, not evidence of anything,
-- and the erasure itself, which ends plans and access, writes nothing new there.
--
-- The last test reads the catalogue: a new table of `intelligence` that points at a
-- person fails here until somebody decides what an erasure does with it.

begin;

select plan(10);

insert into identity.people (id, given_name, family_name, status)
values ('01a39800-0000-7000-8000-000000000051', 'Ana', 'Resumida', 'active'),
       ('01a39800-0000-7000-8000-000000000052', 'La', 'Vecina', 'active'),
       ('01a39800-0000-7000-8000-000000000053', 'Berta', 'Retenida', 'active');

insert into intelligence.consent_versions (version) values ('2099-03-01');
insert into intelligence.consents (person_id, text_version)
values ('01a39800-0000-7000-8000-000000000051', '2099-03-01'),
       ('01a39800-0000-7000-8000-000000000053', '2099-03-01');
insert into intelligence.exposure (level) values ('shadow');
select system.enqueue_outbox_event('executed_session', extensions.uuid_generate_v7(),
  'execution.session_completed.v1', jsonb_build_object('person_id', heard.person_id, 'timezone', 'America/Bogota'))
from (values ('01a39800-0000-7000-8000-000000000051'), ('01a39800-0000-7000-8000-000000000053')) as heard(person_id);

insert into intelligence.runs (
  id, capability, actor_person_id, subject_person_id, contract, week_starts_on,
  started_at, finished_at, outcome, model, input_tokens, output_tokens
)
select run_id, 'weekly-summary', person_id, person_id, 'weekly-summary/1', '2026-12-07',
  now(), clock_timestamp(), 'answered', 'bedrock/test-model', 900, 200
from (values
  ('01a39800-0000-7000-8000-000000000061'::uuid, '01a39800-0000-7000-8000-000000000051'::uuid),
  ('01a39800-0000-7000-8000-000000000062'::uuid, '01a39800-0000-7000-8000-000000000052'::uuid),
  ('01a39800-0000-7000-8000-000000000063'::uuid, '01a39800-0000-7000-8000-000000000053'::uuid)
) as answered(run_id, person_id);
insert into intelligence.runs (id, capability, actor_person_id, subject_person_id, contract, week_starts_on)
values ('01a39800-0000-7000-8000-000000000064', 'weekly-summary',
  '01a39800-0000-7000-8000-000000000051', '01a39800-0000-7000-8000-000000000051',
  'weekly-summary/1', '2026-12-14');
insert into intelligence.weekly_summaries (person_id, week_starts_on, run_id, overview, training, sources, model)
select subject_person_id, week_starts_on, id, 'Entrenaste tres veces.', 'Tres sesiones.',
  array['training'], model
from intelligence.runs
where outcome = 'answered' and week_starts_on = '2026-12-07'
  and id between '01a39800-0000-7000-8000-000000000061' and '01a39800-0000-7000-8000-000000000063';

insert into privacy.legal_holds (
  id, scope_description, reason_code, case_reference, valid_from, valid_to, status,
  applied_by_person_id, subject_person_id
) values (
  '01a39800-0000-7000-8000-000000000651', 'Proceso judicial', 'judicial_order', 'RAD-2026-499',
  clock_timestamp() - interval '1 day', clock_timestamp() + interval '1 year', 'active',
  '01a39800-0000-7000-8000-000000000052', '01a39800-0000-7000-8000-000000000053'
);
insert into privacy.legal_hold_categories (legal_hold_id, data_classification_code)
values ('01a39800-0000-7000-8000-000000000651', 'training');

select set_config('app.actor_kind', 'person', true),
       set_config('app.actor_person_id', '01a39800-0000-7000-8000-000000000051', true),
       set_config('app.request_id', gen_random_uuid()::text, true);
select lives_ok(
  $$ select * from identity.erase_my_account('01a39800-0000-7000-8000-000000000051',
    'a3980000-0000-4000-8000-000000000051', '01a39800-0000-7000-8000-000000000751',
    decode(repeat('b8', 32), 'hex')) $$,
  'she erases an account that has a weekly summary');
select is(
  (select count(*) from intelligence.weekly_summaries where person_id = '01a39800-0000-7000-8000-000000000051'),
  0::bigint, 'her summary is gone');

select is(
  intelligence.finish_weekly_summary(
    '01a39800-0000-7000-8000-000000000051', '01a39800-0000-7000-8000-000000000064',
    'answered', 'bedrock/test-model', 900, 200,
    '{"overview":"Tarde.","training":"Tarde.","sources":["training"]}'),
  null::jsonb, 'an answer that arrives after the erasure gives nothing back');
select is(
  (select count(*) from intelligence.weekly_summaries where person_id = '01a39800-0000-7000-8000-000000000051'),
  0::bigint, 'and is not kept');
select is(
  (select count(*) from intelligence.runs where subject_person_id = '01a39800-0000-7000-8000-000000000051'),
  2::bigint, 'her runs stay: figures, with nothing she did');
select is(
  (select count(*) from intelligence.consents where person_id = '01a39800-0000-7000-8000-000000000051'),
  1::bigint, 'her consent stays as evidence of what she authorized');

select set_config('app.actor_person_id', '01a39800-0000-7000-8000-000000000053', true);
select identity.erase_my_account('01a39800-0000-7000-8000-000000000053',
  'a3980000-0000-4000-8000-000000000053', '01a39800-0000-7000-8000-000000000753',
  decode(repeat('b9', 32), 'hex'));
select is(
  (select count(*) from intelligence.weekly_summaries where person_id = '01a39800-0000-7000-8000-000000000053'),
  1::bigint, 'a hold over her training keeps the summary that retells it');

select is(
  (select count(*) from intelligence.inbox) + (select count(*) from intelligence.subject_state),
  0::bigint, 'nothing of either waits in the inbox, with a hold or without it');

select is(
  (select count(*) from intelligence.weekly_summaries where person_id = '01a39800-0000-7000-8000-000000000052'),
  1::bigint, 'the neighbour keeps hers');

-- Deleted: weekly_summaries, inbox and subject_state. Kept: runs (figures) and consents (evidence).
select set_eq(
  $$ select relation.relname::text
     from pg_constraint as link
     join pg_class as relation on relation.oid = link.conrelid
     where link.contype = 'f'
       and link.confrelid = 'identity.people'::regclass
       and relation.relnamespace = 'intelligence'::regnamespace $$,
  array['weekly_summaries', 'inbox', 'subject_state', 'runs', 'consents'],
  'every table of the assistant about a person has an answer to an erasure');

select * from finish();
rollback;
