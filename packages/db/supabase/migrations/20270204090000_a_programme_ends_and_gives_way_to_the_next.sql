-- A programme ends, and gives way to the next (TECH-428).
--
-- Nothing told a programme that was over from a free week in the middle of one: both are a
-- week with no sessions, so somebody who finished eight weeks opened the app to «Semana
-- libre», with no way on. And on the free plan the programme that was over still took the
-- only place there was, so taking another offered Pro to somebody with nothing running.
-- The one way to change was to remove the one in course first and take the other after.
--
--   · `is_assignment_finished`: a programme with an end, with nothing left to train from
--     the Monday of this week on. What is pending this week can still be recovered, so it
--     holds the programme open until Sunday. Derived and not stored: editing a programme
--     or moving a session changes the answer, and a stored one would have to follow them.
--   · Her week, her programmes and the programme she is on answer it or go by it: one that
--     is over gives way to one she still follows, whatever their order.
--   · It is no longer in force, so it can be taken again, and does not count for the plan.
--   · `self_assign_program` takes `p_replaces_assignment_id`, the programme that leaves in
--     the same act. And taking one that is over ends that run, so it is not listed twice.
--
-- What leaves with a change is what is not hers: a copy of Allfit's she never touched goes
-- with its routines, as `remove_my_program` with them does. One she wrote, or changed in
-- any way, published or not, keeps its routines and its draft and only stops being
-- followed. What she trained stays in every case.
--
-- `archive_my_program` and `end_assignment` are the body of `remove_my_program`, moved and
-- not rewritten, so that both acts share one rule. The two reads that gain a column are
-- dropped and created again with the owner and the grants they had, and so is
-- `self_assign_program`, whose new argument is optional for the API that does not send it.

set lock_timeout = '5s';
set statement_timeout = '60s';

-- ---------------------------------------------------------------------------
-- When a programme is over
-- ---------------------------------------------------------------------------

