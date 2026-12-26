-- Her day follows what she last wrote (ADR-057, decision 3; TECH-453).
--
-- 1 consented before writing anything down, and then trains where nothing is announced. 2
-- consented training in Bogotá, and then trains in Madrid.
--
-- Written before the migration, and seen to fail.
begin;

select plan(3);
grant usage on schema extensions to allfit_assistant;

create function pg_temp.person(n integer) returns uuid language sql immutable as $$
  select ('019fa400-0000-7000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
insert into identity.people (id, given_name, family_name, status)
select pg_temp.person(n), 'Persona', n::text, 'active' from generate_series(1, 2) as n;
insert into intelligence.consent_versions (version) values ('2099-09-02');

-- A session that is simply there: an insert announces nothing.
create function pg_temp.trained(n integer, days integer, zone text) returns void language sql as $$
  insert into execution.executed_sessions (
    id, person_id, activity_type_id, result_contract_id, contract_version, is_autonomous,
    started_at, ended_at, timezone, execution_status, validation_status,
    requested_level, achieved_level, capture_source)
  values (extensions.uuid_generate_v7(), pg_temp.person(n), '019c0000-0000-7000-8000-000000000011',
    '019c0000-0000-7000-8000-000000000031', 1, true, clock_timestamp() - make_interval(days => days, hours => 1),
    clock_timestamp() - make_interval(days => days), zone, 'completed', 'valid', 'detailed', 'detailed', 'manual')
$$;
create function pg_temp.zone(n integer) returns text language sql as $$
  select timezone from intelligence.subject_state where person_id = pg_temp.person(n) $$;
-- As the service runs it, once for each of the two.
create function pg_temp.looked() returns void language plpgsql as $$
begin
  perform set_config('app.actor_kind', 'assistant', true), set_config('app.actor_person_id', '', true),
          set_config('app.actor_run_id', '', true), set_config('role', 'allfit_assistant', true);
  perform from intelligence.sweep_next();
  perform from intelligence.sweep_next();
  perform set_config('role', 'postgres', true);
end
$$;
create function pg_temp.next_day() returns void language sql as $$
  update intelligence.subject_state set swept_on = swept_on - 1 $$;

insert into intelligence.consents (person_id, text_version)
select pg_temp.person(n), '2099-09-02' from generate_series(1, 2) as n;
insert into intelligence.exposure (level) values ('shadow');
select pg_temp.trained(2, 3, 'America/Bogota');

select pg_temp.looked();
select is(jsonb_build_array(pg_temp.zone(1), pg_temp.zone(2)), '["UTC","America/Bogota"]'::jsonb,
  'T-ITL-SIGNAL-88 who has written nothing has the day of UTC, and who trains, the one of where');

select pg_temp.trained(1, 1, 'America/Bogota'), pg_temp.trained(2, 1, 'Europe/Madrid');
select pg_temp.next_day();
select pg_temp.looked();
select is(pg_temp.zone(1), 'America/Bogota', 'T-ITL-SIGNAL-89 the daily look takes the zone of the first thing she writes');
select is(pg_temp.zone(2), 'Europe/Madrid', 'T-ITL-SIGNAL-90 and follows her when she trains somewhere else');

select * from finish();
rollback;
