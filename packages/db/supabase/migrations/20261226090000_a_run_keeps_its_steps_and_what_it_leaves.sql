-- From a decision of the gate to something written, and what it cost (ADR-057, decisions 5
-- and 12; TECH-351, TECH-353).
--
-- What the gate allows is taken up as a run, one per signal and recipient. The service that
-- holds a run says so with a lease of two minutes: when it dies, another copy takes it.
--
--   · **It always ends.** With a draft of a model, with the notice a rule writes, or with
--     nothing when there is no longer anything to tell. Three tries ask a model, the fourth
--     only a rule, and past it the run is `failed`, which is what the team looks at.
--   · **Whether a model is asked is decided here:** the route of the role, the tries left and
--     what the role spent today. The service cannot spend past the ceiling of the day.
--   · **The cost is worked out from the catalogue,** step by step, so a run that broke counts
--     what it spent.
--   · **What a change starts from is read here.** The service says «this load, to 75»; which
--     step of which plan, and what it asked before, come from the plan at that moment.
--   · **A run let go in the middle starts over,** and what it spent stays counted. What the
--     recipient may see can change meanwhile, so nothing read before is used again.
--   · **In shadow** what is written is marked and reaches nobody.
--
-- What is written goes with the consent and with the account. The words of a step last 90 days
-- and a notice 12 months. Nobody confirms or reads any of it yet: that is phase 4. Additive.

set lock_timeout = '5s';
set statement_timeout = '60s';

-- ---------------------------------------------------------------------------
-- The run
-- ---------------------------------------------------------------------------

alter table intelligence.runs
  -- What the gate let through, and whether it reaches somebody.
  add column asked_for text,
  add column is_shadow boolean,
  add column attempt smallint not null default 0,
  add column lease_id uuid,
  add column lease_until timestamptz,
  add column outcome_reason text,
  add column cost_micro_usd bigint,
  drop constraint ck_runs_outcome,
  add constraint ck_runs_outcome check (
    outcome in ('answered', 'unavailable', 'refused', 'over-ceiling', 'nothing-logged')
    or (capability = 'signal-response' and outcome in ('fallback', 'cancelled', 'failed'))),
  add constraint ck_runs_asked_for check (
    asked_for is null or (capability = 'signal-response' and asked_for in ('notice', 'proposal'))),
  add constraint ck_runs_shadow check ((asked_for is null) = (is_shadow is null)),
  add constraint ck_runs_attempt check (attempt between 0 and 4),
  add constraint ck_runs_lease check (
    (lease_id is null) = (lease_until is null) and (lease_id is null or outcome is null)),
  add constraint ck_runs_outcome_reason check (
    case when outcome in ('fallback', 'cancelled', 'failed') then outcome_reason is not null
         else outcome_reason is null end
    and (outcome_reason is null or outcome_reason in (
      'model-unavailable', 'model-rejected', 'answer-refused', 'out-of-turns', 'out-of-time', 'out-of-tokens',
      'guardrail', 'no-model', 'day-ceiling', 'attempts', 'not-for-a-model',
      'signal-over', 'no-longer-allowed', 'consent-withdrawn'))),
  add constraint ck_runs_cost check (cost_micro_usd is null or cost_micro_usd >= 0);
create index idx_runs_open on intelligence.runs (lease_until)
  where finished_at is null and capability = 'signal-response';
comment on column intelligence.runs.lease_until is
  'Until when a copy of the service holds the run. Past it, another one may take it.';

create or replace function intelligence.reject_run_rewrite()
returns trigger
language plpgsql
set search_path = pg_catalog
as $function$
begin
  if tg_op = 'UPDATE'
     and new.id = old.id and new.capability = old.capability
     and new.actor_person_id is not distinct from old.actor_person_id
     and new.subject_person_id = old.subject_person_id
     and new.relationship_id is not distinct from old.relationship_id
     and new.recipient_membership_id is not distinct from old.recipient_membership_id
     and new.contract = old.contract
     and new.week_starts_on is not distinct from old.week_starts_on
     and new.asked_for is not distinct from old.asked_for
     and new.is_shadow is not distinct from old.is_shadow
     and new.attempt >= old.attempt
     and new.started_at = old.started_at then
    if old.outcome is null and new.signal_id is not distinct from old.signal_id
       -- It ends, or whoever holds it changes and nothing else does.
       and (new.outcome is not null or (
         new.model is not distinct from old.model
         and new.input_tokens is not distinct from old.input_tokens
         and new.output_tokens is not distinct from old.output_tokens
         and new.cost_micro_usd is not distinct from old.cost_micro_usd
         and (new.attempt, new.lease_id, new.lease_until)
             is distinct from (old.attempt, old.lease_id, old.lease_until))) then
      return new;
    end if;
    -- Its signal was deleted: the run lets go of it and of nothing else.
    if old.signal_id is not null and new.signal_id is null
       and (to_jsonb(new) - 'signal_id') = (to_jsonb(old) - 'signal_id') then
      return new;
    end if;
  end if;
  raise exception 'intelligence.runs keeps what happened: a run only ends, once'
    using errcode = '42501';
end
$function$;

