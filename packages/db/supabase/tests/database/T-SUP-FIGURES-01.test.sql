-- T-SUP-FIGURES-01 — the Backoffice reads how the assistant is doing (`HU-BO-040`, TECH-353).
--
-- Five figures over the last ninety days, for everybody, for each side and for each kind of
-- signal: confirmed over decided, confirmed without adjusting, the median time to a decision,
-- confirmed that improved, and notes that were useful. Sums only: a small group publishes
-- none, and no line is told that would give one away by subtraction.
--
-- Proposals and notices are written by hand here, with keys and triggers switched off: how one
-- comes to be decided is T-ITL-CONFIRM-01 and T-ITL-PROPOSAL-01. A database that already has
-- some would be counted too, so this one starts without any.

begin;

select plan(33);

create function pg_temp.id(n integer) returns uuid language sql immutable as $$
  select ('019f6300-0000-7000-8000-' || lpad(n::text, 12, '0'))::uuid
$$;
create function pg_temp.today() returns date language sql as $$
  select (clock_timestamp() at time zone 'America/Bogota')::date
$$;
-- Early in the day of Bogotá `back` days ago.
create function pg_temp.at(back integer) returns timestamptz language sql as $$
  select (pg_temp.today() - back)::timestamp at time zone 'America/Bogota'
$$;

-- The team: 1 and 2 are the administrators of the ceremony, 3 is the one who reads, 4 is nobody.
-- Eleven people train: `who` 1 to 11 are the people 5 to 15.
insert into identity.people (id, given_name, family_name, status)
select pg_temp.id(n), 'Cifras', n::text, 'active' from generate_series(1, 15) as n;

insert into identity.access_accounts (id, provider, issuer, subject, person_id)
values
  (pg_temp.id(21), 'workos', 'https://issuer.test', 'one_figures', null),
  (pg_temp.id(22), 'workos', 'https://issuer.test', 'two_figures', null),
  (pg_temp.id(23), 'workos', 'https://issuer.test', 'three_figures', pg_temp.id(3)),
  (pg_temp.id(24), 'workos', 'https://issuer.test', 'four_figures', pg_temp.id(4));

select support.bootstrap_backoffice_administrators(
  pg_temp.id(1), 'one_figures', pg_temp.id(2), 'two_figures',
  'https://issuer.test', clock_timestamp() + interval '30 days', 'CEREMONY-SUP-FIGURES-01');

insert into identity.access_sessions (
  id, access_account_id, provider_session_id, surface, token_hash, token_ciphertext,
  access_token_expires_at, assurance_level, authentication_method,
  assurance_verified_at, last_activity_at, absolute_expires_at)
select pg_temp.id(30 + n), pg_temp.id(20 + n), 'sid_figures_' || n, 'backoffice', decode(repeat('e' || n, 32), 'hex'),
  'v1.figures' || n, clock_timestamp() + interval '5 minutes', 2, 'password_totp',
  clock_timestamp(), clock_timestamp(), clock_timestamp() + interval '8 hours'
from unnest(array[1, 3, 4]) as n;

select support.assign_platform_role(
  pg_temp.id(1), pg_temp.id(31), pg_temp.id(3), 'allfit_admin',
  '019f6300-0000-7000-8000-000000000103', '019f6300-0000-7000-8000-000000000203', decode(repeat('73', 32), 'hex'));

select set_config('app.actor_kind', 'support', true), set_config('app.actor_person_id', pg_temp.id(3)::text, true);

set local session_replication_role = replica;
delete from intelligence.proposal_changes;
delete from intelligence.proposals;
delete from intelligence.notices;
set local session_replication_role = origin;

create function pg_temp.read_it() returns jsonb language sql as $$
  select support.read_assistant_figures(pg_temp.id(3), pg_temp.id(33))
$$;
-- The figures of one side, or of one kind of signal of that side.
create function pg_temp.side(p_recipient text, p_signal text default null) returns jsonb language sql as $$
  select case when p_signal is null then side - 'signals' - 'recipient' else (
    select signal - 'signal_kind' from jsonb_array_elements(side -> 'signals') as signal
    where signal ->> 'signal_kind' = p_signal) end
  from jsonb_array_elements(pg_temp.read_it() -> 'recipients') as side
  where side ->> 'recipient' = p_recipient
