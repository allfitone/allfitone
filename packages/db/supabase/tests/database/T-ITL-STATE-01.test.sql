-- Why the assistant says nothing about a client (HU-STUDIO-090; ADR-053, decision 5; ADR-057,
-- decision 4; OP-ITL-025).
--
-- The gym, its people, their sharing and their weeks are those of T-REL-TODAY-02: Camilo attends
-- Ana, Bea, Ciro, Dora, who withdrew her training, and Kai; Diana attends Eli and Fer. The
-- assistant is on for everybody. Ana, Ciro, Eli and Kai agreed to the use of AI and Bea did
-- not. Through their gym all of them hold the plan, which brings four proposals and eight
-- notices a month.
begin;

select plan(30);

insert into identity.people (id, given_name, family_name, status)
values
  ('019f9000-0000-7000-8000-000000000001', 'Ana', 'Client', 'active'),
  ('019f9000-0000-7000-8000-000000000002', 'Bea', 'Client', 'active'),
  ('019f9000-0000-7000-8000-000000000003', 'Ciro', 'Client', 'active'),
  ('019f9000-0000-7000-8000-000000000004', 'Dora', 'Client', 'active'),
  ('019f9000-0000-7000-8000-000000000005', 'Eli', 'Client', 'active'),
  ('019f9000-0000-7000-8000-000000000006', 'Fer', 'Client', 'active'),
  ('019f9000-0000-7000-8000-000000000007', 'Kai', 'Client', 'active'),
  ('019f9000-0000-7000-8000-000000000011', 'Olivia', 'Owner', 'active'),
  ('019f9000-0000-7000-8000-000000000012', 'Camilo', 'Coach', 'active'),
  ('019f9000-0000-7000-8000-000000000013', 'Diana', 'Coach', 'active'),
  ('019f9000-0000-7000-8000-000000000014', 'Hugo', 'Desk', 'active');

insert into organizations.organizations (id, type_code, display_name, responsible_party)
values ('019f9000-0000-7000-8000-000000000101', 'gym', 'Gym Semana',
  '{"party_kind":"legal_entity","party_name":"Semana SAS","purpose":"studio_operations"}');

insert into organizations.organization_memberships (id, organization_id, person_id, status)
values
  ('019f9000-0000-7000-8000-000000000211', '019f9000-0000-7000-8000-000000000101', '019f9000-0000-7000-8000-000000000011', 'active'),
  ('019f9000-0000-7000-8000-000000000212', '019f9000-0000-7000-8000-000000000101', '019f9000-0000-7000-8000-000000000012', 'active'),
  ('019f9000-0000-7000-8000-000000000213', '019f9000-0000-7000-8000-000000000101', '019f9000-0000-7000-8000-000000000013', 'active'),
  ('019f9000-0000-7000-8000-000000000214', '019f9000-0000-7000-8000-000000000101', '019f9000-0000-7000-8000-000000000014', 'active');
insert into organizations.membership_roles (membership_id, role_code)
values
  ('019f9000-0000-7000-8000-000000000211', 'owner'),
  ('019f9000-0000-7000-8000-000000000212', 'coach'),
  ('019f9000-0000-7000-8000-000000000213', 'coach'),
  ('019f9000-0000-7000-8000-000000000214', 'coach'),
  ('019f9000-0000-7000-8000-000000000214', 'staff');

insert into relationships.service_relationships (id, person_id, organization_id, status, started_at)
select ('019f9000-0000-7000-8000-00000000070' || n)::uuid, ('019f9000-0000-7000-8000-00000000000' || n)::uuid,
       '019f9000-0000-7000-8000-000000000101', 'active', now() - interval '2 years'
from generate_series(1, 7) as n;

insert into relationships.relationship_professional_assignments (
  id, relationship_id, person_id, organization_id, membership_id, covers_membership_id,
  kind, status, valid_from, ends_on, accepted_by_person_at
)
select id, ('019f9000-0000-7000-8000-00000000070' || n)::uuid, ('019f9000-0000-7000-8000-00000000000' || n)::uuid,
       '019f9000-0000-7000-8000-000000000101', membership, covers,
       kind::relationships.assignment_kind, 'active', now() - interval '2 years', ends_on, accepted
