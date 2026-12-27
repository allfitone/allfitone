-- The assistant hears a history that is brought (ADR-057, decision 2; TECH-453).
--
-- A person who brings her history from another app adds years of training in one command,
-- and the assistant heard nothing: its sessions enter already finished, and only what
-- changes is heard. The rules do read those sessions, so what held for her waited for her
-- next daily look, up to a day later.
--
--   · **One event for the import, none for its sessions.** `execution.history_imported.v1`
--     is written when an import ends committed having brought at least one session. A long
--     history commits in several calls and is announced once, at the last. One that found
--     everything already here changed nothing, and says nothing. Undoing it goes on as it
--     was: each annulled session is heard.
--   · **Identifiers, an instant and the zone.** As a session's event. The zone is the one
--     the import was committed with, so her row of `subject_state` takes it at once.
--   · **Heard as a session is.** It waits the ten quiet minutes in her inbox, only if she
--     consented, and then she is measured once.
--
-- An import committed before this says nothing afterwards: its person is looked at on her
-- next day, as until now. The trigger that feeds the inbox is replaced whole, with one more
-- type in its list; the rest is additive.

set lock_timeout = '5s';
set statement_timeout = '60s';

-- ---------------------------------------------------------------------------
-- The import says it ended
-- ---------------------------------------------------------------------------

create function execution.announce_history_import_tg()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
  perform system.enqueue_outbox_event(
    'history_import', new.id, 'execution.history_imported.v1',
    jsonb_build_object(
      'history_import_id', new.id,
      'person_id', new.person_id,
      'committed_at', new.committed_at,
      'timezone', new.timezone
    )
  );
  return null;
end
$function$;

alter function execution.announce_history_import_tg() owner to allfit_owner;
revoke all on function execution.announce_history_import_tg() from public, allfit_api;

-- A call that leaves sessions pending keeps it `committing`: only the last one is heard.
create trigger trg_history_imports_after_commit_announce
after update of status on execution.history_imports
for each row
when (old.status <> 'committed' and new.status = 'committed' and new.imported_count > 0)
execute function execution.announce_history_import_tg();

-- ---------------------------------------------------------------------------
-- The assistant hears it
-- ---------------------------------------------------------------------------

-- Last, so the lock on the outbox is held for as little as it can be.
drop trigger trg_outbox_events_after_insert_feed_assistant on system.outbox_events;

create trigger trg_outbox_events_after_insert_feed_assistant
after insert on system.outbox_events
for each row
when (new.event_type in (
  'execution.session_completed.v1',
  'execution.session_revised.v1',
  'execution.session_annulled.v1',
  'execution.session_abandoned.v1',
  'intelligence.consent_given.v1',
  'planning.prescription_revised.v1',
  'planning.session_template_version_published.v1',
  'planning.assignment_created.v1',
  'planning.assignment_cancelled.v1',
  'planning.assignment_detached.v1',
  'planning.assignment_ended.v1',
  'nutrition.meal_recorded.v1',
  'nutrition.meal_deleted.v1',
  'privacy.grant_revoked.v1',
  'privacy.session_visibility_denied.v1',
  'privacy.session_visibility_restored.v1',
  'execution.history_imported.v1'
))
execute function intelligence.feed_inbox_tg();
