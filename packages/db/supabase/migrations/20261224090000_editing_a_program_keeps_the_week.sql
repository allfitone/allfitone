-- Editing a program leaves the week as it was, minus the edit (TECH-423).
--
-- Two operations changed somebody's plan without saying so:
--
-- * Discarding a routine republishes the programs that hold it, and the new version did not
--   carry `repeats_forever`: a program with no end became one of a single week, counted from
--   the day it started. From the second week on, Hoy said «Semana libre».
-- * Restating an assignment counted the sessions trained this week and skipped that many
--   from its start. With Wednesday trained first, it asked for Wednesday again and dropped
--   Monday. It counted because a session did not know its day; it has since `program_day`
--   (20260919160000). It also skipped only what was finished, so a day started, or started
--   and discarded, was asked for twice.
--
-- Now each session that stays answers one session of the new version. The bodies are the
-- ones in force (20260919230000 and 20260920120000) with that change.

set lock_timeout = '5s';
set statement_timeout = '60s';

-- What a version asks of an assignment: every week when it ends, only this one when it repeats.
create function planning.sessions_asked(p_assignment_id uuid, p_program_version_id uuid)
returns table (
  composition_id uuid, template_id uuid, template_version_id uuid,
  program_day integer, week_starts_on date, scheduled_at timestamptz
)
language sql
stable
security definer
set search_path = pg_catalog
as $function$
  select composed.id, routine.template_id, composed.template_version_id, composed.day,
         asked.week_starts_on,
         case when version.repeats_forever
           then (asked.week_starts_on + composed.day - 1)::timestamp
           else greatest((asked.week_starts_on + composed.day - 1)::timestamp,
                         assignment.starts_on::timestamp)
         end at time zone assignment.timezone
  from planning.program_assignments as assignment
  join planning.program_versions as version on version.id = p_program_version_id
  -- Week N of the program is calendar week N counted from where the assignment started,
  -- which is what keeps the week number from moving under somebody mid-week.
  cross join lateral (
    select date_trunc('week', assignment.starts_on::timestamp)::date as first_week,
           date_trunc('week', (clock_timestamp() at time zone assignment.timezone))::date as this_week,
           (select max(every.week) from planning.program_version_sessions as every
             where every.program_version_id = version.id) as cycle
  ) as calendar
  join planning.program_version_sessions as composed
    on composed.program_version_id = version.id
   and (not version.repeats_forever
     or (calendar.this_week >= calendar.first_week
       and composed.week = ((calendar.this_week - calendar.first_week) / 7) % calendar.cycle + 1))
  join planning.session_template_versions as routine on routine.id = composed.template_version_id
  cross join lateral (
    select case when version.repeats_forever then calendar.this_week
                else calendar.first_week + (composed.week - 1) * 7 end as week_starts_on
  ) as asked
  where assignment.id = p_assignment_id
$function$;

alter function planning.sessions_asked(uuid, uuid) owner to allfit_owner;
revoke all on function planning.sessions_asked(uuid, uuid) from public;

create or replace function planning.restate_assignment_onto(p_person_id uuid, p_program_version_id uuid)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog
as $function$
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

CREATE OR REPLACE FUNCTION planning.discard_my_session_template(p_person_id uuid, p_template_id uuid, p_idempotency_key uuid, p_command_id uuid, p_request_hash bytea)
 RETURNS TABLE(template jsonb, replayed boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare
  receipt record;
  current planning.session_templates%rowtype;
  affected record;
  remaining jsonb;
  new_content jsonb;
  new_version_id uuid;
begin
  perform planning.assert_own_content(p_person_id);
  select * into receipt from system.begin_idempotency(
    p_person_id, 'OP-PLN-028', p_idempotency_key, p_command_id, p_request_hash
  );
  if not receipt.claimed then
    return query select planning.session_template_projection(receipt.aggregate_id), true;
    return;
  end if;

  select * into current
  from planning.session_templates as template
  where template.id = p_template_id and template.owner_person_id = p_person_id
  for update;
  if current.id is null then raise exception 'template not found' using errcode = 'P0002'; end if;

  -- **Los programas de la persona la sueltan.** Antes esto se rechazaba en seco porque
  -- hay programas y asignaciones que la referencian; ahora se republica cada programa
  -- propio sin ella y la asignación se muda sola a la versión nueva. Lo de Allfit no se
  -- toca: no es suyo, y la bifurcación ya le dio una copia que sí lo es.
  --
  -- Se trabaja sobre la composición de la **última versión publicada** y no sobre el
  -- borrador: descartar una rutina no debe publicar de paso los cambios a medias que
  -- alguien tuviera sin guardar en otro programa.
  for affected in
    select program.id as program_id, latest.id as version_id, latest.title, latest.notes,
           latest.repeats_forever
    from planning.programs as program
    join lateral (
      select version.* from planning.program_versions as version
      where version.program_id = program.id
      order by version.version_number desc
      limit 1
    ) as latest on true
    where program.owner_person_id = p_person_id
      and program.status <> 'archived'
      and exists (
        select 1
        from planning.program_version_sessions as composition
        join planning.session_template_versions as used
          on used.id = composition.template_version_id
        where composition.program_version_id = latest.id and used.template_id = p_template_id
      )
  loop
    select coalesce(jsonb_agg(jsonb_build_object(
             'position', composition.position,
             'week', composition.week,
             'day', composition.day,
             'template_version_id', composition.template_version_id
           ) order by composition.position), '[]'::jsonb)
    into remaining
    from planning.program_version_sessions as composition
    join planning.session_template_versions as used on used.id = composition.template_version_id
    where composition.program_version_id = affected.version_id
      and used.template_id <> p_template_id;

    -- Un programa sin una sola sesión no se puede publicar, y dejar a alguien con un
    -- programa que ya no se puede tocar sería peor que no borrar la rutina. Se dice cuál
    -- es y no se hace nada.
    if jsonb_array_length(remaining) = 0 then
      raise exception 'program would be left empty' using errcode = '23514',
        detail = affected.title;
    end if;

    new_content := jsonb_build_object(
      'title', affected.title, 'notes', affected.notes,
      'repeats_forever', affected.repeats_forever, 'sessions', remaining
    );
    update planning.program_drafts
    set content = planning.canonical_program_content(new_content),
        updated_at = clock_timestamp()
    where program_id = affected.program_id;

    new_version_id := planning.publish_program_content(affected.program_id, new_content);
    perform planning.restate_assignment_onto(p_person_id, new_version_id);
  end loop;

  if current.status <> 'archived' then
    update planning.session_templates
    set status = 'archived', updated_at = clock_timestamp()
    where id = p_template_id;

    perform system.enqueue_outbox_event(
      'session_template', p_template_id, 'planning.session_template_discarded.v1',
      jsonb_build_object('template_id', p_template_id)
    );
  end if;

  perform system.finish_idempotency(
    receipt.receipt_id, 200::smallint, 'session-template-discarded',
    'session_template', p_template_id
  );
  return query select planning.session_template_projection(p_template_id), false;
end
$function$;
