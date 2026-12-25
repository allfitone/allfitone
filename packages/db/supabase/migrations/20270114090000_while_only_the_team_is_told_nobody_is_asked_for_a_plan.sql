-- While only the team is told nobody is asked for a plan (ADR-057, decisions 4 and 13; TECH-350).
--
-- `20261230090000` stopped asking her plan at `shadow`, because that level has to be read
-- before any plan is on sale. `internal` is the next step and had the same trouble. The only
-- people told there are those of the team's own organizations, production holds no plan of
-- any kind, and a gate that asks for one tells the team nothing. It also silenced what
-- `shadow` was writing about everybody else, since past `shadow` the plan was asked of
-- whoever is decided in shadow as well.
--
--   · **At `shadow` and at `internal` the ceilings are the agreed numbers,** 4 proposals and
--     8 notices a month, whatever her plan says and also when she has none.
--   · **From `beta` nothing changes.** The first invited gym is somebody outside the team
--     being told, and from there the plan is asked of everybody, told or not.
--   · **Her consent is asked as before,** and so are the ceilings of a run and of a day,
--     which are what bounds the spending.
--
-- `allowance_of` is the one of `20270109090000` with that single difference, so the gate and
-- the door a professional reads keep asking the same thing. Additive.

set lock_timeout = '5s';
set statement_timeout = '60s';

/*
 * The proposals and the notices a month allows about her, each null when her plan brings
 * none. Declared with no number is not unlimited: the numbers agreed are 4 and 8.
 */
create or replace function intelligence.allowance_of(p_person_id uuid, out proposals integer, out notices integer)
language plpgsql
stable
set search_path = pg_catalog
as $function$
begin
  if intelligence.exposure_level() in ('shadow', 'internal') then
    -- Only the team reads what is written at these two, so her plan is not asked.
    proposals := 4;
    notices := 8;
    return;
  end if;
  select nullif(coalesce(feature.limit_value, 4), 0) into proposals
  from payments.feature_for(p_person_id, 'assistant_proposals') as feature
  where feature.declared and feature.enabled;
  select nullif(coalesce(feature.limit_value, 8), 0) into notices
  from payments.feature_for(p_person_id, 'assistant_notices') as feature
  where feature.declared and feature.enabled;
end
$function$;
