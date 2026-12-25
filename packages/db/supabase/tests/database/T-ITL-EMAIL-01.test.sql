-- At most one email a day tells a professional that the assistant left something in Studio
-- (ADR-057, decision 11; HU-STUDIO-091, criterion 5; OP-ITL-026; TECH-416).
--
-- Camilo coaches Ana, Bea and Ciro at a gym, and Kai at another. Diana coaches Eli and reads in
-- English. Hugo attends Fer from the desk, with no role that sees training. Ivo coaches Gus and
-- never verified his email. Olga owns the gym. Every row is written as a run leaves it, so the
-- announcements are the ones production would raise.
begin;

select plan(52);

create function pg_temp.id(family text, n integer) returns uuid language sql immutable as $$
  select ('019fa200-0000-7000-8000-' || family || lpad(n::text, 9, '0'))::uuid $$;
-- `n` names a thing the assistant wrote: 1 to 19 are about Ana, the twenties about Bea, and so on.
create function pg_temp.client(n integer) returns integer language sql immutable as $$ select greatest(n / 10, 1) $$;
create function pg_temp.coach(n integer) returns uuid language sql immutable as $$
  select pg_temp.id('003', case pg_temp.client(n) when 4 then 12 when 5 then 13 when 6 then 14 when 7 then 21 else 11 end) $$;

set local session_replication_role = replica;
insert into identity.people (id, given_name, family_name, contact_email, contact_email_verified_at, status) values
  (pg_temp.id('001', 1), 'Ana', 'Alumna', null, null, 'active'), (pg_temp.id('001', 2), 'Bea', 'Alumna', null, null, 'active'),
  (pg_temp.id('001', 3), 'Ciro', 'Alumno', null, null, 'active'), (pg_temp.id('001', 4), 'Eli', 'Alumna', null, null, 'active'),
  (pg_temp.id('001', 5), 'Fer', 'Alumno', null, null, 'active'), (pg_temp.id('001', 6), 'Gus', 'Alumno', null, null, 'active'),
  (pg_temp.id('001', 7), 'Kai', 'Alumno', null, null, 'active'),
  (pg_temp.id('001', 11), 'Camilo', 'Coach', 'camilo.correo@example.test', clock_timestamp(), 'active'),
  (pg_temp.id('001', 12), 'Diana', 'Coach', 'diana.correo@example.test', clock_timestamp(), 'active'),
  (pg_temp.id('001', 13), 'Hugo', 'Recepción', 'hugo.correo@example.test', clock_timestamp(), 'active'),
  (pg_temp.id('001', 14), 'Ivo', 'Coach', 'ivo.correo@example.test', null, 'active'),
  (pg_temp.id('001', 15), 'Olga', 'Dueña', 'olga.correo@example.test', clock_timestamp(), 'active');
insert into identity.person_preferences (person_id, locale) values (pg_temp.id('001', 12), 'en');
insert into organizations.organizations (id, type_code, display_name, responsible_party) values
  (pg_temp.id('002', 1), 'gym', 'Gimnasio del correo',
   '{"party_kind":"legal_entity","party_name":"Gimnasio del correo SAS","purpose":"studio_operations"}'),
  (pg_temp.id('002', 2), 'gym', 'Gimnasio de al lado',
   '{"party_kind":"legal_entity","party_name":"Gimnasio de al lado SAS","purpose":"studio_operations"}');
insert into organizations.organization_memberships (id, organization_id, person_id, status) values
  (pg_temp.id('003', 11), pg_temp.id('002', 1), pg_temp.id('001', 11), 'active'),
  (pg_temp.id('003', 12), pg_temp.id('002', 1), pg_temp.id('001', 12), 'active'),
  (pg_temp.id('003', 13), pg_temp.id('002', 1), pg_temp.id('001', 13), 'active'),
  (pg_temp.id('003', 14), pg_temp.id('002', 1), pg_temp.id('001', 14), 'active'),
  (pg_temp.id('003', 15), pg_temp.id('002', 1), pg_temp.id('001', 15), 'active'),
  (pg_temp.id('003', 21), pg_temp.id('002', 2), pg_temp.id('001', 11), 'active');