from (values
  ('019f9000-0000-7000-8000-000000000801'::uuid, 1, '019f9000-0000-7000-8000-000000000212'::uuid, null::uuid, 'holder', null::date, null::timestamptz),
  ('019f9000-0000-7000-8000-000000000802', 2, '019f9000-0000-7000-8000-000000000212', null, 'holder', null, null),
  ('019f9000-0000-7000-8000-000000000803', 3, '019f9000-0000-7000-8000-000000000212', null, 'holder', null, null),
  ('019f9000-0000-7000-8000-000000000804', 4, '019f9000-0000-7000-8000-000000000212', null, 'holder', null, null),
  ('019f9000-0000-7000-8000-000000000805', 5, '019f9000-0000-7000-8000-000000000213', null, 'holder', null, null),
  -- Camilo's cover of Eli ran out yesterday.
  ('019f9000-0000-7000-8000-000000000815', 5, '019f9000-0000-7000-8000-000000000212', '019f9000-0000-7000-8000-000000000213',
   'substitute', current_date - 1, now() - interval '20 days'),
  ('019f9000-0000-7000-8000-000000000806', 6, '019f9000-0000-7000-8000-000000000213', null, 'holder', null, null),
  ('019f9000-0000-7000-8000-000000000807', 7, '019f9000-0000-7000-8000-000000000212', null, 'holder', null, null)
) as row (id, n, membership, covers, kind, ends_on, accepted);

-- Each of them shares her training with the gym.
insert into privacy.scope_definitions (id, scope_code, version_number, status)
values ('019f9000-0000-7000-8000-000000000301', 'relationship_training', 71, 'draft');
update privacy.scope_definitions set status = 'published', published_at = clock_timestamp()
where id = '019f9000-0000-7000-8000-000000000301';

insert into identity.invitations (
  id, organization_id, issued_by_membership_id, channel, contact,
  token_hash, token_key_version, proposal_hash, responsible_party, status, expires_at
)
select ('019f9000-0000-7000-8000-00000000040' || n)::uuid, '019f9000-0000-7000-8000-000000000101',
       '019f9000-0000-7000-8000-000000000211', 'email', 'client' || n || '@example.test',
       extensions.digest('week-token-' || n, 'sha256'), 1, extensions.digest('week-proposal-' || n, 'sha256'),
       '{"party_kind":"legal_entity","party_name":"Semana SAS","purpose":"studio_operations"}',
       'completed', clock_timestamp() + interval '7 days'
from generate_series(1, 7) as n;
insert into identity.invitation_intents (id, invitation_id, kind, status)
select ('019f9000-0000-7000-8000-00000000050' || n)::uuid, ('019f9000-0000-7000-8000-00000000040' || n)::uuid,
       'service_relationship', 'pending'
from generate_series(1, 7) as n;
insert into privacy.invitation_scope_options (
  id, invitation_intent_id, scope_definition_id, scope_code,
  offered_access_level, purpose, presented_snapshot, decision, decided_at
)
select ('019f9000-0000-7000-8000-00000000060' || n)::uuid, ('019f9000-0000-7000-8000-00000000050' || n)::uuid,
       '019f9000-0000-7000-8000-000000000301', 'relationship_training', 'read', 'Plan the training',
       '{"title":"Shared"}'::jsonb, 'accepted'::privacy.consent_decision, clock_timestamp()
from generate_series(1, 7) as n;
insert into privacy.consent_events (
  id, person_id, relationship_id, organization_id, invitation_scope_option_id,
  scope_definition_id, scope_code, decision, presented_snapshot
)
select ('019f9000-0000-7000-8000-000000000a0' || n)::uuid, ('019f9000-0000-7000-8000-00000000000' || n)::uuid,
       ('019f9000-0000-7000-8000-00000000070' || n)::uuid, '019f9000-0000-7000-8000-000000000101',
       ('019f9000-0000-7000-8000-00000000060' || n)::uuid, '019f9000-0000-7000-8000-000000000301',
       'relationship_training', 'accepted'::privacy.consent_decision, '{"title":"Shared"}'::jsonb
