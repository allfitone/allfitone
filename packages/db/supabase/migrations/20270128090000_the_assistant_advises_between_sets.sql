-- What the assistant says between two sets (`OP-ITL-030` to `OP-ITL-032`; HU-SP-136,
-- HU-STUDIO-096; ADR-057; TECH-448).
--
-- **The advice is worked out on her phone, by a rule and with no model.** It has to arrive
-- inside a rest and with no signal. This only gives the phone what it cannot know, once,
-- when the session opens: how she did each exercise last time, her best sets, what she
-- declared that hurts, and whether a professional manages the plan. Then it keeps what the
-- assistant advised and what she answered.
--
-- It stays quiet for whoever has not given the consent in force or turned the assistant off,
-- and in a session of a plan whose gym, or whose professional, turned it off.
--
-- What is kept goes with her session, her consent and her account, and at twelve months.
-- `erase_person` and `purge` are those of `20270122090000` with that line and no other.
set lock_timeout = '5s';
set statement_timeout = '60s';

create table intelligence.session_tips (
  id uuid not null default extensions.uuid_generate_v7(),
  person_id uuid not null,
  executed_session_id uuid not null,
  -- Its place among what was advised in the session.
  position smallint not null,
  -- Of the catalogue, which is another domain's: named where it is read.
  movement_id uuid not null,
  kind text not null,
  -- How many working sets of the exercise were done when it was said; none, as it starts.
  after_set smallint not null,
  load_value numeric(7, 2) not null,
  suggested_load_value numeric(7, 2),
  load_unit_code text not null,
  target_reps smallint,
  achieved_reps smallint,
  -- Null when she answered nothing, or there was nothing to answer.
  answer text,
  created_at timestamp with time zone not null default clock_timestamp(),
  constraint pk_session_tips primary key (id),
  constraint uq_session_tips_position unique (executed_session_id, position),
  constraint fk_session_tips_person foreign key (person_id) references identity.people (id) on delete restrict,
  constraint fk_session_tips_session foreign key (executed_session_id, person_id)
    references execution.executed_sessions (id, person_id) on delete cascade,
  constraint ck_session_tips_position check (position between 1 and 100),
  constraint ck_session_tips_kind check (kind in ('start', 'raise', 'hold', 'lower', 'rest', 'record')),
  constraint ck_session_tips_after_set check (after_set between 0 and 100),
  constraint ck_session_tips_load check (load_value > 0),
  constraint ck_session_tips_unit check (load_unit_code in ('kg', 'lb')),
  constraint ck_session_tips_reps check (target_reps between 1 and 9999 and achieved_reps between 0 and 9999),
  -- Only three of the six change a load, each in its one direction.
  constraint ck_session_tips_suggested check (case
    when kind in ('start', 'raise') then coalesce(suggested_load_value > load_value, false)
    when kind = 'lower' then coalesce(suggested_load_value between 0.01 and load_value - 0.01, false)
    else suggested_load_value is null end),
  constraint ck_session_tips_answer check (
    answer is null or (answer in ('used', 'kept') and suggested_load_value is not null))
);

create index idx_session_tips_person on intelligence.session_tips (person_id);
create index idx_session_tips_created on intelligence.session_tips (created_at);

alter table intelligence.session_tips owner to allfit_owner;
revoke all on intelligence.session_tips from public, allfit_api, allfit_assistant;
alter table intelligence.session_tips enable row level security;
alter table intelligence.session_tips force row level security;

create policy session_tips_all_self on intelligence.session_tips
  for all to allfit_owner
  using (access_control.is_self(person_id))
  with check (access_control.is_self(person_id));
-- Whoever may read the session reads what was advised in it: the subquery sees no other.
create policy session_tips_select_screening on intelligence.session_tips
  for select to allfit_owner
  using ((select access_control.contract_scope('session_screening')) is not null
         and exists (select 1 from execution.executed_sessions as session
                     where session.id = executed_session_id));
create policy session_tips_select_purge on intelligence.session_tips
  for select to allfit_owner
  using ((select access_control.contract_scope('assistant_queue')) is not null);
create policy session_tips_delete_purge on intelligence.session_tips
  for delete to allfit_owner
  using ((select access_control.contract_scope('assistant_queue')) is not null
         and created_at < clock_timestamp() - interval '12 months');

-- What the gym or the professional of one relationship chose, and nobody else's: read to
-- keep quiet, and never told to her.
create policy settings_select_session_tips on intelligence.settings
  for select to allfit_owner
  using (
    exists (
      select 1 from relationships.service_relationships as relationship
      where relationship.id::text = (select access_control.contract_scope('session_tips'))
        and relationship.organization_id = settings.organization_id)
    or exists (
      select 1 from relationships.relationship_professional_assignments as professional
      where professional.relationship_id::text = (select access_control.contract_scope('session_tips'))
        and professional.status = 'active'
        and professional.membership_id = settings.membership_id));

