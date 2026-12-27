-- The step a draft is about, when several sessions fall on one instant (TECH-451; ADR-057,
-- decision 10).
--
-- A programme she takes in the middle of a week puts the days already gone on the day she
-- took it, so on a Sunday the whole week shares one instant. Which of them the step came
-- from was then chance, and it could be one she had already trained: the draft would read
-- a prescription that no longer asks anything of her. Among sessions of one instant, what
-- she has not trained comes first, and then the latest day of the programme, which is the
-- day it is. Nothing else about the order changes.
--
-- `intelligence.current_step` is the one of `20270107090000` with that order added.

set lock_timeout = '5s';
set statement_timeout = '60s';

create or replace function intelligence.current_step(p_person_id uuid, p_relationship_id uuid, p_movement_id uuid, p_now timestamptz)
returns table (
  planned_step_id uuid, assignment_id uuid, template_version_id uuid,
  sets integer, reps integer, load_value numeric, load_unit text
)
language plpgsql
stable
set search_path = pg_catalog
as $function$
#variable_conflict use_column
declare
  step record;
begin
  select found.id, found.assignment_id, found.template_version_id into step
  from (
    select planned.id, session.assignment_id, planned.template_version_id, session.scheduled_at, planned.position,
           session.status = 'completed' as trained, session.program_day
    from planning.planned_sessions as session
    join planning.program_assignments as assignment on assignment.id = session.assignment_id
    join planning.planned_steps as planned on planned.template_version_id = session.template_version_id
    where session.person_id = p_person_id
      and session.status <> 'cancelled'
      and session.scheduled_at > p_now - interval '4 weeks'
      and planned.movement_id = p_movement_id
      and case when p_relationship_id is null
          then assignment.lifecycle = 'personal'
               and planning.is_own_plan(p_person_id, assignment.program_version_id, planned.template_version_id)
          else assignment.lifecycle = 'active' and exists (
            select 1 from planning.assignment_management_periods as managed
            where managed.assignment_id = assignment.id
              and managed.relationship_id = p_relationship_id and managed.ended_at is null) end
  ) as found
  order by (found.scheduled_at >= p_now) desc,
           case when found.scheduled_at >= p_now then found.scheduled_at end,
           found.scheduled_at desc, found.trained, found.program_day desc, found.position
  limit 1;
  if step.id is null then
    return;
  end if;

  return query select step.id, step.assignment_id, step.template_version_id,
    asked.sets, asked.reps, asked.load_value, asked.load_unit
  from intelligence.step_prescription(step.assignment_id, step.id) as asked;
end
$function$;