create policy runs_all_assistant on intelligence.runs
  for all to allfit_owner
  using (capability = 'signal-response' and (
    subject_person_id = (select access_control.contract_scope('assistant_signals')::uuid)
    or subject_person_id = (select access_control.contract_scope('assistant_inbox')::uuid)
    or (select access_control.contract_scope('assistant_queue')) is not null))
  with check (capability = 'signal-response' and (
    subject_person_id = (select access_control.contract_scope('assistant_signals')::uuid)
    or subject_person_id = (select access_control.contract_scope('assistant_inbox')::uuid)));
create policy gate_decisions_select_queue on intelligence.gate_decisions
  for select to allfit_owner
  using ((select access_control.contract_scope('assistant_queue')) is not null);

-- ---------------------------------------------------------------------------
-- What a run did, what it left and what it cost
-- ---------------------------------------------------------------------------

create table intelligence.run_steps (
  run_id uuid not null,
  position smallint not null,
  subject_person_id uuid not null,
  attempt smallint not null,
  -- The context it wrote from, or one request to a model.
  kind text not null,
  outcome text not null,
  model text,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  cache_read_tokens integer not null default 0,
  cache_write_tokens integer not null default 0,
  cost_micro_usd bigint not null default 0,
  duration_ms integer not null,
  -- What was shown, or what the check refused. Emptied after 90 days.
  content jsonb,
  finished_at timestamptz not null default clock_timestamp(),
  constraint pk_run_steps primary key (run_id, position),
  constraint fk_run_steps_run foreign key (run_id) references intelligence.runs (id) on delete cascade,
  constraint fk_run_steps_subject foreign key (subject_person_id) references identity.people (id) on delete cascade,
  constraint fk_run_steps_model foreign key (model) references intelligence.model_catalog (model) on delete restrict,
  constraint ck_run_steps_position check (position > 0),
  constraint ck_run_steps_kind check (kind in ('context', 'request')),
  constraint ck_run_steps_model check ((kind = 'request') = (model is not null)),
  constraint ck_run_steps_outcome check (outcome ~ '^[a-z][a-z-]{1,40}$'),
  constraint ck_run_steps_figures check (least(
    input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, cost_micro_usd, duration_ms) >= 0),
  constraint ck_run_steps_content check (content is null or (
    jsonb_typeof(content) = 'object' and octet_length(content::text) <= 32768))
);
create index idx_run_steps_subject on intelligence.run_steps (subject_person_id);
create index idx_run_steps_model on intelligence.run_steps (model) where model is not null;
create index idx_run_steps_content on intelligence.run_steps (finished_at) where content is not null;
comment on table intelligence.run_steps is
  'What each run did, one row a step. The words last 90 days and the figures stay.';

create function intelligence.keep_step_tg()
returns trigger
language plpgsql
set search_path = pg_catalog
as $function$
begin
  if new.content is null and (to_jsonb(new) - 'content') = (to_jsonb(old) - 'content') then
    return new;
  end if;
  raise exception 'intelligence.run_steps keeps what happened: a step can only be emptied' using errcode = '42501';
end
$function$;
alter function intelligence.keep_step_tg() owner to allfit_owner;
revoke all on function intelligence.keep_step_tg() from public, allfit_api;
create trigger trg_run_steps_keep before update on intelligence.run_steps
  for each row execute function intelligence.keep_step_tg();

create table intelligence.notices (
  id uuid not null default extensions.uuid_generate_v7(),
  run_id uuid not null,
  subject_person_id uuid not null,
  -- The professional who receives it. Without one, she does.
  relationship_id uuid,
  recipient_membership_id uuid,
  signal_kind text not null,
  movement_id uuid,
  written_by text not null,
  language text not null,
  -- With references, such as {q1}, painted from `figures` in front of whoever reads.
  message text not null,
  figures jsonb not null,
  is_shadow boolean not null,
  created_at timestamptz not null default clock_timestamp(),
  constraint pk_notices primary key (id),
  constraint uq_notices_run unique (run_id),
  constraint fk_notices_run foreign key (run_id) references intelligence.runs (id) on delete cascade,
  constraint fk_notices_subject foreign key (subject_person_id) references identity.people (id) on delete cascade,
  constraint fk_notices_relationship foreign key (relationship_id, subject_person_id) references relationships.service_relationships (id, person_id) on delete restrict,
  constraint fk_notices_membership foreign key (recipient_membership_id) references organizations.organization_memberships (id) on delete restrict,
  constraint fk_notices_movement foreign key (movement_id) references catalog.movements (id) on delete set null,
  constraint ck_notices_recipient check ((relationship_id is null) = (recipient_membership_id is null)),
  constraint ck_notices_signal_kind check (signal_kind in (
    'missed-sessions', 'stalled-progress', 'performance-drop', 'progress', 'nutrition-gap', 'plan-ending')),
  constraint ck_notices_written_by check (written_by in ('model', 'rule')),
  constraint ck_notices_language check (language in ('es', 'en')),
  constraint ck_notices_message check (btrim(message) <> '' and char_length(message) <= 400),
  constraint ck_notices_figures check (jsonb_typeof(figures) = 'object' and octet_length(figures::text) <= 16384)
);
create index idx_notices_subject on intelligence.notices (subject_person_id, created_at desc);
create index idx_notices_relationship on intelligence.notices (relationship_id) where relationship_id is not null;
create index idx_notices_membership on intelligence.notices (recipient_membership_id) where recipient_membership_id is not null;
create index idx_notices_movement on intelligence.notices (movement_id) where movement_id is not null;
create index idx_notices_created on intelligence.notices (created_at);
comment on table intelligence.notices is 'What the assistant told, to whom and in which words. Kept 12 months.';