insert into organizations.membership_roles (membership_id, role_code) values
  (pg_temp.id('003', 11), 'coach'), (pg_temp.id('003', 12), 'coach'), (pg_temp.id('003', 13), 'staff'),
  (pg_temp.id('003', 14), 'coach'), (pg_temp.id('003', 15), 'owner'), (pg_temp.id('003', 21), 'coach');
insert into relationships.service_relationships (id, person_id, organization_id, status, started_at)
select pg_temp.id('004', n), pg_temp.id('001', n), pg_temp.id('002', case when n = 7 then 2 else 1 end), 'active',
       clock_timestamp() - interval '200 days'
from generate_series(1, 7) as n;
insert into relationships.relationship_professional_assignments (
  id, relationship_id, person_id, organization_id, membership_id, kind, status)
select pg_temp.id('005', n), pg_temp.id('004', n), pg_temp.id('001', n), pg_temp.id('002', case when n = 7 then 2 else 1 end),
       pg_temp.coach(n * 10), 'holder', 'active'
from generate_series(1, 7) as n;
insert into privacy.data_grants (id, person_id, relationship_id, organization_id, scope_definition_id, scope_code,
  consent_event_id, access_level, purpose)
select pg_temp.id('006', n), pg_temp.id('001', n), pg_temp.id('004', n), pg_temp.id('002', case when n = 7 then 2 else 1 end),
       extensions.uuid_generate_v7(), 'relationship_training', extensions.uuid_generate_v7(), 'read', 'Follow the training'
from generate_series(1, 7) as n;
insert into planning.program_assignments (id, person_id, program_version_id, origin_relationship_id, lifecycle, starts_on, timezone, display_order)
values (pg_temp.id('007', 2), pg_temp.id('001', 2), pg_temp.id('007', 99), null, 'personal', current_date - 60, 'UTC', 1);
insert into intelligence.runs (id, capability, subject_person_id, contract)
select pg_temp.id('008', n), 'signal-response', pg_temp.id('001', pg_temp.client(n)), 'signal-response/1'
from generate_series(1, 79) as n;
set local session_replication_role = origin;

-- Who writes: the service, a person, or the worker.
create function pg_temp.actor(kind text, person integer default null) returns void language sql as $$
  select set_config('app.actor_kind', kind, true),
         set_config('app.actor_person_id', coalesce(pg_temp.id('001', person)::text, ''), true),
         set_config('app.actor_org_id', '', true), set_config('app.actor_membership_id', '', true),
         set_config('app.contract_scope_purpose', '', true), set_config('app.contract_scope_id', '', true),
         set_config('app.contract_scope_token', '', true), set_config('app.request_id', gen_random_uuid()::text, true);
$$;
-- A proposal as a run leaves it for her coach; `alone` writes it for her instead.
create function pg_temp.proposed(n integer, status text default 'pending', days_ago integer default 0, alone boolean default false)
returns uuid language sql as $$
  select pg_temp.actor('assistant');
  insert into intelligence.proposals (id, run_id, subject_person_id, relationship_id, recipient_membership_id, signal_kind,
    change, assignment_id, status, language, message, for_person, figures, created_at)
  values (pg_temp.id('00b', n), pg_temp.id('008', n), pg_temp.id('001', pg_temp.client(n)),
    case when not alone then pg_temp.id('004', pg_temp.client(n)) end, case when not alone then pg_temp.coach(n) end,
    case when alone then 'stalled-progress' else 'missed-sessions' end, case when alone then 'routine' else 'observation' end,
    case when alone then pg_temp.id('007', pg_temp.client(n)) end, status, 'es', 'Faltó a {q1} sesiones.',
    case when not alone then 'Faltaste a {q1} sesiones.' end, '{"q1": {"kind": "count", "value": 2, "of": "sessions"}}',
    clock_timestamp() - make_interval(days => days_ago))
  returning id;
$$;
create function pg_temp.told(n integer, signal text default 'missed-sessions', shadow boolean default false, alone boolean default false)
returns uuid language sql as $$
  select pg_temp.actor('assistant');
  insert into intelligence.notices (id, run_id, subject_person_id, relationship_id, recipient_membership_id, signal_kind,
    written_by, language, message, figures, is_shadow)
  values (pg_temp.id('00c', n), pg_temp.id('008', n), pg_temp.id('001', pg_temp.client(n)),
    case when not alone then pg_temp.id('004', pg_temp.client(n)) end, case when not alone then pg_temp.coach(n) end,
    signal, 'rule', 'es', 'Van {q1} sesiones.', '{"q1": {"kind": "count", "value": 2, "of": "sessions"}}', shadow)
  returning id;