$$;
create function pg_temp.figures(
  decided integer, confirmed integer, dismissed integer, expired integer, confirmed_share numeric,
  with_values integer, unadjusted integer, unadjusted_share numeric, hours numeric,
  measured integer, improved integer, improved_share numeric,
  reacted integer, useful integer, useful_share numeric
) returns jsonb language sql as $$
  select jsonb_build_object('availability', 'available',
    'decided', decided, 'confirmed', confirmed, 'dismissed', dismissed, 'expired', expired,
    'confirmed_share', confirmed_share, 'confirmed_with_values', with_values, 'confirmed_unadjusted', unadjusted,
    'unadjusted_share', unadjusted_share, 'hours_to_decision', hours, 'measured', measured, 'improved', improved,
    'improved_share', improved_share, 'notes_reacted', reacted, 'notes_useful', useful, 'useful_share', useful_share)
$$;
create function pg_temp.withheld() returns jsonb language sql as $$
  select '{"availability": "below_threshold", "decided": null, "confirmed": null, "dismissed": null,
    "expired": null, "confirmed_share": null, "confirmed_with_values": null, "confirmed_unadjusted": null,
    "unadjusted_share": null, "hours_to_decision": null, "measured": null, "improved": null,
    "improved_share": null, "notes_reacted": null, "notes_useful": null, "useful_share": null}'::jsonb
$$;

-- A proposal about `who`, written `back` days ago and settled `hours` later. An attended one is
-- for her professional: an observation when she missed sessions, an adjustment otherwise.
create function pg_temp.proposed(n integer, who integer, attended boolean, p_signal text, p_status text,
  hours numeric default null, p_outcome text default null, back integer default 10, emptied boolean default false)
returns void language sql as $$
  insert into intelligence.proposals (id, run_id, subject_person_id, relationship_id, recipient_membership_id,
    signal_kind, change, assignment_id, status, language, message, for_person, figures, created_at, settled_at,
    reason, outcome, outcome_measured_at)
  select pg_temp.id(200 + n), pg_temp.id(100 + n), pg_temp.id(4 + who),
    case when attended then pg_temp.id(40) end, case when attended then pg_temp.id(41) end, p_signal,
    case when not attended then 'routine' when p_signal = 'missed-sessions' then 'observation' else 'prescription' end,
    case when not (attended and p_signal = 'missed-sessions') then pg_temp.id(60) end,
    p_status, 'es',
    case when not emptied then 'Propongo {q1} para la persona de las cifras.' end,
    case when attended and not emptied then 'Esta semana bajamos la carga.' end,
    case when not emptied then '{"q1": {"kind": "load", "value": 75, "unit": "kg"}}'::jsonb end,
    pg_temp.at(back), pg_temp.at(back) + make_interval(secs => (hours * 3600)::double precision),
    case p_status when 'dismissed' then 'disagree' when 'cancelled' then 'consent_withdrawn'
                  when 'superseded' then 'plan_changed' end,
    p_outcome, case when p_outcome is not null then pg_temp.at(back) + interval '21 days' end
$$;
-- What a proposal would change and what was confirmed, which may be another value.
create function pg_temp.changed(n integer, who integer, p_to numeric, p_confirmed numeric,
  p_kind text default 'target_load') returns void language sql as $$
  insert into intelligence.proposal_changes (proposal_id, subject_person_id, kind, planned_step_id, from_value,
    to_value, unit, confirmed_value)
  values (pg_temp.id(200 + n), pg_temp.id(4 + who), p_kind, pg_temp.id(61),
    case p_kind when 'target_reps' then p_to - 1 else p_to + 5 end, p_to,
    case when p_kind = 'target_load' then 'kg' end, p_confirmed)
