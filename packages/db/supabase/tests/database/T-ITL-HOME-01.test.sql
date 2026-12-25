-- What the assistant left for a coach shows in Studio's home (ADR-057, decision 11; HU-STUDIO-089,
-- criteria 1, 3, 5 and 6; OP-REL-020).
--
-- The gym, its people, their sharing and their weeks are those of T-REL-TODAY-02: Camilo attends
-- Ana, Bea, Ciro, Dora, who withdrew her training, and Kai; his cover of Eli ran out, and Diana
-- attends Eli and Fer. Ana and Bea left sessions of last week unlogged, so the home already lists
-- them. The proposals and notices are planted as the service leaves them.
begin;

select plan(19);

insert into identity.people (id, given_name, family_name, status)
values
  ('019f8000-0000-7000-8000-000000000001', 'Ana', 'Client', 'active'),
  ('019f8000-0000-7000-8000-000000000002', 'Bea', 'Client', 'active'),
  ('019f8000-0000-7000-8000-000000000003', 'Ciro', 'Client', 'active'),
  ('019f8000-0000-7000-8000-000000000004', 'Dora', 'Client', 'active'),
  ('019f8000-0000-7000-8000-000000000005', 'Eli', 'Client', 'active'),
  ('019f8000-0000-7000-8000-000000000006', 'Fer', 'Client', 'active'),
  ('019f8000-0000-7000-8000-000000000007', 'Kai', 'Client', 'active'),
  ('019f8000-0000-7000-8000-000000000011', 'Olivia', 'Owner', 'active'),
  ('019f8000-0000-7000-8000-000000000012', 'Camilo', 'Coach', 'active'),
  ('019f8000-0000-7000-8000-000000000013', 'Diana', 'Coach', 'active'),
  ('019f8000-0000-7000-8000-000000000014', 'Hugo', 'Desk', 'active');

insert into organizations.organizations (id, type_code, display_name, responsible_party)
values ('019f8000-0000-7000-8000-000000000101', 'gym', 'Gym Semana',
  '{"party_kind":"legal_entity","party_name":"Semana SAS","purpose":"studio_operations"}');

insert into organizations.organization_memberships (id, organization_id, person_id, status)
values
  ('019f8000-0000-7000-8000-000000000211', '019f8000-0000-7000-8000-000000000101', '019f8000-0000-7000-8000-000000000011', 'active'),
  ('019f8000-0000-7000-8000-000000000212', '019f8000-0000-7000-8000-000000000101', '019f8000-0000-7000-8000-000000000012', 'active'),
  ('019f8000-0000-7000-8000-000000000213', '019f8000-0000-7000-8000-000000000101', '019f8000-0000-7000-8000-000000000013', 'active'),
  ('019f8000-0000-7000-8000-000000000214', '019f8000-0000-7000-8000-000000000101', '019f8000-0000-7000-8000-000000000014', 'active');
insert into organizations.membership_roles (membership_id, role_code)
values
  ('019f8000-0000-7000-8000-000000000211', 'owner'),
  ('019f8000-0000-7000-8000-000000000212', 'coach'),
  ('019f8000-0000-7000-8000-000000000213', 'coach'),
  ('019f8000-0000-7000-8000-000000000214', 'coach'),
  ('019f8000-0000-7000-8000-000000000214', 'staff');

insert into relationships.service_relationships (id, person_id, organization_id, status, started_at)
select ('019f8000-0000-7000-8000-00000000070' || n)::uuid, ('019f8000-0000-7000-8000-00000000000' || n)::uuid,
       '019f8000-0000-7000-8000-000000000101', 'active', now() - interval '2 years'
from generate_series(1, 7) as n;

insert into relationships.relationship_professional_assignments (
  id, relationship_id, person_id, organization_id, membership_id, covers_membership_id,
  kind, status, valid_from, ends_on, accepted_by_person_at
)
select id, ('019f8000-0000-7000-8000-00000000070' || n)::uuid, ('019f8000-0000-7000-8000-00000000000' || n)::uuid,
       '019f8000-0000-7000-8000-000000000101', membership, covers,
       kind::relationships.assignment_kind, 'active', now() - interval '2 years', ends_on, accepted