create table intelligence.proposals (
  id uuid not null default extensions.uuid_generate_v7(),
  run_id uuid not null,
  subject_person_id uuid not null,
  -- Who decides: the professional or, without one, she does.
  relationship_id uuid,
  recipient_membership_id uuid,
  signal_kind text not null,
  movement_id uuid,
  change text not null,
  -- The plan it would change; an observation changes none.
  assignment_id uuid,
  status text not null,
  language text not null,
  message text not null,
  -- What the professional would send her: the reason of the change, or the observation.
  for_person text,
  figures jsonb not null,
  created_at timestamptz not null default clock_timestamp(),
  constraint pk_proposals primary key (id),
  constraint uq_proposals_run unique (run_id),
  constraint fk_proposals_run foreign key (run_id) references intelligence.runs (id) on delete cascade,
  constraint fk_proposals_subject foreign key (subject_person_id) references identity.people (id) on delete cascade,
  constraint fk_proposals_relationship foreign key (relationship_id, subject_person_id) references relationships.service_relationships (id, person_id) on delete restrict,
  constraint fk_proposals_membership foreign key (recipient_membership_id) references organizations.organization_memberships (id) on delete restrict,
  constraint fk_proposals_movement foreign key (movement_id) references catalog.movements (id) on delete set null,
  constraint fk_proposals_assignment foreign key (assignment_id) references planning.program_assignments (id) on delete cascade,
  constraint ck_proposals_recipient check ((relationship_id is null) = (recipient_membership_id is null)),
  constraint ck_proposals_signal_kind check (signal_kind in ('missed-sessions', 'stalled-progress', 'performance-drop')),
  constraint ck_proposals_change check (
    case when relationship_id is null then change = 'routine' else change in ('prescription', 'observation') end
    and (change = 'observation') = (assignment_id is null)),
  constraint ck_proposals_status check (status in (
    'shadow', 'pending', 'confirmed', 'dismissed', 'expired', 'superseded', 'cancelled')),
  constraint ck_proposals_language check (language in ('es', 'en')),
  constraint ck_proposals_message check (btrim(message) <> '' and char_length(message) <= 400),
  constraint ck_proposals_for_person check (
    (relationship_id is null) = (for_person is null)
    and (for_person is null or (btrim(for_person) <> '' and char_length(for_person) <= 300))),
  constraint ck_proposals_figures check (jsonb_typeof(figures) = 'object' and octet_length(figures::text) <= 16384)
);
create index idx_proposals_subject on intelligence.proposals (subject_person_id, created_at desc);
create index idx_proposals_relationship on intelligence.proposals (relationship_id) where relationship_id is not null;
create index idx_proposals_membership on intelligence.proposals (recipient_membership_id) where recipient_membership_id is not null;
create index idx_proposals_movement on intelligence.proposals (movement_id) where movement_id is not null;
create index idx_proposals_assignment on intelligence.proposals (assignment_id) where assignment_id is not null;
comment on table intelligence.proposals is 'A change ready for a person to confirm. It changes nothing by itself.';

create table intelligence.proposal_changes (
  proposal_id uuid not null,
  subject_person_id uuid not null,
  kind text not null,
  planned_step_id uuid not null,
  -- What the plan asked when it was written, and what it would ask.
  from_value numeric(10, 3) not null,
  to_value numeric(10, 3) not null,
  unit text,
  constraint pk_proposal_changes primary key (proposal_id, kind),
  constraint fk_proposal_changes_proposal foreign key (proposal_id) references intelligence.proposals (id) on delete cascade,
  constraint fk_proposal_changes_subject foreign key (subject_person_id) references identity.people (id) on delete cascade,
  constraint fk_proposal_changes_step foreign key (planned_step_id) references planning.planned_steps (id) on delete cascade,
  constraint ck_proposal_changes_unit check ((kind = 'target_load') = (unit is not null) and (unit is null or unit in ('kg', 'lb'))),
  -- The guide says how much. That a load and the sets only go down holds here too.
  constraint ck_proposal_changes_direction check (to_value > 0 and case kind
    when 'target_load' then to_value < from_value
    when 'target_sets' then to_value < from_value
    when 'target_reps' then to_value > from_value
    else false end)
);
create index idx_proposal_changes_subject on intelligence.proposal_changes (subject_person_id);
create index idx_proposal_changes_step on intelligence.proposal_changes (planned_step_id);
comment on table intelligence.proposal_changes is 'What each proposal would change, and what it was before.';