$$;
-- A note told to `who`, and what she said of it.
create function pg_temp.noted(n integer, who integer, p_signal text, p_reaction text, back integer default 5,
  attended boolean default false, shadow boolean default false) returns void language sql as $$
  insert into intelligence.notices (id, run_id, subject_person_id, relationship_id, recipient_membership_id,
    signal_kind, written_by, language, message, figures, is_shadow, created_at, reaction, reacted_at)
  select pg_temp.id(300 + n), pg_temp.id(500 + n), pg_temp.id(4 + who),
    case when attended then pg_temp.id(40) end, case when attended then pg_temp.id(41) end, p_signal, 'rule', 'es',
    'Vas bien, persona de las cifras.', '{}'::jsonb, shadow, pg_temp.at(back), p_reaction,
    case when p_reaction is not null then pg_temp.at(back) + interval '1 hour' end
$$;
create function pg_temp.logged() returns bigint language sql as $$
  select count(*) from privacy.access_events
$$;

-- ---------------------------------------------------------------------------
-- Who reads
-- ---------------------------------------------------------------------------

select throws_ok(
  $$ select support.read_assistant_figures(pg_temp.id(4), pg_temp.id(34)) $$, '42501', null,
  'T-SUP-FIGURES-01 somebody without the duty does not read it');
select throws_ok(
  $$ select support.read_assistant_figures(pg_temp.id(3), pg_temp.id(34)) $$, '42501', null,
  'T-SUP-FIGURES-02 nor with the session of another');
select ok(not has_function_privilege('allfit_assistant', 'support.read_assistant_figures(uuid, uuid)', 'execute')
  and not has_function_privilege('public', 'support.read_assistant_figures(uuid, uuid)', 'execute')
  and has_function_privilege('allfit_api', 'support.read_assistant_figures(uuid, uuid)', 'execute'),
  'T-SUP-FIGURES-03 only the API executes it');

-- ---------------------------------------------------------------------------
-- Before anybody decided anything
-- ---------------------------------------------------------------------------

select is(pg_temp.read_it() - 'generated_at' - 'total' - 'recipients',
  '{"window_days": 90, "minimum_aggregate": 5, "confirmed_share_goal": 0.5}'::jsonb,
  'T-SUP-FIGURES-04 it says its window, its smallest group and the one goal there is');
select is(pg_temp.read_it() -> 'total',
  pg_temp.figures(0, 0, 0, 0, null, 0, 0, null, null, 0, 0, null, 0, 0, null),
  'T-SUP-FIGURES-05 with nothing every count is zero, and no share or time is a zero');
select is(pg_temp.read_it() -> 'recipients',
  jsonb_build_array(
    pg_temp.figures(0, 0, 0, 0, null, 0, 0, null, null, 0, 0, null, 0, 0, null) || '{"recipient": "self", "signals": []}',
    pg_temp.figures(0, 0, 0, 0, null, 0, 0, null, null, 0, 0, null, 0, 0, null) || '{"recipient": "professional", "signals": []}'),
  'T-SUP-FIGURES-06 both sides are there, whoever trains alone first, with no kind of signal yet');

-- ---------------------------------------------------------------------------
-- Ninety days of decisions
-- ---------------------------------------------------------------------------

set local session_replication_role = replica;
-- For a professional, about a stall, of five people (1 to 5).
select pg_temp.proposed(1, 1, true, 'stalled-progress', 'confirmed', 2, 'improved'), pg_temp.changed(1, 1, 75, 75);
select pg_temp.proposed(2, 2, true, 'stalled-progress', 'confirmed', 4, 'flat'), pg_temp.changed(2, 2, 75, 77.5);
select pg_temp.proposed(3, 3, true, 'stalled-progress', 'confirmed', 6, 'unknown'),
       pg_temp.changed(3, 3, 75, 75), pg_temp.changed(3, 3, 10, 10, 'target_reps');
