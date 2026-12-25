-- HU-SP-131, and criterion 9 of HU-SP-130 — what a person reads after a change was confirmed:
-- why it was made, and three weeks later how it went (ADR-057, decisions 4, 8 and 10; OP-ITL-024).
--
-- The explanation. A proposal for a professional is written with two texts: one for him and
-- one for her, `for_person`, which passed the same checks. Until he confirms she reads
-- neither. Once he does, she reads hers beside the change: `intelligence.list_my_confirmed_changes`
-- answers what whoever attends her confirmed, never what waits, was dismissed or was written
-- in shadow. If he adjusted the values before confirming, the text speaks of other numbers,
-- so she reads the change with what entered and no text. A confirmed observation is his, and
-- she reads what he wrote.
--
-- The outcome. Three weeks after a confirmation, her best working set of that movement since
-- then is compared with the best of the last week she trained it before, by the estimate the
-- rules already compare. It is `improved`, `flat` or `declined` past a tolerance, and
-- `unknown` when one of the two sides has no set. It is measured once, by the service's
-- clock, and never rewritten; a set she logs later changes nothing. A session she hid from
-- that relationship is not counted for it. The weeks and the tolerance are data.
--
-- The word is kept; the figures answer to who reads. Each side remembers its session, and a
-- reader gets the figures only while both still count for them: neither annulled since, nor,
-- for the professional, hidden from his relationship since. She always reads her own.
--
-- Where it is read. On the card of a proposal, so whoever decided it reads how it went: the
-- professional in Studio and whoever trains alone in Space. And on what she reads of the
-- changes her professional confirmed.
--
-- Emptying. When what a proposal says is emptied, its outcome keeps the word and loses the
-- figures, which are hers.

set lock_timeout = '5s';
set statement_timeout = '60s';

-- ---------------------------------------------------------------------------
-- How a change went
-- ---------------------------------------------------------------------------

create table intelligence.outcome_rules (
  version smallint not null,
  weeks smallint not null,
  tolerance numeric(4, 3) not null,
  published_at timestamptz not null default clock_timestamp(),
  constraint pk_outcome_rules primary key (version),
  constraint ck_outcome_rules_version check (version > 0),
  constraint ck_outcome_rules_weeks check (weeks between 1 and 12),
  constraint ck_outcome_rules_tolerance check (tolerance >= 0 and tolerance < 1)
);
comment on table intelligence.outcome_rules is
  'After how many weeks a confirmed change is measured and how far the estimate must move. The newest version counts.';
-- One more repetition at the same load moves the estimate past two in a hundred.
insert into intelligence.outcome_rules (version, weeks, tolerance) values (1, 3, 0.02);

alter table intelligence.outcome_rules owner to allfit_owner;
alter table intelligence.outcome_rules enable row level security;
alter table intelligence.outcome_rules force row level security;
revoke all on intelligence.outcome_rules from public, allfit_api, allfit_assistant;
create policy outcome_rules_select_owner on intelligence.outcome_rules
  for select to allfit_owner using (true);

alter table intelligence.proposals
  add column outcome text,
  add column outcome_measured_at timestamptz,
  add column outcome_figures jsonb,
  add constraint ck_proposals_outcome check (
    (outcome is null) = (outcome_measured_at is null)
    and (outcome is null
         or (status = 'confirmed' and outcome in ('improved', 'flat', 'declined', 'unknown')))
    and (outcome_figures is null
         or (outcome in ('improved', 'flat', 'declined') and jsonb_typeof(outcome_figures) = 'object')));
comment on column intelligence.proposals.outcome is 'How the confirmed change went after the weeks of the rule. Null until it is measured.';
comment on column intelligence.proposals.outcome_figures is 'Her best set before and after, in kg. Emptied with what the proposal says.';

-- An observation and a proposal that was emptied name no movement, and are never measured.
create index idx_proposals_unmeasured on intelligence.proposals (settled_at)
  where status = 'confirmed' and outcome is null and movement_id is not null;