create table intelligence.spend_days (
  day date not null,
  role text not null,
  model text not null,
  requests integer not null,
  cost_micro_usd bigint not null,
  constraint pk_spend_days primary key (day, role, model),
  constraint fk_spend_days_role foreign key (role) references intelligence.model_roles (role) on delete restrict,
  constraint fk_spend_days_model foreign key (model) references intelligence.model_catalog (model) on delete restrict,
  constraint ck_spend_days_figures check (requests > 0 and cost_micro_usd >= 0)
);
create index idx_spend_days_role on intelligence.spend_days (role);
create index idx_spend_days_model on intelligence.spend_days (model);
comment on table intelligence.spend_days is 'What each role spent in a day, in millionths of a dollar. The day is of UTC.';

-- About four hundred drafts. Past it a rule writes until the day ends.
alter table intelligence.model_roles add column usd_a_day numeric(8, 2) not null default 5,
  add constraint ck_model_roles_day check (usd_a_day >= 0);
comment on column intelligence.model_roles.usd_a_day is 'What the role may spend in a day before it stops asking models.';

alter table intelligence.run_steps owner to allfit_owner;
alter table intelligence.run_steps enable row level security;
alter table intelligence.run_steps force row level security;
revoke all on intelligence.run_steps from public, allfit_api;
alter table intelligence.notices owner to allfit_owner;
alter table intelligence.notices enable row level security;
alter table intelligence.notices force row level security;
revoke all on intelligence.notices from public, allfit_api;
alter table intelligence.proposals owner to allfit_owner;
alter table intelligence.proposals enable row level security;
alter table intelligence.proposals force row level security;
revoke all on intelligence.proposals from public, allfit_api;
alter table intelligence.proposal_changes owner to allfit_owner;
alter table intelligence.proposal_changes enable row level security;
alter table intelligence.proposal_changes force row level security;
revoke all on intelligence.proposal_changes from public, allfit_api;
alter table intelligence.spend_days owner to allfit_owner;
alter table intelligence.spend_days enable row level security;
alter table intelligence.spend_days force row level security;
revoke all on intelligence.spend_days from public, allfit_api;

-- `assistant_signals` writes about one person, `assistant_inbox` forgets her and
-- `assistant_queue` deletes what outlived its term.
create policy run_steps_all_contract on intelligence.run_steps
  for all to allfit_owner
  using (subject_person_id = (select access_control.contract_scope('assistant_signals')::uuid)
         or subject_person_id = (select access_control.contract_scope('assistant_inbox')::uuid)
         or (select access_control.contract_scope('assistant_queue')) is not null)
  with check (subject_person_id = (select access_control.contract_scope('assistant_signals')::uuid)
              or (content is null and (
                subject_person_id = (select access_control.contract_scope('assistant_inbox')::uuid)
                or (select access_control.contract_scope('assistant_queue')) is not null)));
create policy notices_all_contract on intelligence.notices
  for all to allfit_owner
  using (subject_person_id = (select access_control.contract_scope('assistant_signals')::uuid)
         or subject_person_id = (select access_control.contract_scope('assistant_inbox')::uuid)
         or (select access_control.contract_scope('assistant_queue')) is not null)
  with check (subject_person_id = (select access_control.contract_scope('assistant_signals')::uuid));
create policy proposals_all_contract on intelligence.proposals
  for all to allfit_owner
  using (subject_person_id = (select access_control.contract_scope('assistant_signals')::uuid)
         or subject_person_id = (select access_control.contract_scope('assistant_inbox')::uuid)
         or (select access_control.contract_scope('assistant_queue')) is not null)
  with check (subject_person_id = (select access_control.contract_scope('assistant_signals')::uuid));
create policy proposal_changes_all_signals on intelligence.proposal_changes
  for all to allfit_owner
  using (subject_person_id = (select access_control.contract_scope('assistant_signals')::uuid))
  with check (subject_person_id = (select access_control.contract_scope('assistant_signals')::uuid));
create policy spend_days_all_assistant on intelligence.spend_days
  for all to allfit_owner
  using ((select access_control.actor_kind() = 'assistant'))
  with check ((select access_control.actor_kind() = 'assistant'));

-- ---------------------------------------------------------------------------
-- Taking up a run
-- ---------------------------------------------------------------------------

-- Whether the gate still lets this through, with the recipient still attending her.
create function intelligence.is_still_allowed(
  p_signal_id uuid, p_person_id uuid, p_relationship_id uuid, p_membership_id uuid)
returns boolean
language sql
stable
set search_path = pg_catalog
as $function$
  select exists (
      select 1 from intelligence.gate_decisions as decision
      join intelligence.signals as signal on signal.id = decision.signal_id and signal.closed_at is null
      where decision.signal_id = p_signal_id and decision.allowed_at is not null
        and decision.relationship_id is not distinct from p_relationship_id
        and decision.recipient_membership_id is not distinct from p_membership_id)
    and (p_relationship_id is null or exists (
      select 1 from intelligence.recipients_of(p_person_id) as recipient
      where recipient.relationship_id = p_relationship_id and recipient.membership_id = p_membership_id))
$function$;