select pg_temp.proposed(4, 4, true, 'stalled-progress', 'dismissed', 10);
select pg_temp.proposed(5, 5, true, 'stalled-progress', 'expired', 336);
-- Confirmed and later emptied: it stays as it ended, without what it changed.
select pg_temp.proposed(6, 1, true, 'stalled-progress', 'confirmed', 8, null, 10, true);
-- Neither a decision nor an expiry: waiting, in shadow, overtaken by the plan, cancelled.
select pg_temp.proposed(7, 2, true, 'stalled-progress', 'pending');
select pg_temp.proposed(8, 3, true, 'stalled-progress', 'shadow'), pg_temp.changed(8, 3, 75, null);
select pg_temp.proposed(9, 4, true, 'stalled-progress', 'superseded', 1);
select pg_temp.proposed(10, 5, true, 'stalled-progress', 'cancelled', 1);
-- The first day outside the window, and the last one inside: one value kept and one adjusted.
select pg_temp.proposed(11, 1, true, 'stalled-progress', 'confirmed', 3, 'improved', 90), pg_temp.changed(11, 1, 75, 75);
select pg_temp.proposed(12, 2, true, 'stalled-progress', 'confirmed', 12, 'declined', 89),
       pg_temp.changed(12, 2, 75, 70), pg_temp.changed(12, 2, 10, 10, 'target_reps');
-- For a professional, about sessions missed: five observations of three people (1 to 3).
select pg_temp.proposed(13, 1, true, 'missed-sessions', 'confirmed', 1);
select pg_temp.proposed(14, 2, true, 'missed-sessions', 'dismissed', 3);
select pg_temp.proposed(17, 3, true, 'missed-sessions', 'dismissed', 48);
select pg_temp.proposed(21, 1, true, 'missed-sessions', 'dismissed', 24);
select pg_temp.proposed(22, 2, true, 'missed-sessions', 'confirmed', 30);
-- For a professional, about a drop, of three other people (4 to 6).
select pg_temp.proposed(18, 4, true, 'performance-drop', 'confirmed', 9, 'improved'), pg_temp.changed(18, 4, 3, 3, 'target_sets');
select pg_temp.proposed(19, 5, true, 'performance-drop', 'dismissed', 11);
select pg_temp.proposed(20, 6, true, 'performance-drop', 'expired', 336);
-- For whoever trains alone, about a drop, of two people (7 and 8).
select pg_temp.proposed(15, 7, false, 'performance-drop', 'confirmed', 5, 'improved'), pg_temp.changed(15, 7, 3, 3, 'target_sets');
select pg_temp.proposed(16, 8, false, 'performance-drop', 'dismissed', 7);
-- Notes of five people about their progress (7 to 11), and of three about their nutrition.
select pg_temp.noted(1, 7, 'progress', 'useful'), pg_temp.noted(2, 8, 'progress', 'useful'),
       pg_temp.noted(3, 9, 'progress', 'useful'), pg_temp.noted(4, 10, 'progress', 'not_useful'),
       pg_temp.noted(5, 11, 'progress', 'not_useful'), pg_temp.noted(9, 9, 'nutrition-gap', 'useful'),
       pg_temp.noted(12, 7, 'nutrition-gap', 'useful'), pg_temp.noted(13, 8, 'nutrition-gap', 'not_useful');
-- Not counted: two nobody reacted to, one in shadow, one of before the window, one for a professional.
select pg_temp.noted(6, 9, 'progress', null), pg_temp.noted(11, 10, 'plan-ending', null),
       pg_temp.noted(7, 11, 'progress', 'useful', 5, false, true), pg_temp.noted(8, 7, 'progress', 'useful', 90),
       pg_temp.noted(10, 1, 'missed-sessions', null, 5, true);
set local session_replication_role = origin;

select is(pg_temp.side('professional', 'stalled-progress'),
  pg_temp.figures(6, 5, 1, 1, 0.833, 4, 2, 0.500, 7.0, 3, 1, 0.333, 0, 0, null),
  'T-SUP-FIGURES-07 a kind of signal of a side: its five figures, of the five people behind it');
select is((pg_temp.side('professional', 'stalled-progress') ->> 'decided')::integer, 6,
  'T-SUP-FIGURES-08 decided is confirmed and dismissed: not what waits, is in shadow, was overtaken or cancelled');
select is(pg_temp.side('professional', 'stalled-progress') -> 'expired', '1'::jsonb,
  'T-SUP-FIGURES-09 what expired is counted apart, and is no decision');
select is(pg_temp.side('professional', 'stalled-progress') -> 'confirmed_with_values', '4'::jsonb,
  'T-SUP-FIGURES-10 one emptied since it was confirmed says nothing of whether it was adjusted');