from (values
  ('019f8000-0000-7000-8000-000000000801'::uuid, 1, '019f8000-0000-7000-8000-000000000212'::uuid, null::uuid, 'holder', null::date, null::timestamptz),
  ('019f8000-0000-7000-8000-000000000802', 2, '019f8000-0000-7000-8000-000000000212', null, 'holder', null, null),
  ('019f8000-0000-7000-8000-000000000803', 3, '019f8000-0000-7000-8000-000000000212', null, 'holder', null, null),
  ('019f8000-0000-7000-8000-000000000804', 4, '019f8000-0000-7000-8000-000000000212', null, 'holder', null, null),
  ('019f8000-0000-7000-8000-000000000805', 5, '019f8000-0000-7000-8000-000000000213', null, 'holder', null, null),
  -- Camilo's cover of Eli ran out yesterday.
  ('019f8000-0000-7000-8000-000000000815', 5, '019f8000-0000-7000-8000-000000000212', '019f8000-0000-7000-8000-000000000213',
   'substitute', current_date - 1, now() - interval '20 days'),
  ('019f8000-0000-7000-8000-000000000806', 6, '019f8000-0000-7000-8000-000000000213', null, 'holder', null, null),
  ('019f8000-0000-7000-8000-000000000807', 7, '019f8000-0000-7000-8000-000000000212', null, 'holder', null, null)
) as row (id, n, membership, covers, kind, ends_on, accepted);

-- Each of them shares her training with the gym.
insert into privacy.scope_definitions (id, scope_code, version_number, status)
values ('019f8000-0000-7000-8000-000000000301', 'relationship_training', 71, 'draft');
update privacy.scope_definitions set status = 'published', published_at = clock_timestamp()
where id = '019f8000-0000-7000-8000-000000000301';

insert into identity.invitations (
  id, organization_id, issued_by_membership_id, channel, contact,
  token_hash, token_key_version, proposal_hash, responsible_party, status, expires_at
)
select ('019f8000-0000-7000-8000-00000000040' || n)::uuid, '019f8000-0000-7000-8000-000000000101',
       '019f8000-0000-7000-8000-000000000211', 'email', 'client' || n || '@example.test',
       extensions.digest('week-token-' || n, 'sha256'), 1, extensions.digest('week-proposal-' || n, 'sha256'),
       '{"party_kind":"legal_entity","party_name":"Semana SAS","purpose":"studio_operations"}',
       'completed', clock_timestamp() + interval '7 days'
from generate_series(1, 7) as n;
insert into identity.invitation_intents (id, invitation_id, kind, status)
select ('019f8000-0000-7000-8000-00000000050' || n)::uuid, ('019f8000-0000-7000-8000-00000000040' || n)::uuid,
       'service_relationship', 'pending'
from generate_series(1, 7) as n;
insert into privacy.invitation_scope_options (
  id, invitation_intent_id, scope_definition_id, scope_code,
  offered_access_level, purpose, presented_snapshot, decision, decided_at
)
select ('019f8000-0000-7000-8000-00000000060' || n)::uuid, ('019f8000-0000-7000-8000-00000000050' || n)::uuid,
       '019f8000-0000-7000-8000-000000000301', 'relationship_training', 'read', 'Plan the training',
       '{"title":"Shared"}'::jsonb, 'accepted'::privacy.consent_decision, clock_timestamp()
from generate_series(1, 7) as n;
insert into privacy.consent_events (
  id, person_id, relationship_id, organization_id, invitation_scope_option_id,
  scope_definition_id, scope_code, decision, presented_snapshot
)
select ('019f8000-0000-7000-8000-000000000a0' || n)::uuid, ('019f8000-0000-7000-8000-00000000000' || n)::uuid,
       ('019f8000-0000-7000-8000-00000000070' || n)::uuid, '019f8000-0000-7000-8000-000000000101',
       ('019f8000-0000-7000-8000-00000000060' || n)::uuid, '019f8000-0000-7000-8000-000000000301',
       'relationship_training', 'accepted'::privacy.consent_decision, '{"title":"Shared"}'::jsonb
from generate_series(1, 7) as n;
insert into privacy.data_grants (
  id, person_id, relationship_id, organization_id, scope_definition_id, scope_code,
  consent_event_id, access_level, purpose
)
select ('019f8000-0000-7000-8000-000000000a0' || n)::uuid, ('019f8000-0000-7000-8000-00000000000' || n)::uuid,
       ('019f8000-0000-7000-8000-00000000070' || n)::uuid, '019f8000-0000-7000-8000-000000000101',
       '019f8000-0000-7000-8000-000000000301', 'relationship_training',
       ('019f8000-0000-7000-8000-000000000a0' || n)::uuid, 'read', 'Plan the training'
from generate_series(1, 7) as n;

-- Dora withdrew hers.
update privacy.data_grants set status = 'revoked', revoked_at = clock_timestamp()
where id = '019f8000-0000-7000-8000-000000000a04';