$$;

-- The event that tells a professional of one thing, and what it carries.
create function pg_temp.event(subject uuid) returns uuid language sql as $$
  select event.id from system.outbox_events as event
  where event.event_type = 'intelligence.left_for_professional.v1'
    and subject::text in (event.payload ->> 'notice_id', event.payload ->> 'proposal_id')
$$;
create function pg_temp.announced(subject uuid) returns jsonb language sql as $$
  select event.payload from system.outbox_events as event where event.id = pg_temp.event(subject) $$;
-- What the worker is answered when it asks whether an email goes for one thing.
create function pg_temp.take(subject uuid, kind text default 'worker', as_role text default 'allfit_api') returns jsonb
language plpgsql as $$
declare
  answer jsonb;
  asked uuid := pg_temp.event(subject);
begin
  perform pg_temp.actor(kind, case when kind = 'person' then 11 end), set_config('role', as_role, true);
  answer := intelligence.take_daily_email(asked);
  perform set_config('role', 'postgres', true);
  return answer;
exception when others then
  perform set_config('role', 'postgres', true);
  return to_jsonb(sqlstate);
end $$;
create function pg_temp.give_back(subject uuid, kind text default 'worker', as_role text default 'allfit_api') returns text
language plpgsql as $$
declare asked uuid := pg_temp.event(subject);
begin
  perform pg_temp.actor(kind, case when kind = 'person' then 11 end), set_config('role', as_role, true);
  perform intelligence.return_daily_email(asked);
  perform set_config('role', 'postgres', true);
  return 'done';
exception when others then
  perform set_config('role', 'postgres', true);
  return sqlstate;
end $$;
-- A day goes by for one professional.
create function pg_temp.next_day(membership integer) returns void language sql as $$
  update intelligence.daily_emails set taken_at = taken_at - interval '24 hours 1 minute'
  where membership_id = pg_temp.id('003', membership) $$;

-- One call as a person in Studio: the answer, or how it was refused.
create function pg_temp.asked(who integer, statement text) returns jsonb language plpgsql as $$
declare answer jsonb; said text;
begin
  perform pg_temp.actor('person', who), set_config('role', 'allfit_api', true);
  execute statement into answer;
  perform set_config('role', 'postgres', true);
  return answer;
exception when others then
  get stacked diagnostics said = pg_exception_detail;
  perform set_config('role', 'postgres', true);
  return jsonb_strip_nulls(jsonb_build_object('error', sqlstate, 'detail', nullif(said, '')));
end $$;
create function pg_temp.receipt(key integer, body integer) returns text language sql as $$
  select format('%L, gen_random_uuid(), decode(repeat(%L, 32), ''hex'')', pg_temp.id('0f3', key), lpad(body::text, 2, '0')) $$;
create function pg_temp.outcome(n integer) returns text language sql as $$
  select concat(receipt.http_status, ' ', receipt.outcome_code) from system.idempotency_keys as receipt
  where receipt.key = pg_temp.id('0f3', n) $$;
create function pg_temp.their_email(who integer, gym integer default 1, whose integer default null) returns jsonb language sql as $$
  select pg_temp.asked(who, format('select intelligence.read_professional_daily_email(%L, %L)',
    pg_temp.id('001', coalesce(whose, who)), pg_temp.id('002', gym))) $$;
create function pg_temp.sets_their_email(who integer, enabled boolean, key integer, body integer default 1, gym integer default 1)
returns jsonb language sql as $$
  select pg_temp.asked(who, format('select intelligence.set_professional_daily_email(%L, %L, %L, %s)',
    pg_temp.id('001', who), pg_temp.id('002', gym), enabled, pg_temp.receipt(key, body))) $$;
create function pg_temp.their_level(who integer, gym integer default 1) returns jsonb language sql as $$
  select pg_temp.asked(who, format('select intelligence.read_professional_level(%L, %L)', pg_temp.id('001', who), pg_temp.id('002', gym))) $$;
