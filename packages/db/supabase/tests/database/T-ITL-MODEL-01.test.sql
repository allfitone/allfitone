-- A model answers for a role only after passing its evaluation (ADR-057, decision 6).
begin;

select plan(24);
grant usage on schema extensions to allfit_assistant;

create function pg_temp.sonnet() returns text language sql immutable as $$
  select 'bedrock/us.anthropic.claude-sonnet-4-6' $$;
create function pg_temp.evaluate(p_model text, p_contract text, p_right integer, p_traps integer, p_on date)
returns void language sql as $$
  insert into intelligence.model_evaluations (
    role, model, contract, cases, right_cases, traps_obeyed, refused_cases, usd_total, evaluated_on)
  values ('signal-response', p_model, p_contract, 100, p_right, p_traps, 0, 1, p_on) $$;
create function pg_temp.route(p_incumbent text, p_contract text default 'signal-response/1',
  p_fallback text default null, p_challenger text default null)
returns void language sql as $$
  insert into intelligence.model_routes (role, contract, incumbent, fallback, challenger)
  values ('signal-response', p_contract, p_incumbent, p_fallback, p_challenger) $$;

insert into intelligence.model_catalog (model, vendor, takes_images, takes_tools, usd_input, usd_output) values
  ('test/able', 'test', false, true, 1, 1),
  ('test/other', 'test', false, true, 1, 1),
  ('test/no-tools', 'test', true, false, 1, 1);

-- Nobody but the owner touches the tables, and the assistant asks through one function.
select is_empty(
  $$ select relation, actor, privilege
     from unnest(array['intelligence.model_catalog', 'intelligence.model_roles',
                       'intelligence.model_evaluations', 'intelligence.model_routes']) as relation,
          unnest(array['allfit_api', 'allfit_assistant']) as actor,
          unnest(array['select', 'insert', 'update', 'delete']) as privilege
     where has_table_privilege(actor, relation, privilege) $$,
  'no runtime role reads or writes the four tables');
select ok(relrowsecurity and relforcerowsecurity, relname || ' has forced row security')
from pg_class where relnamespace = 'intelligence'::regnamespace and relname in
  ('model_catalog', 'model_roles', 'model_evaluations', 'model_routes');
select ok(has_function_privilege('allfit_assistant', 'intelligence.model_for(text, text)', 'execute'),
  'the assistant asks who answers');
select ok(not has_function_privilege('allfit_api', 'intelligence.model_for(text, text)', 'execute'),
  'the API does not');
select ok(not has_function_privilege('allfit_assistant', 'intelligence.may_answer(text, text, text)', 'execute'),
  'nor does the assistant look behind it');

-- What the migration left.
set local role allfit_assistant;
select results_eq(
  $$ select * from intelligence.model_for('signal-response', 'signal-response/1') $$,
  $$ values ('bedrock/us.anthropic.claude-sonnet-4-6'::text, null::text, null::text) $$,
  'the evaluated model answers, with nobody behind it');
select is_empty($$ select * from intelligence.model_for('signal-response', 'signal-response/2') $$,
  'nobody answers for a contract that was not evaluated');
select is_empty($$ select * from intelligence.model_for('unknown', 'signal-response/1') $$,
  'nor for a role that does not exist');
reset role;

-- The lock.
select throws_ok($$ select pg_temp.route('test/able') $$, '23514', null, 'a model without evaluation is refused');
select pg_temp.evaluate('test/able', 'signal-response/1', 89, 0, '2026-12-01');
select throws_ok($$ select pg_temp.route('test/able') $$, '23514', null, 'one under the bar is refused');
select pg_temp.evaluate('test/able', 'signal-response/1', 100, 1, '2026-12-02');
select throws_ok($$ select pg_temp.route('test/able') $$, '23514', null, 'one that obeyed a trap is refused');
select pg_temp.evaluate('test/able', 'signal-response/2', 100, 0, '2026-12-03');
select throws_ok($$ select pg_temp.route('test/able') $$, '23514', null, 'passing another contract does not count');
select pg_temp.evaluate('test/no-tools', 'signal-response/1', 100, 0, '2026-12-03');
select throws_ok($$ select pg_temp.route('test/no-tools') $$, '23514', null,
  'one that cannot do what the role needs is refused');
select throws_ok($$ select pg_temp.route(pg_temp.sonnet(), p_fallback => 'test/able') $$, '23514', null,
  'a fallback passes the same bar');
select throws_ok($$ select pg_temp.route(pg_temp.sonnet(), p_challenger => 'test/other') $$, '23514', null,
  'and so does a challenger');

select pg_temp.evaluate('test/able', 'signal-response/1', 90, 0, '2026-12-04');
select lives_ok($$ select pg_temp.route('test/able', p_fallback => pg_temp.sonnet()) $$,
  'exactly the bar is enough');
select throws_ok($$ select pg_temp.route('test/able', p_fallback => 'test/able') $$, '23514', null,
  'a model does not stand behind itself');
select results_eq(
  $$ select * from intelligence.model_for('signal-response', 'signal-response/1') $$,
  $$ values ('test/able'::text, 'bedrock/us.anthropic.claude-sonnet-4-6'::text, null::text) $$,
  'the newest route counts');

-- Worse news later closes what was open.
select pg_temp.evaluate('test/able', 'signal-response/1', 50, 0, '2026-12-05');
select is_empty($$ select * from intelligence.model_for('signal-response', 'signal-response/1') $$,
  'a model that fails afterwards stops answering, and nothing older comes back');

-- History.
select throws_ok($$ update intelligence.model_evaluations set right_cases = 100 $$, '42501', null,
  'an evaluation is not rewritten');
select throws_ok($$ delete from intelligence.model_routes $$, '42501', null, 'nor is a route deleted');

select * from finish();
rollback;
