-- What the assistant leaves for a person reaches her bell, and leaves the app only when its kind
-- does (ADR-057, decision 11; ADR-054; TECH-354).
--
-- Ana trains at a gym, where Camilo is her coach. Bea trains alone. Both have a phone and a
-- verified email. Dora trains alone and never verified hers. Every row is written as a run or a
-- door leaves it, so the announcements are the ones production would raise.
begin;

select plan(36);

create function pg_temp.id(family text, n integer) returns uuid language sql immutable as $$
  select ('019fa100-0000-7000-8000-' || family || lpad(n::text, 9, '0'))::uuid $$;

set local session_replication_role = replica;
insert into identity.people (id, given_name, family_name, contact_email, contact_email_verified_at, status) values
  (pg_temp.id('001', 1), 'Ana', 'Alumna', 'ana.campana@example.test', clock_timestamp(), 'active'),
  (pg_temp.id('001', 2), 'Bea', 'Sola', 'bea.campana@example.test', clock_timestamp(), 'active'),
  (pg_temp.id('001', 3), 'Dora', 'Otra', 'dora.campana@example.test', null, 'active'),
  (pg_temp.id('001', 11), 'Camilo', 'Coach', null, null, 'active');
insert into identity.access_accounts (id, provider, issuer, subject, person_id, linked_at) values
  (pg_temp.id('00f', 1), 'workos', 'https://issuer.test', 'user_ana_campana', pg_temp.id('001', 1), clock_timestamp()),
  (pg_temp.id('00f', 2), 'workos', 'https://issuer.test', 'user_bea_campana', pg_temp.id('001', 2), clock_timestamp());
insert into identity.person_push_devices (id, person_id, platform, push_token) values
  (pg_temp.id('00a', 1), pg_temp.id('001', 1), 'ios', 'ExponentPushToken[ana-campana]'),
  (pg_temp.id('00a', 2), pg_temp.id('001', 2), 'ios', 'ExponentPushToken[bea-campana]');
insert into organizations.organizations (id, type_code, display_name, responsible_party) values
  (pg_temp.id('002', 1), 'gym', 'Gimnasio de la campana',
   '{"party_kind":"legal_entity","party_name":"Gimnasio de la campana SAS","purpose":"studio_operations"}');
insert into organizations.organization_memberships (id, organization_id, person_id, status)
values (pg_temp.id('003', 11), pg_temp.id('002', 1), pg_temp.id('001', 11), 'active');
insert into relationships.service_relationships (id, person_id, organization_id, status, started_at)
values (pg_temp.id('004', 1), pg_temp.id('001', 1), pg_temp.id('002', 1), 'active', clock_timestamp() - interval '200 days');
insert into planning.program_assignments (id, person_id, program_version_id, origin_relationship_id, lifecycle, starts_on, timezone, display_order)
values (pg_temp.id('007', 1), pg_temp.id('001', 1), pg_temp.id('007', 99), pg_temp.id('004', 1), 'active', current_date - 60, 'UTC', 1),
       (pg_temp.id('007', 2), pg_temp.id('001', 2), pg_temp.id('007', 99), null, 'personal', current_date - 60, 'UTC', 1),
       (pg_temp.id('007', 3), pg_temp.id('001', 3), pg_temp.id('007', 99), null, 'personal', current_date - 60, 'UTC', 1);
-- One run behind each thing written below: `n` names both. 10 and 11 are about Ana, 14 about Dora.
insert into intelligence.runs (id, capability, subject_person_id, contract)
select pg_temp.id('008', n), 'signal-response', pg_temp.id('001', case when n in (10, 11) then 1 when n = 14 then 3 else 2 end),
       'signal-response/1'
from generate_series(1, 17) as n;
set local session_replication_role = origin;

-- Who writes: the service, a person, or the worker.
create function pg_temp.actor(kind text, person integer default null) returns void language sql as $$
  select set_config('app.actor_kind', kind, true),
         set_config('app.actor_person_id', coalesce(pg_temp.id('001', person)::text, ''), true),
         set_config('app.contract_scope_purpose', '', true), set_config('app.contract_scope_id', '', true),
         set_config('app.contract_scope_token', '', true), set_config('app.request_id', gen_random_uuid()::text, true);