-- Ends a run with what its steps add up to. The caller opened the scope of its person.
create function intelligence.close_run(p_run_id uuid, p_outcome text, p_reason text)
returns void
language sql
volatile
set search_path = pg_catalog
as $function$
  update intelligence.runs as run
  set outcome = p_outcome, outcome_reason = p_reason, finished_at = clock_timestamp(),
      lease_id = null, lease_until = null,
      model = spent.model, input_tokens = spent.input_tokens, output_tokens = spent.output_tokens,
      cost_micro_usd = spent.cost
  from (
    select (array_agg(step.model order by step.position desc) filter (where step.model is not null))[1] as model,
           coalesce(sum(step.input_tokens + step.cache_read_tokens + step.cache_write_tokens), 0)::integer as input_tokens,
           coalesce(sum(step.output_tokens), 0)::integer as output_tokens,
           coalesce(sum(step.cost_micro_usd), 0)::bigint as cost
    from intelligence.run_steps as step where step.run_id = p_run_id
  ) as spent
  where run.id = p_run_id and run.outcome is null
$function$;

/*
 * The next thing to write: a run its holder let go of, or what the gate allowed and nobody
 * took up. `without_model` says why no model may be asked, and then a rule writes.
 */
create function intelligence.begin_run(p_contract text)
returns table (run_id uuid, lease_id uuid, attempt integer, asked_for text, model text, without_model text)
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $function$
#variable_conflict use_column
declare
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
  passed uuid[] := array[]::uuid[];
  next record;
  taken record;
  lease uuid := extensions.uuid_generate_v7();
  routed text;
  because text;
begin
  while intelligence.exposure_level() <> 'off' loop
    perform intelligence.open_queue();
    select waiting.* into next from (
      select run.id as run_id, run.id as key, run.subject_person_id, run.signal_id, run.relationship_id,
             run.recipient_membership_id, run.asked_for, run.is_shadow, 1 as line, run.started_at as since
      from intelligence.runs as run
      where run.capability = 'signal-response' and run.finished_at is null and run.asked_for is not null
        and (run.lease_until is null or run.lease_until <= clock_timestamp())
      union all
      select null, decision.id, decision.subject_person_id, decision.signal_id, decision.relationship_id,
             decision.recipient_membership_id, decision.answer, decision.is_shadow, 2, decision.allowed_at
      from intelligence.gate_decisions as decision
      join intelligence.signals as signal
        on signal.id = decision.signal_id and signal.closed_at is null and signal.delivered_at is null
      where decision.allowed_at is not null
        and not exists (
          select 1 from intelligence.runs as known
          where known.signal_id = decision.signal_id
            and known.relationship_id is not distinct from decision.relationship_id
            and known.recipient_membership_id is not distinct from decision.recipient_membership_id)
    ) as waiting
    where waiting.key <> all (passed)
    order by waiting.line, waiting.since, waiting.key
    limit 1;
    exit when not found;
    passed := passed || next.key;

    -- In the order everything about her is locked: her signals, her consent and then the run.
    perform pg_advisory_xact_lock(hashtextextended('intelligence.signals:' || next.subject_person_id::text, 0));
    continue when not intelligence.hold_subject(next.subject_person_id);
    perform access_control.open_contract_scope('assistant_signals', next.subject_person_id);

    if next.run_id is null then
      continue when not intelligence.is_still_allowed(
        next.signal_id, next.subject_person_id, next.relationship_id, next.recipient_membership_id);
      insert into intelligence.runs as begun (
        id, capability, subject_person_id, contract, relationship_id, recipient_membership_id, signal_id,
        asked_for, is_shadow, attempt, lease_id, lease_until)
      values (extensions.uuid_generate_v7(), 'signal-response', next.subject_person_id, p_contract,
        next.relationship_id, next.recipient_membership_id, next.signal_id, next.asked_for, next.is_shadow,
        1, lease, clock_timestamp() + interval '2 minutes')
      on conflict (signal_id, relationship_id, recipient_membership_id) where signal_id is not null do nothing
      returning begun.id, begun.attempt into taken;
      continue when not found;
    else
      perform from intelligence.runs as run
      where run.id = next.run_id and run.finished_at is null
        and (run.lease_until is null or run.lease_until <= clock_timestamp())
      for update;
      continue when not found;
      if next.signal_id is null or not intelligence.is_still_allowed(
        next.signal_id, next.subject_person_id, next.relationship_id, next.recipient_membership_id) then
        perform intelligence.close_run(next.run_id, 'cancelled', 'no-longer-allowed');
        continue;
      end if;
      update intelligence.runs as run
      set attempt = run.attempt + 1, lease_id = lease, lease_until = clock_timestamp() + interval '2 minutes'
      where run.id = next.run_id and run.attempt < 4
      returning run.id, run.attempt into taken;
      if not found then
        perform intelligence.close_run(next.run_id, 'failed', 'attempts');
        continue;
      end if;
    end if;

    select route.incumbent into routed from intelligence.model_for('signal-response', p_contract) as route;
    because := case
      when taken.attempt > 3 then 'attempts'
      when routed is null then 'no-model'
      when (select coalesce(sum(spent.cost_micro_usd), 0) from intelligence.spend_days as spent
            where spent.day = (clock_timestamp() at time zone 'UTC')::date and spent.role = 'signal-response')
           >= (select role.usd_a_day * 1000000 from intelligence.model_roles as role where role.role = 'signal-response')
        then 'day-ceiling' end;
    return query select taken.id, lease, taken.attempt::integer, next.asked_for,
      case when because is null then routed end, because;
    exit;
  end loop;
  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