select is(pg_temp.side('professional', 'stalled-progress') -> 'confirmed_unadjusted', '2'::jsonb,
  'T-SUP-FIGURES-11 unadjusted is every value confirmed as it was proposed, not one of two');
select is(pg_temp.side('professional', 'stalled-progress') -> 'measured', '3'::jsonb,
  'T-SUP-FIGURES-12 an outcome that could not be measured is not one with a result');
select is(pg_temp.side('professional', 'stalled-progress') -> 'hours_to_decision', '7.0'::jsonb,
  'T-SUP-FIGURES-13 the time is the median of what was decided, without what expired');
select is(jsonb_build_array(pg_temp.side('professional', 'missed-sessions'), pg_temp.side('professional', 'performance-drop')),
  jsonb_build_array(pg_temp.withheld(), pg_temp.withheld()),
  'T-SUP-FIGURES-14 with three people behind it a kind publishes no figure, however many its proposals');
select is(pg_temp.side('professional'),
  pg_temp.figures(13, 8, 5, 2, 0.615, 5, 3, 0.600, 9.0, 4, 2, 0.500, 0, 0, null),
  'T-SUP-FIGURES-15 a side sums its kinds, the withheld ones too, and an observation has no value to adjust');
select is(pg_temp.side('self', 'progress'), pg_temp.withheld(),
  'T-SUP-FIGURES-16 five people, and withheld: the three left of her side would be one subtraction away');
select is(pg_temp.side('self', 'performance-drop') || pg_temp.side('self', 'nutrition-gap'), pg_temp.withheld(),
  'T-SUP-FIGURES-17 as the two and the three of her side are');
select is(pg_temp.side('self'),
  pg_temp.figures(2, 1, 1, 0, 0.500, 1, 1, 1.000, 6.0, 1, 1, 1.000, 8, 5, 0.625),
  'T-SUP-FIGURES-18 her side: proposals over her own routine, and the notes somebody reacted to and that were told');
select is(pg_temp.read_it() -> 'total',
  pg_temp.figures(15, 9, 6, 2, 0.600, 6, 4, 0.667, 8.0, 5, 3, 0.600, 8, 5, 0.625),
  'T-SUP-FIGURES-19 the total is everybody, both sides');
select is((select jsonb_agg(jsonb_build_array(side -> 'recipient', (
             select jsonb_agg(signal -> 'signal_kind') from jsonb_array_elements(side -> 'signals') as signal)))
           from jsonb_array_elements(pg_temp.read_it() -> 'recipients') as side),
  '[["self", ["performance-drop", "progress", "nutrition-gap"]],
    ["professional", ["missed-sessions", "stalled-progress", "performance-drop"]]]'::jsonb,
  'T-SUP-FIGURES-20 only the kinds with something counted, in the order the rules are named');

-- ---------------------------------------------------------------------------
-- A small group, and what would give it away
-- ---------------------------------------------------------------------------

-- With nothing small beside it, a kind of five people is told.
set local session_replication_role = replica;
delete from intelligence.proposal_changes where proposal_id = pg_temp.id(215);
delete from intelligence.proposals where id in (pg_temp.id(215), pg_temp.id(216));
delete from intelligence.notices where signal_kind = 'nutrition-gap';
set local session_replication_role = origin;
select is(pg_temp.side('self', 'progress'),
  pg_temp.figures(0, 0, 0, 0, null, 0, 0, null, null, 0, 0, null, 5, 3, 0.600),
  'T-SUP-FIGURES-21 alone on her side, the notes about progress are told: three useful of five');

-- Without the drop, what is left beside the stall is the three people who missed sessions.
set local session_replication_role = replica;
delete from intelligence.proposal_changes where proposal_id = pg_temp.id(218);
delete from intelligence.proposals where id in (pg_temp.id(218), pg_temp.id(219), pg_temp.id(220));
set local session_replication_role = origin;
select is(jsonb_build_array(pg_temp.side('professional', 'stalled-progress'), pg_temp.side('professional') -> 'availability'),
  jsonb_build_array(pg_temp.withheld(), 'available'),
  'T-SUP-FIGURES-22 the stall is withheld with them, and the side they sum is still told');