$$;
-- A note as a run leaves it; `n` names it. `coach` writes it for Camilo instead of for her.
create function pg_temp.noted(n integer, who integer, signal text, shadow boolean default false, coach boolean default false)
returns uuid language sql as $$
  select pg_temp.actor('assistant');
  insert into intelligence.notices (id, run_id, subject_person_id, relationship_id, recipient_membership_id, signal_kind,
    written_by, language, message, figures, is_shadow)
  values (pg_temp.id('00c', n), pg_temp.id('008', n), pg_temp.id('001', who),
    case when coach then pg_temp.id('004', 1) end, case when coach then pg_temp.id('003', 11) end,
    signal, 'rule', 'es', 'Van {q1} sesiones.', '{"q1": {"kind": "count", "value": 2, "of": "sessions"}}', shadow)
  returning id;
$$;
-- A proposal as a run leaves it; `n` names it.
create function pg_temp.proposed(n integer, who integer, status text default 'pending', coach boolean default false,
  days_ago integer default 0)
returns uuid language sql as $$
  select pg_temp.actor('assistant');
  insert into intelligence.proposals (id, run_id, subject_person_id, relationship_id, recipient_membership_id, signal_kind,
    change, assignment_id, status, language, message, for_person, figures, created_at)
  values (pg_temp.id('00b', n), pg_temp.id('008', n), pg_temp.id('001', who),
    case when coach then pg_temp.id('004', 1) end, case when coach then pg_temp.id('003', 11) end,
    'stalled-progress', case when coach then 'prescription' else 'routine' end, pg_temp.id('007', who), status, 'es',
    'Lleva {q1} semanas igual.', case when coach then 'Llevas {q1} semanas igual.' end,
    '{"q1": {"kind": "count", "value": 3, "of": "weeks"}}', clock_timestamp() - make_interval(days => days_ago))
  returning id;
$$;
-- A proposal ends: `by` is who decides it, nobody when the platform does.
create function pg_temp.ended(n integer, how text, by integer default null, why text default null) returns void language sql as $$
  select pg_temp.actor(case when by is null then 'assistant' else 'person' end, by);
  update intelligence.proposals set status = how, settled_at = clock_timestamp(), reason = why where id = pg_temp.id('00b', n);
$$;
create function pg_temp.measured(n integer, how text) returns void language sql as $$
  select pg_temp.actor('assistant');
  update intelligence.proposals set outcome = how, outcome_measured_at = clock_timestamp() where id = pg_temp.id('00b', n);
$$;

-- What her bell holds about one thing the assistant wrote, oldest first.
create function pg_temp.entries(subject uuid) returns jsonb language sql as $$
  select coalesce(jsonb_agg(jsonb_build_object('person', right(notice.person_id::text, 1), 'kind', notice.kind,
           'category', notice.category, 'type', notice.subject_type, 'organization', notice.organization_id,
           'unread', notice.read_at is null) order by notice.occurred_at, notice.id), '[]')
  from identity.person_notifications as notice where notice.subject_id = subject
$$;
create function pg_temp.kinds(subject uuid) returns text language sql as $$
  select coalesce(string_agg(notice.kind, ',' order by notice.kind), '')
  from identity.person_notifications as notice where notice.subject_id = subject
$$;
create function pg_temp.pushes(subject uuid) returns bigint language sql as $$
  select count(*) from system.notification_deliveries as push
  join identity.person_notifications as notice on notice.id = push.notification_id
  where notice.subject_id = subject and push.status = 'pending'
$$;
create function pg_temp.event(subject uuid, type text default null) returns uuid language sql as $$
  select event.id from system.outbox_events as event
  where subject::text in (event.payload ->> 'notice_id', event.payload ->> 'proposal_id', event.payload ->> 'subscription_id')
    and (type is null or event.event_type = type)
  order by event.occurred_at desc, event.id desc limit 1
$$;
-- What the worker is told before it writes an email.
create function pg_temp.may_email(subject uuid, type text default null) returns text language plpgsql as $$
declare answer text;
begin
  perform pg_temp.actor('worker');
  answer := identity.email_allowed_for_event(pg_temp.event(subject, type))::text;
  return answer;
exception when others then
  return sqlstate;
end $$;
create function pg_temp.contact(subject uuid, kind text default 'worker', as_role text default 'postgres') returns text language plpgsql as $$
declare
  answer text;
  asked uuid := pg_temp.event(subject);
begin
  perform pg_temp.actor(kind, case when kind = 'person' then 2 end), set_config('role', as_role, true);
  answer := coalesce(identity.email_contact_for_event(asked), 'none');
  perform set_config('role', 'postgres', true);
  return answer;