end
$function$;

/*
 * The run this copy of the service still holds, locked and with its lease renewed. It opens
 * the scope of its person, which the caller closes. Switched off, nothing goes on.
 */
create function intelligence.hold_run(p_run_id uuid, p_lease_id uuid)
returns intelligence.runs
language plpgsql
volatile
set search_path = pg_catalog
as $function$
declare
  subject uuid;
  held intelligence.runs;
begin
  select reading.subject_person_id into subject from intelligence.require_open_run(p_run_id) as reading;
  if intelligence.exposure_level() = 'off' then
    raise exception 'the assistant is switched off' using errcode = '55P03';
  end if;
  perform access_control.open_contract_scope('assistant_signals', subject);
  update intelligence.runs as run
  set lease_until = clock_timestamp() + interval '2 minutes'
  where run.id = p_run_id and run.lease_id = p_lease_id and run.lease_until > clock_timestamp()
    and run.finished_at is null
  returning run.* into held;
  if not found then
    raise exception 'another copy of the service holds the run' using errcode = '55P03';
  end if;
  return held;
end
$function$;

-- One step that ended. `p_usage` is what the vendor counted; the price is the catalogue's.
create function intelligence.record_step(
  p_run_id uuid, p_lease_id uuid, p_kind text, p_outcome text, p_duration_ms integer,
  p_model text default null, p_usage jsonb default '{}', p_content jsonb default null)
returns void
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $function$
declare
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
  held intelligence.runs;
  used record;
  cost bigint;
begin
  held := intelligence.hold_run(p_run_id, p_lease_id);
  select coalesce(said.input, 0) as input, coalesce(said.output, 0) as output,
         coalesce(said.cache_read, 0) as cache_read, coalesce(said.cache_write, 0) as cache_write
  into used
  from jsonb_to_record(coalesce(p_usage, '{}')) as said(input integer, output integer, cache_read integer, cache_write integer);
  -- Dollars a million tokens are millionths of a dollar a token.
  select ceil(used.input * price.usd_input + used.output * price.usd_output
         + used.cache_read * coalesce(price.usd_cache_read, price.usd_input)
         + used.cache_write * coalesce(price.usd_cache_write, price.usd_input))::bigint
  into cost from intelligence.model_catalog as price where price.model = p_model;

  insert into intelligence.run_steps (
    run_id, position, subject_person_id, attempt, kind, outcome, model, input_tokens, output_tokens,
    cache_read_tokens, cache_write_tokens, cost_micro_usd, duration_ms, content)
  select held.id, coalesce(max(step.position), 0) + 1, held.subject_person_id, held.attempt, p_kind, p_outcome,
         p_model, used.input, used.output, used.cache_read, used.cache_write, coalesce(cost, 0), p_duration_ms, p_content
  from intelligence.run_steps as step where step.run_id = held.id;
  if p_model is not null then
    insert into intelligence.spend_days as spent (day, role, model, requests, cost_micro_usd)
    values ((clock_timestamp() at time zone 'UTC')::date, 'signal-response', p_model, 1, cost)
    on conflict (day, role, model) do update
    set requests = spent.requests + 1, cost_micro_usd = spent.cost_micro_usd + excluded.cost_micro_usd;
  end if;
  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
end
$function$;

/*
 * Ends a run with what was written: `answered` by a model, `fallback` by a rule, or
 * `cancelled` with nothing. It answers `proposal`, `notice` or `cancelled`.
 *
 * `p_written` is {language, message, for_person, figures, changes: [{kind, to}]}. Nothing is
 * told when the gate no longer allows it, whatever was written.
 */
create function intelligence.finish_run(
  p_run_id uuid, p_lease_id uuid, p_outcome text, p_reason text default null, p_written jsonb default null)
returns text
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $function$
declare
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
  subject uuid;
  held intelligence.runs;
  signal intelligence.signals;
  asked_change text;
  chosen jsonb := coalesce(p_written -> 'changes', '[]');
  figures jsonb := coalesce(p_written -> 'figures', '{}');
  words text := concat_ws(' ', p_written ->> 'message', p_written ->> 'for_person');
  step record;
  over_plan uuid;
  made uuid;
  left_behind text := 'cancelled';
