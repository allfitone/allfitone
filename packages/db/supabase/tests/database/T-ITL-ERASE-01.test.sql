-- What the assistant keeps about a person, when she erases her account or takes back her
-- consent (ADR-057, «Data and erasure»; TECH-414).
--
-- The first part reads the catalogue, so a new table of `intelligence` fails here until
-- somebody says what an erasure does with it, and so does a key that could stop one. Both
-- readings are shown to work against a table made up for it.
--
-- The second gives Ana a row in every table that can be about a person, one of them a run
-- made for her coach, and erases her account through the only door there is.
--
-- With a legal hold: `T-PRV-ERASE-04`.
begin;

select plan(17);

-- ---------------------------------------------------------------------------
-- Every table has an answer
-- ---------------------------------------------------------------------------

create temp table answers (name text primary key, answer text not null);
insert into answers values
  ('weekly_summaries', 'erased'),
  ('meal_suggestions', 'erased'),
  ('meal_suggestion_items', 'erased'),
  ('session_tips', 'erased'),
  ('inbox', 'erased'),
  ('subject_state', 'erased'),
  ('signals', 'erased'),
  ('gate_decisions', 'erased'),
  ('notices', 'erased'),
  ('proposals', 'erased'),
  ('proposal_changes', 'erased'),
  -- Her preferences: they go with the account and not with the consent.
  ('settings', 'erased'),
  ('mutes', 'erased'),
  -- When a professional was last emailed: it names a membership and goes with their account.
  ('daily_emails', 'erased'),
  -- Figures of what was spent, with nothing she did.
  ('runs', 'kept'),
  -- The same of each step, and its words emptied.
  ('run_steps', 'kept'),
  -- Evidence of what she authorized.
  ('consents', 'kept'),
  -- About nobody.
  ('consent_versions', 'impersonal'),
  ('signal_rules', 'impersonal'),
  ('signal_census', 'impersonal'),
  ('outcome_rules', 'impersonal'),
  ('gate_outcomes', 'impersonal'),
  ('exposure', 'impersonal'),
  ('model_catalog', 'impersonal'),
  ('model_roles', 'impersonal'),
  ('model_evaluations', 'impersonal'),
  ('model_routes', 'impersonal'),
  ('spend_days', 'impersonal');

create function pg_temp.unanswered() returns text[] language sql as $$
  select coalesce(array_agg(relation.relname::text order by relation.relname), '{}')
  from pg_class as relation
  where relation.relnamespace = 'intelligence'::regnamespace
    and relation.relkind in ('r', 'p', 'm')
    and not exists (select 1 from answers where answers.name = relation.relname)
$$;

-- A table said to be about nobody that holds a key to somebody, or a column named as one.
create function pg_temp.not_so_impersonal() returns text[] language sql as $$
  select coalesce(array_agg(distinct relation.relname::text), '{}')
  from pg_class as relation
  join answers on answers.name = relation.relname and answers.answer = 'impersonal'
  join pg_attribute as field on field.attrelid = relation.oid and field.attnum > 0 and not field.attisdropped
  where relation.relnamespace = 'intelligence'::regnamespace
    and (field.attname ~ '(person|relationship|membership|run)_id$' or field.atttypid = 'jsonb'::regtype)
$$;

-- Keys that would refuse a deletion outside `intelligence`. The person is closed and never
-- deleted, and a relationship and a membership end: those rows stay, so nothing is refused.
create function pg_temp.keys_that_can_refuse() returns text[] language sql as $$
  select coalesce(array_agg(link.conname::text order by link.conname), '{}')
  from pg_constraint as link
  join pg_class as target on target.oid = link.confrelid
  where link.contype = 'f' and link.connamespace = 'intelligence'::regnamespace
    and target.relnamespace <> 'intelligence'::regnamespace
    and link.confdeltype in ('a', 'r')
    and link.confrelid not in (
      'identity.people'::regclass, 'relationships.service_relationships'::regclass,
      'organizations.organization_memberships'::regclass)
$$;

