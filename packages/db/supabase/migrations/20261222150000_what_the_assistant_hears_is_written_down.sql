-- What the assistant hears (ADR-057, decision 2; TECH-413).
--
-- A session that is completed, revised, annulled or abandoned, and an AI consent that is
-- given or withdrawn, each leave one event in the outbox. Until now none of them did, so
-- nothing downstream could know that a person had trained.
--
-- **Triggers, not a line in each command.** Four commands end or change a session today,
-- and a fifth does through an accepted correction. The rule belongs to the row: whoever
-- changes it, now or later, is heard, and nobody has to remember to say so. The event is
-- written in the transaction of the change, so both stand or neither does, and a replayed
-- command changes no row and therefore writes none.
--
-- **Only what changes is heard.** A session inserted already finished, as a history that
-- is loaded, says nothing: it did not happen now.
--
-- **Identifiers and an instant.** Neither what was lifted, nor why a session was annulled,
-- nor which text was accepted. A session carries its own time zone; the consent carries
-- none, because no time zone is kept for a person and one is not invented here.
--
-- Nothing consumes these six types yet. The worker claims by exact type and the notices
-- are projected from a closed list, so both go on as they were.
--
-- Additive.

set lock_timeout = '5s';
set statement_timeout = '60s';

-- ---------------------------------------------------------------------------
-- Sessions
-- ---------------------------------------------------------------------------

create function execution.announce_session_change_tg()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
  perform system.enqueue_outbox_event(
    'executed_session', new.id, tg_argv[0],
    jsonb_build_object(
      'executed_session_id', new.id,
      'person_id', new.person_id,
      'started_at', new.started_at,
      'timezone', new.timezone
    )
  );
  return null;
end
$function$;

alter function execution.announce_session_change_tg() owner to allfit_owner;
revoke all on function execution.announce_session_change_tg() from public, allfit_api;

create trigger trg_executed_sessions_after_completion_announce
after update of execution_status on execution.executed_sessions
for each row
when (old.execution_status <> 'completed' and new.execution_status = 'completed')
execute function execution.announce_session_change_tg('execution.session_completed.v1');

create trigger trg_executed_sessions_after_abandonment_announce
after update of execution_status on execution.executed_sessions
for each row
when (old.execution_status <> 'abandoned' and new.execution_status = 'abandoned')
execute function execution.announce_session_change_tg('execution.session_abandoned.v1');

-- Finishing moves the revision too, and is not a revision: it was not completed before.
create trigger trg_executed_sessions_after_revision_announce
after update of revision_number on execution.executed_sessions
for each row
when (
  old.execution_status = 'completed' and new.execution_status = 'completed'
  and old.revision_number <> new.revision_number
)
execute function execution.announce_session_change_tg('execution.session_revised.v1');

create trigger trg_executed_sessions_after_annulment_announce
after update of annulled_at on execution.executed_sessions
for each row
when (old.annulled_at is null and new.annulled_at is not null)
execute function execution.announce_session_change_tg('execution.session_annulled.v1');

-- ---------------------------------------------------------------------------
-- The AI consent
-- ---------------------------------------------------------------------------

create function intelligence.announce_consent_change_tg()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
  perform system.enqueue_outbox_event(
    'intelligence_consent', new.id, tg_argv[0],
    jsonb_build_object('consent_id', new.id, 'person_id', new.person_id)
      || case when tg_op = 'INSERT'
           then jsonb_build_object('accepted_at', new.accepted_at)
           else jsonb_build_object('ended_at', new.ended_at)
         end
  );
  return null;
end
$function$;

alter function intelligence.announce_consent_change_tg() owner to allfit_owner;
revoke all on function intelligence.announce_consent_change_tg() from public, allfit_api;

create trigger trg_consents_after_insert_announce
after insert on intelligence.consents
for each row
execute function intelligence.announce_consent_change_tg('intelligence.consent_given.v1');

-- One replaced by a later text is not withdrawn: the consent goes on under the new one.
create trigger trg_consents_after_withdrawal_announce
after update of ended_at on intelligence.consents
for each row
when (old.ended_at is null and new.end_reason = 'withdrawn')
execute function intelligence.announce_consent_change_tg('intelligence.consent_withdrawn.v1');