begin
  if p_outcome is null or p_outcome not in ('answered', 'fallback', 'cancelled') then
    raise exception 'a run ends answered, in fallback or cancelled' using errcode = '22023';
  end if;
  -- Her signals and her consent before the run, as `begin_run` does.
  select reading.subject_person_id into subject from intelligence.require_open_run(p_run_id) as reading;
  perform pg_advisory_xact_lock(hashtextextended('intelligence.signals:' || subject::text, 0));
  if not intelligence.hold_subject(subject) then
    raise exception 'the run is over, or she has not consented' using errcode = '42501';
  end if;
  held := intelligence.hold_run(p_run_id, p_lease_id);

  if p_outcome <> 'cancelled' and not intelligence.is_still_allowed(
    held.signal_id, subject, held.relationship_id, held.recipient_membership_id) then
    p_outcome := 'cancelled';
    p_reason := 'no-longer-allowed';
  end if;

  if p_outcome <> 'cancelled' then
    select known.* into strict signal from intelligence.signals as known where known.id = held.signal_id;
    if jsonb_typeof(chosen) <> 'array' or (p_outcome = 'fallback' and chosen <> '[]') then
      raise exception 'only a model chooses changes, as a list' using errcode = '22023';
    end if;
    if exists (
      select 1 from regexp_matches(words, '\{(q[0-9]+)\}', 'g') as cited(reference)
      where not figures ? cited.reference[1]
    ) then
      raise exception 'a text cites a figure it does not bring' using errcode = '22023';
    end if;

    if held.asked_for = 'proposal' and p_outcome = 'answered' then
      select cell.change into asked_change from intelligence.gate_outcomes as cell
      where cell.signal_kind = signal.kind and cell.answer = 'proposal'
        and cell.audience = case when held.relationship_id is null then 'alone' else 'professional' end;
    end if;
    if chosen <> '[]' then
      if asked_change is null or asked_change = 'observation' or signal.subject_kind <> 'movement' then
        raise exception 'this run may not choose a change' using errcode = '22023';
      end if;
      select * into step from intelligence.current_step(
        subject, held.relationship_id, signal.subject_id, clock_timestamp());
      over_plan := step.assignment_id;
      if step.planned_step_id is null then
        -- The plan moved while it was written: what it says is no longer so.
        p_outcome := 'cancelled';
        p_reason := 'no-longer-allowed';
      end if;
    end if;
  end if;

  if p_outcome <> 'cancelled' then
    if chosen <> '[]' or (asked_change = 'observation' and p_written ->> 'for_person' is not null) then
      left_behind := 'proposal';
      insert into intelligence.proposals (
        run_id, subject_person_id, relationship_id, recipient_membership_id, signal_kind, movement_id, change,
        assignment_id, status, language, message, for_person, figures)
      values (held.id, subject, held.relationship_id, held.recipient_membership_id, signal.kind,
        case when signal.subject_kind = 'movement' then signal.subject_id end, asked_change,
        over_plan,
        case when held.is_shadow then 'shadow' else 'pending' end,
        p_written ->> 'language', p_written ->> 'message', p_written ->> 'for_person', figures)
      returning id into made;
      if chosen <> '[]' then
        insert into intelligence.proposal_changes (
          proposal_id, subject_person_id, kind, planned_step_id, from_value, to_value, unit)
        select made, subject, change.kind, step.planned_step_id,
               case change.kind when 'target_load' then step.load_value when 'target_reps' then step.reps
                 when 'target_sets' then step.sets end,
               change."to", case when change.kind = 'target_load' then step.load_unit end
        from jsonb_to_recordset(chosen) as change(kind text, "to" numeric);
      end if;
    else
      left_behind := 'notice';
      insert into intelligence.notices (
        run_id, subject_person_id, relationship_id, recipient_membership_id, signal_kind, movement_id,
        written_by, language, message, figures, is_shadow)
      values (held.id, subject, held.relationship_id, held.recipient_membership_id, signal.kind,
        case when signal.subject_kind = 'movement' then signal.subject_id end,
        case p_outcome when 'answered' then 'model' else 'rule' end,
        p_written ->> 'language', p_written ->> 'message', figures, held.is_shadow);
      -- It took the place of a notice and not of a proposal.
      update intelligence.gate_decisions as decision
      set answer = 'notice', reason = 'nothing_to_change'
      where decision.signal_id = signal.id and decision.answer = 'proposal'
        and decision.relationship_id is not distinct from held.relationship_id
        and decision.recipient_membership_id is not distinct from held.recipient_membership_id;
    end if;
  end if;
  perform intelligence.close_run(held.id, p_outcome, p_reason);

  -- Told to everybody it was for. Whoever waits for a day with room still counts.
  update intelligence.signals as known
  set delivered_at = clock_timestamp()
  where left_behind <> 'cancelled' and known.id = held.signal_id and known.delivered_at is null
    and not exists (
      select 1 from intelligence.gate_decisions as decision
      where decision.signal_id = known.id and (decision.reason = 'told_today' or (
        decision.allowed_at is not null and not exists (
          select 1 from intelligence.runs as run
          where run.signal_id = known.id and run.finished_at is not null
            and run.relationship_id is not distinct from decision.relationship_id
            and run.recipient_membership_id is not distinct from decision.recipient_membership_id))));
  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
  return left_behind;
end
$function$;

/*
 * What this recipient was already told about her, and what was proposed to them for this
 * movement. A run in shadow sees what was written in shadow, and no other does.
 */