select is(pg_temp.unanswered(), '{}'::text[],
  'T-ITL-ERASE-01 every table of the assistant says what an erasure does with it');
select is(pg_temp.not_so_impersonal(), '{}'::text[],
  'T-ITL-ERASE-02 and none that says it is about nobody points at somebody');
select is(pg_temp.keys_that_can_refuse(), '{}'::text[],
  'T-ITL-ERASE-03 no key of the assistant can refuse what an erasure deletes elsewhere');

savepoint made_up;
create table intelligence.made_up (
  id uuid primary key, person_id uuid not null,
  executed_session_id uuid constraint fk_made_up_session references execution.executed_sessions (id)
);
select is(pg_temp.unanswered(), array['made_up'],
  'T-ITL-ERASE-04 a table nobody thought about is found, even with no key to the person');
select is(pg_temp.keys_that_can_refuse(), array['fk_made_up_session'],
  'T-ITL-ERASE-05 and so is a key that would keep her session from being erased');
insert into answers values ('made_up', 'impersonal');
select is(pg_temp.not_so_impersonal(), array['made_up'],
  'T-ITL-ERASE-06 and calling it nobody''s does not hide it');
rollback to savepoint made_up;

-- ---------------------------------------------------------------------------
-- An account with a row in every one of them
-- ---------------------------------------------------------------------------

insert into identity.people (id, given_name, family_name, status)
values ('019f5b00-0000-7000-8000-000000000001', 'Ana', 'Entrena', 'active'),
       ('019f5b00-0000-7000-8000-000000000002', 'Bruno', 'Vecino', 'active'),
       ('019f5b00-0000-7000-8000-000000000012', 'Camilo', 'Coach', 'active');
insert into organizations.organizations (id, type_code, display_name, responsible_party)
values ('019f5b00-0000-7000-8000-000000000101', 'gym', 'Gimnasio del borrado',
  '{"party_kind":"legal_entity","party_name":"Gimnasio del borrado SAS","purpose":"studio_operations"}');
insert into organizations.organization_memberships (id, organization_id, person_id, status)
values ('019f5b00-0000-7000-8000-000000000212', '019f5b00-0000-7000-8000-000000000101',
  '019f5b00-0000-7000-8000-000000000012', 'active');
insert into organizations.membership_roles (membership_id, role_code)
values ('019f5b00-0000-7000-8000-000000000212', 'coach');
insert into relationships.service_relationships (id, person_id, organization_id, status, started_at)
values ('019f5b00-0000-7000-8000-000000000701', '019f5b00-0000-7000-8000-000000000001',
  '019f5b00-0000-7000-8000-000000000101', 'active', clock_timestamp() - interval '30 days');

insert into intelligence.exposure (level) values ('shadow');
insert into intelligence.consent_versions (version) values ('2099-07-01');