-- One routine in one program, assigned to each of them by the gym.
insert into planning.session_templates (id, content_scope, owner_organization_id, owner_person_id, author_person_id, discipline_code, status)
values ('019f8000-0000-7000-8000-000000000311', 'organization', '019f8000-0000-7000-8000-000000000101', null,
        '019f8000-0000-7000-8000-000000000012', 'test_strength', 'published');
insert into planning.programs (id, content_scope, owner_organization_id, owner_person_id, author_person_id, status)
values ('019f8000-0000-7000-8000-000000000331', 'organization', '019f8000-0000-7000-8000-000000000101', null,
        '019f8000-0000-7000-8000-000000000012', 'published');
select set_config('app.planning_publication', 'true', true);
insert into planning.session_template_versions (id, template_id, version_number, discipline_code, activity_type_id, title, content_hash)
values ('019f8000-0000-7000-8000-000000000312', '019f8000-0000-7000-8000-000000000311', 1, 'test_strength',
        '019c0000-0000-7000-8000-000000000011', 'Fuerza', decode(repeat('e1', 32), 'hex'));
insert into planning.program_versions (id, program_id, version_number, title, content_hash, status, repeats_forever)
values ('019f8000-0000-7000-8000-000000000332', '019f8000-0000-7000-8000-000000000331', 1, 'Bloque',
        decode(repeat('e2', 32), 'hex'), 'published', true);
insert into planning.program_version_sessions (program_version_id, template_version_id, position, week, day)
values ('019f8000-0000-7000-8000-000000000332', '019f8000-0000-7000-8000-000000000312', 1, 1, 1);
select set_config('app.planning_publication', '', true);

insert into planning.program_assignments (id, person_id, program_version_id, origin_relationship_id, lifecycle, starts_on, timezone, assigned_at, display_order)
select ('019f8000-0000-7000-8000-00000000090' || n)::uuid, ('019f8000-0000-7000-8000-00000000000' || n)::uuid,
       '019f8000-0000-7000-8000-000000000332', ('019f8000-0000-7000-8000-00000000070' || n)::uuid,
       'active', '2025-10-01', 'America/Bogota', now() - interval '1 year', 1
from generate_series(1, 7) as n;
insert into planning.assignment_management_periods (assignment_id, person_id, relationship_id, started_at)
select ('019f8000-0000-7000-8000-00000000090' || n)::uuid, ('019f8000-0000-7000-8000-00000000000' || n)::uuid,
       ('019f8000-0000-7000-8000-00000000070' || n)::uuid, now() - interval '1 year'
from generate_series(1, 7) as n;

select (date_trunc('week', (now() at time zone 'America/Bogota')::date) - interval '7 days')::date as last_week,
       date_trunc('week', (now() at time zone 'America/Bogota')::date)::date as this_week \gset

create function pg_temp.planned(id uuid, n integer, week date, day integer, status text) returns void
language sql as $$
  insert into planning.planned_sessions (id, assignment_id, person_id, template_version_id, scheduled_at, timezone, week_starts_on, program_day, status)
  values (id, ('019f8000-0000-7000-8000-00000000090' || n)::uuid, ('019f8000-0000-7000-8000-00000000000' || n)::uuid,
          '019f8000-0000-7000-8000-000000000312',
          ((week + day - 1)::timestamp + interval '7 hours') at time zone 'America/Bogota',
          'America/Bogota', week, day, status)
$$;

create function pg_temp.trained(id uuid, n integer, ended timestamptz, annulled boolean, inside boolean, planned uuid)
returns void language plpgsql as $$
begin
  insert into execution.executed_sessions (
    id, person_id, activity_type_id, result_contract_id, contract_version, is_autonomous,
    context_relationship_id, context_organization_id, started_at, ended_at, timezone,
    execution_status, validation_status, requested_level, achieved_level, capture_source,
    annulled_at, annulment_reason
  ) values (
    id, ('019f8000-0000-7000-8000-00000000000' || n)::uuid, '019c0000-0000-7000-8000-000000000011',
    '019c0000-0000-7000-8000-000000000031', 1, not inside,
    case when inside then ('019f8000-0000-7000-8000-00000000070' || n)::uuid end,
    case when inside then '019f8000-0000-7000-8000-000000000101'::uuid end,
    ended - interval '1 hour', ended, 'America/Bogota', 'completed',
    case when annulled then 'annulled' else 'valid' end::execution.validation_status,
    'detailed', 'detailed', 'manual',
    case when annulled then ended + interval '5 minutes' end,
    case when annulled then 'Duplicada' end
  );
  if planned is not null then
    insert into execution.planned_session_executions (planned_session_id, executed_session_id, person_id, attempt_number, is_primary)
    values (planned, id, ('019f8000-0000-7000-8000-00000000000' || n)::uuid, 1, true);
  end if;
