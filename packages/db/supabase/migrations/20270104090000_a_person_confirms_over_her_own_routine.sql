-- HU-SP-130 — whoever trains without a professional confirms a proposal over her own routine
-- (ADR-057, decision 10; OP-ITL-010).
--
-- The same act as editing by hand. Confirming does what she would do in the editor: change
-- that step of her routine, publish it, and use the change in her programmes. So it goes
-- through what those commands go through. `planning.publish_session_content` is the part of
-- `planning.publish_my_session_template` that checks a routine and writes its version; both
-- call it, and the rules of a routine exist once. Her programmes gain their version through
-- `planning.publish_program_content` and her assignment moves through
-- `planning.restate_assignment_onto`, the functions a programme published by hand uses: what
-- she already trained keeps the version it was trained with, and what is left asks the change.
--
-- Whose routine. Only a routine she owns takes a change. A plan a gym left her when it
-- stopped managing it is the gym's content: a proposal over it can only be dismissed.
--
-- Nothing of hers is stepped on. The proposal was written over one version of her routine.
-- If that is no longer the latest, or the programme she follows no longer holds it, the
-- proposal ends as `superseded` and nothing is written. A draft with changes she has not
-- published is hers too: the confirmation is refused while it stands, and the proposal goes
-- on waiting. With nothing half-written, her draft is left saying what the new version says,
-- so the next edit by hand starts from it. The draft of her programme only has that version
-- swapped.
--
-- Which programme. The one she follows, and no other. A proposal is about what she trains
-- now, so that programme gains a version and her assignment moves onto it. Another programme
-- of hers that holds the routine stays on the version it holds: carrying a change there is
-- hers to say, as it is when she publishes a routine by hand. And it is hers: a programme
-- somebody else owns is never published for them.
--
-- Working sets. A proposal counts working sets, and a routine draws every set. Fewer sets
-- drop the last working ones and more repeat the last; a warm-up is never touched. The step
-- is then read back through the function a proposal is written with, and if her plan would
-- not ask what she confirmed, nothing is written.
--
-- The others. Whatever else waited over that step was written over a routine she no longer
-- trains: it ends as `superseded` in the same act, as a hand adjustment ends them in Studio.
-- A routine she publishes by hand ends nothing by itself; confirming over it later does.
--
-- Where it came from. `planning.session_template_versions.proposal_id` names the proposal a
-- version was confirmed from. A version is never rewritten, with one exception: when that
-- proposal is deleted, with her account or by the purge, the pointer goes and nothing else.
--
-- Locks, in the order publishing by hand takes them: her routine, its draft, the draft of
-- the programme she follows, her assignment, and the proposal last, as what ends a proposal
-- by itself does.

set lock_timeout = '5s';
set statement_timeout = '60s';

-- ---------------------------------------------------------------------------
-- Where a version came from
-- ---------------------------------------------------------------------------

alter table planning.session_template_versions
  add column proposal_id uuid,
  add constraint fk_session_template_versions_proposal foreign key (proposal_id) references intelligence.proposals (id) on delete set null;
-- A proposal enters a routine once.
create unique index uidx_session_template_versions_proposal
  on planning.session_template_versions (proposal_id) where proposal_id is not null;
comment on column planning.session_template_versions.proposal_id is 'The proposal this version was confirmed from. Null for one published by hand.';

-- A proposal that is deleted takes its pointer from the version, and nothing else of it.
create or replace function planning.prevent_published_mutation()
returns trigger
language plpgsql
set search_path = pg_catalog
as $function$
begin
  if tg_op = 'UPDATE'
     and old.status = 'published'
     and new.status = 'deprecated'
     and (to_jsonb(new) - 'status') = (to_jsonb(old) - 'status') then
    return new;
  end if;
  if tg_op = 'UPDATE'
     and to_jsonb(old) -> 'proposal_id' <> 'null'::jsonb
     and to_jsonb(new) -> 'proposal_id' = 'null'::jsonb
     and (to_jsonb(new) - 'proposal_id') = (to_jsonb(old) - 'proposal_id') then
    return new;
  end if;
  if tg_op = 'DELETE' and privacy.erasing_in_this_transaction() then
    return old;
  end if;
  raise exception 'published content is immutable' using errcode = '55000';
end
$function$;

-- ---------------------------------------------------------------------------
-- One writer for a routine
-- ---------------------------------------------------------------------------