-- Ana and her neighbour, the same: a consent, a summary, a run for the coach and an event.
create function pg_temp.kept_about(n integer, relationship uuid) returns void language sql as $$
  insert into intelligence.consents (person_id, text_version)
  values (('019f5b00-0000-7000-8000-' || lpad(n::text, 12, '0'))::uuid, '2099-07-01');
  insert into intelligence.runs (id, capability, actor_person_id, subject_person_id, contract, week_starts_on,
    started_at, finished_at, outcome, model, input_tokens, output_tokens)
  select ('019f5b00-0000-7000-8000-' || lpad((60 + n)::text, 12, '0'))::uuid, 'weekly-summary', who, who, 'weekly-summary/1',
    '2026-12-07', now(), clock_timestamp(), 'answered', 'bedrock/test-model', 900, 200
  from (values (('019f5b00-0000-7000-8000-' || lpad(n::text, 12, '0'))::uuid)) as person(who);
  insert into intelligence.weekly_summaries (person_id, week_starts_on, run_id, overview, training, sources, model)
  select subject_person_id, week_starts_on, id, 'Entrenaste tres veces.', 'Tres sesiones.', array['training'], model
  from intelligence.runs where id = ('019f5b00-0000-7000-8000-' || lpad((60 + n)::text, 12, '0'))::uuid;
  -- A meal put together for her, which names a food of the catalogue and holds no key to it.
  insert into intelligence.runs (id, capability, actor_person_id, subject_person_id, contract,
    started_at, finished_at, outcome, model, input_tokens, output_tokens)
  select ('019f5b00-0000-7000-8000-' || lpad((90 + n)::text, 12, '0'))::uuid, 'meal-suggestion', who, who, 'meal-suggestion/1',
    now(), clock_timestamp(), 'answered', 'bedrock/test-model', 900, 60
  from (values (('019f5b00-0000-7000-8000-' || lpad(n::text, 12, '0'))::uuid)) as person(who);
  insert into intelligence.meal_suggestions (person_id, run_id, local_date, meal_type, title, aim, protein_left_g, model)
  select subject_person_id, id, current_date, 'dinner', 'Pollo con arroz', 'protein', 40, model
  from intelligence.runs where id = ('019f5b00-0000-7000-8000-' || lpad((90 + n)::text, 12, '0'))::uuid;
  insert into intelligence.meal_suggestion_items (suggestion_id, position, person_id, food_id, grams)
  select id, 1, person_id, extensions.uuid_generate_v7(), 150
  from intelligence.meal_suggestions where person_id = ('019f5b00-0000-7000-8000-' || lpad(n::text, 12, '0'))::uuid;
  insert into intelligence.runs (id, capability, subject_person_id, contract, relationship_id, recipient_membership_id)
  values (('019f5b00-0000-7000-8000-' || lpad((70 + n)::text, 12, '0'))::uuid, 'signal-response',
    ('019f5b00-0000-7000-8000-' || lpad(n::text, 12, '0'))::uuid, 'signal-response/1', relationship,
    case when relationship is not null then '019f5b00-0000-7000-8000-000000000212'::uuid end);
  insert into intelligence.signals (subject_person_id, kind, subject_kind, rule_version, evidence)
  values (('019f5b00-0000-7000-8000-' || lpad(n::text, 12, '0'))::uuid, 'missed-sessions', 'training', 1, '{"days_without_training":8}');
  insert into intelligence.gate_decisions (signal_id, subject_person_id, relationship_id, recipient_membership_id, answer, reason, is_shadow)
  select signal.id, signal.subject_person_id, relationship,
    case when relationship is not null then '019f5b00-0000-7000-8000-000000000212'::uuid end, 'suppress', 'muted', true
  from intelligence.signals as signal where signal.subject_person_id = ('019f5b00-0000-7000-8000-' || lpad(n::text, 12, '0'))::uuid;
  insert into intelligence.settings (person_id, level)
  values (('019f5b00-0000-7000-8000-' || lpad(n::text, 12, '0'))::uuid, 'flags');
  -- Her coach silenced something about each of them.
  insert into intelligence.mutes (membership_id, subject_person_id, signal_kind)
  values ('019f5b00-0000-7000-8000-000000000212', ('019f5b00-0000-7000-8000-' || lpad(n::text, 12, '0'))::uuid, 'progress');
  select system.enqueue_outbox_event('executed_session', extensions.uuid_generate_v7(), 'execution.session_completed.v1',
    jsonb_build_object('person_id', '019f5b00-0000-7000-8000-' || lpad(n::text, 12, '0'), 'timezone', 'America/Bogota'));
