-- She opens the programme a gym gave her (Inicio, «Ver el programa»).
--
-- Inicio shows a programme that has not started with the day it starts and a way to see
-- what it holds. For a programme a gym assigned, that way answered «Este programa ya no
-- está disponible»: `read_program_version` was written for the catalogue's detail, so it
-- knew Allfit's programmes and the person's own, and a gym's is neither.
--
-- It now also answers the version she follows: one a programme of hers in force points
-- at, personal or managed by a gym. No row policy changes. She already reads that
-- version (`program_versions_select_assigned`, 20261104090000), the routines planted on
-- her calendar and their movements, which is what her week and her programmes are read
-- from; the gym's programme row stays closed to her, so the function stops requiring
-- it, exactly as `read_my_programs` does. The assigned version is answered whatever its
-- status, because an assignment freezes the version it was given: a gym publishing a
-- new one must not close the detail of what she is training. A relationship that ended
-- detaches its assignments, and from then on the detail is closed again, as her
-- programmes are.
--
-- The detail was headed «Programa de Allfit One», which was true of everything it could
-- open. It now says whose the programme is, so the surface can head it: `managed_by`
-- names the gym as her programmes do, and `owned` says it is hers, written or taken.
-- Neither is true of a programme of Allfit's read from the catalogue.
--
-- A gym's programme is the first this detail opens that somebody adjusts for one
-- person (`planning.revise_prescription`, 20261105090000). Each target is read through
-- `planning.effective_target`, as her week and her session read it, or the detail would
-- say 3 × 8 where her coach wrote 4 × 10. Nobody adjusts Allfit's programme or her own,
-- and theirs read as published. A gym may also plan two sessions on one day, so the
-- days of the split keep the order the programme gave them instead of leaving it to chance.
--
-- `is_program_in_force` says yes for that version too, so the detail offers the way to
-- train it and not to take it. A gym's programme is recognised by the version itself,
-- never by its content: nobody copies it, and a catalogue programme that happens to hash
-- the same is still hers to take. `self_assign_program` refuses a gym's version before
-- it ever asks, so nothing changes there.
--
-- Both bodies are the ones in force (20261020120000 and 20261219140000) with those
-- conditions added. The detail answers two more columns, so it is dropped and created
-- again with the owner and grants it had; `is_program_in_force` keeps its own.

set lock_timeout = '5s';
set statement_timeout = '60s';

begin;

drop function planning.read_program_version(uuid, uuid);