-- ---------------------------------------------------------------------------
-- What the phone needs to advise (OP-ITL-030)
-- ---------------------------------------------------------------------------

/*
 * `enabled` false answers nothing else, whatever the reason. A best set is the most
 * repetitions she did with a load, kept only when no heavier one matched them.
 */
create function intelligence.read_session_tips(
  p_person_id uuid, p_executed_session_id uuid, p_consent_version text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  closed constant jsonb := jsonb_build_object(
    'enabled', false, 'managed', false, 'discomforts', '[]'::jsonb, 'movements', '[]'::jsonb);
  managing uuid;
  silenced boolean;
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
begin
  perform intelligence.require_person(p_person_id);
  if not exists (
    select 1 from execution.executed_sessions as session
    where session.id = p_executed_session_id and session.person_id = p_person_id
      and session.execution_status = 'in_progress'
  ) then
    raise exception 'session in progress not found' using errcode = 'P0002';
  end if;

  if intelligence.exposure_level() = 'off'
     or intelligence.level_of(p_person_id, null, null) = 'off'
     or not exists (
       select 1 from intelligence.consents as consent
       where consent.person_id = p_person_id and consent.ended_at is null
         and consent.text_version = p_consent_version) then
    return closed;
  end if;

  select managed.relationship_id into managing
  from execution.planned_session_executions as attempt
  join planning.planned_sessions as planned on planned.id = attempt.planned_session_id
  join planning.assignment_management_periods as managed
    on managed.assignment_id = planned.assignment_id and managed.ended_at is null
  where attempt.executed_session_id = p_executed_session_id
  limit 1;

  if managing is not null then
    perform access_control.open_contract_scope('session_tips', managing);
    select exists (
      select 1 from intelligence.settings as setting
      where setting.person_id is null and setting.level = 'off'
    ) into silenced;
    perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
    if silenced then
      return closed;
    end if;
  end if;

  return jsonb_build_object(
    'enabled', true,
    'managed', managing is not null,
    -- Each area once; one said without an area is null.
    'discomforts', (
      select coalesce(jsonb_agg(distinct claim.body_area), '[]'::jsonb)
      from identity.health_context_claims as claim
      where claim.person_id = p_person_id and claim.valid_from <= clock_timestamp()
        and (claim.valid_to is null or claim.valid_to > clock_timestamp())),
    'movements', (
      with asked as (
        select distinct item.movement_id
        from execution.session_exercises as item
        where item.executed_session_id = p_executed_session_id and item.movement_id is not null
      ),
      lifted as (
        select done.movement_id, done.executed_session_id, session.started_at, done.set_order, done.kind,
               done.load_value, done.load_unit_code, done.achieved_reps,
               round(done.load_value * unit.to_canonical_factor, 2) as load_kg
        from execution.strength_sets as done
        join asked on asked.movement_id = done.movement_id
        join execution.executed_sessions as session on session.id = done.executed_session_id
        join catalog.units as unit on unit.code = done.load_unit_code and unit.dimension = 'mass'
        where session.person_id = p_person_id
          and session.id <> p_executed_session_id
          and session.execution_status = 'completed'
          and session.annulled_at is null
          and done.kind not in ('warmup', 'drop')
          and done.load_value > 0 and done.achieved_reps > 0
      ),
      latest as (
        select distinct on (lifted.movement_id) lifted.movement_id, lifted.executed_session_id, lifted.started_at
        from lifted
        order by lifted.movement_id, lifted.started_at desc, lifted.executed_session_id
      ),
      by_load as (
        select lifted.movement_id, lifted.load_kg, max(lifted.achieved_reps) as reps
        from lifted group by lifted.movement_id, lifted.load_kg
      ),
      unmatched as (
        select by_load.*, max(by_load.reps) over (
          partition by by_load.movement_id order by by_load.load_kg desc
          rows between unbounded preceding and 1 preceding) as heavier_reps
        from by_load
      ),
      best as (
        select unmatched.*, row_number() over (
          partition by unmatched.movement_id order by unmatched.load_kg desc) as place
        from unmatched
        where unmatched.heavier_reps is null or unmatched.reps > unmatched.heavier_reps
      )
      select coalesce(jsonb_agg(jsonb_build_object(
        'movement_id', latest.movement_id,
        'last_trained_at', latest.started_at,
        'last_sets', (
          select jsonb_agg(jsonb_build_object(
            'load_value', lifted.load_value, 'load_unit_code', lifted.load_unit_code,
            'reps', lifted.achieved_reps) order by lifted.set_order)
          from lifted
          where lifted.movement_id = latest.movement_id
            and lifted.executed_session_id = latest.executed_session_id),
        'best_sets', (
          select jsonb_agg(jsonb_build_object('load_kg', best.load_kg, 'reps', best.reps) order by best.load_kg desc)
          from best where best.movement_id = latest.movement_id and best.place <= 30)
      ) order by latest.movement_id), '[]'::jsonb)
      from latest));
end
$function$;

-- ---------------------------------------------------------------------------
-- What was advised, and what she answered (OP-ITL-031)
-- ---------------------------------------------------------------------------

/*
 * The list whole, like the session it goes with: the last one sent is the one kept. Until a
 * day after it ends, because the phone may have been without a signal.
 */
create function intelligence.keep_session_tips(
  p_person_id uuid, p_executed_session_id uuid, p_consent_version text, p_tips jsonb,
  p_idempotency_key uuid, p_command_id uuid, p_request_hash bytea
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  receipt record;
begin
  perform intelligence.require_person(p_person_id);
  if p_tips is null or jsonb_typeof(p_tips) <> 'array' or jsonb_array_length(p_tips) > 100 then
    raise exception 'what was advised is a list' using errcode = '22023';
  end if;

  select * into receipt from system.begin_idempotency(
    p_person_id, 'space'::system.command_surface, 'space',
    'OP-ITL-031', p_idempotency_key, p_command_id, p_request_hash
  );
  if not receipt.claimed then
    return jsonb_build_object('replayed', true);
  end if;

  -- Two saves of one session at once must not both write its first place.
  perform 1 from execution.executed_sessions as session
  where session.id = p_executed_session_id and session.person_id = p_person_id
    and session.annulled_at is null
    and (session.execution_status = 'in_progress'
         or (session.execution_status = 'completed' and session.ended_at > clock_timestamp() - interval '1 day'))
  for update;
  if not found then
    raise exception 'session not found' using errcode = 'P0002';
  end if;
  if not exists (
    select 1 from intelligence.consents as consent
    where consent.person_id = p_person_id and consent.ended_at is null
      and consent.text_version = p_consent_version
  ) then
    raise exception 'the person has not given the AI consent in force' using errcode = 'AF432';
  end if;

  delete from intelligence.session_tips where executed_session_id = p_executed_session_id;
  insert into intelligence.session_tips (
    person_id, executed_session_id, position, movement_id, kind, after_set,
    load_value, suggested_load_value, load_unit_code, target_reps, achieved_reps, answer)
  select p_person_id, p_executed_session_id, listed.place, tip.movement_id, tip.kind, tip.after_set,
         tip.load_value, tip.suggested_load_value, tip.load_unit_code, tip.target_reps, tip.achieved_reps, tip.answer
  from jsonb_array_elements(p_tips) with ordinality as listed(value, place)
  cross join lateral jsonb_to_record(listed.value) as tip(
    movement_id uuid, kind text, after_set smallint, load_value numeric, suggested_load_value numeric,
    load_unit_code text, target_reps smallint, achieved_reps smallint, answer text);

  perform system.finish_idempotency(
    receipt.receipt_id, 204::smallint, 'session-tips-kept', 'executed_session', p_executed_session_id);
  return jsonb_build_object('replayed', false);
end
$function$;

-- ---------------------------------------------------------------------------
-- What her coach reads of it (OP-ITL-032)
-- ---------------------------------------------------------------------------

/*
 * Only in a session that coach may open, which `read_authorized_execution` decides and
 * records before it answers.
 */
create function intelligence.list_client_session_tips(
  p_person_id uuid, p_organization_id uuid, p_subject_person_id uuid, p_executed_session_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  attending record;
  opened jsonb;
  tips jsonb;
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
begin
  opened := execution.read_authorized_execution(
    p_person_id, p_organization_id, p_subject_person_id, p_executed_session_id);
  if opened->>'outcome' = 'not_found' then
    raise exception 'session not found' using errcode = 'P0002';
  elsif opened->>'outcome' <> 'found' then
    return opened;
  end if;

  select * into attending
  from execution.require_attending_coach(p_person_id, p_organization_id, p_subject_person_id);
  perform access_control.open_contract_scope('session_screening', attending.relationship_id);
  select coalesce(jsonb_agg(jsonb_build_object(
    'movement_id', tip.movement_id,
    'movement_name', movement.name,
    'kind', tip.kind,
    'after_set', tip.after_set,
    'load_value', tip.load_value,
    'suggested_load_value', tip.suggested_load_value,
    'load_unit_code', tip.load_unit_code,
    'target_reps', tip.target_reps,
    'achieved_reps', tip.achieved_reps,
    'answer', tip.answer) order by tip.position), '[]'::jsonb) into tips
  from intelligence.session_tips as tip
  join catalog.movements as movement on movement.id = tip.movement_id
  where tip.executed_session_id = p_executed_session_id and tip.person_id = p_subject_person_id;
  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
  return jsonb_build_object('outcome', 'found', 'tips', tips);
end
$function$;

-- ---------------------------------------------------------------------------
-- What ends them: her consent taken back, twelve months, and an erased account
-- ---------------------------------------------------------------------------

create function intelligence.forget_session_tips_tg()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
  delete from intelligence.session_tips where person_id = new.person_id;
  return null;
end
$function$;

create trigger trg_consents_after_withdrawal_forget_tips
after update of ended_at on intelligence.consents
for each row
when (old.ended_at is null and new.end_reason = 'withdrawn')
execute function intelligence.forget_session_tips_tg();

create or replace function intelligence.erase_person(p_person_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
  delete from intelligence.weekly_summaries where person_id = p_person_id;
  delete from intelligence.meal_suggestions where person_id = p_person_id;
  delete from intelligence.session_tips where person_id = p_person_id;
  delete from intelligence.settings as setting
  where setting.person_id = p_person_id or setting.membership_id in (
    select membership.id from organizations.organization_memberships as membership
    where membership.person_id = p_person_id);
  delete from intelligence.mutes as mute
  where mute.subject_person_id = p_person_id or mute.membership_id in (
    select membership.id from organizations.organization_memberships as membership
    where membership.person_id = p_person_id);
  delete from intelligence.daily_emails as day
  where day.membership_id in (
    select membership.id from organizations.organization_memberships as membership
    where membership.person_id = p_person_id);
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
  overdue uuid[];
  person uuid;
  one integer;
  gone integer := 0;
begin
  perform intelligence.open_queue();
  -- Fourteen days without an answer. Each is written inside the scope of who it is about.
  select array_agg(distinct proposal.subject_person_id) into overdue
  from intelligence.proposals as proposal
  where proposal.status = 'pending' and intelligence.proposal_expiry(proposal.created_at) <= clock_timestamp();
  foreach person in array coalesce(overdue, '{}') loop
    perform access_control.open_contract_scope('assistant_signals', person);
    update intelligence.proposals as proposal
    set status = 'expired', settled_at = intelligence.proposal_expiry(proposal.created_at)
    where proposal.subject_person_id = person and proposal.status = 'pending'
      and intelligence.proposal_expiry(proposal.created_at) <= clock_timestamp();
    get diagnostics one = row_count;
    gone := gone + one;
  end loop;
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
  -- Neither did one that ended without being confirmed.
  delete from intelligence.proposals
  where status in ('dismissed', 'expired', 'superseded', 'cancelled')
    and settled_at < clock_timestamp() - interval '12 months';
  get diagnostics one = row_count;
  gone := gone + one;
  delete from intelligence.signals where closed_at < clock_timestamp() - interval '12 months';
  get diagnostics one = row_count;
  gone := gone + one;
  -- A meal put together for a day long gone; the meal she made of it is hers and stays.
  delete from intelligence.meal_suggestions where created_at < clock_timestamp() - interval '30 days';
  get diagnostics one = row_count;
  gone := gone + one;
  delete from intelligence.session_tips where created_at < clock_timestamp() - interval '12 months';
  get diagnostics one = row_count;
  gone := gone + one;
  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
  return gone;
end
$function$;

-- ---------------------------------------------------------------------------
-- Ownership and privileges
-- ---------------------------------------------------------------------------

do $owners$
declare
  routine regprocedure;
begin
  foreach routine in array array[
    'intelligence.read_session_tips(uuid, uuid, text)',
    'intelligence.keep_session_tips(uuid, uuid, text, jsonb, uuid, uuid, bytea)',
    'intelligence.list_client_session_tips(uuid, uuid, uuid, uuid)',
    'intelligence.forget_session_tips_tg()'
  ]::regprocedure[] loop
    execute format('alter function %s owner to allfit_owner', routine);
    execute format('revoke all on function %s from public, allfit_api', routine);
  end loop;
end
$owners$;

grant execute on function intelligence.read_session_tips(uuid, uuid, text) to allfit_api;
grant execute on function intelligence.keep_session_tips(uuid, uuid, text, jsonb, uuid, uuid, bytea) to allfit_api;
grant execute on function intelligence.list_client_session_tips(uuid, uuid, uuid, uuid) to allfit_api;
