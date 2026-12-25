-- An erasure takes what a gym did with her plan (OP-PRV-008).
--
-- `20261219180000` made the guards over a person's history accept a delete inside her
-- erasure, and gave their tables a policy to delete through. Two guards of `planning` were
-- left as they were: the one that keeps a management period from doing anything but close,
-- and the one that keeps an adjustment made by hand as history. `planning.erase_person`
-- deletes both tables first, so the erasure of anybody a gym had given a programme to died
-- on the first row, with everything it had done rolled back. Every erasure test erased a
-- person who trained alone, and none saw it.
--
-- They yield now the way the others do: to a delete, inside the transaction that erases an
-- account, and to nothing else. An update is refused there as it is anywhere.

set lock_timeout = '5s';
set statement_timeout = '60s';

create or replace function planning.close_only_management_period_tg()
returns trigger
language plpgsql
set search_path = pg_catalog
as $function$
begin
  -- An erased account takes her assignments, and who managed them goes with them.
  if tg_op = 'DELETE' and privacy.erasing_in_this_transaction() then
    return old;
  end if;
  if tg_op = 'DELETE'
     or old.ended_at is not null
     or (new.id, new.assignment_id, new.person_id, new.relationship_id, new.started_at)
        is distinct from (old.id, old.assignment_id, old.person_id, old.relationship_id, old.started_at)
  then
    raise exception 'a management period only ever closes' using errcode = '23514';
  end if;
  return new;
end
$function$;

create or replace function planning.keep_prescription_revision_tg()
returns trigger
language plpgsql
set search_path = pg_catalog
as $function$
begin
  -- An erased account takes her plan, and what a coach adjusted in it goes with it.
  if tg_op = 'DELETE' and privacy.erasing_in_this_transaction() then
    return old;
  end if;
  raise exception 'a prescription revision is history and is never rewritten'
    using errcode = '23514';
end
$function$;
