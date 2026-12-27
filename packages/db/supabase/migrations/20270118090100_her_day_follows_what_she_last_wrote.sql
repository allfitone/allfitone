-- Her day follows what she last wrote (ADR-057, decision 3; TECH-453).
--
-- The daily look kept the first zone it saw for a person. For whoever had written nothing
-- that was the UTC it falls back on: an invented zone, which only an event that carries
-- one could correct. A person who consented before her first session, and whose training
-- arrived where nothing is announced, had her days counted in UTC from then on.
--
-- It now keeps the zone of the last thing she wrote down, the one the rules and the gate
-- already read, and the one it had only when she could not be read.
--
-- The body is the one in force (`20261224100000`) but for those two lines.

set lock_timeout = '5s';
set statement_timeout = '60s';

create or replace function intelligence.sweep_next()
returns table (
  opened integer, closed integer, proposals integer, notices integer, silenced integer, failed text)
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $function$
#variable_conflict use_column
declare
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
  right_now timestamptz := clock_timestamp();
  subject uuid;
  zone text;
  measured record;
  gated record;
begin
  perform intelligence.open_queue();
  if intelligence.exposure_level() = 'off' then
    perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
    return;
  end if;

  for subject in
    select consent.person_id
    from intelligence.consents as consent
    left join intelligence.subject_state as state on state.person_id = consent.person_id
    where consent.ended_at is null
      and (state.swept_on is null or state.swept_on < intelligence.local_day(state.timezone, right_now))
    order by state.swept_on nulls first, consent.person_id
  loop
    -- Another copy has her, or she withdrew it meanwhile: the next one.
    continue when not pg_try_advisory_xact_lock(hashtextextended('intelligence.signals:' || subject::text, 0));
    continue when not intelligence.hold_subject(subject);
    continue when exists (
      select 1 from intelligence.subject_state as state
      where state.person_id = subject
        and state.swept_on >= intelligence.local_day(state.timezone, right_now));

    opened := 0;
    closed := 0;
    proposals := 0;
    notices := 0;
    silenced := 0;
    failed := null;
    zone := null;
    begin
      perform access_control.open_contract_scope('assistant_signals', subject);
      zone := intelligence.person_timezone(subject, right_now);
      select * into measured from intelligence.refresh_signals(subject, right_now);
      select * into gated from intelligence.decide_signals(subject, right_now);
      opened := measured.opened;
      closed := measured.closed;
      proposals := gated.proposals;
      notices := gated.notices;
      silenced := gated.silenced;
    exception when others then
      -- She waits for her next day. Trying again now would stop everybody after her.
      failed := sqlstate;
    end;

    perform intelligence.open_queue();
    insert into intelligence.subject_state as state (person_id, timezone, swept_on)
    values (subject, zone, intelligence.local_day(zone, right_now))
    on conflict (person_id) do update
    -- The zone of what she last wrote; the one it had only when she could not be read.
    set timezone = coalesce(excluded.timezone, state.timezone),
        swept_on = intelligence.local_day(coalesce(excluded.timezone, state.timezone), right_now);
    return next;
    exit;
  end loop;

  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
end
$function$;