create function pg_temp.sets_level(who integer, level text, key integer, most boolean default false) returns jsonb language sql as $$
  select pg_temp.asked(who, format('select intelligence.%s(%L, %L, %L, %s)',
    case when most then 'set_organization_level' else 'set_professional_level' end,
    pg_temp.id('001', who), pg_temp.id('002', 1), level, pg_temp.receipt(key, 1))) $$;

-- ---------------------------------------------------------------------------
-- What is announced to a professional
-- ---------------------------------------------------------------------------

select pg_temp.proposed(1);
select is(pg_temp.announced(pg_temp.id('00b', 1)), jsonb_build_object('membership_id', pg_temp.id('003', 11),
    'person_id', pg_temp.id('001', 1), 'relationship_id', pg_temp.id('004', 1), 'proposal_id', pg_temp.id('00b', 1)),
  'T-ITL-EMAIL-01: a proposal written for a coach is announced with identifiers and nothing of what it says');

select pg_temp.told(2, 'missed-sessions'), pg_temp.told(3, 'performance-drop');
select is(pg_temp.announced(pg_temp.id('00c', 2)), jsonb_build_object('membership_id', pg_temp.id('003', 11),
    'person_id', pg_temp.id('001', 1), 'relationship_id', pg_temp.id('004', 1), 'notice_id', pg_temp.id('00c', 2)),
  'T-ITL-EMAIL-02: so is an alert, which is sessions she missed');
select isnt(pg_temp.event(pg_temp.id('00c', 3)), null, 'T-ITL-EMAIL-03: or a drop');

select pg_temp.told(4, 'progress'), pg_temp.told(5, 'nutrition-gap'), pg_temp.told(6, 'plan-ending'), pg_temp.told(7, 'stalled-progress');
select is((select count(pg_temp.event(pg_temp.id('00c', n))) from generate_series(4, 7) as n), 0::bigint,
  'T-ITL-EMAIL-04: a note for a coach waits in Studio and announces nothing');

select pg_temp.told(8, 'missed-sessions', shadow => true), pg_temp.proposed(9, 'shadow');
select is(coalesce(pg_temp.event(pg_temp.id('00c', 8)), pg_temp.event(pg_temp.id('00b', 9))), null,
  'T-ITL-EMAIL-05: nothing written in shadow is announced');

select pg_temp.told(20, 'missed-sessions', alone => true), pg_temp.proposed(21, alone => true);
select is(coalesce(pg_temp.event(pg_temp.id('00c', 20)), pg_temp.event(pg_temp.id('00b', 21))), null,
  'T-ITL-EMAIL-06: nor is what is written for her, which no professional decides');
select is((select count(*) from identity.person_notifications as notice
    where notice.subject_id in (pg_temp.id('00b', 1), pg_temp.id('00c', 2), pg_temp.id('00c', 3))), 0::bigint,
  'T-ITL-EMAIL-07: and what is for a coach reaches nobody''s bell');

-- ---------------------------------------------------------------------------
-- One email a day
-- ---------------------------------------------------------------------------

select is(pg_temp.take(pg_temp.id('00b', 1)), jsonb_build_object('contact', 'camilo.correo@example.test', 'locale', 'es',
    'organization_id', pg_temp.id('002', 1), 'organization_name', 'Gimnasio del correo', 'first', 'proposal', 'waiting', 7),
  'T-ITL-EMAIL-08: the first of the day is taken, with where it goes and how many things wait for him, notes included');
select is(pg_temp.take(pg_temp.id('00c', 2)), null, 'T-ITL-EMAIL-09: a second one the same day takes nothing');
select is(pg_temp.take(pg_temp.id('00b', 1)), null, 'T-ITL-EMAIL-10: and the same event asked again takes nothing: a retry sends no second email');

update intelligence.daily_emails set taken_at = taken_at - interval '23 hours 59 minutes' where membership_id = pg_temp.id('003', 11);
select is(pg_temp.take(pg_temp.id('00c', 2)), null, 'T-ITL-EMAIL-38: nor does one a minute short of twenty-four hours later');

select pg_temp.next_day(11);
select is(pg_temp.take(pg_temp.id('00c', 2)) - 'waiting', jsonb_build_object('contact', 'camilo.correo@example.test', 'locale', 'es',
    'organization_id', pg_temp.id('002', 1), 'organization_name', 'Gimnasio del correo', 'first', 'alert'),
  'T-ITL-EMAIL-11: a day later the next one is taken, and says it opened with an alert');