exception when others then
  perform set_config('role', 'postgres', true);
  return sqlstate;
end $$;
-- Her bell as Space reads it. A build that predates the assistant's kinds does not ask for them.
create function pg_temp.bell(subject text, asks boolean default null) returns jsonb language plpgsql as $$
declare page jsonb;
begin
  perform pg_temp.actor('person'), set_config('app.actor_person_id', '', true), set_config('role', 'allfit_api', true);
  if asks is null then
    page := identity.list_my_notices('workos', 'https://issuer.test', subject, 'all', 50, null, null);
  else
    page := identity.list_my_notices('workos', 'https://issuer.test', subject, 'all', 50, null, null, asks);
  end if;
  perform set_config('role', 'postgres', true);
  return page;
end $$;
create function pg_temp.item(page jsonb, subject uuid) returns jsonb language sql as $$
  select coalesce(jsonb_agg(item - 'id' - 'occurred_at' - 'read_at'), '[]')
  from jsonb_array_elements(page -> 'items') as item where item #>> '{subject,id}' = subject::text
$$;

-- ---------------------------------------------------------------------------
-- What reaches her bell, and what leaves the app
-- ---------------------------------------------------------------------------

select pg_temp.proposed(1, 2);
select is(pg_temp.entries(pg_temp.id('00b', 1)), jsonb_build_array(jsonb_build_object('person', '2', 'kind', 'assistant_proposal',
  'category', 'assistant', 'type', 'assistant_proposal', 'organization', null, 'unread', true)),
  'T-ITL-BELL-01: a proposal written for whoever trains alone is one entry in her bell');
select is(pg_temp.pushes(pg_temp.id('00b', 1)), 1::bigint, 'T-ITL-BELL-02: and one push to her phone');

select pg_temp.noted(2, 2, 'missed-sessions'), pg_temp.noted(3, 2, 'performance-drop');
select is(pg_temp.entries(pg_temp.id('00c', 2)) || pg_temp.entries(pg_temp.id('00c', 3)), (
    select jsonb_agg(jsonb_build_object('person', '2', 'kind', 'assistant_alert', 'category', 'assistant',
      'type', 'assistant_notice', 'organization', null, 'unread', true)) from generate_series(1, 2)),
  'T-ITL-BELL-03: sessions she missed and a drop are alerts');
select is(pg_temp.pushes(pg_temp.id('00c', 2)) + pg_temp.pushes(pg_temp.id('00c', 3)), 2::bigint,
  'T-ITL-BELL-04: and each goes to her phone');

select pg_temp.noted(4, 2, 'progress'), pg_temp.noted(5, 2, 'nutrition-gap'), pg_temp.noted(6, 2, 'plan-ending'),
       pg_temp.noted(7, 2, 'stalled-progress');
select is((select string_agg(pg_temp.kinds(pg_temp.id('00c', n)), ' ' order by n) from generate_series(4, 7) as n),
  'assistant_note assistant_note assistant_note assistant_note',
  'T-ITL-BELL-05: a progress, her nutrition, a plan about to end and a plateau with nothing to change are notes');
select is((select sum(pg_temp.pushes(pg_temp.id('00c', n))) from generate_series(4, 7) as n), 0::numeric,
  'T-ITL-BELL-06: and a note never leaves the app');

select pg_temp.noted(8, 2, 'missed-sessions', shadow => true), pg_temp.proposed(9, 2, 'shadow');
select is(pg_temp.kinds(pg_temp.id('00c', 8)) || pg_temp.kinds(pg_temp.id('00b', 9))
    || coalesce(pg_temp.event(pg_temp.id('00c', 8))::text, '') || coalesce(pg_temp.event(pg_temp.id('00b', 9))::text, ''), '',
  'T-ITL-BELL-07: what is written in shadow announces nothing and reaches no bell');

select pg_temp.noted(10, 1, 'missed-sessions', coach => true), pg_temp.proposed(11, 1, coach => true);
select is(pg_temp.kinds(pg_temp.id('00c', 10)) || pg_temp.kinds(pg_temp.id('00b', 11))
    || coalesce(pg_temp.event(pg_temp.id('00c', 10), 'intelligence.notice_written.v1')::text, '')
    || coalesce(pg_temp.event(pg_temp.id('00b', 11), 'intelligence.proposal_written.v1')::text, ''), '',
  'T-ITL-BELL-08: what is written for her coach is his to read, and her bell says nothing of it');

