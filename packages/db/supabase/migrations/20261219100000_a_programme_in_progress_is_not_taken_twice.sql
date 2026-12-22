-- TECH-382 — a programme in progress is recognised as such, and is not taken twice.
--
-- Taking Allfit's programme forks it (`fork_program_version`): the assignment points at
-- the person's copy, a version the catalogue never shows, and the copy keeps no
-- reference to where it came from — only the same `content_hash`. Asked by version id,
-- the catalogue's programme was never in progress, so its detail kept offering to take
-- it, and taking it again forked a second copy with a second calendar of the same
-- sessions.
--
-- `is_program_in_force` answers by content instead: a personal assignment whose version
-- hashes to what the asked version hashes to. A copy the person edited and republished
-- hashes differently, and from then on it is a different programme. A removed one has
-- an ended assignment, so it can be taken again.
--
-- `self_assign_program` refuses with 23505, which the API answers as a conflict. Its
-- body is the one in force (20261103030300) with that refusal added.

set lock_timeout = '5s';
set statement_timeout = '60s';

create function planning.is_program_in_force(p_person_id uuid, p_program_version_id uuid)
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
      join planning.program_versions as asked on asked.content_hash = taken.content_hash
      where asked.id = p_program_version_id
        and assignment.person_id = p_person_id
        and assignment.lifecycle = 'personal'
    ),
    false)
$function$;

alter function planning.is_program_in_force(uuid, uuid) owner to allfit_owner;
revoke all on function planning.is_program_in_force(uuid, uuid) from public;
grant execute on function planning.is_program_in_force(uuid, uuid) to allfit_api;

CREATE OR REPLACE FUNCTION planning.self_assign_program(p_person_id uuid, p_program_version_id uuid, p_timezone text, p_idempotency_key uuid, p_command_id uuid, p_request_hash bytea, p_adopt_nutrition boolean DEFAULT false)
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

  -- Allfit's programme names the function that opens it; the free selection names none.
  select program.unlock_feature_code into unlock
  from planning.program_versions as version
  join planning.programs as program on program.id = version.program_id
  where version.id = p_program_version_id;
  if unlock is not null then
    perform payments.require_feature(p_person_id, unlock);
  end if;
  -- A gym's programmes never count: only what the person took for themself.
  perform payments.require_below_limit(p_person_id, 'active_personal_programs', (
    select count(*)::integer from planning.program_assignments as assignment
    where assignment.person_id = p_person_id
      and assignment.lifecycle = 'personal'
      and assignment.origin_relationship_id is null));

  -- Sized and read before the copy, while the version is still Allfit's: the copy is
  -- the person's own and carries no reference.
  if p_adopt_nutrition and is_global then
    goal := planning.program_nutrition(p_person_id, p_program_version_id);
  end if;

  -- Taking Allfit's program is keeping it. The copy is what makes it editable
  -- later; immutability alone only makes it stable.
  assigned_version_id := case
    when is_global then planning.fork_program_version(p_person_id, p_program_version_id)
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
  -- Sin fin, sólo la semana de composición que le toca a esta semana de calendario, que
  -- al asignar es siempre la primera. Lo demás lo siembra la lectura cuando llegue.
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