-- An outcome is measured once, and its figures leave with what the proposal says.
create or replace function intelligence.keep_proposal_tg()
returns trigger
language plpgsql
set search_path = pg_catalog
as $function$
begin
  if (new.id, new.run_id, new.subject_person_id, new.relationship_id, new.recipient_membership_id,
      new.signal_kind, new.change, new.assignment_id, new.language, new.created_at)
     is distinct from
     (old.id, old.run_id, old.subject_person_id, old.relationship_id, old.recipient_membership_id,
      old.signal_kind, old.change, old.assignment_id, old.language, old.created_at) then
    raise exception 'a proposal keeps who it is for and what it is about' using errcode = '55000';
  end if;
  if new.status is distinct from old.status then
    if old.status <> 'pending'
       or new.status not in ('confirmed', 'dismissed', 'expired', 'superseded', 'cancelled') then
      raise exception 'a proposal ends once, and only one that waits' using errcode = '55000';
    end if;
  elsif (new.settled_at, new.reason) is distinct from (old.settled_at, old.reason) then
    raise exception 'how a proposal ended is not rewritten' using errcode = '55000';
  end if;
  if (new.message is not null and new.message is distinct from old.message)
     or (new.for_person is not null and new.for_person is distinct from old.for_person)
     or (new.figures is not null and new.figures is distinct from old.figures)
     or (new.movement_id is not null and new.movement_id is distinct from old.movement_id) then
    raise exception 'what a proposal says is emptied, never rewritten' using errcode = '55000';
  end if;
  if new.message is null and old.message is not null then
    new.outcome_figures := null;
  end if;
  if old.outcome is not null
     and ((new.outcome, new.outcome_measured_at) is distinct from (old.outcome, old.outcome_measured_at)
          or (new.outcome_figures is not null and new.outcome_figures is distinct from old.outcome_figures)) then
    raise exception 'how a change went is measured once' using errcode = '55000';
  end if;
  return new;
end
$function$;

/*
 * Her best working set of a movement in the last week she trained it before a moment,
 * against her best since then, for `p_weeks`. `p_relationship_id` leaves out what she hid from it.
 */
create function intelligence.outcome_of(
  p_person_id uuid, p_relationship_id uuid, p_movement_id uuid, p_since timestamptz, p_weeks integer, p_tolerance numeric)
returns table (outcome text, figures jsonb)
language sql
stable
set search_path = pg_catalog
as $function$
  with lifted as (
    select session.id as session_id, session.started_at >= p_since as later,
           (date_trunc('week', session.started_at at time zone session.timezone))::date as week,
           (session.started_at at time zone session.timezone)::date as trained_on,
           session.started_at,
           sets.load_value * unit.to_canonical_factor as load_kg, sets.achieved_reps as reps,
           sets.load_value * unit.to_canonical_factor * (1 + sets.achieved_reps / 30.0) as e1rm
    from execution.executed_sessions as session
    join execution.strength_sets as sets on sets.executed_session_id = session.id
    join catalog.units as unit on unit.code = sets.load_unit_code and unit.dimension = 'mass'
    where session.person_id = p_person_id
      and session.execution_status = 'completed'
      and session.validation_status <> 'annulled'
      and session.annulled_at is null
      and session.started_at >= p_since - interval '6 weeks'
      and session.started_at < p_since + make_interval(weeks => p_weeks)
      and sets.movement_id = p_movement_id
      and sets.kind <> 'warmup'
      and sets.load_value > 0
      -- Past twelve repetitions the estimate says little about strength.
      and sets.achieved_reps between 1 and 12
      and (p_relationship_id is null or not exists (
        select 1 from privacy.session_visibility_denials as denial
        where denial.executed_session_id = session.id
          and denial.relationship_id = p_relationship_id and denial.status = 'active'))
  ),
  side as (
    select distinct on (ranked.later) ranked.later, ranked.e1rm, jsonb_build_object(
             'e1rm_kg', round(ranked.e1rm, 2), 'load_kg', round(ranked.load_kg, 2),
             'reps', ranked.reps, 'trained_on', ranked.trained_on, 'session_id', ranked.session_id) as best
    from lifted as ranked
    where ranked.later or ranked.week = (select max(earlier.week) from lifted as earlier where not earlier.later)
    order by ranked.later, ranked.e1rm desc, ranked.load_kg desc, ranked.started_at
  ),
  both_sides as (
    select (select side.e1rm from side where not side.later) as before_e1rm,
           (select side.best from side where not side.later) as before_best,
           (select side.e1rm from side where side.later) as after_e1rm,
           (select side.best from side where side.later) as after_best
  )
  select case
           when compared.before_e1rm is null or compared.after_e1rm is null then 'unknown'
           when compared.after_e1rm > compared.before_e1rm * (1 + p_tolerance) then 'improved'
           when compared.after_e1rm < compared.before_e1rm * (1 - p_tolerance) then 'declined'
           else 'flat'
         end,
         case when compared.before_e1rm is not null and compared.after_e1rm is not null
              then jsonb_build_object('before', compared.before_best, 'after', compared.after_best) end
  from both_sides as compared