$$;
select pg_temp.kept_about(1, '019f5b00-0000-7000-8000-000000000701');
select pg_temp.kept_about(2, null);
-- What that run did and left. The plan a change points to is not made: it is not looked at.
set local session_replication_role = replica;
insert into intelligence.session_tips (person_id, executed_session_id, position, movement_id, kind, after_set, load_value, load_unit_code)
select ('019f5b00-0000-7000-8000-' || lpad(n::text, 12, '0'))::uuid, extensions.uuid_generate_v7(), 1, extensions.uuid_generate_v7(), 'hold', 1, 60, 'kg'
from generate_series(1, 2) as n;
insert into intelligence.run_steps (run_id, position, subject_person_id, attempt, kind, outcome, duration_ms, content)
select id, 1, subject_person_id, 1, 'context', 'read', 40, '{"signal":"missed-sessions"}' from intelligence.runs where capability = 'signal-response';
insert into intelligence.notices (run_id, subject_person_id, signal_kind, written_by, language, message, figures, is_shadow)
select id, subject_person_id, 'missed-sessions', 'rule', 'es', 'Hace días que no entrenas.', '{}', true from intelligence.runs where capability = 'signal-response';
insert into intelligence.proposals (run_id, subject_person_id, signal_kind, change, assignment_id, status, language, message, figures)
select id, subject_person_id, 'stalled-progress', 'routine', id, 'shadow', 'es', 'Baja un poco.', '{}' from intelligence.runs where capability = 'signal-response';
insert into intelligence.proposal_changes (proposal_id, subject_person_id, kind, planned_step_id, from_value, to_value)
select id, subject_person_id, 'target_sets', run_id, 4, 3 from intelligence.proposals;
-- And one her coach answered: an observation he dismissed, which points to no plan.
insert into intelligence.runs (id, capability, subject_person_id, contract, relationship_id, recipient_membership_id)
values ('019f5b00-0000-7000-8000-000000000081', 'signal-response', '019f5b00-0000-7000-8000-000000000001',
  'signal-response/1', '019f5b00-0000-7000-8000-000000000701', '019f5b00-0000-7000-8000-000000000212');
insert into intelligence.proposals (run_id, subject_person_id, relationship_id, recipient_membership_id, signal_kind, change,
  status, reason, settled_at, language, message, for_person, figures)
values ('019f5b00-0000-7000-8000-000000000081', '019f5b00-0000-7000-8000-000000000001',
  '019f5b00-0000-7000-8000-000000000701', '019f5b00-0000-7000-8000-000000000212', 'missed-sessions', 'observation',
  'dismissed', 'not_now', clock_timestamp() + interval '1 second', 'es', 'Lleva días sin venir.', 'Te esperamos.', '{}');
set local session_replication_role = origin;

-- How many rows each table holds about a person, whatever the table calls her.
create function pg_temp.rows_about(n integer) returns jsonb language plpgsql as $$
declare
  one record;
  total bigint;
  counted jsonb := '{}';
begin
  for one in
    select answers.name, (
      select field.attname from pg_attribute as field
      where field.attrelid = ('intelligence.' || answers.name)::regclass
        and field.attname in ('person_id', 'subject_person_id')
    ) as who
    -- The day of an email names a professional and no client: the last part looks at it.
    from answers where answers.answer <> 'impersonal' and answers.name <> 'daily_emails'
  loop
    execute format('select count(*) from intelligence.%I where %I = $1', one.name, one.who)
    into total using ('019f5b00-0000-7000-8000-' || lpad(n::text, 12, '0'))::uuid;
    counted := counted || jsonb_build_object(one.name, total);
  end loop;
  return counted;
end
$$;
select is(
  (select array_agg(key order by key) from jsonb_each_text(pg_temp.rows_about(1)) where value = '0'), null,
  'T-ITL-ERASE-07 Ana has a row in every table that can be about her');
create temp table before_it as select pg_temp.rows_about(2) as neighbour;

select set_config('app.actor_kind', 'person', true),
       set_config('app.actor_person_id', '019f5b00-0000-7000-8000-000000000001', true),
       set_config('app.request_id', extensions.uuid_generate_v7()::text, true);
select lives_ok(
  $$ select * from identity.erase_my_account('019f5b00-0000-7000-8000-000000000001',
    'f5b00000-0000-4000-8000-000000000051', 'f5b00000-0000-7000-8000-000000000051', decode(repeat('c8', 32), 'hex')) $$,
  'T-ITL-ERASE-08 nothing the assistant keeps stops her erasure');