end
$$;

-- Ana, last week: one logged, one not, one cancelled, one paused. One unlogged this
-- week and one the week before, which are not the closed week.
select pg_temp.planned('019f8000-0000-7000-8000-000000000c11', 1, :'last_week', 1, 'completed');
select pg_temp.planned('019f8000-0000-7000-8000-000000000c12', 1, :'last_week', 2, 'scheduled');
select pg_temp.planned('019f8000-0000-7000-8000-000000000c13', 1, :'last_week', 3, 'cancelled');
select pg_temp.planned('019f8000-0000-7000-8000-000000000c14', 1, :'last_week', 4, 'paused');
select pg_temp.planned('019f8000-0000-7000-8000-000000000c15', 1, :'this_week', 1, 'scheduled');
select pg_temp.planned('019f8000-0000-7000-8000-000000000c16', 1, (:'last_week'::date - 7), 1, 'scheduled');
select pg_temp.trained('019f8000-0000-7000-8000-000000000e11', 1,
  ((:'last_week'::date)::timestamp + interval '8 hours') at time zone 'America/Bogota', false, true,
  '019f8000-0000-7000-8000-000000000c11');

-- Bea, last week: one she logged and annulled, one she never logged. Lately: a session two
-- hours ago, one three days ago, one annulled and one trained alone.
select pg_temp.planned('019f8000-0000-7000-8000-000000000c21', 2, :'last_week', 1, 'completed');
select pg_temp.planned('019f8000-0000-7000-8000-000000000c22', 2, :'last_week', 3, 'scheduled');
select pg_temp.trained('019f8000-0000-7000-8000-000000000e21', 2,
  ((:'last_week'::date)::timestamp + interval '8 hours') at time zone 'America/Bogota', true, true,
  '019f8000-0000-7000-8000-000000000c21');
select pg_temp.trained('019f8000-0000-7000-8000-000000000e22', 2, clock_timestamp() - interval '2 hours', false, true, null);
select pg_temp.trained('019f8000-0000-7000-8000-000000000e23', 2, clock_timestamp() - interval '3 days', false, true, null);
select pg_temp.trained('019f8000-0000-7000-8000-000000000e24', 2, clock_timestamp() - interval '1 hour', true, true, null);
select pg_temp.trained('019f8000-0000-7000-8000-000000000e25', 2, clock_timestamp() - interval '1 hour', false, false, null);
select to_jsonb(ended_at) as bea_last from execution.executed_sessions
where id = '019f8000-0000-7000-8000-000000000e22' \gset

-- Ciro logged all of it; Dora, Eli and Fer did not, but are not Camilo's to look at.
select pg_temp.planned('019f8000-0000-7000-8000-000000000c31', 3, :'last_week', 1, 'completed');
select pg_temp.trained('019f8000-0000-7000-8000-000000000e31', 3,
  ((:'last_week'::date)::timestamp + interval '8 hours') at time zone 'America/Bogota', false, true,
  '019f8000-0000-7000-8000-000000000c31');
select pg_temp.planned('019f8000-0000-7000-8000-000000000c41', 4, :'last_week', 1, 'scheduled');
select pg_temp.planned('019f8000-0000-7000-8000-000000000c51', 5, :'last_week', 1, 'scheduled');
select pg_temp.planned('019f8000-0000-7000-8000-000000000c61', 6, :'last_week', 1, 'scheduled');

-- Kai: one unlogged in the week of 2025-10-20 and one in the week of 2025-10-27.
select pg_temp.planned('019f8000-0000-7000-8000-000000000c71', 7, '2025-10-20', 3, 'scheduled');
select pg_temp.planned('019f8000-0000-7000-8000-000000000c72', 7, '2025-10-27', 3, 'scheduled');


create function pg_temp.id(family text, n integer) returns uuid language sql immutable as $$
  select ('019f8000-0000-7000-8000-' || family || lpad(n::text, 9, '0'))::uuid $$;