-- ---------------------------------------------------------------------------
-- A change her coach confirmed, and how it went
-- ---------------------------------------------------------------------------

select pg_temp.ended(11, 'confirmed', by => 11);
select is(pg_temp.entries(pg_temp.id('00b', 11)), jsonb_build_array(jsonb_build_object('person', '1', 'kind', 'assistant_note',
  'category', 'assistant', 'type', 'assistant_proposal', 'organization', pg_temp.id('002', 1), 'unread', true)),
  'T-ITL-BELL-09: a change her coach confirmed is a note in her bell, with the gym it came from');
select is(pg_temp.pushes(pg_temp.id('00b', 11)), 0::bigint, 'T-ITL-BELL-10: which stays in the app');

update identity.person_notifications set read_at = clock_timestamp() where subject_id = pg_temp.id('00b', 11);
select pg_temp.measured(11, 'improved');
select is(pg_temp.entries(pg_temp.id('00b', 11)), jsonb_build_array(jsonb_build_object('person', '1', 'kind', 'assistant_note',
  'category', 'assistant', 'type', 'assistant_proposal', 'organization', pg_temp.id('002', 1), 'unread', true)),
  'T-ITL-BELL-11: when its outcome is measured the same entry comes back unread, and there is still one');

select pg_temp.proposed(12, 2), pg_temp.ended(12, 'confirmed', by => 2);
select is(pg_temp.kinds(pg_temp.id('00b', 12))
    || coalesce(pg_temp.event(pg_temp.id('00b', 12), 'intelligence.proposal_confirmed.v1')::text, ''), 'assistant_proposal',
  'T-ITL-BELL-12: what she confirmed herself is announced to nobody');
select pg_temp.measured(12, 'flat');
select is(pg_temp.kinds(pg_temp.id('00b', 12)), 'assistant_note,assistant_proposal',
  'T-ITL-BELL-13: and three weeks later a note says how her own change went');

select pg_temp.proposed(13, 2), pg_temp.ended(13, 'confirmed', by => 2), pg_temp.measured(13, 'unknown');
select is(pg_temp.kinds(pg_temp.id('00b', 13)), 'assistant_proposal',
  'T-ITL-BELL-14: an outcome that could not be measured announces nothing');

-- ---------------------------------------------------------------------------
-- Her channels
-- ---------------------------------------------------------------------------

select pg_temp.actor('person', 2);
select is((select jsonb_agg(pair order by pair ->> 'channel')
           from jsonb_array_elements(identity.notification_preferences_document(pg_temp.id('001', 2)) -> 'preferences') as pair
           where pair ->> 'category' = 'assistant'),
  '[{"category": "assistant", "channel": "email", "enabled": true, "locked": false, "available": true},
    {"category": "assistant", "channel": "push", "enabled": true, "locked": false, "available": true}]'::jsonb,
  'T-ITL-BELL-15: her preferences gain one category with both channels, on until she says otherwise');
select is(pg_temp.may_email(pg_temp.id('00b', 1)) || ' ' || pg_temp.may_email(pg_temp.id('00c', 2)), 'true true',
  'T-ITL-BELL-16: the email of a proposal and of an alert may go');
select is(pg_temp.may_email(pg_temp.id('00c', 4)) || ' ' || pg_temp.may_email(pg_temp.id('00b', 11))
    || ' ' || pg_temp.may_email(pg_temp.id('00b', 12), 'intelligence.outcome_measured.v1'), 'false false false',
  'T-ITL-BELL-17: the email of a note, of a confirmed change and of an outcome may not, whatever she chose');
select is(pg_temp.contact(pg_temp.id('00c', 2)), 'bea.campana@example.test',
  'T-ITL-BELL-18: the worker is given the address she verified');
select pg_temp.noted(14, 3, 'missed-sessions');
select is(pg_temp.contact(pg_temp.id('00c', 14)), 'none', 'T-ITL-BELL-19: and none for whoever verified no address');

-- She turns the assistant's two channels off, with the whole set as Space sends it.
create function pg_temp.chooses(pairs jsonb) returns text language plpgsql as $$
begin
  perform pg_temp.actor('person'), set_config('app.actor_person_id', '', true), set_config('role', 'allfit_api', true);
  perform identity.put_my_notification_preferences('workos', 'https://issuer.test', 'user_bea_campana', pairs,
    gen_random_uuid(), gen_random_uuid(), extensions.digest(pairs::text, 'sha256'));
  perform set_config('role', 'postgres', true);
  return 'kept';