-- A routine's content becomes its next version, on a routine the caller holds. Answers the
-- version; the latest one when it already says the same.
create function planning.publish_session_content(
  p_template_id uuid,
  p_discipline_code text,
  p_content jsonb,
  p_derived_from_version_id uuid,
  p_proposal_id uuid
)
returns uuid
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $function$
declare
  errors text[];
  canonical_content jsonb;
  version_content_hash bytea;
  version_id uuid;
  next_version integer;
  step jsonb;
  step_id uuid;
begin
  -- Complete, so an empty routine is refused here and still saved as a draft.
  errors := planning.session_content_errors(p_content, null, p_discipline_code, true);
  if cardinality(errors) > 0 then
    raise exception 'incomplete session template draft' using errcode = '22023',
      detail = to_json(errors)::text;
  end if;

  canonical_content := planning.canonical_session_content(p_content);
  version_content_hash := extensions.digest(convert_to(canonical_content::text, 'UTF8'), 'sha256');
  -- Only the latest: publishing again what is published returns it, and never an older one.
  select latest.id into version_id
  from (
    select existing.id, existing.content_hash, existing.status
    from planning.session_template_versions as existing
    where existing.template_id = p_template_id
    order by existing.version_number desc
    limit 1
  ) as latest
  where latest.content_hash = version_content_hash and latest.status = 'published';
  if version_id is null then
    select coalesce(max(existing.version_number), 0) + 1 into next_version
    from planning.session_template_versions as existing where existing.template_id = p_template_id;
    insert into planning.session_template_versions (
      template_id, version_number, discipline_code, activity_type_id,
      derived_from_version_id, title, content_hash, proposal_id
    ) values (
      p_template_id, next_version, p_discipline_code,
      (canonical_content->>'activity_type_id')::uuid, p_derived_from_version_id,
      canonical_content->>'title',
      version_content_hash, p_proposal_id
    ) returning id into version_id;

    perform set_config('app.planning_publication', 'true', true);
    for step in
      select value from jsonb_array_elements(canonical_content->'steps')
      order by (value->>'position')::integer
    loop
      insert into planning.planned_steps (
        template_version_id, position, movement_id, activity_type_id, notes, superset_group
      ) values (
        version_id, (step->>'position')::integer,
        nullif(step->>'movement_id', '')::uuid,
        nullif(step->>'activity_type_id', '')::uuid,
        nullif(step->>'notes', ''),
        nullif(step->>'superset_group', '')::smallint
      ) returning id into step_id;
      perform planning.materialize_target(step_id, step->'target');
    end loop;
    update planning.session_templates
    set status = 'published', updated_at = clock_timestamp() where id = p_template_id;
    perform system.enqueue_outbox_event(
      'session_template_version', version_id, 'planning.session_template_version_published.v1',
      jsonb_build_object('template_id', p_template_id, 'version_id', version_id,
                         'version_number', next_version)
    );
  end if;
  return version_id;
end
$function$;

create or replace function planning.publish_my_session_template(
  p_person_id uuid,
  p_template_id uuid,
  p_expected_etag text,
  p_idempotency_key uuid,
  p_command_id uuid,
  p_request_hash bytea
)
returns table (version jsonb, replayed boolean)
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  receipt record;
  draft planning.session_template_drafts%rowtype;
  template planning.session_templates%rowtype;
  version_id uuid;
begin
  perform planning.assert_own_content(p_person_id);
  select * into receipt from system.begin_idempotency(
    p_person_id, 'OP-PLN-003', p_idempotency_key, p_command_id, p_request_hash
  );
  if not receipt.claimed then
    return query select planning.session_version_projection(receipt.aggregate_id), true;
    return;
  end if;

  select parent.* into template
  from planning.session_templates as parent
  where parent.id = p_template_id and parent.owner_person_id = p_person_id
  for update of parent;
  if template.id is null then raise exception 'template not found' using errcode = 'P0002'; end if;
  select current_draft.* into draft
  from planning.session_template_drafts as current_draft
  where current_draft.template_id = p_template_id
  for update of current_draft;

  if planning.content_etag(draft.content) <> p_expected_etag then
    raise exception 'stale-draft' using errcode = '40001',
      detail = planning.session_draft_projection(draft.id)::text;
  end if;
  version_id := planning.publish_session_content(
    template.id, template.discipline_code, draft.content, draft.derived_from_version_id, null);
  perform system.finish_idempotency(
    receipt.receipt_id, 201::smallint, 'session-template-version-published',
    'session_template_version', version_id
  );
  return query select planning.session_version_projection(version_id), false;