$function$;

/*
 * The clock's part: measures what was confirmed the weeks of the rule ago, a hundred at most,
 * each inside the scope of who it is about. Answers how many it measured.
 */
create function intelligence.measure_outcomes()
returns integer
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $function$
declare
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
  rule intelligence.outcome_rules;
  due record;
  went record;
  measured integer := 0;
begin
  perform intelligence.open_queue();
  select newest.* into strict rule from intelligence.outcome_rules as newest order by newest.version desc limit 1;
  for due in
    select proposal.id, proposal.subject_person_id, proposal.relationship_id, proposal.movement_id, proposal.settled_at
    from intelligence.proposals as proposal
    where proposal.status = 'confirmed' and proposal.outcome is null
      -- One that was emptied says nothing of which movement it was.
      and proposal.movement_id is not null
      and proposal.change <> 'observation'
      and proposal.settled_at <= clock_timestamp() - make_interval(weeks => rule.weeks)
    order by proposal.settled_at, proposal.id
    limit 100
  loop
    perform access_control.open_contract_scope('assistant_signals', due.subject_person_id);
    select * into went from intelligence.outcome_of(
      due.subject_person_id, due.relationship_id, due.movement_id, due.settled_at, rule.weeks, rule.tolerance);
    update intelligence.proposals as proposal
    set outcome = went.outcome, outcome_figures = went.figures, outcome_measured_at = clock_timestamp()
    where proposal.id = due.id and proposal.outcome is null;
    measured := measured + 1;
    perform intelligence.open_queue();
  end loop;
  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
  return measured;
end
$function$;

/*
 * How it went, as a reader takes it: the word, when, and her best set on each side while
 * both sessions still count. `p_relationship_id` is the reader's, null when she reads.
 */
