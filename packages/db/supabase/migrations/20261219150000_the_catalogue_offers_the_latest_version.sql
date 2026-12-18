-- TECH-407 — the catalogue offers each of Allfit's programmes once, as its latest version.
--
-- `publish_global_program` adds a version and leaves the earlier ones published: people
-- already on them keep them, and their detail still opens. `read_program_catalogue`
-- listed every published version, which did not show while no programme had a second
-- one. Re-running the curation with new descriptions for «Fuerza básica», «Torso y
-- pierna» and «Empuje · tirón · pierna» published their version 2, and the catalogue
-- showed each of them twice, the old text beside the new.
--
-- It now lists only each programme's latest published version, the rule the rest of the
-- product already follows. The body is the one in force (20261103030300) with that one
-- condition added. Owner and grants stay.

set lock_timeout = '5s';
set statement_timeout = '60s';

begin;

create or replace function planning.read_program_catalogue(p_person_id uuid)
 RETURNS TABLE(program_version_id uuid, program_id uuid, title text, weeks integer, days_per_week integer, sex_affinity text, goals text[], levels text[], emphases text[], cover_object_key text, locked boolean, unlock_feature text)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
  select version.id,
         program.id,
         version.title,
         case when version.repeats_forever then null else composition.weeks end,
         composition.days_per_week,
         version.sex_affinity::text,
         coalesce(goals.codes, array[]::text[]),
         coalesce(levels.codes, array[]::text[]),
         coalesce(emphases.codes, array[]::text[]),
         -- La del juego de quien pregunta, y nunca la clave de otra persona: `cover_for`
         -- sólo contesta cuando el actor de la sesión es quien se nombra aquí.
         planning.cover_for(program.id, p_person_id),
         -- Locked is what this person's plan does not open; the function says which.
         coalesce(not feature.enabled, false),
         program.unlock_feature_code
  from planning.program_versions as version
  join planning.programs as program on program.id = version.program_id
  join lateral (
    select max(session.week) as weeks,
           count(distinct session.day)::integer as days_per_week,
           count(*)::integer as sessions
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
  left join lateral payments.feature_for(p_person_id, program.unlock_feature_code) as feature
    on program.unlock_feature_code is not null
  where program.content_scope = 'global'
    and program.status = 'published'
    and version.status = 'published'
    -- Only the latest: publishing a version does not retire the ones before it.
    and version.version_number = (
      select max(latest.version_number)
      from planning.program_versions as latest
      where latest.program_id = program.id and latest.status = 'published'
    )
    and composition.sessions > 0
    and access_control.actor_kind() = 'person'
    and access_control.person() = p_person_id
  order by version.title, version.id
$function$;

commit;