exception when others then
  perform set_config('role', 'postgres', true);
  return sqlstate;
end $$;
select is(pg_temp.chooses((
    select jsonb_agg(jsonb_build_object('category', category, 'channel', channel, 'enabled', true))
    from unnest(array['relationship', 'assignment', 'consent', 'correction', 'nutrition', 'security']) as category,
         unnest(array['email', 'push']) as channel)), '22023',
  'T-ITL-BELL-20: a set that leaves the new category out is no longer the whole set');
select is(pg_temp.chooses((
    select jsonb_agg(jsonb_build_object('category', category, 'channel', channel, 'enabled', category <> 'assistant'))
    from unnest(array['relationship', 'assignment', 'consent', 'correction', 'nutrition', 'assistant', 'security']) as category,
         unnest(array['email', 'push']) as channel)), 'kept',
  'T-ITL-BELL-21: she turns the phone and the email of the assistant off, and only those');

select pg_temp.noted(15, 2, 'missed-sessions');
select pg_temp.actor('assistant');
select system.enqueue_outbox_event('plan_subscription', pg_temp.id('00d', 1), 'payments.subscription_suspended.v1',
  jsonb_build_object('subscription_id', pg_temp.id('00d', 1), 'person_id', pg_temp.id('001', 2), 'organization_id', pg_temp.id('002', 1)));
select is(pg_temp.kinds(pg_temp.id('00c', 15)) || ' ' || pg_temp.pushes(pg_temp.id('00c', 15)) || ' ' || pg_temp.may_email(pg_temp.id('00c', 15)),
  'assistant_alert 0 false',
  'T-ITL-BELL-22: the next alert is in her bell, and neither her phone nor her email hears of it');
select is(pg_temp.pushes(pg_temp.id('00d', 1)) || ' ' || pg_temp.may_email(pg_temp.id('00d', 1)), '1 true',
  'T-ITL-BELL-23: what her gym tells her still reaches both');

-- ---------------------------------------------------------------------------
-- Reading the bell
-- ---------------------------------------------------------------------------

select pg_temp.proposed(16, 2, days_ago => 15), pg_temp.proposed(17, 2), pg_temp.ended(17, 'dismissed', by => 2, why => 'not_now');
select is(pg_temp.bell('user_bea_campana') - 'next_cursor',
  jsonb_build_object('items', pg_temp.bell('user_bea_campana', false) -> 'items', 'has_more', false, 'awaiting_count', 0, 'unread_count', 1),
  'T-ITL-BELL-24: a build that does not ask is listed and counted none of the assistant''s');
select is(jsonb_array_length(pg_temp.bell('user_bea_campana') -> 'items'), 1,
  'T-ITL-BELL-25: and still reads what her gym told her');
select is(pg_temp.item(pg_temp.bell('user_bea_campana', true), pg_temp.id('00b', 1)), jsonb_build_array(jsonb_build_object(
    'kind', 'assistant_proposal', 'category', 'assistant',
    'subject', jsonb_build_object('type', 'assistant_proposal', 'id', pg_temp.id('00b', 1)), 'organization_id', null,
    'awaiting', true, 'expires_at', (select intelligence.proposal_expiry(created_at) from intelligence.proposals where id = pg_temp.id('00b', 1)),
    'names', '{"organization": null, "professional": null, "program": null}'::jsonb)),
  'T-ITL-BELL-26: a build that asks reads the proposal that waits for her, and until when');