create function pg_temp.person(n integer) returns uuid language sql immutable as $$
  select ('019f8000-0000-7000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
create function pg_temp.relationship(n integer) returns uuid language sql immutable as $$
  select ('019f8000-0000-7000-8000-00000000070' || n)::uuid $$;
create function pg_temp.membership(n integer) returns uuid language sql immutable as $$
  select ('019f8000-0000-7000-8000-0000000002' || n)::uuid $$;

set local session_replication_role = replica;
-- A notice left for a coach about a client. `n` names it and its run.
create function pg_temp.told(n integer, client integer, coach integer, kind text, hours_ago integer,
  seen boolean default false, shadow boolean default false)
returns void language sql as $$
  insert into intelligence.runs (id, capability, subject_person_id, contract, relationship_id, recipient_membership_id, asked_for,
    is_shadow, started_at, finished_at, outcome, outcome_reason)
  values (pg_temp.id('0f1', n), 'signal-response', pg_temp.person(client), 'signal-response/1', pg_temp.relationship(client),
    pg_temp.membership(coach), 'notice', shadow, now() - make_interval(hours => hours_ago), now() - make_interval(hours => hours_ago),
    'fallback', 'no-model');
  insert into intelligence.notices (id, run_id, subject_person_id, relationship_id, recipient_membership_id, signal_kind, movement_id,
    written_by, language, message, figures, is_shadow, created_at, seen_at)
  values (pg_temp.id('0f2', n), pg_temp.id('0f1', n), pg_temp.person(client), pg_temp.relationship(client), pg_temp.membership(coach),
    kind, null, 'rule', 'es', '{person} faltó a {q1} sesiones.', '{"q1": {"kind": "count", "value": 2, "of": "sessions"}}', shadow,
    now() - make_interval(hours => hours_ago), case when seen then now() end);
$$;
-- A proposal left for a coach about a client.
create function pg_temp.proposed(n integer, client integer, coach integer, kind text, hours_ago integer, status text default 'pending')
returns void language sql as $$
  insert into intelligence.runs (id, capability, subject_person_id, contract)
  values (pg_temp.id('0f3', n), 'signal-response', pg_temp.person(client), 'signal-response/1');
  insert into intelligence.proposals (id, run_id, subject_person_id, relationship_id, recipient_membership_id, signal_kind, movement_id,
    change, assignment_id, status, language, message, for_person, figures, created_at, settled_at, reason)
  values (pg_temp.id('0f4', n), pg_temp.id('0f3', n), pg_temp.person(client), pg_temp.relationship(client), pg_temp.membership(coach),
    kind, null, case when kind = 'missed-sessions' then 'observation' else 'prescription' end,
    case when kind <> 'missed-sessions' then ('019f8000-0000-7000-8000-00000000090' || client)::uuid end, status, 'es',
    '{person} lleva {q1} semanas igual.', 'Te espero esta semana.', '{"q1": {"kind": "count", "value": 3, "of": "weeks"}}',
    now() - make_interval(hours => hours_ago), case when status = 'dismissed' then now() end,
    case when status = 'dismissed' then 'not_now' end);
$$;
-- Ana, whom the home lists for a session not logged: her missed sessions, and a drop.
select pg_temp.told(1, 1, 12, 'missed-sessions', 30), pg_temp.proposed(1, 1, 12, 'missed-sessions', 30),
       pg_temp.told(2, 1, 12, 'performance-drop', 50);
-- Ciro, whom the home does not list: missed sessions, a proposal, and what does not wait.
select pg_temp.told(3, 3, 12, 'missed-sessions', 20), pg_temp.proposed(2, 3, 12, 'stalled-progress', 10),
       pg_temp.told(4, 3, 12, 'progress', 5, seen => true), pg_temp.told(5, 3, 12, 'progress', 4, shadow => true),
       pg_temp.proposed(3, 3, 12, 'stalled-progress', 15 * 24), pg_temp.proposed(4, 3, 12, 'stalled-progress', 6, 'dismissed'),
       pg_temp.told(6, 3, 13, 'progress', 3);
-- Dora withdrew her training, and Eli is no longer his to attend: both have something written for him.
select pg_temp.told(7, 4, 12, 'performance-drop', 2), pg_temp.told(8, 5, 12, 'performance-drop', 2),
       pg_temp.told(9, 5, 13, 'performance-drop', 2);
-- Kai: the newest of all. And one written for Hugo, who attends nobody, about Ana.
select pg_temp.proposed(5, 7, 12, 'performance-drop', 1), pg_temp.told(10, 1, 14, 'progress', 1);
set local session_replication_role = origin;

create function pg_temp.act(person uuid, request uuid) returns void language plpgsql as $$
begin
  perform set_config('app.actor_kind', 'person', true), set_config('app.actor_person_id', person::text, true),
          set_config('app.actor_org_id', '', true), set_config('app.actor_membership_id', '', true),
          set_config('app.contract_scope_purpose', '', true), set_config('app.contract_scope_id', '', true),
          set_config('app.contract_scope_token', '', true), set_config('app.request_id', coalesce(request::text, ''), true);
end $$;
-- The home as one member reads it. `request` names the read on the access log.
create function pg_temp.today(member integer, request integer default null) returns jsonb language plpgsql as $$
declare answer jsonb;
begin
  perform pg_temp.act(pg_temp.person(member), coalesce(pg_temp.id('0b0', request), gen_random_uuid()));
  perform set_config('role', 'allfit_api', true);
  answer := relationships.read_studio_today(pg_temp.person(member), '019f8000-0000-7000-8000-000000000101');
  perform set_config('role', 'postgres', true);
  return answer;
end $$;
create function pg_temp.home(member integer, request integer default null) returns jsonb language sql as $$
  select pg_temp.today(member, request) -> 'notices' $$;
create function pg_temp.waiting(member integer) returns jsonb language sql as $$
  select coalesce(jsonb_agg(jsonb_build_array(item ->> 'display_name', item -> 'proposals', item -> 'notices') order by place), '[]')
  from jsonb_array_elements(pg_temp.home(member) #> '{assistant,items}') with ordinality as listed(item, place) $$;

select pg_temp.home(12, 1) as camilo \gset

-- ---------------------------------------------------------------------------
-- What waits for him
-- ---------------------------------------------------------------------------

select is((:'camilo'::jsonb) #> '{assistant,count}', '3'::jsonb,
  'T-ITL-HOME-01 three of his clients have something of the assistant waiting for him');
select is((select jsonb_agg(jsonb_build_array(item ->> 'display_name', item -> 'proposals', item -> 'notices') order by place)
           from jsonb_array_elements((:'camilo'::jsonb) #> '{assistant,items}') with ordinality as listed(item, place)),
  '[["Kai Client", 1, 0], ["Ciro Client", 1, 1], ["Ana Client", 0, 1]]'::jsonb,
  'T-ITL-HOME-02 what waits to be decided first, the newest first: not what he saw, what expired, what he dismissed or what was written in shadow');
select is(((:'camilo'::jsonb) #> '{assistant,items,1}') - 'latest_at', jsonb_build_object(
    'person_id', pg_temp.person(3), 'display_name', 'Ciro Client', 'relationship_id', pg_temp.relationship(3),
    'proposals', 1, 'notices', 1),
  'T-ITL-HOME-03 an entry names the client and counts what waits, and carries none of its words');
select is((select jsonb_agg(jsonb_build_array(item ->> 'display_name', item #> '{assistant,proposals}', item #> '{assistant,notices}') order by place)
           from jsonb_array_elements((:'camilo'::jsonb) #> '{training,items}') with ordinality as listed(item, place)),
  '[["Bea Client", 0, 0], ["Ana Client", 1, 1]]'::jsonb,
  'T-ITL-HOME-04 her missed sessions stay in the entry the home already shows, with what the assistant left about them');
select is((:'camilo'::jsonb) #> '{training,count}', '2'::jsonb, 'T-ITL-HOME-05 and that entry is still one');
select is(pg_temp.waiting(13), '[["Eli Client", 0, 1]]'::jsonb,
  'T-ITL-HOME-RLS-01 Diana reads what was left for her, and nothing of what was left for Camilo');
select is((select jsonb_agg(person ->> 'display_name') from jsonb_array_elements((:'camilo'::jsonb) #> '{assistant,items}') as person
           where person ->> 'display_name' in ('Dora Client', 'Eli Client')), null,
  'T-ITL-HOME-RLS-02 nothing is said of a client who withdrew her training, or whom he no longer attends');
select is(jsonb_build_array(pg_temp.home(11) ? 'assistant', pg_temp.home(14) -> 'assistant'), '[false, {"count": 0, "items": []}]'::jsonb,
  'T-ITL-HOME-RLS-03 the owner, who reads no training, has no such entry; Hugo, who sees every client from the desk and attends none, has it empty');
select is((select array_agg(subject_person_id order by subject_person_id) from privacy.access_events where request_id = pg_temp.id('0b0', 1)),
  array[pg_temp.person(1), pg_temp.person(2), pg_temp.person(3), pg_temp.person(7)],
  'T-ITL-HOME-06 it rests on the look the home already records: one line a client, and none for Dora or Eli');
select ok(current_setting('app.contract_scope_id', true) = '' and current_setting('app.contract_scope_purpose', true) = '',
  'T-ITL-HOME-07 no scope stays open after the read');


-- ---------------------------------------------------------------------------
-- A home that lists five other clients
-- ---------------------------------------------------------------------------

savepoint crowded;
insert into identity.people (id, given_name, family_name, status)
values (pg_temp.person(8), 'Gil', 'Client', 'active'), (pg_temp.person(9), 'Hana', 'Client', 'active');
insert into relationships.service_relationships (id, person_id, organization_id, status, started_at)
select ('019f8000-0000-7000-8000-00000000070' || n)::uuid, ('019f8000-0000-7000-8000-00000000000' || n)::uuid,
       '019f8000-0000-7000-8000-000000000101', 'active', now() - interval '2 years'
from generate_series(8, 9) as n;
insert into identity.invitations (
  id, organization_id, issued_by_membership_id, channel, contact,
  token_hash, token_key_version, proposal_hash, responsible_party, status, expires_at
)
select ('019f8000-0000-7000-8000-00000000040' || n)::uuid, '019f8000-0000-7000-8000-000000000101',
       '019f8000-0000-7000-8000-000000000211', 'email', 'client' || n || '@example.test',
       extensions.digest('week-token-' || n, 'sha256'), 1, extensions.digest('week-proposal-' || n, 'sha256'),
       '{"party_kind":"legal_entity","party_name":"Semana SAS","purpose":"studio_operations"}',
       'completed', clock_timestamp() + interval '7 days'
from generate_series(8, 9) as n;
insert into identity.invitation_intents (id, invitation_id, kind, status)
select ('019f8000-0000-7000-8000-00000000050' || n)::uuid, ('019f8000-0000-7000-8000-00000000040' || n)::uuid,
       'service_relationship', 'pending'
from generate_series(8, 9) as n;
insert into privacy.invitation_scope_options (
  id, invitation_intent_id, scope_definition_id, scope_code,
  offered_access_level, purpose, presented_snapshot, decision, decided_at
)
select ('019f8000-0000-7000-8000-00000000060' || n)::uuid, ('019f8000-0000-7000-8000-00000000050' || n)::uuid,
       '019f8000-0000-7000-8000-000000000301', 'relationship_training', 'read', 'Plan the training',
       '{"title":"Shared"}'::jsonb, 'accepted'::privacy.consent_decision, clock_timestamp()
from generate_series(8, 9) as n;
insert into privacy.consent_events (
  id, person_id, relationship_id, organization_id, invitation_scope_option_id,
  scope_definition_id, scope_code, decision, presented_snapshot
)
select ('019f8000-0000-7000-8000-000000000a0' || n)::uuid, ('019f8000-0000-7000-8000-00000000000' || n)::uuid,
       ('019f8000-0000-7000-8000-00000000070' || n)::uuid, '019f8000-0000-7000-8000-000000000101',
       ('019f8000-0000-7000-8000-00000000060' || n)::uuid, '019f8000-0000-7000-8000-000000000301',
       'relationship_training', 'accepted'::privacy.consent_decision, '{"title":"Shared"}'::jsonb
from generate_series(8, 9) as n;
insert into privacy.data_grants (
  id, person_id, relationship_id, organization_id, scope_definition_id, scope_code,
  consent_event_id, access_level, purpose
)
select ('019f8000-0000-7000-8000-000000000a0' || n)::uuid, ('019f8000-0000-7000-8000-00000000000' || n)::uuid,
       ('019f8000-0000-7000-8000-00000000070' || n)::uuid, '019f8000-0000-7000-8000-000000000101',
       '019f8000-0000-7000-8000-000000000301', 'relationship_training',
       ('019f8000-0000-7000-8000-000000000a0' || n)::uuid, 'read', 'Plan the training'
from generate_series(8, 9) as n;
insert into planning.program_assignments (id, person_id, program_version_id, origin_relationship_id, lifecycle, starts_on, timezone, assigned_at, display_order)
select ('019f8000-0000-7000-8000-00000000090' || n)::uuid, ('019f8000-0000-7000-8000-00000000000' || n)::uuid,
       '019f8000-0000-7000-8000-000000000332', ('019f8000-0000-7000-8000-00000000070' || n)::uuid,
       'active', '2025-10-01', 'America/Bogota', now() - interval '1 year', 1
from generate_series(8, 9) as n;
insert into planning.assignment_management_periods (assignment_id, person_id, relationship_id, started_at)
select ('019f8000-0000-7000-8000-00000000090' || n)::uuid, ('019f8000-0000-7000-8000-00000000000' || n)::uuid,
       ('019f8000-0000-7000-8000-00000000070' || n)::uuid, now() - interval '1 year'
from generate_series(8, 9) as n;
insert into relationships.relationship_professional_assignments (
  id, relationship_id, person_id, organization_id, membership_id, kind, status, valid_from)
select ('019f8000-0000-7000-8000-00000000080' || n)::uuid, pg_temp.relationship(n), pg_temp.person(n),
       '019f8000-0000-7000-8000-000000000101', pg_temp.membership(12), 'holder', 'active', now() - interval '2 years'
from generate_series(8, 9) as n;
-- Ciro, Kai, Gil and Hana each left two of last week unlogged: with Bea they are five ahead of Ana.
select pg_temp.planned(('019f8000-0000-7000-8000-000000000d' || n || day)::uuid, n, :'last_week', day, 'scheduled')
from unnest(array[3, 7, 8, 9]) as n cross join generate_series(5, 6) as day;
select pg_temp.home(12) as crowded \gset
select is((select jsonb_agg(item ->> 'display_name' order by place)
           from jsonb_array_elements((:'crowded'::jsonb) #> '{training,items}') with ordinality as listed(item, place)),
  '["Bea Client", "Ciro Client", "Gil Client", "Hana Client", "Kai Client"]'::jsonb,
  'T-ITL-HOME-08 with five clients ahead of her the home no longer lists Ana''s missed sessions');
select is((select jsonb_build_array(item -> 'proposals', item -> 'notices')
           from jsonb_array_elements((:'crowded'::jsonb) #> '{assistant,items}') as item where item ->> 'display_name' = 'Ana Client'),
  '[1, 2]'::jsonb, 'T-ITL-HOME-09 so what the assistant left about them stays in her entry, and is lost nowhere');
select is((select jsonb_build_array(item -> 'proposals', item -> 'notices')
           from jsonb_array_elements((:'crowded'::jsonb) #> '{assistant,items}') as item where item ->> 'display_name' = 'Ciro Client'),
  '[1, 0]'::jsonb, 'T-ITL-HOME-10 and Ciro''s, whom the home now lists for them, moved to that entry');
rollback to savepoint crowded;

-- ---------------------------------------------------------------------------
-- An entry leaves by itself
-- ---------------------------------------------------------------------------

set local session_replication_role = replica;
update intelligence.notices set seen_at = now() where id = pg_temp.id('0f2', 2);
set local session_replication_role = origin;
select is(pg_temp.waiting(12), '[["Kai Client", 1, 0], ["Ciro Client", 1, 1]]'::jsonb,
  'T-ITL-HOME-11 marking a notice seen takes its entry away');
set local session_replication_role = replica;
update intelligence.proposals set status = 'dismissed', settled_at = now(), reason = 'not_now' where id = pg_temp.id('0f4', 5);
update intelligence.proposals set created_at = now() - interval '14 days 1 minute' where id = pg_temp.id('0f4', 2);
set local session_replication_role = origin;
select is(pg_temp.waiting(12), '[["Ciro Client", 0, 1]]'::jsonb,
  'T-ITL-HOME-12 and so does deciding a proposal, or its fourteen days running out');
set local session_replication_role = replica;
update intelligence.notices set seen_at = now() where id = pg_temp.id('0f2', 1);
set local session_replication_role = origin;
select is((select jsonb_agg(item -> 'assistant' order by place)
           from jsonb_array_elements(pg_temp.home(12) #> '{training,items}') with ordinality as listed(item, place)),
  '[{"proposals": 0, "notices": 0}, {"proposals": 1, "notices": 0}]'::jsonb,
  'T-ITL-HOME-13 the entry of her missed sessions keeps only what still waits');

-- ---------------------------------------------------------------------------
-- Turning it off ends nothing that waits
-- ---------------------------------------------------------------------------

insert into intelligence.settings (membership_id, level) values (pg_temp.membership(12), 'off');
insert into intelligence.settings (organization_id, level) values ('019f8000-0000-7000-8000-000000000101', 'off');
select is(pg_temp.waiting(12), '[["Ciro Client", 0, 1]]'::jsonb,
  'T-ITL-HOME-14 with his level and the gym''s off, what was already left for him still waits in his home, as it does in her card');

-- ---------------------------------------------------------------------------
-- Who counts it
-- ---------------------------------------------------------------------------

select is(has_function_privilege('allfit_api', 'intelligence.waiting_for(uuid, uuid, uuid, timestamptz)', 'execute')
       or has_function_privilege('allfit_assistant', 'intelligence.waiting_for(uuid, uuid, uuid, timestamptz)', 'execute'), false,
  'T-ITL-HOME-RLS-04 neither the API nor the service counts what waits by itself: only the home, inside its recorded look');
select is(pg_temp.today(12) -> 'empty', 'false'::jsonb, 'T-ITL-HOME-15 a home with something of the assistant is not empty');

select * from finish();
rollback;