create function intelligence.read_told(p_run_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $function$
declare
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
  run intelligence.runs;
  zone text;
  answer jsonb;
begin
  perform from intelligence.require_open_run(p_run_id);
  select known.* into strict run from intelligence.runs as known where known.id = p_run_id;
  perform access_control.open_contract_scope('assistant_signals', run.subject_person_id);
  zone := intelligence.person_timezone(run.subject_person_id, clock_timestamp());
  select jsonb_build_object('outcome', 'found',
    'told', coalesce((
      select jsonb_agg(jsonb_build_object('kind', latest.signal_kind,
        'day', intelligence.local_day(zone, latest.created_at)) order by latest.created_at desc)
      from (
        select notice.signal_kind, notice.created_at from intelligence.notices as notice
        where notice.subject_person_id = run.subject_person_id and notice.is_shadow is not distinct from run.is_shadow
          and notice.relationship_id is not distinct from run.relationship_id
          and notice.recipient_membership_id is not distinct from run.recipient_membership_id
        order by notice.created_at desc limit 5
      ) as latest), '[]'),
    'proposed', coalesce((
      select jsonb_agg(jsonb_build_object('kind', latest.signal_kind, 'status', latest.status,
        'day', intelligence.local_day(zone, latest.created_at), 'changes', (
          select coalesce(jsonb_agg(jsonb_build_object('kind', change.kind, 'from', change.from_value,
            'to', change.to_value, 'unit', change.unit) order by change.kind), '[]')
          from intelligence.proposal_changes as change where change.proposal_id = latest.id
        )) order by latest.created_at desc)
      from (
        select proposal.* from intelligence.proposals as proposal
        join intelligence.signals as signal on signal.id = run.signal_id
        where proposal.subject_person_id = run.subject_person_id
          and proposal.movement_id is not distinct from case when signal.subject_kind = 'movement' then signal.subject_id end
          and (proposal.status = 'shadow') is not distinct from run.is_shadow
          and proposal.relationship_id is not distinct from run.relationship_id
          and proposal.recipient_membership_id is not distinct from run.recipient_membership_id
        order by proposal.created_at desc limit 5
      ) as latest), '[]')) into answer;
  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
  return answer;
end
$function$;

-- ---------------------------------------------------------------------------
-- Forgetting her, and what outlived its term
-- ---------------------------------------------------------------------------

create or replace function intelligence.forget_subject(p_person_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
begin
  perform access_control.open_contract_scope('assistant_inbox', p_person_id);
  delete from intelligence.subject_state where person_id = p_person_id;
  delete from intelligence.inbox where subject_person_id = p_person_id;
  -- Nobody decides a proposal yet: one that a plan points to will be emptied and kept.
  delete from intelligence.proposals where subject_person_id = p_person_id;
  delete from intelligence.notices where subject_person_id = p_person_id;
  -- What was being written for her stops, and what was read to write it goes.
  perform intelligence.close_run(run.id, 'cancelled', 'consent-withdrawn')
  from intelligence.runs as run
  where run.subject_person_id = p_person_id and run.capability = 'signal-response' and run.finished_at is null;
  update intelligence.run_steps set content = null where subject_person_id = p_person_id and content is not null;
  delete from intelligence.signals where subject_person_id = p_person_id;
  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
end
$function$;

create or replace function intelligence.purge()
returns integer
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
  one integer;
  gone integer := 0;
begin
  perform intelligence.open_queue();
  delete from intelligence.inbox where settled_at < clock_timestamp() - interval '30 days';
  get diagnostics one = row_count;
  gone := gone + one;
  update intelligence.run_steps set content = null
  where content is not null and finished_at < clock_timestamp() - interval '90 days';
  get diagnostics one = row_count;
  gone := gone + one;
  delete from intelligence.notices where created_at < clock_timestamp() - interval '12 months';
  get diagnostics one = row_count;
  gone := gone + one;
  -- What was written in shadow changed nothing and nobody points to it.
  delete from intelligence.proposals where status = 'shadow' and created_at < clock_timestamp() - interval '12 months';
  get diagnostics one = row_count;
  gone := gone + one;
  delete from intelligence.signals where closed_at < clock_timestamp() - interval '12 months';
  get diagnostics one = row_count;
  gone := gone + one;
  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
  return gone;
end
$function$;

alter function intelligence.is_still_allowed(uuid, uuid, uuid, uuid) owner to allfit_owner;
alter function intelligence.close_run(uuid, text, text) owner to allfit_owner;
alter function intelligence.begin_run(text) owner to allfit_owner;
alter function intelligence.hold_run(uuid, uuid) owner to allfit_owner;
alter function intelligence.record_step(uuid, uuid, text, text, integer, text, jsonb, jsonb) owner to allfit_owner;
alter function intelligence.finish_run(uuid, uuid, text, text, jsonb) owner to allfit_owner;
alter function intelligence.read_told(uuid) owner to allfit_owner;
revoke all on function intelligence.is_still_allowed(uuid, uuid, uuid, uuid) from public, allfit_api;
revoke all on function intelligence.close_run(uuid, text, text) from public, allfit_api;
revoke all on function intelligence.begin_run(text) from public, allfit_api;
revoke all on function intelligence.hold_run(uuid, uuid) from public, allfit_api;
revoke all on function intelligence.record_step(uuid, uuid, text, text, integer, text, jsonb, jsonb) from public, allfit_api;
revoke all on function intelligence.finish_run(uuid, uuid, text, text, jsonb) from public, allfit_api;
revoke all on function intelligence.read_told(uuid) from public, allfit_api;
grant execute on function intelligence.begin_run(text) to allfit_assistant;
grant execute on function intelligence.record_step(uuid, uuid, text, text, integer, text, jsonb, jsonb) to allfit_assistant;
grant execute on function intelligence.finish_run(uuid, uuid, text, text, jsonb) to allfit_assistant;
grant execute on function intelligence.read_told(uuid) to allfit_assistant;