from generate_series(1, 7) as n;
insert into privacy.data_grants (
  id, person_id, relationship_id, organization_id, scope_definition_id, scope_code,
  consent_event_id, access_level, purpose
)
select ('019f9000-0000-7000-8000-000000000a0' || n)::uuid, ('019f9000-0000-7000-8000-00000000000' || n)::uuid,
       ('019f9000-0000-7000-8000-00000000070' || n)::uuid, '019f9000-0000-7000-8000-000000000101',
       '019f9000-0000-7000-8000-000000000301', 'relationship_training',
       ('019f9000-0000-7000-8000-000000000a0' || n)::uuid, 'read', 'Plan the training'
from generate_series(1, 7) as n;

-- Dora withdrew hers.
update privacy.data_grants set status = 'revoked', revoked_at = clock_timestamp()
where id = '019f9000-0000-7000-8000-000000000a04';

-- One routine in one program, assigned to each of them by the gym.
insert into planning.session_templates (id, content_scope, owner_organization_id, owner_person_id, author_person_id, discipline_code, status)
values ('019f9000-0000-7000-8000-000000000311', 'organization', '019f9000-0000-7000-8000-000000000101', null,
        '019f9000-0000-7000-8000-000000000012', 'test_strength', 'published');
insert into planning.programs (id, content_scope, owner_organization_id, owner_person_id, author_person_id, status)
values ('019f9000-0000-7000-8000-000000000331', 'organization', '019f9000-0000-7000-8000-000000000101', null,
        '019f9000-0000-7000-8000-000000000012', 'published');
select set_config('app.planning_publication', 'true', true);
insert into planning.session_template_versions (id, template_id, version_number, discipline_code, activity_type_id, title, content_hash)
values ('019f9000-0000-7000-8000-000000000312', '019f9000-0000-7000-8000-000000000311', 1, 'test_strength',
        '019c0000-0000-7000-8000-000000000011', 'Fuerza', decode(repeat('e1', 32), 'hex'));
insert into planning.program_versions (id, program_id, version_number, title, content_hash, status, repeats_forever)
values ('019f9000-0000-7000-8000-000000000332', '019f9000-0000-7000-8000-000000000331', 1, 'Bloque',
        decode(repeat('e2', 32), 'hex'), 'published', true);
insert into planning.program_version_sessions (program_version_id, template_version_id, position, week, day)
values ('019f9000-0000-7000-8000-000000000332', '019f9000-0000-7000-8000-000000000312', 1, 1, 1);
select set_config('app.planning_publication', '', true);

insert into planning.program_assignments (id, person_id, program_version_id, origin_relationship_id, lifecycle, starts_on, timezone, assigned_at, display_order)
select ('019f9000-0000-7000-8000-00000000090' || n)::uuid, ('019f9000-0000-7000-8000-00000000000' || n)::uuid,
       '019f9000-0000-7000-8000-000000000332', ('019f9000-0000-7000-8000-00000000070' || n)::uuid,
       'active', '2025-10-01', 'America/Bogota', now() - interval '1 year', 1
from generate_series(1, 7) as n;
insert into planning.assignment_management_periods (assignment_id, person_id, relationship_id, started_at)
select ('019f9000-0000-7000-8000-00000000090' || n)::uuid, ('019f9000-0000-7000-8000-00000000000' || n)::uuid,
       ('019f9000-0000-7000-8000-00000000070' || n)::uuid, now() - interval '1 year'
from generate_series(1, 7) as n;

select (date_trunc('week', (now() at time zone 'America/Bogota')::date) - interval '7 days')::date as last_week,
       date_trunc('week', (now() at time zone 'America/Bogota')::date)::date as this_week \gset

