-- A programme she left can be found and taken again (TECH-429).
--
-- Her programmes were only ever listed by their assignment. One she wrote and then left,
-- or that her plan refused to start once it was already published, existed and nobody
-- could open it. Changing one programme for another (TECH-428) made that common: one of
-- her own that leaves keeps its routines and only stops being followed.
--
--   · `read_my_saved_programs`: what is hers and she does not follow, drafts included,
--     with the version to take when there is one.
--   · `restate_assignment_onto` no longer picks a run that ended. It took the first of her
--     order whatever its state, so publishing an edit of a programme she had repeated, or
--     left, could rewrite the run that was over and plan sessions for it, while the one in
--     course kept the old routines. Its body is the one it had with that line added.

set lock_timeout = '5s';
set statement_timeout = '60s';

create function planning.read_my_saved_programs(p_person_id uuid)
returns table(
  program_id uuid,
  program_version_id uuid,
  title text,
  weeks integer,
  days_per_week integer,
  editable boolean,
  cover_object_key text
)
language sql
stable
security definer
set search_path = pg_catalog
as $function$
  select program.id,
         latest.id,
         coalesce(latest.title, draft.content->>'title'),
         case when coalesce(latest.repeats_forever, (draft.content->>'repeats_forever')::boolean, false)
           then null else composition.cycle end,
         composition.days_per_week,
         -- The same answer as in `read_my_programs`: a copy of Allfit's has no draft, and
         -- weeks that differ cannot be said as one week that repeats.
         draft.id is not null
           and coalesce(composition.cycle, 0) * composition.days_per_week = composition.sessions,
         planning.cover_for(program.id, p_person_id)
  from planning.programs as program
  left join lateral (
    select version.id, version.title, version.repeats_forever
    from planning.program_versions as version
    where version.program_id = program.id and version.status = 'published'
    order by version.version_number desc
    limit 1
  ) as latest on true
  left join planning.program_drafts as draft on draft.program_id = program.id
  cross join lateral (
    select max(session.week) as cycle,
           count(distinct session.day) filter (where session.week = 1)::integer as days_per_week,
           count(*)::integer as sessions
    from (
      select composed.week, composed.day
      from planning.program_version_sessions as composed
      where composed.program_version_id = latest.id
      union all
      -- Never published, what it has is in its draft.
      select (entry.value->>'week')::integer, (entry.value->>'day')::integer
      from jsonb_array_elements(draft.content->'sessions') as entry
      where latest.id is null
    ) as session
  ) as composition
  where program.owner_person_id = p_person_id
    and program.status <> 'archived'
    and (latest.id is not null or draft.id is not null)
    and access_control.actor_kind() = 'person'
    and access_control.person() = p_person_id
    and not exists (
      select 1
      from planning.program_assignments as assignment
      join planning.program_versions as taken on taken.id = assignment.program_version_id
      where assignment.person_id = p_person_id
        and taken.program_id = program.id
        and assignment.lifecycle <> 'ended'
    )
  order by greatest(program.updated_at, draft.updated_at) desc, program.id
$function$;

alter function planning.read_my_saved_programs(uuid) owner to allfit_owner;
revoke all on function planning.read_my_saved_programs(uuid) from public;
grant execute on function planning.read_my_saved_programs(uuid) to allfit_api;

comment on function planning.read_my_saved_programs(uuid) is
  'OP-PLN-038. The programmes of hers that she does not follow, drafts included, the last one touched first. program_version_id is null when it was never published.';

CREATE OR REPLACE FUNCTION planning.restate_assignment_onto(p_person_id uuid, p_program_version_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare
  assignment planning.program_assignments%rowtype;
  target_program_id uuid;
  pair record;
  matched uuid[] := array[]::uuid[];
  answered uuid[] := array[]::uuid[];
begin
  select version.program_id into target_program_id
  from planning.program_versions as version where version.id = p_program_version_id;
  if target_program_id is null then return null; end if;

  -- The assignment for any version of this programme, newest first. Publishing is not
  -- starting: somebody who wrote a programme and never took it has nothing to restate.
  select existing.* into assignment
  from planning.program_assignments as existing
  join planning.program_versions as version on version.id = existing.program_version_id
  where existing.person_id = p_person_id and version.program_id = target_program_id
    -- A run that ended is a record: an edit never moves it, whatever its place in her order.
    and existing.lifecycle <> 'ended'
  order by existing.display_order, existing.assigned_at desc
  limit 1
  for update of existing;

  -- Nulo dice «no había nada siguiendo esto», que es como quien llama sabe que hay
  -- que tomar el programa en vez de mudarlo.
  if assignment.id is null then return null; end if;

  update planning.program_assignments
  set program_version_id = p_program_version_id
  where id = assignment.id;

  -- Only what has not been trained. A completed session is somebody's record of a
  -- morning, and the foreign key from its execution refuses the delete anyway.
  delete from planning.planned_sessions as stale
  where stale.assignment_id = assignment.id
    and stale.status <> 'completed'
    and not exists (
      select 1 from execution.planned_session_executions as attempt
      where attempt.planned_session_id = stale.id
    );

  -- Each session that stayed answers one of the new version, and only one: first the same
  -- routine on the same day, then that routine on another day, then that day with another
  -- routine. The trained ones choose before the ones whose attempts were all discarded.
  for pair in
    select kept.id as session_id, kept.started, asked.*
    from (
      select session.id, session.week_starts_on, session.program_day, routine.template_id,
             session.status = 'completed' or exists (
               select 1
               from execution.planned_session_executions as attempt
               join execution.executed_sessions as executed on executed.id = attempt.executed_session_id
               where attempt.planned_session_id = session.id
                 and executed.execution_status in ('in_progress', 'paused')
             ) as started
      from planning.planned_sessions as session
      join planning.session_template_versions as routine on routine.id = session.template_version_id
      where session.assignment_id = assignment.id
    ) as kept
    join planning.sessions_asked(assignment.id, p_program_version_id) as asked
      on asked.week_starts_on = kept.week_starts_on
     and (asked.template_id = kept.template_id or asked.program_day = kept.program_day)
    order by kept.started desc,
             (asked.template_id = kept.template_id and asked.program_day = kept.program_day) desc,
             (asked.template_id = kept.template_id) desc,
             kept.program_day, asked.program_day
  loop
    if pair.session_id = any (matched) or pair.composition_id = any (answered) then
      continue;
    end if;
    matched := matched || pair.session_id;
    answered := answered || pair.composition_id;

    -- Still to train: it takes what the new version says. A started one keeps its own.
    if not pair.started then
      update planning.planned_sessions
      set template_version_id = pair.template_version_id,
          program_day = pair.program_day,
          scheduled_at = pair.scheduled_at
      where id = pair.session_id;
    end if;
  end loop;

  insert into planning.planned_sessions (
    assignment_id, person_id, template_version_id, program_day, week_starts_on, scheduled_at, timezone
  )
  select assignment.id, p_person_id, asked.template_version_id, asked.program_day,
         asked.week_starts_on, asked.scheduled_at, assignment.timezone
  from planning.sessions_asked(assignment.id, p_program_version_id) as asked
  where asked.composition_id <> all (answered);
  return assignment.id;
end
$function$;