select is((pg_temp.bell('user_bea_campana', true) ->> 'awaiting_count') || ' '
    || (pg_temp.item(pg_temp.bell('user_bea_campana', true), pg_temp.id('00b', 12)) #>> '{0,awaiting}') || ' '
    || (pg_temp.item(pg_temp.bell('user_bea_campana', true), pg_temp.id('00b', 16)) #>> '{0,awaiting}') || ' '
    || (pg_temp.item(pg_temp.bell('user_bea_campana', true), pg_temp.id('00b', 17)) #>> '{0,awaiting}'), '1 false false false',
  'T-ITL-BELL-27: one she decided, one past its fourteen days and one she dismissed wait no more');

-- ---------------------------------------------------------------------------
-- What goes away with what it pointed to
-- ---------------------------------------------------------------------------

select pg_temp.actor('assistant');
delete from intelligence.notices where id = pg_temp.id('00c', 2);
select is(pg_temp.kinds(pg_temp.id('00c', 2)) || pg_temp.pushes(pg_temp.id('00c', 2)), '0',
  'T-ITL-BELL-28: a note that is deleted leaves her bell, with the push that waited');
-- Dora turned nothing off, so only the missing entry can stop her email.
create temporary table before_deleting as select pg_temp.may_email(pg_temp.id('00c', 14)) as answer;
select pg_temp.actor('assistant');
delete from intelligence.notices where id = pg_temp.id('00c', 14);
select is((select answer from before_deleting) || ' ' || pg_temp.may_email(pg_temp.id('00c', 14)), 'true false',
  'T-ITL-BELL-29: and the email of a note that is gone no longer goes');
update intelligence.proposals set message = null, figures = null, movement_id = null where id = pg_temp.id('00b', 12);
delete from intelligence.proposals where id = pg_temp.id('00b', 17);
select is(pg_temp.kinds(pg_temp.id('00b', 12)) || pg_temp.kinds(pg_temp.id('00b', 17)), '',
  'T-ITL-BELL-30: a proposal that is emptied or deleted leaves it too');
select is(pg_temp.kinds(pg_temp.id('00c', 3)) || ' ' || pg_temp.kinds(pg_temp.id('00b', 11)) || ' ' || pg_temp.kinds(pg_temp.id('00d', 1)),
  'assistant_alert assistant_note plan_paused',
  'T-ITL-BELL-31: and nothing else of hers, of Ana''s or of her gym''s goes with them');

-- ---------------------------------------------------------------------------
-- Who may
-- ---------------------------------------------------------------------------

select is((select string_agg(role || ':' || routine::regprocedure::text, ', ' order by role, routine::regprocedure::text)
           from unnest(array['allfit_api', 'allfit_assistant']) as role,
                unnest(array['identity.forget_assistant_notices(uuid,uuid)', 'identity.resolve_notice_target(text,jsonb)',
                  'intelligence.proposal_waits(uuid)', 'intelligence.notice_kind_of(text)', 'intelligence.announce_notice_tg()',
                  'intelligence.announce_proposal_tg()', 'intelligence.forget_announced_tg()',
                  'identity.email_contact_for_event(uuid)', 'identity.email_allowed_for_event(uuid)']) as routine
           where has_function_privilege(role, routine, 'execute')),
  'allfit_api:identity.email_allowed_for_event(uuid), allfit_api:identity.email_contact_for_event(uuid)',
  'T-ITL-BELL-RLS-01: the two questions of the worker are the only functions a runtime role may run');
select is(pg_temp.contact(pg_temp.id('00c', 3), 'person', 'allfit_api') || ' ' || pg_temp.contact(pg_temp.id('00d', 1)), '42501 none',
  'T-ITL-BELL-RLS-02: a person is refused the address of an event, and the worker that of what the assistant did not write');
select is(jsonb_array_length(pg_temp.bell('user_ana_campana', true) -> 'items') || ' '
    || (pg_temp.item(pg_temp.bell('user_ana_campana', true), pg_temp.id('00b', 11)) #>> '{0,names,organization}'),
  '1 Gimnasio de la campana',
  'T-ITL-BELL-RLS-03: Ana reads her one entry and nothing of Bea''s');

-- Ana asks about a proposal of Bea's that waits.
select pg_temp.actor('person', 1);
select is((select awaiting::text from identity.notice_decision('assistant_proposal', pg_temp.id('00b', 1))), 'false',
  'T-ITL-BELL-RLS-04: nobody else is told that a proposal of hers waits');

-- The policy itself, as the owner of the table and with her scope open.
create function pg_temp.owner_deletes(of_category text) returns bigint language plpgsql as $$
declare gone bigint;
begin
  perform set_config('role', 'allfit_owner', true),
          access_control.open_contract_scope('notice_recipient', pg_temp.id('001', 2));
  delete from identity.person_notifications as notice
  where notice.person_id = pg_temp.id('001', 2) and notice.category = of_category;
  get diagnostics gone = row_count;
  perform set_config('role', 'postgres', true), pg_temp.actor('assistant');
  return gone;
end $$;
select is(pg_temp.owner_deletes('relationship') || ' ' || (pg_temp.owner_deletes('assistant') > 0), '0 true',
  'T-ITL-BELL-RLS-05: with her scope open an entry of the assistant can be deleted, and no other notice of hers');

select * from finish();
rollback;