create function intelligence.proposal_outcome(p_proposal intelligence.proposals, p_relationship_id uuid)
returns jsonb
language sql
stable
set search_path = pg_catalog
as $function$
  select case when p_proposal.outcome is not null then jsonb_build_object(
    'result', p_proposal.outcome,
    'measured_at', p_proposal.outcome_measured_at,
    'before', case when shown.both then (p_proposal.outcome_figures -> 'before') - 'session_id' end,
    'after', case when shown.both then (p_proposal.outcome_figures -> 'after') - 'session_id' end) end
  from (
    select p_proposal.outcome_figures is not null and not exists (
      select 1
      from (values ((p_proposal.outcome_figures #>> '{before,session_id}')::uuid),
                   ((p_proposal.outcome_figures #>> '{after,session_id}')::uuid)) as side(session_id)
      where not exists (
        select 1 from execution.executed_sessions as session
        where session.id = side.session_id
          and session.validation_status <> 'annulled'
          and session.annulled_at is null
          and (p_relationship_id is null or not exists (
            select 1 from privacy.session_visibility_denials as denial
            where denial.executed_session_id = session.id
              and denial.relationship_id = p_relationship_id and denial.status = 'active')))) as both
  ) as shown
$function$;

-- The card says how the change went, once that is known, to whoever it was written for.
create or replace function intelligence.proposal_card(p_proposal intelligence.proposals)
returns jsonb
language sql
stable
set search_path = pg_catalog
as $function$
  select intelligence.proposal_state(p_proposal) || jsonb_build_object(
    'signal_kind', p_proposal.signal_kind,
    'change', p_proposal.change,
    'movement', case when p_proposal.movement_id is not null then jsonb_build_object(
      'id', p_proposal.movement_id,
      'name', (select movement.name from catalog.movements as movement where movement.id = p_proposal.movement_id)) end,
    'language', p_proposal.language,
    'message', p_proposal.message,
    'for_person', p_proposal.for_person,
    'figures', p_proposal.figures,
    'changes', coalesce((
      select jsonb_agg(jsonb_build_object('kind', change.kind, 'from', change.from_value,
        'to', change.to_value, 'unit', change.unit, 'confirmed', change.confirmed_value) order by change.kind)
      from intelligence.proposal_changes as change where change.proposal_id = p_proposal.id), '[]'::jsonb),
    'outcome', intelligence.proposal_outcome(p_proposal, p_proposal.relationship_id))
$function$;

-- ---------------------------------------------------------------------------
-- What her professional confirmed, read by her
-- ---------------------------------------------------------------------------

/*
 * OP-ITL-024. The changes whoever attends her confirmed, the latest twenty: what entered her
 * plan, its explanation when it entered as written, the observation he left, and how it went.
 */
create function intelligence.list_my_confirmed_changes(p_person_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  changes jsonb;
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
begin
  if access_control.actor_kind() is distinct from 'person'
     or access_control.person() is distinct from p_person_id then
    raise exception 'person actor mismatch' using errcode = '42501';
  end if;

  perform access_control.open_contract_scope('assistant_signals', p_person_id);
  select coalesce(jsonb_agg(latest.item order by latest.settled_at desc, latest.id desc), '[]'::jsonb) into changes
  from (
    select proposal.id, proposal.settled_at, jsonb_build_object(
      'id', proposal.id,
      'confirmed_at', proposal.settled_at,
      'relationship_id', proposal.relationship_id,
      'signal_kind', proposal.signal_kind,
      'change', proposal.change,
      'movement', case when proposal.movement_id is not null then jsonb_build_object(
        'id', proposal.movement_id,
        'name', (select movement.name from catalog.movements as movement where movement.id = proposal.movement_id)) end,
      'assignment_id', proposal.assignment_id,
      'changes', coalesce(entered.changes, '[]'::jsonb),
      -- Written for the values that were proposed: with others, it would speak of numbers that did not enter.
      'explanation', case when proposal.for_person is not null and entered.as_written then jsonb_build_object(
        'language', proposal.language,
        'message', proposal.for_person,
        'figures', (
          select coalesce(jsonb_object_agg(cited.reference, proposal.figures -> cited.reference), '{}'::jsonb)
          from (select distinct hit[1] as reference
                from regexp_matches(proposal.for_person, '\{(q[0-9]+)\}', 'g') as hit) as cited)) end,
      'observation', (
        select jsonb_build_object('id', observation.id, 'execution_id', observation.executed_session_id,
                 'content', observation.content, 'written_at', coalesce(observation.revised_at, observation.created_at))
        from execution.professional_observations as observation
        where observation.proposal_id = proposal.id and observation.person_id = p_person_id),
      'outcome', intelligence.proposal_outcome(proposal, null)) as item
    from intelligence.proposals as proposal
    cross join lateral (
      select jsonb_agg(jsonb_build_object('kind', change.kind, 'planned_step_id', change.planned_step_id,
               'from', change.from_value, 'to', change.confirmed_value, 'unit', change.unit) order by change.kind) as changes,
             count(*) > 0 and bool_and(change.confirmed_value = change.to_value) as as_written
      from intelligence.proposal_changes as change where change.proposal_id = proposal.id
    ) as entered
    where proposal.subject_person_id = p_person_id
      and proposal.relationship_id is not null
      and proposal.status = 'confirmed'
      -- One that was emptied keeps only how it ended.
      and proposal.message is not null
    order by proposal.settled_at desc, proposal.id desc
    limit 20
  ) as latest;
  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
  return jsonb_build_object('changes', changes);
end
$function$;

-- ---------------------------------------------------------------------------
-- Ownership and privileges
-- ---------------------------------------------------------------------------

alter function intelligence.outcome_of(uuid, uuid, uuid, timestamptz, integer, numeric) owner to allfit_owner;
alter function intelligence.measure_outcomes() owner to allfit_owner;
alter function intelligence.proposal_outcome(intelligence.proposals, uuid) owner to allfit_owner;
alter function intelligence.list_my_confirmed_changes(uuid) owner to allfit_owner;

revoke all on function intelligence.outcome_of(uuid, uuid, uuid, timestamptz, integer, numeric) from public, allfit_api, allfit_assistant;
revoke all on function intelligence.measure_outcomes() from public, allfit_api;
revoke all on function intelligence.proposal_outcome(intelligence.proposals, uuid) from public, allfit_api, allfit_assistant;
revoke all on function intelligence.list_my_confirmed_changes(uuid) from public, allfit_assistant;

grant execute on function intelligence.measure_outcomes() to allfit_assistant;
grant execute on function intelligence.list_my_confirmed_changes(uuid) to allfit_api;