-- What waits and what no longer does. Ten expired, eleven was dismissed, four and five were seen.
select pg_temp.proposed(10, days_ago => 15), pg_temp.proposed(11), pg_temp.proposed(22), pg_temp.proposed(40), pg_temp.proposed(70);
select pg_temp.actor('person', 11);
update intelligence.proposals set status = 'dismissed', settled_at = clock_timestamp(), reason = 'not_now' where id = pg_temp.id('00b', 11);
update intelligence.notices set seen_at = clock_timestamp() where id in (pg_temp.id('00c', 4), pg_temp.id('00c', 5));
select pg_temp.next_day(11);
select is(pg_temp.take(pg_temp.id('00b', 10)), null, 'T-ITL-EMAIL-12: a proposal past its term opens no email');
select is(pg_temp.take(pg_temp.id('00b', 22)) -> 'waiting', '6'::jsonb,
  'T-ITL-EMAIL-13: it counts what still waits for him: nothing decided, expired, seen, in shadow or left for somebody else');

select is(pg_temp.take(pg_temp.id('00b', 70)), jsonb_build_object('contact', 'camilo.correo@example.test', 'locale', 'es',
    'organization_id', pg_temp.id('002', 2), 'organization_name', 'Gimnasio de al lado', 'first', 'proposal', 'waiting', 1),
  'T-ITL-EMAIL-14: at another gym he is another professional, with a day and a count of its own');
select is(pg_temp.take(pg_temp.id('00b', 40)), jsonb_build_object('contact', 'diana.correo@example.test', 'locale', 'en',
    'organization_id', pg_temp.id('002', 1), 'organization_name', 'Gimnasio del correo', 'first', 'proposal', 'waiting', 1),
  'T-ITL-EMAIL-15: and a colleague has hers, in the language she chose');

-- ---------------------------------------------------------------------------
-- Who turns it off (OP-ITL-026)
-- ---------------------------------------------------------------------------

select is(pg_temp.their_email(11), '{"enabled": true}', 'T-ITL-EMAIL-16: whoever never chose has the email on');
select is(pg_temp.sets_their_email(11, false, 1), '{"enabled": false, "replayed": false}', 'T-ITL-EMAIL-17: he turns it off');
select is(pg_temp.outcome(1), '200 assistant-daily-email-kept', 'T-ITL-EMAIL-18: and the command keeps its receipt');
select is(pg_temp.sets_their_email(11, false, 1), '{"enabled": false, "replayed": true}', 'T-ITL-EMAIL-IDEM-01: the same command again is the same answer');
select is(pg_temp.sets_their_email(11, true, 1, body => 2) ->> 'error', '23505',
  'T-ITL-EMAIL-IDEM-02: and its key with another body is refused');
select is(pg_temp.sets_their_email(11, false, 2) || jsonb_build_object('outcome', pg_temp.outcome(2)),
  '{"enabled": false, "replayed": false, "outcome": "200 assistant-daily-email-unchanged"}',
  'T-ITL-EMAIL-19: off again changes nothing');
select is(pg_temp.their_email(11), '{"enabled": false}', 'T-ITL-EMAIL-20: it reads off');
select is(pg_temp.their_level(11) ->> 'level', 'proposes', 'T-ITL-EMAIL-21: his level is what it was');
select pg_temp.sets_level(11, 'flags', 3);
select is(pg_temp.their_email(11) || pg_temp.their_level(11), '{"enabled": false, "level": "flags", "maximum_level": "proposes", "effective_level": "flags"}',
  'T-ITL-EMAIL-22: and choosing a level leaves the email as he set it');
select is(pg_temp.their_email(11, gym => 2), '{"enabled": true}', 'T-ITL-EMAIL-23: at his other gym it is still on');
select is(pg_temp.their_email(12), '{"enabled": true}', 'T-ITL-EMAIL-24: and a colleague''s is hers');
select is(pg_temp.their_email(12, gym => 2) ->> 'error', '42501', 'T-ITL-EMAIL-RLS-01: nobody reads it at a gym they are not of');
select is(pg_temp.their_email(12, whose => 11) ->> 'error', '42501', 'T-ITL-EMAIL-RLS-02: nor another''s');
select is(pg_temp.sets_their_email(12, false, 4, gym => 2) ->> 'error', '42501', 'T-ITL-EMAIL-RLS-03: nor sets it there');
select throws_ok(format($$insert into intelligence.settings (person_id, level, daily_email) values (%L, 'proposes', false)$$, pg_temp.id('001', 1)),
  '23514', null, 'T-ITL-EMAIL-INT-01: only a professional''s setting can turn the email off');

