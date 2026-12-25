-- TECH-407 — a new description does not turn a programme in progress into a new one.
--
-- `is_program_in_force` (TECH-382, 20261219100000) recognises the programme somebody is
-- on by the fingerprint their copy kept: `content_hash`, the hash of the title, the
-- description and the sessions of the version they took. Rewriting the description of
-- one of Allfit's programmes publishes a new version with a new fingerprint. From then on
-- the catalogue's programme was not in progress for anybody already on it: its detail
-- offered to take it again, and taking it forked a second calendar of the same sessions.
--
-- It now also answers yes when the copy trains the same thing: the same title, and the
-- same routine on every week and day. The copy's routines are recognised through
-- `derived_from_version_id`, which every fork has set since 20260918190000 (production's
-- catalogue was curated after that). Only the description is left out: a copy whose
-- title or sessions differ is still another programme, as TECH-382 intended. The same
-- fingerprint answers yes, as before.
--
-- Owner and grants stay as 20261219100000 set them.

set lock_timeout = '5s';
set statement_timeout = '60s';

begin;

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
        and assignment.lifecycle = 'personal'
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
    ),
    false)
$function$;

commit;
