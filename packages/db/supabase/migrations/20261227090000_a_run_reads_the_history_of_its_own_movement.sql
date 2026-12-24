-- The history a run may ask is of the movement of its signal (ADR-057, decision 7).
--
-- The service never learns which movement it is writing about: it has its name and nothing
-- to name another with. So the read takes the run and the weeks, and the one that takes any
-- movement stops being the assistant's to call.

set lock_timeout = '5s';
set statement_timeout = '30s';

create function intelligence.read_movement_history(p_run_id uuid, p_weeks integer)
returns jsonb
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $function$
declare
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
  subject uuid;
  movement uuid;
begin
  select reading.subject_person_id into subject from intelligence.require_open_run(p_run_id) as reading;
  perform access_control.open_contract_scope('assistant_signals', subject);
  select signal.subject_id into movement
  from intelligence.runs as run
  join intelligence.signals as signal on signal.id = run.signal_id
  where run.id = p_run_id and signal.subject_kind = 'movement' and signal.closed_at is null;
  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
  if movement is null then
    return jsonb_build_object('outcome', 'not_available');
  end if;
  return intelligence.read_exercise_history(p_run_id, movement, p_weeks);
end
$function$;

alter function intelligence.read_movement_history(uuid, integer) owner to allfit_owner;
revoke all on function intelligence.read_movement_history(uuid, integer) from public, allfit_api;
grant execute on function intelligence.read_movement_history(uuid, integer) to allfit_assistant;
revoke execute on function intelligence.read_exercise_history(uuid, uuid, integer) from allfit_assistant;