create function planning.is_assignment_finished(p_assignment_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog
as $function$
  select exists (
    select 1
    from planning.program_assignments as assignment
    join planning.program_versions as version on version.id = assignment.program_version_id
    where assignment.id = p_assignment_id
      and not version.repeats_forever
      and not exists (
        select 1
        from planning.planned_sessions as session
        where session.assignment_id = assignment.id
          and session.status not in ('completed', 'cancelled')
          -- In the programme's own zone, so that every read says the same at the same time.
          and session.week_starts_on
              >= date_trunc('week', clock_timestamp() at time zone assignment.timezone)::date
      )
  )
$function$;

alter function planning.is_assignment_finished(uuid) owner to allfit_owner;
revoke all on function planning.is_assignment_finished(uuid) from public, allfit_api;

comment on function planning.is_assignment_finished(uuid) is
  'Whether a programme with an end has nothing left to train from this week on. Called by '
  'the reads and commands of planning, never by the runtime role.';

-- ---------------------------------------------------------------------------
-- The same programme, asked by any of its versions
-- ---------------------------------------------------------------------------

-- The comparison `is_program_in_force` made, which repeating a programme needs too.
create function planning.is_same_program(p_taken_version_id uuid, p_asked_version_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog
as $function$
  select exists (
    select 1
    from planning.program_versions as taken
    join planning.program_versions as asked on asked.id = p_asked_version_id
    where taken.id = p_taken_version_id
      and (
        taken.content_hash = asked.content_hash
        or (
          taken.title = asked.title
          and (select count(*) from planning.program_version_sessions as held
               where held.program_version_id = taken.id)
            = (select count(*) from planning.program_version_sessions as wanted
               where wanted.program_version_id = asked.id)
          -- No day of the asked version without a session of the copy taken from it.
          and not exists (
            select 1
            from planning.program_version_sessions as wanted
            where wanted.program_version_id = asked.id
              and not exists (
                select 1
                from planning.program_version_sessions as held
                join planning.session_template_versions as copied
                  on copied.id = held.template_version_id
                where held.program_version_id = taken.id
                  and held.position = wanted.position
                  and held.week = wanted.week
                  and held.day = wanted.day
                  and copied.derived_from_version_id = wanted.template_version_id
              )
          )
        )
      )
  )
$function$;

alter function planning.is_same_program(uuid, uuid) owner to allfit_owner;
revoke all on function planning.is_same_program(uuid, uuid) from public, allfit_api;

create or replace function planning.is_program_in_force(p_person_id uuid, p_program_version_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog
as $function$
  -- Only the person may learn what they are following; anyone else gets no.
  select coalesce(
    access_control.actor_kind() = 'person'
    and access_control.person() = p_person_id
    and exists (
      select 1
      from planning.program_assignments as assignment
      join planning.program_versions as taken on taken.id = assignment.program_version_id
      join planning.program_versions as asked on asked.id = p_program_version_id
      where assignment.person_id = p_person_id
        and (
          -- A gym's programme is followed as it was given: the version itself, never a copy.
          assignment.lifecycle = 'active' and taken.id = asked.id
          -- Her own is in force until it is over, and from then on it can be repeated.
          or assignment.lifecycle = 'personal'
            and not planning.is_assignment_finished(assignment.id)
            and planning.is_same_program(taken.id, asked.id)
        )
    ),
    false)
$function$;

-- ---------------------------------------------------------------------------
-- What she reads
-- ---------------------------------------------------------------------------

drop function planning.read_week_plan(uuid, text);

CREATE FUNCTION planning.read_week_plan(p_person_id uuid, p_timezone text)
 RETURNS TABLE(assignment_id uuid, program_version_id uuid, program_title text, program_week integer, week_starts_on date, sessions jsonb, next_session jsonb, finished boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
begin
  perform planning.plant_my_open_week(p_person_id, p_timezone);
  return query
  select assignment.id,
         version.id,
         version.title,
         (((clock_timestamp() at time zone p_timezone)::date
           - date_trunc('week', assignment.starts_on::timestamp)::date) / 7 + 1)::integer,
         date_trunc('week', (clock_timestamp() at time zone p_timezone))::date,
         coalesce(week.entries, '[]'::jsonb),
         coalesce(planted.entry, composed.entry),
         over.finished
  from planning.program_assignments as assignment
  join planning.program_versions as version on version.id = assignment.program_version_id
  cross join lateral (select planning.is_assignment_finished(assignment.id) as finished) as over
  left join lateral (
    select jsonb_agg(to_jsonb(entry) order by entry.scheduled_at) as entries
    from (
      select session.id as planned_session_id,
             -- Lo que la sesión apunta, no lo que el lateral unió: son la misma fila.
             session.template_version_id,
             template_version.title as title,
             template_version.discipline_code,
             session.status,
             -- Held while the gym that assigned it is suspended or her plan with it is
             -- paused, missed for a day that passed while it was; null otherwise.
             planning.session_hold_of(session.id) as hold,
             session.program_day,
             session.scheduled_at,
             -- The day it falls on, which the first week and a coach can move off its programme day.
             (session.scheduled_at at time zone session.timezone)::date as scheduled_on,
             (select count(*)::integer from planning.planned_steps as step
               where step.template_version_id = session.template_version_id) as exercise_count,
             -- The sets she will be asked for: the program's, with her coach's adjustments.
             (select coalesce(sum((planning.effective_target(
                        session.assignment_id, step.id,
                        jsonb_build_object('target_sets', target.target_sets)
                      ) ->> 'target_sets')::integer), 0)::integer
               from planning.planned_steps as step
               join planning.strength_targets as target on target.planned_step_id = step.id
               where step.template_version_id = session.template_version_id) as set_count,
             exists (
               select 1 from execution.planned_session_executions as attempt
               join execution.executed_sessions as executed on executed.id = attempt.executed_session_id
               where attempt.planned_session_id = session.id
                 and executed.execution_status = 'completed'
             ) as done,
             (
               select attempt.executed_session_id
               from execution.planned_session_executions as attempt
               join execution.executed_sessions as executed on executed.id = attempt.executed_session_id
               where attempt.planned_session_id = session.id
                 and executed.execution_status = 'in_progress'
               order by attempt.attempt_number desc
               limit 1
             ) as open_execution_id,
             -- Por plantilla y no por sesión planificada: la última vez que se hizo
             -- **esta rutina**, la haya pedido el programa el día que la haya pedido.
             (
               select jsonb_build_object(
                        'trained_on',
                        (executed.started_at at time zone trained.timezone)::date,
                        'seconds',
                        case
                          when executed.ended_at is null then null
                          else extract(epoch from executed.ended_at - executed.started_at)::integer
                        end,
                        'sets',
                        (select count(*)::integer
                           from execution.strength_sets as recorded
                          where recorded.executed_session_id = executed.id
                            and recorded.kind <> 'warmup'),
                        'tonnage_kg',
                        (
                          select case
                            -- Nada con carga: no es que pesara cero, es que no se pesa.
                            when count(*) filter (
                              where recorded.load_value is not null
                                and recorded.achieved_reps is not null) = 0 then null
                            -- Una unidad que no resuelve como masa anula el total: sumar
                            -- lo que sí resuelve daría un número más bajo que el real.
                            when count(*) filter (
                              where recorded.load_value is not null
                                and unit.to_canonical_factor is null) > 0 then null
                            else sum(recorded.achieved_reps * recorded.load_value
                                     * unit.to_canonical_factor)
                                 filter (where recorded.load_value is not null
                                           and recorded.achieved_reps is not null)
                          end
                          from execution.strength_sets as recorded
                          left join catalog.units as unit
                            on unit.code = recorded.load_unit_code
                           and unit.dimension = 'mass'
                          where recorded.executed_session_id = executed.id
                            and recorded.kind <> 'warmup'
                        )
                      )
               from execution.planned_session_executions as attempt
               join execution.executed_sessions as executed
                 on executed.id = attempt.executed_session_id
               join planning.planned_sessions as trained
                 on trained.id = attempt.planned_session_id
               join planning.session_template_versions as trained_version
                 on trained_version.id = trained.template_version_id
               where trained_version.template_id = template_version.template_id
                 and trained.person_id = p_person_id
                 and executed.execution_status = 'completed'
                 and executed.annulled_at is null
               order by executed.started_at desc
               limit 1
             ) as last_time
      from planning.planned_sessions as session
      join planning.session_template_versions as template_version
        on template_version.id = session.template_version_id
      where session.assignment_id = assignment.id
        and session.week_starts_on
            = date_trunc('week', (clock_timestamp() at time zone p_timezone))::date
    ) as entry
  ) as week on true
  -- What comes next among what is already on her calendar: after today, in the session's
  -- own zone, and not one she finished ahead of its day.
  left join lateral (
    select jsonb_build_object(
             'planned_session_id', session.id,
             'template_version_id', session.template_version_id,
             'title', template_version.title,
             'scheduled_on', (session.scheduled_at at time zone session.timezone)::date
           ) as entry
    from planning.planned_sessions as session
    join planning.session_template_versions as template_version
      on template_version.id = session.template_version_id
    where session.assignment_id = assignment.id
      and session.status <> 'cancelled'
      and (session.scheduled_at at time zone session.timezone)::date
          > (clock_timestamp() at time zone p_timezone)::date
      and not exists (
        select 1 from execution.planned_session_executions as attempt
        join execution.executed_sessions as executed on executed.id = attempt.executed_session_id
        where attempt.planned_session_id = session.id
          and executed.execution_status = 'completed'
      )
    -- Sessions moved to one day share an instant: the programme's own order decides.
    order by session.scheduled_at, session.program_day, session.id
    limit 1
  ) as planted on true
  -- A programme without an end plants one week at a time (`plant_my_open_week`), so past
  -- the planted week this reads the composition, one whole cycle ahead at most.
  left join lateral (
    select jsonb_build_object(
             'planned_session_id', null,
             'template_version_id', composed_session.template_version_id,
             'title', template_version.title,
             'scheduled_on', upcoming.week_starts_on + composed_session.day - 1
           ) as entry
    from (
      select max(any_session.week) as weeks
      from planning.program_version_sessions as any_session
      where any_session.program_version_id = version.id
    ) as cycle
    cross join lateral (
      select first_week.starts_on + ahead.weeks * 7 as week_starts_on,
             (first_week.starts_on + ahead.weeks * 7
               - date_trunc('week', assignment.starts_on::timestamp)::date) / 7 + 1 as program_week
      from (
        select greatest(
                 date_trunc('week', (clock_timestamp() at time zone p_timezone))::date + 7,
                 date_trunc('week', assignment.starts_on::timestamp)::date
               ) as starts_on
      ) as first_week
      cross join generate_series(0, cycle.weeks - 1) as ahead(weeks)
    ) as upcoming
    join planning.program_version_sessions as composed_session
      on composed_session.program_version_id = version.id
     and composed_session.week = ((upcoming.program_week - 1) % cycle.weeks) + 1
    join planning.session_template_versions as template_version
      on template_version.id = composed_session.template_version_id
    where version.repeats_forever
      and cycle.weeks >= 1
      and upcoming.week_starts_on + composed_session.day - 1 >= assignment.starts_on
    order by upcoming.week_starts_on, composed_session.day, composed_session.position
    limit 1
  ) as composed on true
  where assignment.person_id = p_person_id
    and assignment.lifecycle in ('personal', 'active')
    and access_control.actor_kind() = 'person'
    and access_control.person() = p_person_id
  -- One that is over gives way to one she still follows.
  order by over.finished, assignment.display_order, assignment.assigned_at desc
  limit 1;
end
$function$;

alter function planning.read_week_plan(uuid, text) owner to allfit_owner;
revoke all on function planning.read_week_plan(uuid, text) from public;
grant execute on function planning.read_week_plan(uuid, text) to allfit_api;

comment on function planning.read_week_plan(uuid, text) is
  'OP-PLN-016. Plants the open week, then answers it. Each session carries how the last '
  'time went, counted per routine rather than per version so publishing does not erase '
  'the past, and with the load canonised to kilograms by catalog.units. It also names the '
  'session that comes next after today, without planting anything ahead, and says when '
  'the programme is over.';

drop function planning.read_my_programs(uuid);

create function planning.read_my_programs(p_person_id uuid)
returns TABLE(assignment_id uuid, program_version_id uuid, program_id uuid, title text, weeks integer, days_per_week integer, starts_on date, sessions_done integer, sessions_planned integer, editable boolean, cover_object_key text, routine_cover jsonb, managed_by text, finished boolean)
language sql
security definer
set search_path = pg_catalog
AS $function$
  select assignment.id,
         version.id,
         version.program_id,
         version.title,
         case when version.repeats_forever then null else composition.cycle end,
         composition.days_per_week,
         assignment.starts_on,
         counted.done,
         counted.planned,
         -- A draft exists only for a programme somebody wrote here. A fork has none,
         -- and a programme whose weeks differ cannot be said as one repeated week.
         assignment.origin_relationship_id is null
           and draft.id is not null
           and composition.cycle * composition.days_per_week = composition.sessions,
         -- La misma respuesta de siempre —una dirección por programa, con el nombre
         -- de la columna intacto— sólo que del juego de quien pregunta.
         planning.cover_for(program.id, p_person_id),
         -- El estilo que llevan sus rutinas, que es una decisión del programa y no de
         -- cada una: seis tarjetas con seis lenguajes distintos en el mismo carrusel.
         case when program.routine_cover_kind is null then null else jsonb_strip_nulls(
           jsonb_build_object('kind', program.routine_cover_kind, 'icon', program.routine_cover_icon)
         ) end,
         -- The gym that manages it; a gym's program shows no editor and no personal cover.
         (select organization.display_name
            from relationships.service_relationships as relationship
            join organizations.organizations as organization
              on organization.id = relationship.organization_id
           where relationship.id = assignment.origin_relationship_id
             and assignment.lifecycle = 'active'),
         planning.is_assignment_finished(assignment.id)
  from planning.program_assignments as assignment
  join planning.program_versions as version on version.id = assignment.program_version_id
  left join planning.programs as program on program.id = version.program_id
  left join planning.program_drafts as draft on draft.program_id = version.program_id
  join lateral (
    select max(session.week) as cycle,
           count(distinct session.day) filter (where session.week = 1)::integer as days_per_week,
           count(*)::integer as sessions
    from planning.program_version_sessions as session
    where session.program_version_id = version.id
  ) as composition on true
  join lateral (
    select count(*) filter (where session.status = 'completed')::integer as done,
           count(*)::integer as planned
    from planning.planned_sessions as session
    where session.assignment_id = assignment.id
  ) as counted on true
  where assignment.person_id = p_person_id
    and assignment.lifecycle in ('personal', 'active')
    and access_control.actor_kind() = 'person'
    and access_control.person() = p_person_id
  order by assignment.display_order, assignment.assigned_at desc
$function$;

alter function planning.read_my_programs(uuid) owner to allfit_owner;
revoke all on function planning.read_my_programs(uuid) from public;
grant execute on function planning.read_my_programs(uuid) to allfit_api;

create or replace function planning.read_current_assignment(p_person_id uuid)
returns table (
  assignment_id uuid, program_version_id uuid, title text, starts_on date, timezone text,
  sessions_planned integer
)
language sql
security definer
set search_path = pg_catalog
as $function$
  select assignment.id,
         assignment.program_version_id,
         version.title,
         assignment.starts_on,
         assignment.timezone,
         (select count(*)::integer
            from planning.planned_sessions as session
           where session.assignment_id = assignment.id)
  from planning.program_assignments as assignment
  join planning.program_versions as version on version.id = assignment.program_version_id
  where assignment.person_id = p_person_id
    and assignment.lifecycle in ('personal', 'active')
    and access_control.actor_kind() = 'person'
    and access_control.person() = p_person_id
  -- The same order as her week: one that is over gives way to one she still follows.
  order by planning.is_assignment_finished(assignment.id), assignment.display_order, assignment.assigned_at desc, assignment.id desc
  limit 1
$function$;

-- ---------------------------------------------------------------------------
-- How a programme leaves
-- ---------------------------------------------------------------------------

create function planning.end_assignment(p_assignment_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  ended record;
begin
  select assignment.id, assignment.person_id, version.program_id into ended
  from planning.program_assignments as assignment
  join planning.program_versions as version on version.id = assignment.program_version_id
  where assignment.id = p_assignment_id;

  -- Only what was not trained. The same filter as `restate_assignment_onto`, on purpose.
  delete from planning.planned_sessions as stale
  where stale.assignment_id = ended.id
    and stale.status <> 'completed'
    and not exists (
      select 1 from execution.planned_session_executions as attempt
      where attempt.planned_session_id = stale.id
    );

  update planning.program_assignments
  set lifecycle = 'ended'
  where id = ended.id;

  perform system.enqueue_outbox_event(
    'program_assignment', ended.id, 'planning.assignment_ended.v1',
    jsonb_build_object('assignment_id', ended.id, 'program_id', ended.program_id,
                       'person_id', ended.person_id)
  );
end
$function$;

alter function planning.end_assignment(uuid) owner to allfit_owner;
revoke all on function planning.end_assignment(uuid) from public, allfit_api;

create function planning.archive_my_program(
  p_person_id uuid, p_program_id uuid, p_with_routines boolean
)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  ended record;
  orphan record;
begin
  if exists (
    select 1 from planning.programs as owned
    where owned.id = p_program_id and owned.status <> 'archived'
  ) then
    update planning.programs
    set status = 'archived', updated_at = clock_timestamp()
    where id = p_program_id;

    delete from planning.program_drafts where program_id = p_program_id;

    -- Withdrawn from new use and not deleted: the only change a published version admits.
    update planning.program_versions
    set status = 'deprecated'
    where program_id = p_program_id and status = 'published';

    for ended in
      select assignment.id
      from planning.program_assignments as assignment
      join planning.program_versions as version on version.id = assignment.program_version_id
      where assignment.person_id = p_person_id
        and version.program_id = p_program_id
        and assignment.lifecycle <> 'ended'
      for update of assignment
    loop
      perform planning.end_assignment(ended.id);
    end loop;

    perform system.enqueue_outbox_event(
      'program', p_program_id, 'planning.program_discarded.v1',
      jsonb_build_object('program_id', p_program_id)
    );
  end if;

  -- The routines only this programme used. Archived in place: one operation cannot carry
  -- the receipt of another, and by construction no other live programme holds them.
  if p_with_routines then
    for orphan in
      select distinct used.template_id as id
      from planning.program_versions as version
      join planning.program_version_sessions as composition
        on composition.program_version_id = version.id
      join planning.session_template_versions as used
        on used.id = composition.template_version_id
      join planning.session_templates as routine on routine.id = used.template_id
      where version.program_id = p_program_id
        and routine.owner_person_id = p_person_id
        and routine.status <> 'archived'
        and not exists (
          select 1
          from planning.programs as other
          join planning.program_versions as other_version on other_version.program_id = other.id
          join planning.program_version_sessions as other_composition
            on other_composition.program_version_id = other_version.id
          join planning.session_template_versions as other_used
            on other_used.id = other_composition.template_version_id
          where other.owner_person_id = p_person_id
            and other.status <> 'archived'
            and other.id <> p_program_id
            and other_used.template_id = used.template_id
        )
    loop
      update planning.session_templates
      set status = 'archived', updated_at = clock_timestamp()
      where id = orphan.id;

      perform system.enqueue_outbox_event(
        'session_template', orphan.id, 'planning.session_template_discarded.v1',
        jsonb_build_object('template_id', orphan.id)
      );
    end loop;
  end if;
end
$function$;

alter function planning.archive_my_program(uuid, uuid, boolean) owner to allfit_owner;
revoke all on function planning.archive_my_program(uuid, uuid, boolean) from public, allfit_api;

create or replace function planning.remove_my_program(
  p_person_id uuid,
  p_program_id uuid,
  p_with_routines boolean,
  p_idempotency_key uuid,
  p_command_id uuid,
  p_request_hash bytea
)
returns table (program jsonb, replayed boolean)
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $function$
declare
  receipt record;
  current planning.programs%rowtype;
begin
  perform planning.assert_own_content(p_person_id);
  select * into receipt from system.begin_idempotency(
    p_person_id, 'OP-PLN-034', p_idempotency_key, p_command_id, p_request_hash
  );
  if not receipt.claimed then
    return query select planning.program_projection(receipt.aggregate_id), true;
    return;
  end if;

  -- Written by her or taken from Allfit: taking it made the copy hers.
  select * into current
  from planning.programs as owned
  where owned.id = p_program_id and owned.owner_person_id = p_person_id
  for update;
  if current.id is null then raise exception 'program not found' using errcode = 'P0002'; end if;

  -- Removing twice converges: the second call finds it archived and answers the same.
  perform planning.archive_my_program(p_person_id, p_program_id, p_with_routines);

  perform system.finish_idempotency(
    receipt.receipt_id, 200::smallint, 'program-removed', 'program', p_program_id
  );
  return query select planning.program_projection(p_program_id), false;
end
$function$;

-- A copy of Allfit's as it was taken. Every version of it is still one of theirs, which a
-- fingerprint says (TECH-382), and neither its draft nor its routines' say anything else.
create function planning.is_untouched_copy(p_program_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog
as $function$
  select exists (
    select 1 from planning.program_versions as version where version.program_id = p_program_id
  )
  and not exists (
    select 1
    from planning.program_versions as version
    left join planning.program_drafts as draft on draft.program_id = version.program_id
    where version.program_id = p_program_id
      and (
        not exists (
          select 1
          from planning.program_versions as original
          join planning.programs as published on published.id = original.program_id
          where original.content_hash = version.content_hash
            and published.content_scope = 'global'
        )
        or draft.id is not null and draft.content is distinct from
           planning.canonical_program_content(planning.program_version_projection(version.id))
      )
  )
  and not exists (
    select 1
    from planning.program_versions as version
    join planning.program_version_sessions as composition on composition.program_version_id = version.id
    join planning.session_template_versions as used on used.id = composition.template_version_id
    left join planning.session_template_drafts as draft on draft.template_id = used.template_id
    where version.program_id = p_program_id
      and (
        exists (
          select 1 from planning.session_template_versions as later
          where later.template_id = used.template_id and later.id <> used.id
        )
        -- The question her library answers as `has_unpublished_changes`.
        or draft.id is not null and extensions.digest(
             convert_to(planning.canonical_session_content(draft.content)::text, 'UTF8'), 'sha256'
           ) is distinct from used.content_hash
      )
  )
$function$;

alter function planning.is_untouched_copy(uuid) owner to allfit_owner;
revoke all on function planning.is_untouched_copy(uuid) from public, allfit_api;

create function planning.leave_program(p_person_id uuid, p_assignment_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  left_program_id uuid;
begin
  select version.program_id into left_program_id
  from planning.program_assignments as assignment
  join planning.program_versions as version on version.id = assignment.program_version_id
  where assignment.id = p_assignment_id
    and assignment.person_id = p_person_id
    and assignment.lifecycle = 'personal';
  -- It had already left: there is nothing more to take out.
  if left_program_id is null then
    return;
  end if;

  if planning.is_untouched_copy(left_program_id) then
    perform planning.archive_my_program(p_person_id, left_program_id, true);
  else
    perform planning.end_assignment(p_assignment_id);
  end if;
end
$function$;

alter function planning.leave_program(uuid, uuid) owner to allfit_owner;
revoke all on function planning.leave_program(uuid, uuid) from public, allfit_api;

-- ---------------------------------------------------------------------------
-- Taking one, repeating one, and changing one for another
-- ---------------------------------------------------------------------------

drop function planning.self_assign_program(uuid, uuid, text, uuid, uuid, bytea, boolean);

create function planning.self_assign_program(p_person_id uuid, p_program_version_id uuid, p_timezone text, p_idempotency_key uuid, p_command_id uuid, p_request_hash bytea, p_adopt_nutrition boolean DEFAULT false, p_replaces_assignment_id uuid DEFAULT null)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare
  receipt record;
  new_assignment_id uuid;
  starts date;
  first_week date;
  reachable boolean;
  is_global boolean;
  assigned_version_id uuid;
  open_ended boolean;
  front integer;
  goal jsonb;
  unlock text;
  leaving planning.program_assignments%rowtype;
  over_id uuid;
  held_version_id uuid;
begin
  if access_control.actor_kind() <> 'person' or access_control.person() <> p_person_id then
    raise exception 'assignment person does not match the authenticated actor' using errcode = '42501';
  end if;

  begin
    starts := (clock_timestamp() at time zone p_timezone)::date;
  exception when others then
    raise exception 'invalid timezone' using errcode = '22023';
  end;
  first_week := date_trunc('week', starts::timestamp)::date;

  select * into receipt from system.begin_idempotency(
    p_person_id, 'OP-PLN-011', p_idempotency_key, p_command_id, p_request_hash
  );
  if not receipt.claimed then
    return receipt.aggregate_id;
  end if;

  select exists (
    select 1
    from planning.program_versions as version
    join planning.programs as program on program.id = version.program_id
    where version.id = p_program_version_id
      and version.status = 'published'
      and (
        program.content_scope = 'global' and program.status = 'published'
        or program.owner_person_id = p_person_id
      )
  ),
  exists (
    select 1
    from planning.program_versions as version
    join planning.programs as program on program.id = version.program_id
    where version.id = p_program_version_id and program.content_scope = 'global'
  )
  into reachable, is_global;
  if not reachable then
    raise exception 'program version is not available to this person' using errcode = '42501';
  end if;

  -- A second copy would be a second calendar of the same sessions (TECH-382).
  if planning.is_program_in_force(p_person_id, p_program_version_id) then
    raise exception 'program already in force' using errcode = '23505';
  end if;

  -- Locked, so two changes at once cannot both take its place.
  if p_replaces_assignment_id is not null then
    select * into leaving
    from planning.program_assignments as assignment
    where assignment.id = p_replaces_assignment_id
      and assignment.person_id = p_person_id
      and assignment.origin_relationship_id is null
    for update;
    if leaving.id is null then
      raise exception 'the programme to replace is not this person''s' using errcode = '42501';
    end if;
  end if;

  -- Allfit's programme names the function that opens it; the free selection names none.
  select program.unlock_feature_code into unlock
  from planning.program_versions as version
  join planning.programs as program on program.id = version.program_id
  where version.id = p_program_version_id;
  if unlock is not null then
    perform payments.require_feature(p_person_id, unlock);
  end if;
  -- A gym's programmes never count, nor do those that are over. Changing one for another
  -- adds none, so it asks nothing of the plan, not even of who follows more than it gives.
  if leaving.lifecycle is distinct from 'personal' or planning.is_assignment_finished(leaving.id) then
    perform payments.require_below_limit(p_person_id, 'active_personal_programs', (
      select count(*)::integer from planning.program_assignments as assignment
      where assignment.person_id = p_person_id
        and assignment.lifecycle = 'personal'
        and assignment.origin_relationship_id is null
        and not planning.is_assignment_finished(assignment.id)));
  end if;

  -- Sized and read before the copy, while the version is still Allfit's: the copy is
  -- the person's own and carries no reference.
  if p_adopt_nutrition and is_global then
    goal := planning.program_nutrition(p_person_id, p_program_version_id);
  end if;

  -- Repeating one that is over starts the copy she already has: its last run ends here,
  -- and a second copy would be a second programme of the same name.
  for over_id, held_version_id in
    select assignment.id, assignment.program_version_id
    from planning.program_assignments as assignment
    where assignment.person_id = p_person_id
      and assignment.lifecycle = 'personal'
      and planning.is_same_program(assignment.program_version_id, p_program_version_id)
    order by assignment.assigned_at
  loop
    perform planning.end_assignment(over_id);
  end loop;

  -- Taking Allfit's program is keeping it. The copy is what makes it editable
  -- later; immutability alone only makes it stable.
  assigned_version_id := case
    when is_global then
      coalesce(held_version_id, planning.fork_program_version(p_person_id, p_program_version_id))
    else p_program_version_id
  end;

  select version.repeats_forever into open_ended
  from planning.program_versions as version where version.id = assigned_version_id;

  -- In front of everything, so the tab opens on what was just taken.
  select coalesce(min(assignment.display_order), 1) - 1 into front
  from planning.program_assignments as assignment
  where assignment.person_id = p_person_id;

  insert into planning.program_assignments (
    person_id, program_version_id, lifecycle, starts_on, timezone, display_order
  ) values (p_person_id, assigned_version_id, 'personal', starts, p_timezone, front)
  returning id into new_assignment_id;

  -- Week N of the program is calendar week N, counted from the one that contains
  -- today. The day inside the week is a suggestion, so it is only ever used to
  -- order the list — never to decide what can be trained.
  --
  -- Without an end, only its first composed week: the read plants the rest as it comes.
  insert into planning.planned_sessions (
    assignment_id, person_id, template_version_id, program_day, week_starts_on, scheduled_at, timezone
  )
  select new_assignment_id, p_person_id, composition.template_version_id,
         composition.day,
         first_week + ((composition.week - 1) * 7),
         greatest(
           (first_week + ((composition.week - 1) * 7) + composition.day - 1)::timestamp,
           starts::timestamp
         ) at time zone p_timezone,
         p_timezone
  from planning.program_version_sessions as composition
  where composition.program_version_id = assigned_version_id
    and (not coalesce(open_ended, false) or composition.week = 1);

  if leaving.id is not null then
    perform planning.leave_program(p_person_id, leaving.id);
  end if;

  -- Adopting is the person publishing their own goal (OP-NUT-007), through nutrition's
  -- public function: planning writes none of its tables. Same command, same receipt.
  if goal is not null then
    perform nutrition.publish_self_goal_version(
      p_person_id,
      'Meta del programa ' || (select version.title from planning.program_versions as version
                               where version.id = p_program_version_id),
      goal->'targets', p_idempotency_key, p_command_id, p_request_hash);
  end if;

  perform system.finish_idempotency(
    receipt.receipt_id, 201::smallint, 'program-assignment-created',
    'program_assignment', new_assignment_id
  );
  return new_assignment_id;
end
$function$;

alter function planning.self_assign_program(uuid, uuid, text, uuid, uuid, bytea, boolean, uuid)
  owner to allfit_owner;
revoke all on function planning.self_assign_program(uuid, uuid, text, uuid, uuid, bytea, boolean, uuid)
  from public;
grant execute on function planning.self_assign_program(uuid, uuid, text, uuid, uuid, bytea, boolean, uuid)
  to allfit_api;