end
$function$;

-- A strength target with one figure of its working sets changed: their load, their
-- repetitions, or how many they are. Null when the target cannot say it.
create function planning.with_working_sets(p_target jsonb, p_kind text, p_value numeric)
returns jsonb
language plpgsql
stable
set search_path = pg_catalog
as $function$
declare
  figure jsonb := to_jsonb(trim_scale(p_value));
  drawn jsonb := '[]'::jsonb;
  one jsonb;
  last_working jsonb;
  working integer := 0;
begin
  -- Two hundred sets is what a target drawn set by set takes.
  if p_target ->> 'family' is distinct from 'strength' or p_value is null or p_value <= 0
     or p_kind is null or p_kind not in ('target_load', 'target_sets', 'target_reps')
     or (p_kind <> 'target_load' and trunc(p_value) <> p_value)
     or (p_kind = 'target_sets' and p_value > 200) then
    return null;
  end if;
  -- Written as so many equal sets: the figure itself changes.
  if jsonb_typeof(p_target -> 'sets') is distinct from 'array' or jsonb_array_length(p_target -> 'sets') = 0 then
    if p_kind = 'target_load' then
      if p_target ->> 'target_load_unit_code' is null then
        return null;
      end if;
      return p_target || jsonb_build_object('target_load_value', figure);
    end if;
    return p_target || jsonb_build_object(p_kind, figure);
  end if;

  for one in
    select value from jsonb_array_elements(p_target -> 'sets') order by (value ->> 'set_order')::integer
  loop
    if coalesce(one ->> 'kind', 'normal') = 'warmup' then
      drawn := drawn || jsonb_build_array(one);
      continue;
    end if;
    -- Fewer sets drop the last working ones.
    if p_kind = 'target_sets' and working >= p_value then
      continue;
    end if;
    if p_kind = 'target_load' then
      if one ->> 'target_load_unit_code' is null then
        return null;
      end if;
      one := one || jsonb_build_object('target_load_value', figure);
    elsif p_kind = 'target_reps' then
      one := one || jsonb_build_object('target_reps', figure);
    end if;
    working := working + 1;
    last_working := one;
    drawn := drawn || jsonb_build_array(one);
  end loop;
  if working = 0 then
    return null;
  end if;
  -- More sets repeat the last working one.
  while p_kind = 'target_sets' and working < p_value loop
    working := working + 1;
    drawn := drawn || jsonb_build_array(last_working);
  end loop;

  select jsonb_agg(numbered.one || jsonb_build_object('set_order', numbered.place) order by numbered.place) into drawn
  from jsonb_array_elements(drawn) with ordinality as numbered(one, place);
  -- The count and the repetitions of the summary are derived from the sets when it is published.
  return (p_target - 'sets' - 'target_sets' - 'target_reps')
    || jsonb_build_object('sets', drawn)
    || case when p_kind = 'target_load' and jsonb_typeof(p_target -> 'target_load_value') = 'number'
            then jsonb_build_object('target_load_value', figure) else '{}'::jsonb end;
end
$function$;