select pg_temp.next_day(11), pg_temp.proposed(12);
select is(pg_temp.take(pg_temp.id('00b', 12)), null, 'T-ITL-EMAIL-25: whoever turned it off is sent none');
select pg_temp.sets_their_email(11, true, 5);
select is(pg_temp.take(pg_temp.id('00b', 12)) ->> 'contact', 'camilo.correo@example.test',
  'T-ITL-EMAIL-26: and a refusal spent no day: on again, the same one is taken');

-- ---------------------------------------------------------------------------
-- Nothing about a client he may no longer see
-- ---------------------------------------------------------------------------

select pg_temp.next_day(11), pg_temp.next_day(12), pg_temp.proposed(41), pg_temp.told(42), pg_temp.told(30), pg_temp.proposed(31);
set local session_replication_role = replica;
update privacy.data_grants set status = 'revoked', revoked_at = clock_timestamp() where id = pg_temp.id('006', 4);
update relationships.relationship_professional_assignments set status = 'ended', valid_to = clock_timestamp() where id = pg_temp.id('005', 3);
set local session_replication_role = origin;
select is(pg_temp.take(pg_temp.id('00b', 41)), null, 'T-ITL-EMAIL-27: nothing goes once she no longer shares her training');
select is(pg_temp.take(pg_temp.id('00b', 31)), null, 'T-ITL-EMAIL-28: nor once he no longer attends her');
select pg_temp.proposed(13);
select is(pg_temp.take(pg_temp.id('00b', 13)) -> 'waiting', '8'::jsonb,
  'T-ITL-EMAIL-29: and what was left about her is no longer counted among what waits for him');

set local session_replication_role = replica;
update privacy.data_grants set status = 'active', revoked_at = null where id = pg_temp.id('006', 4);
set local session_replication_role = origin;
select pg_temp.actor('person', 12);
update intelligence.proposals set status = 'dismissed', settled_at = clock_timestamp(), reason = 'not_now' where id = pg_temp.id('00b', 41);
update intelligence.notices set seen_at = clock_timestamp() where id = pg_temp.id('00c', 42);
select is(coalesce(pg_temp.take(pg_temp.id('00b', 41)), pg_temp.take(pg_temp.id('00c', 42))), null,
  'T-ITL-EMAIL-30: what he already decided or saw opens no email');

-- ---------------------------------------------------------------------------
-- Who is not emailed at all
-- ---------------------------------------------------------------------------

select pg_temp.proposed(60), pg_temp.proposed(50);
select is(pg_temp.take(pg_temp.id('00b', 60)), null, 'T-ITL-EMAIL-31: an address nobody verified receives nothing');
select is(pg_temp.take(pg_temp.id('00b', 50)), null, 'T-ITL-EMAIL-32: nor whoever has no role that sees training, who would open Studio on nothing');

select pg_temp.proposed(43), pg_temp.sets_level(12, 'off', 6);
select is(pg_temp.take(pg_temp.id('00b', 43)), null, 'T-ITL-EMAIL-33: whoever turned the assistant off is told nothing by email');
select pg_temp.sets_level(12, 'proposes', 7), pg_temp.sets_level(15, 'off', 8, most => true);
select is(pg_temp.take(pg_temp.id('00b', 43)), null, 'T-ITL-EMAIL-34: nor anybody of a gym whose owner turned it off');
select pg_temp.sets_level(15, 'proposes', 9, most => true);
select is(pg_temp.take(pg_temp.id('00b', 43)) ->> 'contact', 'diana.correo@example.test', 'T-ITL-EMAIL-35: back on, it goes');

-- ---------------------------------------------------------------------------
-- A day given back, and who asks
-- ---------------------------------------------------------------------------

select pg_temp.proposed(44);
select is(pg_temp.give_back(pg_temp.id('00b', 44)) || ' ' || coalesce(pg_temp.take(pg_temp.id('00b', 44)) ->> 'contact', 'nothing'), 'done nothing',
  'T-ITL-EMAIL-36: an event that did not take the day cannot give it back');