create function planning.read_program_version(p_person_id uuid, p_program_version_id uuid)
returns table (
  program_version_id uuid,
  title text,
  notes text,
  weeks integer,
  days_per_week integer,
  sex_affinity text,
  goals text[],
  levels text[],
  emphases text[],
  days jsonb,
  cover_object_key text,
  nutrition jsonb,
  managed_by text,
  owned boolean
)
language sql
security definer
set search_path = pg_catalog
as $function$
  select version.id,
         version.title,
         version.notes,
         case when version.repeats_forever then null else composition.weeks end,
         composition.days_per_week,
         version.sex_affinity::text,
         coalesce(goals.codes, array[]::text[]),
         coalesce(levels.codes, array[]::text[]),
         coalesce(emphases.codes, array[]::text[]),
         coalesce(split.days, '[]'::jsonb),
         -- La misma que la lista, resuelta por la misma función: abrir un programa no
         -- puede ser encontrarse con otro programa.
         planning.cover_for(program.id, p_person_id),
         -- Allfit's programmes only: a copy the person keeps has no reference behind it.
         case when program.content_scope = 'global'
              then planning.program_nutrition(p_person_id, version.id) end,
         -- The gym that gave it and manages it, named as `read_my_programs` names it.
         managing.display_name,
         -- Hers: one she wrote, or the copy she keeps of one she took.
         coalesce(program.owner_person_id = p_person_id, false)
  from planning.program_versions as version
  -- A gym's programme is not a row she reads, only its version is: `read_my_programs`
  -- joins it the same way, and such a programme answers no cover and no nutrition.
  left join planning.programs as program on program.id = version.program_id
  -- Her assignment of it that a gym manages: it names the gym and carries what her coach
  -- adjusted. Given twice, it is the one her week shows first, which Inicio opens.
  left join lateral (
    select assignment.id, organization.display_name
    from planning.program_assignments as assignment
    join relationships.service_relationships as relationship
      on relationship.id = assignment.origin_relationship_id
    join organizations.organizations as organization
      on organization.id = relationship.organization_id
    where assignment.person_id = p_person_id
      and assignment.program_version_id = version.id
      and assignment.lifecycle = 'active'
    order by assignment.display_order, assignment.assigned_at desc
    limit 1
  ) as managing on true
  join lateral (
    select max(session.week) as weeks,
           count(distinct session.day) filter (where session.week = 1)::integer as days_per_week
    from planning.program_version_sessions as session
    where session.program_version_id = version.id
  ) as composition on true
  left join lateral (
    select array_agg(goal.goal_code order by goal.goal_code) as codes
    from planning.program_version_goals as goal
    where goal.program_version_id = version.id
  ) as goals on true
  left join lateral (
    select array_agg(level.experience_code order by level.experience_code) as codes
    from planning.program_version_levels as level
    where level.program_version_id = version.id
  ) as levels on true
  left join lateral (
    select array_agg(emphasis.focus_area_code order by emphasis.focus_area_code) as codes
    from planning.program_version_emphases as emphasis
    where emphasis.program_version_id = version.id
  ) as emphases on true
  left join lateral (
    -- A gym may put two sessions on one day: they keep the order the programme gave them.
    select jsonb_agg(to_jsonb(entry) - 'position' order by entry.day, entry.position) as days
    from (
      select composed.day as day,
             composed.position as position,
             template_version.title as title,
             template_version.discipline_code,
             -- La que la rutina lleva puesta, por la región que trabaja: la misma que
             -- enseñará en Hoy cuando el programa se tome.
             planning.pick_routine_cover(
               template_version.template_id,
               planning.region_of_version(template_version.id),
               p_person_id) as cover_object_key,
             (
               select jsonb_agg(
                 jsonb_build_object(
                   'position', step.position,
                   'movement_id', movement.id,
                   'movement', movement.name,
                   -- As her week and her session read it: what her coach adjusted for her.
                   'target', planning.effective_target(managing.id, step.id,
                     coalesce(strength.target, endurance.target, interval_step.target, mobility.target))
                 ) order by step.position)
               from planning.planned_steps as step
               left join catalog.movements as movement on movement.id = step.movement_id
               left join lateral (
                 select jsonb_build_object(
                   'family', 'strength', 'target_sets', target.target_sets,
                   'target_reps', target.target_reps, 'target_rpe', target.target_rpe) as target
                 from planning.strength_targets as target where target.planned_step_id = step.id
               ) as strength on true
               left join lateral (
                 select jsonb_build_object(
                   'family', 'endurance', 'target_distance_value', target.target_distance_value,
                   'target_distance_unit_code', target.target_distance_unit_code,
                   'target_duration_seconds', target.target_duration_seconds) as target
                 from planning.endurance_targets as target where target.planned_step_id = step.id
               ) as endurance on true
               left join lateral (
                 select jsonb_build_object(
                   'family', 'interval', 'rounds', target.rounds,
                   'work_duration_seconds', target.work_duration_seconds,
                   'rest_duration_seconds', target.rest_duration_seconds) as target
                 from planning.interval_targets as target where target.planned_step_id = step.id
               ) as interval_step on true
               left join lateral (
                 select jsonb_build_object(
                   'family', 'mobility', 'hold_duration_seconds', target.hold_duration_seconds,
                   'target_repetitions', target.target_repetitions) as target
                 from planning.mobility_targets as target where target.planned_step_id = step.id
               ) as mobility on true
               where step.template_version_id = template_version.id
             ) as steps
      from planning.program_version_sessions as composed
      join planning.session_template_versions as template_version
        on template_version.id = composed.template_version_id
      where composed.program_version_id = version.id and composed.week = 1
      order by composed.day, composed.position
    ) as entry
  ) as split on true
  where version.id = p_program_version_id
    and (
      version.status = 'published'
      and (
        program.content_scope = 'global' and program.status = 'published'
        or program.owner_person_id = p_person_id
      )
      -- The version she follows, whoever owns it and whatever became of it since: a
      -- programme freezes the version it was given, so a gym retiring it changes nothing.
      or exists (
        select 1
        from planning.program_assignments as assignment
        where assignment.person_id = p_person_id
          and assignment.program_version_id = version.id
          and assignment.lifecycle in ('personal', 'active')
      )
    )
    and access_control.actor_kind() = 'person'
    and access_control.person() = p_person_id
$function$;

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
          or assignment.lifecycle = 'personal' and (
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
    ),
    false)
$function$;

alter function planning.read_program_version(uuid, uuid) owner to allfit_owner;
revoke all on function planning.read_program_version(uuid, uuid) from public;
grant execute on function planning.read_program_version(uuid, uuid) to allfit_api;

comment on function planning.read_program_version(uuid, uuid) is
  'A programme version with its whole split, the programme''s cover and each day''s '
  'routine cover, as keys, and for Allfit''s programmes the nutrition goal sized to the '
  'person. Answers Allfit''s published programmes, her own, and the version a programme '
  'of hers in force points at, which may be a gym''s: it says whose it is, the gym that '
  'manages it or herself, and reads each target as her coach adjusted it. Composing the '
  'addresses is the surface''s job.';

commit;