create function pg_temp.planned(id uuid, n integer, week date, day integer, status text) returns void
language sql as $$
  insert into planning.planned_sessions (id, assignment_id, person_id, template_version_id, scheduled_at, timezone, week_starts_on, program_day, status)
  values (id, ('019f9000-0000-7000-8000-00000000090' || n)::uuid, ('019f9000-0000-7000-8000-00000000000' || n)::uuid,
          '019f9000-0000-7000-8000-000000000312',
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
    id, ('019f9000-0000-7000-8000-00000000000' || n)::uuid, '019c0000-0000-7000-8000-000000000011',
    '019c0000-0000-7000-8000-000000000031', 1, not inside,
    case when inside then ('019f9000-0000-7000-8000-00000000070' || n)::uuid end,
    case when inside then '019f9000-0000-7000-8000-000000000101'::uuid end,
    ended - interval '1 hour', ended, 'America/Bogota', 'completed',
    case when annulled then 'annulled' else 'valid' end::execution.validation_status,
    'detailed', 'detailed', 'manual',
    case when annulled then ended + interval '5 minutes' end,
    case when annulled then 'Duplicada' end
  );
  if planned is not null then
    insert into execution.planned_session_executions (planned_session_id, executed_session_id, person_id, attempt_number, is_primary)
    values (planned, id, ('019f9000-0000-7000-8000-00000000000' || n)::uuid, 1, true);
  end if;
end
$$;

-- Ana, last week: one logged, one not, one cancelled, one paused. One unlogged this
-- week and one the week before, which are not the closed week.
select pg_temp.planned('019f9000-0000-7000-8000-000000000c11', 1, :'last_week', 1, 'completed');
select pg_temp.planned('019f9000-0000-7000-8000-000000000c12', 1, :'last_week', 2, 'scheduled');
select pg_temp.planned('019f9000-0000-7000-8000-000000000c13', 1, :'last_week', 3, 'cancelled');
select pg_temp.planned('019f9000-0000-7000-8000-000000000c14', 1, :'last_week', 4, 'paused');
select pg_temp.planned('019f9000-0000-7000-8000-000000000c15', 1, :'this_week', 1, 'scheduled');
select pg_temp.planned('019f9000-0000-7000-8000-000000000c16', 1, (:'last_week'::date - 7), 1, 'scheduled');
select pg_temp.trained('019f9000-0000-7000-8000-000000000e11', 1,
  ((:'last_week'::date)::timestamp + interval '8 hours') at time zone 'America/Bogota', false, true,
  '019f9000-0000-7000-8000-000000000c11');

-- Bea, last week: one she logged and annulled, one she never logged. Lately: a session two
-- hours ago, one three days ago, one annulled and one trained alone.
select pg_temp.planned('019f9000-0000-7000-8000-000000000c21', 2, :'last_week', 1, 'completed');
select pg_temp.planned('019f9000-0000-7000-8000-000000000c22', 2, :'last_week', 3, 'scheduled');
select pg_temp.trained('019f9000-0000-7000-8000-000000000e21', 2,
  ((:'last_week'::date)::timestamp + interval '8 hours') at time zone 'America/Bogota', true, true,
  '019f9000-0000-7000-8000-000000000c21');
select pg_temp.trained('019f9000-0000-7000-8000-000000000e22', 2, clock_timestamp() - interval '2 hours', false, true, null);
select pg_temp.trained('019f9000-0000-7000-8000-000000000e23', 2, clock_timestamp() - interval '3 days', false, true, null);
select pg_temp.trained('019f9000-0000-7000-8000-000000000e24', 2, clock_timestamp() - interval '1 hour', true, true, null);
select pg_temp.trained('019f9000-0000-7000-8000-000000000e25', 2, clock_timestamp() - interval '1 hour', false, false, null);
select to_jsonb(ended_at) as bea_last from execution.executed_sessions
where id = '019f9000-0000-7000-8000-000000000e22' \gset

-- Ciro logged all of it; Dora, Eli and Fer did not, but are not Camilo's to look at.
select pg_temp.planned('019f9000-0000-7000-8000-000000000c31', 3, :'last_week', 1, 'completed');
select pg_temp.trained('019f9000-0000-7000-8000-000000000e31', 3,
  ((:'last_week'::date)::timestamp + interval '8 hours') at time zone 'America/Bogota', false, true,
  '019f9000-0000-7000-8000-000000000c31');