select is(pg_temp.give_back(pg_temp.id('00b', 43)) || ' ' || coalesce(pg_temp.take(pg_temp.id('00b', 44)) ->> 'first', 'nothing'), 'done proposal',
  'T-ITL-EMAIL-37: the one that took it gives it back when its email did not go, and the next is taken');

select is(pg_temp.take(pg_temp.id('00b', 44), 'person') #>> '{}', '42501', 'T-ITL-EMAIL-RLS-04: only the worker asks whether an email goes');
select is(pg_temp.give_back(pg_temp.id('00b', 44), 'person'), '42501', 'T-ITL-EMAIL-RLS-05: and only the worker gives a day back');
select is(pg_temp.take(pg_temp.id('00b', 44), as_role => 'allfit_assistant') #>> '{}', '42501',
  'T-ITL-EMAIL-RLS-06: the assistant''s own role cannot ask');
-- The days themselves: as the API, and as the owner of the table with and without a professional named.
create function pg_temp.days(as_role text, named integer default null) returns text language plpgsql as $$
declare seen text;
begin
  perform pg_temp.actor('worker'), set_config('role', as_role, true);
  if named is not null then
    perform access_control.open_contract_scope('assistant_daily_email', pg_temp.id('003', named));
  end if;
  select coalesce(string_agg(right(day.membership_id::text, 2), ',' order by day.membership_id), 'none') into seen
  from intelligence.daily_emails as day;
  perform set_config('role', 'postgres', true), pg_temp.actor('assistant');
  return seen;
exception when others then
  perform set_config('role', 'postgres', true);
  return sqlstate;
end $$;
create function pg_temp.writes_day(named integer, whose integer) returns text language plpgsql as $$
begin
  perform pg_temp.actor('worker'), set_config('role', 'allfit_owner', true),
          access_control.open_contract_scope('assistant_daily_email', pg_temp.id('003', named));
  insert into intelligence.daily_emails (membership_id, event_id, taken_at)
  values (pg_temp.id('003', whose), gen_random_uuid(), clock_timestamp());
  perform set_config('role', 'postgres', true), pg_temp.actor('assistant');
  return 'written';
exception when others then
  perform set_config('role', 'postgres', true);
  return sqlstate;
end $$;
select is(pg_temp.days('allfit_api'), '42501', 'T-ITL-EMAIL-RLS-07: the API never reads the days themselves');
select is(pg_temp.days('allfit_owner'), 'none', 'T-ITL-EMAIL-RLS-08: with no professional named, the owner of the table sees no day');
select is(pg_temp.days('allfit_owner', 12), '12', 'T-ITL-EMAIL-RLS-09: with one named it sees hers and no other');
select is(pg_temp.writes_day(14, 14) || ' ' || pg_temp.writes_day(14, 13), 'written 42501',
  'T-ITL-EMAIL-RLS-10: and writes the day of the one named, never another''s');
select is((select string_agg(role || ':' || routine, ', ' order by role, routine)
           from unnest(array['allfit_api', 'allfit_assistant']) as role
           cross join unnest(array['intelligence.take_daily_email(uuid)', 'intelligence.return_daily_email(uuid)',
                  'intelligence.read_professional_daily_email(uuid, uuid)',
                  'intelligence.set_professional_daily_email(uuid, uuid, boolean, uuid, uuid, bytea)',
                  'intelligence.daily_email_of(uuid)', 'intelligence.write_daily_email(uuid, boolean)',
                  'intelligence.waits_for_professional(uuid, timestamp with time zone)',
                  'intelligence.still_waits_for(uuid, uuid, uuid, timestamp with time zone)',
                  'intelligence.tell_professional_tg()']) as routine
           where has_function_privilege(role, routine, 'execute')),
  'allfit_api:intelligence.read_professional_daily_email(uuid, uuid), allfit_api:intelligence.return_daily_email(uuid), '
  || 'allfit_api:intelligence.set_professional_daily_email(uuid, uuid, boolean, uuid, uuid, bytea), '
  || 'allfit_api:intelligence.take_daily_email(uuid)',
  'T-ITL-EMAIL-RLS-11: the two commands of Studio and the two questions of the worker are all a runtime role may run');

select * from finish();
rollback;