select is(
  (select jsonb_object_agg(answers.name, about.value::integer) from jsonb_each_text(pg_temp.rows_about(1)) as about
   join answers on answers.name = about.key and answers.answer = 'erased'),
  '{"inbox": 0, "signals": 0, "gate_decisions": 0, "settings": 0, "mutes": 0, "subject_state": 0,
    "weekly_summaries": 0, "meal_suggestions": 0, "meal_suggestion_items": 0, "session_tips": 0,
    "notices": 0, "proposals": 0, "proposal_changes": 0}'::jsonb,
  'T-ITL-ERASE-09 what is said to be erased is');
select is(
  (select jsonb_object_agg(answers.name, about.value::integer) from jsonb_each_text(pg_temp.rows_about(1)) as about
   join answers on answers.name = about.key and answers.answer = 'kept'),
  '{"consents": 1, "runs": 4, "run_steps": 1}'::jsonb,
  'T-ITL-ERASE-10 and what is said to be kept stays');
select is(
  (select array_agg(field.attname::text order by field.attname) from pg_attribute as field
   where field.attrelid in ('intelligence.runs'::regclass, 'intelligence.consents'::regclass)
     and field.attnum > 0 and not field.attisdropped and field.atttypid in ('jsonb'::regtype, 'json'::regtype)), null,
  'T-ITL-ERASE-11 with nowhere in it to write down what she did');
select is((select array_agg(content is null order by subject_person_id) from intelligence.run_steps), array[true, false],
  'T-ITL-ERASE-17 and the words of its steps emptied, hers and nobody else''s');
select is(pg_temp.rows_about(2), (select neighbour from before_it),
  'T-ITL-ERASE-12 her neighbour loses nothing');

-- ---------------------------------------------------------------------------
-- Taking back the consent
-- ---------------------------------------------------------------------------

select set_config('app.actor_person_id', '019f5b00-0000-7000-8000-000000000002', true);
select lives_ok(
  $$ select intelligence.withdraw_consent('019f5b00-0000-7000-8000-000000000002',
    'f5b00000-0000-4000-8000-000000000052', 'f5b00000-0000-7000-8000-000000000052', decode(repeat('c9', 32), 'hex')) $$,
  'T-ITL-ERASE-13 her neighbour takes back the consent');
select is(pg_temp.rows_about(2),
  '{"inbox": 0, "signals": 0, "gate_decisions": 0, "settings": 1, "mutes": 1, "subject_state": 0,
    "weekly_summaries": 1, "meal_suggestions": 0, "meal_suggestion_items": 0, "session_tips": 0,
    "runs": 3, "consents": 1, "run_steps": 1, "notices": 0, "proposals": 0, "proposal_changes": 0}'::jsonb,
  'T-ITL-ERASE-14 what was waiting goes and so do the meals put together and what was advised; the summaries stay until deleted one by one');

-- ---------------------------------------------------------------------------
-- The account of a professional
-- ---------------------------------------------------------------------------

insert into intelligence.settings (membership_id, level) values ('019f5b00-0000-7000-8000-000000000212', 'off');
insert into intelligence.settings (organization_id, level) values ('019f5b00-0000-7000-8000-000000000101', 'flags');
insert into intelligence.daily_emails (membership_id, event_id, taken_at)
values ('019f5b00-0000-7000-8000-000000000212', extensions.uuid_generate_v7(), clock_timestamp());
select set_config('app.actor_person_id', '019f5b00-0000-7000-8000-000000000012', true);
set local role allfit_owner;
select intelligence.erase_person('019f5b00-0000-7000-8000-000000000012');
set local role postgres;
select is((select count(*)::integer from intelligence.settings where membership_id is not null)
          + (select count(*)::integer from intelligence.mutes where membership_id is not null)
          + (select count(*)::integer from intelligence.daily_emails), 0,
  'T-ITL-ERASE-15 what a professional chose goes with their account, and the day of their last email');
select is((select array_agg(level) from intelligence.settings), array['flags', 'flags'],
  'T-ITL-ERASE-16 and neither the maximum of the gym nor the level of a client does');

select * from finish();
rollback;