-- Without whoever expired, four people stand behind the professionals.
set local session_replication_role = replica;
delete from intelligence.proposals where id = pg_temp.id(205);
set local session_replication_role = origin;
select is(jsonb_build_array(pg_temp.side('professional'), pg_temp.side('self'), pg_temp.side('self', 'progress')),
  jsonb_build_array(pg_temp.withheld(), pg_temp.withheld(), pg_temp.withheld()),
  'T-SUP-FIGURES-23 a side of four is small, and the other side and its kinds would give it away');
select is(pg_temp.read_it() -> 'total' ->> 'availability', 'available',
  'T-SUP-FIGURES-24 the total, with nine behind it, is still told');
set local session_replication_role = replica;
select pg_temp.proposed(5, 5, true, 'stalled-progress', 'expired', 336);
set local session_replication_role = origin;
select is(jsonb_build_array(pg_temp.side('professional') -> 'availability', pg_temp.side('self') -> 'availability'),
  '["available", "available"]'::jsonb, 'T-SUP-FIGURES-25 with five again, both sides are told');

-- ---------------------------------------------------------------------------
-- Sums only
-- ---------------------------------------------------------------------------

select ok(pg_temp.read_it()::text !~ '019f6300' and pg_temp.read_it()::text !~* 'propongo|persona de las cifras|carga',
  'T-SUP-FIGURES-26 no person, proposal or word leaves with them');
create temp table before_reading as select pg_temp.logged() as lines;
select is(jsonb_typeof(pg_temp.read_it() -> 'total'), 'object', 'T-SUP-FIGURES-27 one more reading');
select is(pg_temp.logged(), (select lines from before_reading),
  'T-SUP-FIGURES-28 there is nobody in a sum to have been read: no line in an access log');
select is(access_control.contract_scope('assistant_figures'), null::text,
  'T-SUP-FIGURES-29 it leaves its scope closed behind it');

-- ---------------------------------------------------------------------------
-- The scope it counts with
-- ---------------------------------------------------------------------------

create function pg_temp.sees() returns jsonb language sql as $$
  select jsonb_build_object(
    'proposals', (select count(*) from intelligence.proposals),
    'in_shadow', (select count(*) from intelligence.proposals where status = 'shadow'),
    'notices', (select count(*) from intelligence.notices),
    'notices_in_shadow', (select count(*) from intelligence.notices where is_shadow),
    'changes', (select count(*) from intelligence.proposal_changes))
$$;
create function pg_temp.rewrites() returns bigint language sql as $$
  with changed as (update intelligence.proposals set reason = 'other' where status = 'dismissed' returning 1)
  select count(*) from changed
$$;
create function pg_temp.reacts() returns bigint language sql as $$
  with changed as (update intelligence.notices set reaction = 'useful' where reaction = 'not_useful' returning 1)
  select count(*) from changed
$$;
create function pg_temp.deletes() returns bigint language sql as $$
  with gone as (delete from intelligence.proposal_changes returning 1) select count(*) from gone
$$;
grant usage on schema extensions to allfit_owner;
set local role allfit_owner;
select is(pg_temp.sees(),
  '{"proposals": 0, "in_shadow": 0, "notices": 0, "notices_in_shadow": 0, "changes": 0}'::jsonb,
  'T-SUP-FIGURES-RLS-01 without the scope nothing of the assistant is read');
select access_control.open_contract_scope('assistant_figures', pg_temp.id(3));
select is(pg_temp.sees(),
  '{"proposals": 16, "in_shadow": 0, "notices": 9, "notices_in_shadow": 0, "changes": 7}'::jsonb,
  'T-SUP-FIGURES-RLS-02 with it, what is out of shadow and what it changed, and nothing in shadow');
select is(jsonb_build_array(pg_temp.rewrites(), pg_temp.reacts(), pg_temp.deletes()), '[0, 0, 0]'::jsonb,
  'T-SUP-FIGURES-RLS-03 it rewrites no proposal, reacts to no note and deletes no change');
select planning.resume_contract_scope(null, null, null);
select is(pg_temp.sees() -> 'proposals', '0'::jsonb, 'T-SUP-FIGURES-RLS-04 closed, it reads nothing again');
reset role;

select * from finish();
rollback;