select pg_temp.planned('019f9000-0000-7000-8000-000000000c41', 4, :'last_week', 1, 'scheduled');
select pg_temp.planned('019f9000-0000-7000-8000-000000000c51', 5, :'last_week', 1, 'scheduled');
select pg_temp.planned('019f9000-0000-7000-8000-000000000c61', 6, :'last_week', 1, 'scheduled');

-- Kai: one unlogged in the week of 2025-10-20 and one in the week of 2025-10-27.
select pg_temp.planned('019f9000-0000-7000-8000-000000000c71', 7, '2025-10-20', 3, 'scheduled');
select pg_temp.planned('019f9000-0000-7000-8000-000000000c72', 7, '2025-10-27', 3, 'scheduled');


create function pg_temp.id(family text, n integer) returns uuid language sql immutable as $$
  select ('019f9000-0000-7000-8000-' || family || lpad(n::text, 9, '0'))::uuid $$;
create function pg_temp.person(n integer) returns uuid language sql immutable as $$
  select ('019f9000-0000-7000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
create function pg_temp.relationship(n integer) returns uuid language sql immutable as $$
  select ('019f9000-0000-7000-8000-00000000070' || n)::uuid $$;
create function pg_temp.membership(n integer) returns uuid language sql immutable as $$
  select ('019f9000-0000-7000-8000-0000000002' || n)::uuid $$;
create function pg_temp.gym() returns uuid language sql immutable as $$
  select '019f9000-0000-7000-8000-000000000101'::uuid $$;

-- What surrounds the door, without the ceremony each of these has in its own tests.
set local session_replication_role = replica;
insert into payments.platform_plans (id, code, name, plan_kind, status, created_by_person_id, created_by_duty_assignment_id)
values (pg_temp.id('006', 1), 'pro', 'Pro', 'paid', 'published', pg_temp.person(11), pg_temp.id('006', 9));
insert into payments.platform_plan_versions (
  id, platform_plan_id, plan_kind, version_number, amount_minor, currency_code, billing_period, status,
  proposed_by_person_id, proposed_by_duty_assignment_id, published_by_person_id, published_by_duty_assignment_id, published_at)
values (pg_temp.id('006', 2), pg_temp.id('006', 1), 'paid', 1, 990000, 'COP', 'month', 'published',
  pg_temp.person(11), pg_temp.id('006', 9), pg_temp.person(12), pg_temp.id('006', 9), clock_timestamp());
insert into payments.platform_plan_features (platform_plan_version_id, feature_code, enabled, limit_value)
values (pg_temp.id('006', 2), 'assistant_proposals', true, 4), (pg_temp.id('006', 2), 'assistant_notices', true, 8);
insert into intelligence.consent_versions (version) values ('2099-11-01');
insert into intelligence.consents (person_id, text_version)
select pg_temp.person(n), '2099-11-01' from unnest(array[1, 3, 5, 7]) as n;
set local session_replication_role = origin;

-- What the plan declares of the two functions: `[enabled, limit]`, or null for not declared.
create function pg_temp.features(proposals jsonb, notices jsonb) returns void language plpgsql as $$
begin
  set local session_replication_role = replica;
  delete from payments.platform_plan_features;
  insert into payments.platform_plan_features (platform_plan_version_id, feature_code, enabled, limit_value)
  select pg_temp.id('006', 2), said.code, (said.what ->> 0)::boolean, (said.what ->> 1)::integer
  from (values ('assistant_proposals', proposals), ('assistant_notices', notices)) as said(code, what)
  where said.what is not null;
  set local session_replication_role = origin;
end $$;
-- What the gate allowed to be told to a client herself: so many proposals and notices, at a moment.
create function pg_temp.allowed(client integer, proposals integer, notices integer, at timestamptz default now(), shadow boolean default false)
returns void language plpgsql as $$
begin
  set local session_replication_role = replica;
  insert into intelligence.gate_decisions (signal_id, subject_person_id, relationship_id, recipient_membership_id, answer, reason,
    is_shadow, allowed_at, decided_at)
  select gen_random_uuid(), pg_temp.person(client), null, null, said.answer, 'allowed', shadow, at, at
  from (select 'proposal' as answer from generate_series(1, proposals) union all select 'notice' from generate_series(1, notices)) as said;
  set local session_replication_role = origin;
end $$;
create function pg_temp.exposed(everybody text, gym text default null) returns void language sql as $$
  delete from intelligence.exposure;
  insert into intelligence.exposure (level) values (everybody);
  insert into intelligence.exposure (organization_id, level) select pg_temp.gym(), gym where gym is not null $$;
select pg_temp.exposed('on');

create function pg_temp.act(person uuid, request uuid) returns void language plpgsql as $$
begin
  perform set_config('app.actor_kind', 'person', true), set_config('app.actor_person_id', person::text, true),
          set_config('app.actor_org_id', '', true), set_config('app.actor_membership_id', '', true),
          set_config('app.contract_scope_purpose', '', true), set_config('app.contract_scope_id', '', true),
          set_config('app.contract_scope_token', '', true), set_config('app.request_id', coalesce(request::text, ''), true);
end $$;
-- What a member is answered about a client. `request` names the read on the access log.
create function pg_temp.state(member integer, client integer, request integer default null) returns jsonb language plpgsql as $$
declare answer jsonb;
begin
  perform pg_temp.act(pg_temp.person(member), coalesce(pg_temp.id('0b0', request), gen_random_uuid()));
  perform set_config('role', 'allfit_api', true);
  answer := intelligence.read_client_state(pg_temp.person(member), pg_temp.gym(), pg_temp.person(client));
  perform set_config('role', 'postgres', true);
  return answer;
end $$;

-- ---------------------------------------------------------------------------
-- When it is watching
-- ---------------------------------------------------------------------------

select is(pg_temp.state(12, 1, 1), '{"outcome": "found", "state": "active"}'::jsonb,
  'T-ITL-STATE-01 about a client who agreed, holds the plan and is his, he is told the assistant is watching');
select ok(current_setting('app.contract_scope_id', true) = '' and current_setting('app.contract_scope_purpose', true) = '',
  'T-ITL-STATE-02 no scope stays open after the read');
select is((select jsonb_agg(jsonb_build_array(subject_person_id, actor_person_id, actor_membership_id, relationship_id, scope_code,
                                             resource, result, purpose))
           from privacy.access_events where request_id = pg_temp.id('0b0', 1)),
  jsonb_build_array(jsonb_build_array(pg_temp.person(1), pg_temp.person(12), pg_temp.membership(12), pg_temp.relationship(1),
    'relationship_training', 'intelligence.client_state', 'allowed', 'studio_training_review')),
  'T-ITL-STATE-RLS-01 the read leaves one line she can see: who asked, through which relationship and under what she shares');

-- ---------------------------------------------------------------------------
-- She did not agree
-- ---------------------------------------------------------------------------

select is(pg_temp.state(12, 2), '{"outcome": "found", "state": "no_consent"}'::jsonb,
  'T-ITL-STATE-03 about a client who has not agreed to the use of AI, he is told so');
select pg_temp.state(12, 2)::text as never_agreed \gset
set local session_replication_role = replica;
insert into intelligence.consents (person_id, text_version, accepted_at, ended_at, end_reason)
values (pg_temp.person(2), '2099-11-01', now() - interval '40 days', now() - interval '2 days', 'withdrawn');
set local session_replication_role = origin;
select is(pg_temp.state(12, 2)::text, :'never_agreed',
  'T-ITL-STATE-04 and the answer is the same, to the letter, when she agreed once and took it back: neither which nor when');

-- ---------------------------------------------------------------------------
-- The other reasons, told apart
-- ---------------------------------------------------------------------------

savepoint plan;
select pg_temp.features(null, null);
select is(pg_temp.state(12, 1), '{"outcome": "found", "state": "not_in_plan"}'::jsonb,
  'T-ITL-STATE-05 a plan that declares neither function does not bring it');
select pg_temp.features('[true, 0]', '[false, null]');
select is(pg_temp.state(12, 1) ->> 'state', 'not_in_plan', 'T-ITL-STATE-06 nor one that declares them closed, or with none a month');
select pg_temp.features(null, '[true, 8]');
select is(pg_temp.state(12, 1) ->> 'state', 'active', 'T-ITL-STATE-07 and one that brings notices alone is watching');
rollback to savepoint plan;

savepoint levels;
insert into intelligence.settings (membership_id, level) values (pg_temp.membership(12), 'flags');
select is(pg_temp.state(12, 1) ->> 'state', 'active', 'T-ITL-STATE-08 a level that only tells is still watching');
update intelligence.settings set level = 'off' where membership_id = pg_temp.membership(12);
select is(jsonb_build_array(pg_temp.state(12, 1) ->> 'state', pg_temp.state(12, 2) ->> 'state', pg_temp.state(13, 5) ->> 'state'),
  '["off_for_you", "off_for_you", "active"]'::jsonb,
  'T-ITL-STATE-09 turned off by him it says so, of Bea too, whose choice is not told when it changes nothing; Diana still has hers on');
insert into intelligence.settings (organization_id, level) values (pg_temp.gym(), 'off');
select is(jsonb_build_array(pg_temp.state(12, 1) ->> 'state', pg_temp.state(13, 5) ->> 'state'),
  '["off_for_organization", "off_for_organization"]'::jsonb,
  'T-ITL-STATE-10 turned off by the gym it says that, for everybody in it and ahead of his own');
rollback to savepoint levels;

savepoint month;
select pg_temp.allowed(1, 4, 8, now() - interval '32 days'), pg_temp.allowed(1, 4, 8, shadow => true), pg_temp.allowed(1, 4, 7);
select is(pg_temp.state(12, 1) ->> 'state', 'active',
  'T-ITL-STATE-11 with one notice of the month left it is still watching: last month and what was decided in shadow do not count');
insert into intelligence.signals (id, subject_person_id, kind, subject_kind, subject_id, rule_version, evidence)
values (pg_temp.id('0e0', 1), pg_temp.person(1), 'missed-sessions', 'training', null, 1, '{}');
select intelligence.decide_signals(pg_temp.person(1), clock_timestamp());
select is((select answer || ', ' || reason from intelligence.gate_decisions
           where signal_id = pg_temp.id('0e0', 1) and recipient_membership_id = pg_temp.membership(12)),
  'notice, proposals_used', 'T-ITL-STATE-12 and the gate agrees: with no proposal left, it takes that last notice');
select is(pg_temp.state(12, 1) ->> 'state', 'used_up',
  'T-ITL-STATE-13 which was the last thing her plan brought this month, and he is told it is used up');
rollback to savepoint month;

savepoint spent;
select pg_temp.allowed(1, 4, 8);
insert into intelligence.signals (id, subject_person_id, kind, subject_kind, subject_id, rule_version, evidence)
values (pg_temp.id('0e0', 2), pg_temp.person(1), 'plan-ending', 'training', null, 1, '{}');
select intelligence.decide_signals(pg_temp.person(1), clock_timestamp());
select is(jsonb_build_array(pg_temp.state(12, 1) ->> 'state', (
    select answer || ', ' || reason from intelligence.gate_decisions
    where signal_id = pg_temp.id('0e0', 2) and recipient_membership_id = pg_temp.membership(12))),
  '["used_up", "suppress, notices_used"]'::jsonb,
  'T-ITL-STATE-14 with all of it used he reads that, and the gate tells him nothing more of her this month');
rollback to savepoint spent;

-- ---------------------------------------------------------------------------
-- Not let out, and told to somebody else
-- ---------------------------------------------------------------------------

savepoint exposure;
select pg_temp.exposed('shadow');
select is(jsonb_build_array(pg_temp.state(12, 1), pg_temp.state(12, 2)),
  '[{"outcome": "found", "state": "not_available"}, {"outcome": "found", "state": "not_available"}]'::jsonb,
  'T-ITL-STATE-15 while nobody is told, it is not available: the same of who agreed and of who did not');
select pg_temp.exposed('internal');
select is(pg_temp.state(12, 1) ->> 'state', 'not_available', 'T-ITL-STATE-16 nor while only some gyms are let in and his is not');
select pg_temp.exposed('internal', 'internal');
select is(pg_temp.state(12, 1) ->> 'state', 'active', 'T-ITL-STATE-17 let in, it is watching');
select pg_temp.exposed('on', 'off');
select is(pg_temp.state(12, 1) ->> 'state', 'not_available', 'T-ITL-STATE-18 and a gym held back while everybody else is told is not');
select pg_temp.features(null, null), pg_temp.exposed('internal', 'internal');
select is(pg_temp.state(12, 1) ->> 'state', 'active', 'T-ITL-STATE-29 while only the team is let in her plan is not asked');
select pg_temp.exposed('beta', 'internal');
select is(pg_temp.state(12, 1) ->> 'state', 'not_in_plan', 'T-ITL-STATE-30 from the first invited gym it is');
rollback to savepoint exposure;

savepoint cover;
update relationships.relationship_professional_assignments set ends_on = current_date + 3
where id = '019f9000-0000-7000-8000-000000000815';
select is(jsonb_build_array(pg_temp.state(13, 5) ->> 'state', pg_temp.state(12, 5) ->> 'state'),
  '["told_to_substitute", "active"]'::jsonb,
  'T-ITL-STATE-19 while Camilo covers Eli the assistant tells him, and Diana, who holds her, reads that it does');
rollback to savepoint cover;

-- ---------------------------------------------------------------------------
-- Who may ask
-- ---------------------------------------------------------------------------

select is(pg_temp.state(12, 4, 2),
  '{"outcome": "scope_required", "required_scope": {"code": "relationship_training", "level": "read"}}'::jsonb,
  'T-ITL-STATE-RLS-02 of a client who does not share her training he is told that, and nothing of her choice or her plan');
select is((select jsonb_agg(jsonb_build_array(subject_person_id, resource, result))
           from privacy.access_events where request_id = pg_temp.id('0b0', 2)),
  jsonb_build_array(jsonb_build_array(pg_temp.person(4), 'intelligence.client_state', 'denied')),
  'T-ITL-STATE-RLS-03 and the attempt is on her log');
select throws_ok($$select pg_temp.state(13, 1)$$, 'P0002', 'client not found',
  'T-ITL-STATE-RLS-04 a coach who does not attend her is answered as if she were not there');
select throws_ok($$select pg_temp.state(12, 5)$$, 'P0002', 'client not found',
  'T-ITL-STATE-RLS-05 so is whoever covered her until yesterday');
select throws_ok($$select pg_temp.state(11, 1)$$, 'P0002', 'client not found',
  'T-ITL-STATE-RLS-06 and the owner, who attends nobody');
select pg_temp.act(pg_temp.person(12), gen_random_uuid());
set local role allfit_api;
select throws_ok(format('select intelligence.read_client_state(%L, %L, %L)', pg_temp.person(13), pg_temp.gym(), pg_temp.person(5)),
  '42501', 'person actor mismatch', 'T-ITL-STATE-RLS-07 nobody asks in the name of a colleague');
select set_config('app.request_id', '', true);
select throws_ok(format('select intelligence.read_client_state(%L, %L, %L)', pg_temp.person(12), pg_temp.gym(), pg_temp.person(1)),
  '22023', 'request id required for audited read', 'T-ITL-STATE-RLS-08 and no read goes without the request that names it on her log');
reset role;
select is(jsonb_build_array(
    has_function_privilege('allfit_api', 'intelligence.read_client_state(uuid, uuid, uuid)', 'execute'),
    has_function_privilege('allfit_assistant', 'intelligence.read_client_state(uuid, uuid, uuid)', 'execute'),
    has_function_privilege('allfit_api', 'intelligence.allowance_of(uuid)', 'execute'),
    has_function_privilege('allfit_assistant', 'intelligence.allowance_of(uuid)', 'execute')),
  '[true, false, false, false]'::jsonb,
  'T-ITL-STATE-RLS-09 the door is the API''s alone, and what her plan brings is asked by neither role directly');

select * from finish();
rollback;