-- Holds what a change to one of her routines moves, in the order publishing by hand takes
-- it: the routine, its draft, the draft of the programme she follows and her assignment.
create function planning.hold_my_routine(p_person_id uuid, p_assignment_id uuid, p_planned_step_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $function$
declare
  held_template_id uuid;
begin
  select version.template_id into held_template_id
  from planning.planned_steps as planned
  join planning.session_template_versions as version on version.id = planned.template_version_id
  join planning.session_templates as parent on parent.id = version.template_id
  where planned.id = p_planned_step_id and parent.owner_person_id = p_person_id;
  if held_template_id is null then
    return;
  end if;
  perform 1 from planning.session_templates as parent
  where parent.id = held_template_id
  for update of parent;
  perform 1 from planning.session_template_drafts as draft
  where draft.template_id = held_template_id
  for update of draft;
  -- An assignment moves between versions of one programme, never to another.
  perform 1 from planning.program_drafts as draft
  where draft.program_id = (
    select followed.program_id
    from planning.program_assignments as assignment
    join planning.program_versions as followed on followed.id = assignment.program_version_id
    where assignment.id = p_assignment_id and assignment.person_id = p_person_id)
  for update of draft;
  perform 1 from planning.program_assignments as assignment
  where assignment.id = p_assignment_id and assignment.person_id = p_person_id
  for update of assignment;
end
$function$;

-- The programme she follows gains a version that holds the new version of a routine, and her
-- assignment moves onto it. No other programme of hers changes.
create function planning.adopt_session_version(
  p_person_id uuid,
  p_program_version_id uuid,
  p_old_version_id uuid,
  p_new_version_id uuid
)
returns void
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $function$
declare
  followed planning.program_versions%rowtype;
  composed jsonb;
  new_program_version_id uuid;
begin
  select version.* into followed
  from planning.program_versions as version
  where version.id = p_program_version_id;
  select jsonb_agg(jsonb_build_object(
           'position', composition.position, 'week', composition.week, 'day', composition.day,
           'template_version_id', case when composition.template_version_id = p_old_version_id
                                       then p_new_version_id else composition.template_version_id end
         ) order by composition.position)
    into composed
  from planning.program_version_sessions as composition
  where composition.program_version_id = followed.id;
  new_program_version_id := planning.publish_program_content(followed.program_id, jsonb_build_object(
    'title', followed.title, 'notes', followed.notes, 'repeats_forever', followed.repeats_forever, 'sessions', composed));

  -- Her programme draft keeps whatever she had half-written: only that version is swapped.
  update planning.program_drafts as draft
  set content = draft.content || jsonb_build_object('sessions', (
        select coalesce(jsonb_agg(case when session.value ->> 'template_version_id' = p_old_version_id::text
                                       then session.value || jsonb_build_object('template_version_id', p_new_version_id)
                                       else session.value end order by session.place), '[]'::jsonb)
        from jsonb_array_elements(draft.content -> 'sessions') with ordinality as session(value, place))),
      updated_at = clock_timestamp()
  where draft.program_id = followed.program_id
    and jsonb_typeof(draft.content -> 'sessions') = 'array';
  perform planning.restate_assignment_onto(p_person_id, new_program_version_id);
end
$function$;

-- One step of a routine she owns and trains changes, is published and reaches the programme
-- she follows.
-- Answers the step of the new version, or null when what that assignment trains moved.
create function planning.revise_my_routine(
  p_person_id uuid,
  p_assignment_id uuid,
  p_planned_step_id uuid,
  p_changes jsonb,
  p_proposal_id uuid
)
returns uuid
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $function$
declare
  step record;
  template planning.session_templates%rowtype;
  draft planning.session_template_drafts%rowtype;
  assignment planning.program_assignments%rowtype;
  change jsonb;
  target jsonb;
  place integer;
  revised jsonb;
  new_version_id uuid;
  new_step_id uuid;
begin
  perform planning.assert_own_content(p_person_id);
  perform planning.hold_my_routine(p_person_id, p_assignment_id, p_planned_step_id);

  select planned.position, planned.movement_id, version.id as version_id, version.template_id, version.content_hash
    into step
  from planning.planned_steps as planned
  join planning.session_template_versions as version on version.id = planned.template_version_id
  where planned.id = p_planned_step_id;
  if not found then
    return null;
  end if;
  select parent.* into template from planning.session_templates as parent where parent.id = step.template_id;
  if template.owner_person_id is distinct from p_person_id then
    raise exception 'only a routine of her own takes a change' using errcode = '55000', detail = 'not_own_routine';
  end if;
  select existing.* into assignment
  from planning.program_assignments as existing
  where existing.id = p_assignment_id and existing.person_id = p_person_id;

  -- What she trains moved: another version of the routine, or a programme that no longer holds this one.
  if template.status is distinct from 'published'
     or assignment.id is null
     or assignment.lifecycle <> 'personal'
     or step.version_id is distinct from (
       select latest.id from planning.session_template_versions as latest
       where latest.template_id = template.id order by latest.version_number desc limit 1)
     or not exists (
       select 1
       from planning.program_versions as followed
       join planning.program_version_sessions as composition on composition.program_version_id = followed.id
       where followed.id = assignment.program_version_id
         and composition.template_version_id = step.version_id
         and followed.id = (
           select latest.id from planning.program_versions as latest
           where latest.program_id = followed.program_id order by latest.version_number desc limit 1)) then
    return null;
  end if;
  -- Hers, as the routine is: nobody else's programme is published for them.
  if not exists (
    select 1
    from planning.program_versions as followed
    join planning.programs as program on program.id = followed.program_id
    where followed.id = assignment.program_version_id and program.owner_person_id = p_person_id) then
    raise exception 'only a programme of her own takes a change' using errcode = '55000', detail = 'not_own_program';
  end if;

  -- The question her library answers as `has_unpublished_changes`.
  select held.* into draft from planning.session_template_drafts as held where held.template_id = template.id;
  if draft.id is null
     or extensions.digest(convert_to(planning.canonical_session_content(draft.content)::text, 'UTF8'), 'sha256')
        is distinct from step.content_hash then
    raise exception 'her routine has changes she has not published' using errcode = '55000',
      detail = 'unpublished_changes';
  end if;

  select item.place - 1, item.value -> 'target' into place, target
  from jsonb_array_elements(draft.content -> 'steps') with ordinality as item(value, place)
  where (item.value ->> 'position')::integer = step.position
    and nullif(item.value ->> 'movement_id', '')::uuid is not distinct from step.movement_id;
  -- Sets come last, so the ones that are added already carry the new load and repetitions.
  for change in
    select given.value from jsonb_array_elements(p_changes) as given order by given.value ->> 'kind'
  loop
    target := planning.with_working_sets(target, change ->> 'kind', (change ->> 'value')::numeric);
  end loop;
  if target is not null then
    revised := jsonb_set(draft.content, array['steps', place::text, 'target'], target);
  end if;
  -- A change the step does not take, or one that leaves her routine as it is, changes nothing.
  if revised is null
     or cardinality(planning.session_content_errors(revised, null, template.discipline_code, true)) > 0
     or extensions.digest(convert_to(planning.canonical_session_content(revised)::text, 'UTF8'), 'sha256')
        = step.content_hash then
    raise exception 'her routine does not take that change' using errcode = '22023', detail = '["changes"]';
  end if;

  new_version_id := planning.publish_session_content(
    template.id, template.discipline_code, revised, null, p_proposal_id);
  -- As saving a draft by hand does: it says what was published and is derived from nothing.
  update planning.session_template_drafts
  set content = revised, derived_from_version_id = null, updated_at = clock_timestamp()
  where id = draft.id;
  perform planning.adopt_session_version(p_person_id, assignment.program_version_id, step.version_id, new_version_id);

  select planned.id into new_step_id
  from planning.planned_steps as planned
  where planned.template_version_id = new_version_id and planned.position = step.position;
  return new_step_id;
end
$function$;

-- ---------------------------------------------------------------------------
-- Confirming
-- ---------------------------------------------------------------------------

-- A proposed change enters her own routine, on a proposal the caller holds: every change or
-- none. Answers it as it ended: `confirmed`, or `superseded` when what she trains moved.
create function intelligence.confirm_routine(p_waiting intelligence.proposals, p_person_id uuid, p_changes jsonb)
returns intelligence.proposals
language plpgsql
volatile
set search_path = pg_catalog
as $function$
declare
  step_id uuid;
  new_step_id uuid;
  settled intelligence.proposals;
begin
  perform intelligence.check_confirmed_values(p_waiting.id, p_changes);
  select proposed.planned_step_id into step_id
  from intelligence.proposal_changes as proposed
  where proposed.proposal_id = p_waiting.id
  order by proposed.kind
  limit 1;
  -- A version never changes, so the step asks what it asked: what can move is which one she trains.
  new_step_id := planning.revise_my_routine(p_person_id, p_waiting.assignment_id, step_id, (
    select jsonb_agg(jsonb_build_object('kind', proposed.kind, 'value', coalesce((
             select (given ->> 'value')::numeric from jsonb_array_elements(coalesce(p_changes, '[]'::jsonb)) as given
             where given ->> 'kind' = proposed.kind), proposed.to_value)) order by proposed.kind)
    from intelligence.proposal_changes as proposed where proposed.proposal_id = p_waiting.id), p_waiting.id);
  if new_step_id is null then
    return intelligence.settle_confirmation(p_waiting.id, null, true);
  end if;
  settled := intelligence.settle_confirmation(p_waiting.id, p_changes, false);
  -- Whatever else waited over that step was written over a routine that is no longer hers to train.
  perform intelligence.end_waiting_proposals(p_person_id, 'plan_changed', step_id, p_waiting.assignment_id);

  -- Read back: her plan asks what she confirmed, or nothing was written.
  if intelligence.asks_otherwise(p_waiting, new_step_id, 'confirmed') then
    raise exception 'the plan would not ask what was confirmed' using errcode = '22023',
      detail = '["changes"]';
  end if;
  return settled;
end
$function$;

-- OP-ITL-010. She confirms a proposal over her own routine, as written or with her values.
create function intelligence.confirm_my_proposal(
  p_person_id uuid,
  p_proposal_id uuid,
  p_changes jsonb,
  p_idempotency_key uuid,
  p_command_id uuid,
  p_request_hash bytea
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  receipt record;
  waiting intelligence.proposals;
  answer jsonb;
  problem text;
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
begin
  if access_control.actor_kind() is distinct from 'person'
     or access_control.person() is distinct from p_person_id then
    raise exception 'person actor mismatch' using errcode = '42501';
  end if;
  problem := case
    when p_proposal_id is null then 'proposal'
    when p_changes is not null and jsonb_typeof(p_changes) <> 'array' then 'changes'
  end;
  if problem is not null then
    raise exception 'a confirmation names a proposal, and may bring a list of values'
      using errcode = '22023', detail = jsonb_build_array(problem)::text;
  end if;

  select * into receipt from system.begin_idempotency(
    p_person_id, 'OP-ITL-010', p_idempotency_key, p_command_id, p_request_hash
  );
  perform access_control.open_contract_scope('assistant_signals', p_person_id);
  if not receipt.claimed then
    answer := intelligence.settled_proposal(receipt.aggregate_id, p_person_id, null, null);
    perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
    if answer is null then
      raise exception 'proposal not found' using errcode = 'P0002';
    end if;
    return answer || jsonb_build_object('replayed', true);
  end if;

  -- Read first without holding it, to know which routine to hold before it.
  select proposal.* into waiting
  from intelligence.proposals as proposal
  where proposal.id = p_proposal_id
    and proposal.subject_person_id = p_person_id
    and proposal.relationship_id is null
    and proposal.status <> 'shadow';
  if not found then
    raise exception 'proposal not found' using errcode = 'P0002';
  end if;
  perform planning.hold_my_routine(p_person_id, waiting.assignment_id, proposed.planned_step_id)
  from intelligence.proposal_changes as proposed
  where proposed.proposal_id = waiting.id;
  select proposal.* into waiting
  from intelligence.proposals as proposal
  where proposal.id = waiting.id
  for update;
  if not found then
    raise exception 'proposal not found' using errcode = 'P0002';
  end if;
  if waiting.status <> 'pending' or intelligence.proposal_expiry(waiting.created_at) <= clock_timestamp() then
    raise exception 'the proposal no longer waits' using errcode = '55000',
      detail = intelligence.proposal_state(waiting) ->> 'status';
  end if;

  waiting := intelligence.confirm_routine(waiting, p_person_id, p_changes);
  perform system.finish_idempotency(
    receipt.receipt_id,
    case waiting.status when 'confirmed' then 200 else 409 end::smallint,
    case waiting.status when 'confirmed' then 'proposal-confirmed' else 'proposal-superseded' end,
    'intelligence_proposal', waiting.id);
  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
  return intelligence.proposal_state(waiting) || jsonb_build_object('replayed', false);
end
$function$;

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------

alter function planning.publish_session_content(uuid, text, jsonb, uuid, uuid) owner to allfit_owner;
alter function planning.with_working_sets(jsonb, text, numeric) owner to allfit_owner;
alter function planning.hold_my_routine(uuid, uuid, uuid) owner to allfit_owner;
alter function planning.adopt_session_version(uuid, uuid, uuid, uuid) owner to allfit_owner;
alter function planning.revise_my_routine(uuid, uuid, uuid, jsonb, uuid) owner to allfit_owner;
alter function intelligence.confirm_routine(intelligence.proposals, uuid, jsonb) owner to allfit_owner;
alter function intelligence.confirm_my_proposal(uuid, uuid, jsonb, uuid, uuid, bytea) owner to allfit_owner;

revoke all on function planning.publish_session_content(uuid, text, jsonb, uuid, uuid) from public, allfit_api;
revoke all on function planning.with_working_sets(jsonb, text, numeric) from public, allfit_api;
revoke all on function planning.hold_my_routine(uuid, uuid, uuid) from public, allfit_api;
revoke all on function planning.adopt_session_version(uuid, uuid, uuid, uuid) from public, allfit_api;
revoke all on function planning.revise_my_routine(uuid, uuid, uuid, jsonb, uuid) from public, allfit_api;
revoke all on function intelligence.confirm_routine(intelligence.proposals, uuid, jsonb) from public, allfit_api;
revoke all on function intelligence.confirm_my_proposal(uuid, uuid, jsonb, uuid, uuid, bytea) from public;

grant execute on function intelligence.confirm_my_proposal(uuid, uuid, jsonb, uuid, uuid, bytea) to allfit_api;
