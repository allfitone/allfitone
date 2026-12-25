-- An erasure takes what she brought from another app (OP-PRV-008, ADR-044).
--
-- `execution.erase_person` names its tables one by one, and the import's tables were
-- written before it existed. Her sessions already went, imported or not, and took their
-- link to the import with them. What stayed was the import itself, the sessions of a file
-- she uploaded and never finished, which hold everything she trained in it, and the names
-- she said were hers, which nobody else has.
--
-- The import goes after the sessions, because a session that came from it holds it in
-- place. The sessions of a file left half way go with their import, by cascade.
--
-- Additive: no table changes.

set lock_timeout = '5s';
set statement_timeout = '60s';

create or replace function execution.erase_person(p_person_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
  delete from execution.observation_revisions where person_id = p_person_id;
  delete from execution.professional_observations where person_id = p_person_id;
  delete from execution.correction_proposals where person_id = p_person_id;
  delete from execution.execution_revisions where person_id = p_person_id;
  -- Sets, exercises, results, segments and the link to a planned session go by cascade.
  delete from execution.executed_sessions where person_id = p_person_id;
  -- After her sessions, which hold an import in place; its staged sessions go by cascade.
  delete from execution.history_imports where person_id = p_person_id;
  delete from execution.person_movement_choices where person_id = p_person_id;
end
$function$;
