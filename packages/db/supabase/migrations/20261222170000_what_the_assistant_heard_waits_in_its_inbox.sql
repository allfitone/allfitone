-- What the assistant heard waits in its inbox (ADR-057, decision 2; TECH-343).
--
-- The outbox serves one consumer per event type, and the worker already is the consumer of
-- some of these. It cannot group by person nor wait. So a trigger copies what the assistant
-- cares about into `intelligence.inbox`, in the transaction of the change, as the notices
-- are projected; the outbox and the worker go on exactly as they were.
--
--   · **Only of who said yes.** Without a consent in force there is no row. The trigger
--     takes, shared, the lock that giving and withdrawing take: an event that arrives while
--     she withdraws waits, and then finds no consent. Withdrawing deletes what was waiting.
--     So does closing her account, whose consent stays only as evidence.
--   · **Ten minutes of quiet.** A person is claimed when her newest event has waited ten
--     minutes, with everything pending at once. What she corrects is evaluated once.
--   · **One person, one claim.** The claim lives on her row of `subject_state`, which is the
--     row two copies of the service compete for. Its condition is on that same row, so
--     PostgreSQL checks it again after waiting and the second copy goes on to somebody else.
--   · **Five attempts.** An event that fails waits longer each time and then is `dead`. A
--     claim whose service died ends by itself in five minutes, and counts as an attempt.
--   · **Closed by default.** With the exposure at `off`, as it ships, nothing is copied and
--     nothing is claimed. The level is data: turning it off again needs no deploy.
--
-- There is no NOTIFY. Nothing is due before ten minutes, so waking the service at once
-- would buy nothing over the look it takes every thirty seconds.
--
-- The hourly clock, the purge of settled rows and the levels by organization arrive with
-- the phase that uses them. Additive.

set lock_timeout = '5s';
set statement_timeout = '60s';

-- ---------------------------------------------------------------------------
-- How far the assistant is let out
-- ---------------------------------------------------------------------------

create table intelligence.exposure (
  id uuid not null default extensions.uuid_generate_v7(),
  level text not null,
  set_at timestamptz not null default clock_timestamp(),
  constraint pk_exposure primary key (id),
  constraint ck_exposure_level check (level in ('off', 'shadow', 'internal', 'beta', 'on'))
);

comment on table intelligence.exposure is
  'How far the assistant is let out. The newest row counts; none reads as off.';

insert into intelligence.exposure (level) values ('off');

-- ---------------------------------------------------------------------------
-- The inbox, and whom it is about
-- ---------------------------------------------------------------------------

create table intelligence.subject_state (
  person_id uuid not null,
  timezone text,
  claim_id uuid,
  claimed_until timestamptz,
  constraint pk_subject_state primary key (person_id),
  constraint fk_subject_state_person foreign key (person_id) references identity.people (id) on delete cascade,
  constraint ck_subject_state_claim_pair check ((claim_id is null) = (claimed_until is null))
);

create table intelligence.inbox (
  id uuid not null default extensions.uuid_generate_v7(),
  -- The outbox row it was copied from. No key: the outbox purges on its own calendar.
  event_id uuid not null,
  event_type text not null,
  subject_person_id uuid not null,
  payload jsonb not null,
  occurred_at timestamptz not null,
  run_after timestamptz not null,
  attempt_count smallint not null default 0,
  claim_id uuid,
  settled_at timestamptz,
  outcome text,
  last_error_code text,
  constraint pk_inbox primary key (id),
  constraint uq_inbox_event unique (event_id),
  constraint fk_inbox_subject foreign key (subject_person_id) references identity.people (id) on delete cascade,
  constraint ck_inbox_payload check (jsonb_typeof(payload) = 'object'),
  constraint ck_inbox_attempt_count check (attempt_count between 0 and 5),
  constraint ck_inbox_outcome check (outcome in ('evaluated', 'coalesced', 'dead')),
  constraint ck_inbox_settled_pair check ((settled_at is null) = (outcome is null)),
  constraint ck_inbox_last_error_code check (last_error_code ~ '^[a-z][a-z0-9_]{1,63}$')
);

create index idx_inbox_subject_pending on intelligence.inbox (subject_person_id, run_after)
  where settled_at is null;
create index idx_inbox_subject on intelligence.inbox (subject_person_id);
create index idx_inbox_dead on intelligence.inbox (settled_at) where outcome = 'dead';

alter table intelligence.exposure owner to allfit_owner;
alter table intelligence.subject_state owner to allfit_owner;
alter table intelligence.inbox owner to allfit_owner;
alter table intelligence.exposure enable row level security;
alter table intelligence.exposure force row level security;
alter table intelligence.subject_state enable row level security;
alter table intelligence.subject_state force row level security;
alter table intelligence.inbox enable row level security;
alter table intelligence.inbox force row level security;
revoke all on intelligence.exposure, intelligence.subject_state, intelligence.inbox
  from public, allfit_api;

create policy exposure_select_owner on intelligence.exposure
  for select to allfit_owner using (true);

-- One person, for what writes or deletes hers; all of them, only while claiming.
create policy subject_state_all_contract on intelligence.subject_state
  for all to allfit_owner
  using (person_id = (select access_control.contract_scope('assistant_inbox')::uuid)
         or (select access_control.contract_scope('assistant_queue')) is not null)
  with check (person_id = (select access_control.contract_scope('assistant_inbox')::uuid)
              or (select access_control.contract_scope('assistant_queue')) is not null);
create policy inbox_all_contract on intelligence.inbox
  for all to allfit_owner
  using (subject_person_id = (select access_control.contract_scope('assistant_inbox')::uuid)
         or (select access_control.contract_scope('assistant_queue')) is not null)
  with check (subject_person_id = (select access_control.contract_scope('assistant_inbox')::uuid)
              or (select access_control.contract_scope('assistant_queue')) is not null);

-- The change may be her coach's, and the question is still whether she consented.
create policy consents_select_inbox on intelligence.consents
  for select to allfit_owner
  using (person_id = (select access_control.contract_scope('assistant_inbox')::uuid));

create function intelligence.exposure_level()
returns text
language sql
stable
security definer
set search_path = pg_catalog
as $function$
  select coalesce(
    (select current.level from intelligence.exposure as current
     order by current.set_at desc, current.id desc limit 1),
    'off')
$function$;

-- ---------------------------------------------------------------------------
-- Copying what it cares about
-- ---------------------------------------------------------------------------

-- Whose event it is. Some do not name her: a command only she can run, or her own template.
create function intelligence.event_subject(p_event_type text, p_payload jsonb)
returns uuid
language plpgsql
stable
security definer
set search_path = pg_catalog
as $function$
begin
  if p_payload ->> 'person_id' is not null then
    return (p_payload ->> 'person_id')::uuid;
  end if;
  if p_event_type = 'planning.session_template_version_published.v1' then
    return (select template.owner_person_id from planning.session_templates as template
            where template.id = (p_payload ->> 'template_id')::uuid);
  end if;
  return case when access_control.actor_kind() = 'person' then access_control.person() end;
end
$function$;

create function intelligence.feed_inbox_tg()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
  subject uuid;
begin
  if intelligence.exposure_level() = 'off' then
    return null;
  end if;
  subject := intelligence.event_subject(new.event_type, new.payload);
  if subject is null then
    return null;
  end if;

  -- An erasure holds her row until it ends: wait for it, and then there is nobody to hear.
  perform from identity.people as person
  where person.id = subject and person.status <> 'closed'
  for key share;
  if not found or exists (
    select 1 from privacy.account_erasures as erasure where erasure.person_id = subject
  ) then
    return null;
  end if;

  -- The key of `give_consent` and `withdraw_consent`; the next statement sees what they left.
  perform pg_advisory_xact_lock_shared(hashtextextended('intelligence.consents:' || subject::text, 0));
  perform access_control.open_contract_scope('assistant_inbox', subject);
  if exists (
    select 1 from intelligence.consents as consent
    where consent.person_id = subject and consent.ended_at is null
  ) then
    insert into intelligence.subject_state as state (person_id, timezone)
    values (subject, new.payload ->> 'timezone')
    on conflict (person_id) do update
    set timezone = excluded.timezone
    where excluded.timezone is not null and excluded.timezone is distinct from state.timezone;

    insert into intelligence.inbox (
      event_id, event_type, subject_person_id, payload, occurred_at, run_after
    ) values (
      new.id, new.event_type, subject, new.payload, new.occurred_at,
      clock_timestamp() + interval '10 minutes'
    )
    on conflict (event_id) do nothing;
  end if;

  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
  return null;
end
$function$;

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
  'privacy.session_visibility_restored.v1'
))
execute function intelligence.feed_inbox_tg();

-- ---------------------------------------------------------------------------
-- Forgetting her
-- ---------------------------------------------------------------------------

create function intelligence.forget_subject(p_person_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
begin
  perform access_control.open_contract_scope('assistant_inbox', p_person_id);
  delete from intelligence.inbox where subject_person_id = p_person_id;
  delete from intelligence.subject_state where person_id = p_person_id;
  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
end
$function$;

create function intelligence.forget_subject_tg()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
  perform intelligence.forget_subject(new.person_id);
  return null;
end
$function$;

create trigger trg_consents_after_withdrawal_forget
after update of ended_at on intelligence.consents
for each row
when (old.ended_at is null and new.end_reason = 'withdrawn')
execute function intelligence.forget_subject_tg();

-- Erasing an account ends by closing the person, whether or not a legal hold keeps the rest.
create function intelligence.forget_closed_person_tg()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
  perform intelligence.forget_subject(new.id);
  return null;
end
$function$;

create trigger trg_people_after_close_forget
after update of status on identity.people
for each row
when (new.status = 'closed' and old.status is distinct from new.status)
execute function intelligence.forget_closed_person_tg();

-- ---------------------------------------------------------------------------
-- Claiming a person
-- ---------------------------------------------------------------------------

create function intelligence.open_queue()
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
  if access_control.actor_kind() is distinct from 'assistant' then
    raise exception 'only the assistant works its inbox' using errcode = '42501';
  end if;
  perform access_control.open_contract_scope('assistant_queue', '00000000-0000-0000-0000-000000000000'::uuid);
end
$function$;

/*
 * The person who has waited longest, with every event of hers that is due, oldest first.
 * No row means there is nobody to look at.
 */
create function intelligence.claim_subject()
returns table (
  claim_id uuid,
  person_id uuid,
  timezone text,
  claimed_until timestamptz,
  events jsonb
)
language plpgsql
security definer
set search_path = pg_catalog
as $function$
#variable_conflict use_column
declare
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
  right_now timestamptz := clock_timestamp();
  taken uuid := extensions.uuid_generate_v7();
  held record;
  claimed integer;
begin
  perform intelligence.open_queue();

  while intelligence.exposure_level() <> 'off' loop
    select state.person_id, state.timezone into held
    from intelligence.subject_state as state
    join lateral (
      select min(waiting.occurred_at) as oldest, max(waiting.run_after) as quiet_at
      from intelligence.inbox as waiting
      where waiting.subject_person_id = state.person_id and waiting.settled_at is null
    ) as pending on pending.quiet_at <= right_now
    where state.claimed_until is null or state.claimed_until <= right_now
    order by pending.oldest, state.person_id
    limit 1
    for update of state skip locked;
    exit when not found;

    -- Its fifth attempt ended with the service that held it.
    update intelligence.inbox as spent
    set settled_at = clock_timestamp(), outcome = 'dead',
        last_error_code = coalesce(spent.last_error_code, 'claim_expired')
    where spent.subject_person_id = held.person_id
      and spent.settled_at is null and spent.attempt_count >= 5;

    update intelligence.inbox as due
    set attempt_count = due.attempt_count + 1, claim_id = taken
    where due.subject_person_id = held.person_id
      and due.settled_at is null and due.run_after <= right_now;
    get diagnostics claimed = row_count;

    update intelligence.subject_state as state
    set claim_id = case when claimed > 0 then taken end,
        claimed_until = case when claimed > 0 then right_now + interval '5 minutes' end
    where state.person_id = held.person_id;

    if claimed > 0 then
      return query
      select taken, held.person_id, held.timezone, right_now + interval '5 minutes',
             jsonb_agg(jsonb_build_object(
               'event_id', due.event_id, 'event_type', due.event_type,
               'occurred_at', due.occurred_at, 'attempt', due.attempt_count, 'payload', due.payload
             ) order by due.occurred_at, due.event_id)
      from intelligence.inbox as due
      where due.claim_id = taken and due.settled_at is null;
      exit;
    end if;
  end loop;

  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
end
$function$;

-- The person a claim still holds, locked. Null when it ended and somebody else may have her.
create function intelligence.claimed_subject(p_claim_id uuid)
returns uuid
language sql
volatile
security definer
set search_path = pg_catalog
as $function$
  select state.person_id from intelligence.subject_state as state
  where state.claim_id = p_claim_id
  for update
$function$;

-- Her events were evaluated together: the newest stands for them. Answers how many, or 0.
create function intelligence.settle_claim(p_claim_id uuid)
returns integer
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
  subject uuid;
  settled integer := 0;
begin
  perform intelligence.open_queue();
  subject := intelligence.claimed_subject(p_claim_id);
  if subject is not null then
    update intelligence.inbox as done
    set settled_at = clock_timestamp(),
        outcome = case when done.id = (
          select newest.id from intelligence.inbox as newest
          where newest.subject_person_id = subject and newest.claim_id = p_claim_id
            and newest.settled_at is null
          order by newest.occurred_at desc, newest.event_id desc limit 1
        ) then 'evaluated' else 'coalesced' end
    where done.subject_person_id = subject and done.claim_id = p_claim_id and done.settled_at is null;
    get diagnostics settled = row_count;
    update intelligence.subject_state set claim_id = null, claimed_until = null where person_id = subject;
  end if;
  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
  return settled;
end
$function$;

-- It could not be evaluated: 1, 2, 4 and 8 minutes more, and then dead. Answers how many died.
create function intelligence.release_claim(p_claim_id uuid, p_error_code text)
returns integer
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
  subject uuid;
  died integer := 0;
begin
  perform intelligence.open_queue();
  if p_error_code is null or p_error_code !~ '^[a-z][a-z0-9_]{1,63}$' then
    raise exception 'a released claim says why, with a code' using errcode = '22023';
  end if;
  subject := intelligence.claimed_subject(p_claim_id);
  if subject is not null then
    update intelligence.inbox as failed
    set last_error_code = p_error_code,
        claim_id = null,
        run_after = greatest(failed.run_after,
          clock_timestamp() + interval '1 minute' * power(2, failed.attempt_count - 1))
    where failed.subject_person_id = subject and failed.claim_id = p_claim_id and failed.settled_at is null
      and failed.attempt_count < 5;
    update intelligence.inbox as failed
    set last_error_code = p_error_code, settled_at = clock_timestamp(), outcome = 'dead'
    where failed.subject_person_id = subject and failed.claim_id = p_claim_id and failed.settled_at is null;
    get diagnostics died = row_count;
    update intelligence.subject_state set claim_id = null, claimed_until = null where person_id = subject;
  end if;
  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
  return died;
end
$function$;

-- What the alarms watch: how late the inbox runs, and what died in the last day.
create function intelligence.inbox_health()
returns table (pending integer, late_seconds integer, dead_last_day integer)
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
begin
  perform intelligence.open_queue();
  return query
  select
    (count(*) filter (where event.settled_at is null))::integer,
    coalesce(greatest(0, extract(epoch from clock_timestamp()
      - min(event.run_after) filter (where event.settled_at is null))), 0)::integer,
    (count(*) filter (where event.outcome = 'dead'))::integer
  from intelligence.inbox as event
  where event.settled_at is null
     or (event.outcome = 'dead' and event.settled_at > clock_timestamp() - interval '1 day');
  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
end
$function$;

do $owners$
declare
  routine text;
begin
  foreach routine in array array[
    'exposure_level()', 'event_subject(text, jsonb)', 'feed_inbox_tg()', 'forget_subject(uuid)',
    'forget_subject_tg()', 'forget_closed_person_tg()', 'open_queue()', 'claim_subject()', 'claimed_subject(uuid)',
    'settle_claim(uuid)', 'release_claim(uuid, text)', 'inbox_health()'
  ] loop
    execute format('alter function intelligence.%s owner to allfit_owner', routine);
    execute format('revoke all on function intelligence.%s from public, allfit_api', routine);
  end loop;
end
$owners$;

grant execute on function intelligence.claim_subject() to allfit_assistant;
grant execute on function intelligence.settle_claim(uuid) to allfit_assistant;
grant execute on function intelligence.release_claim(uuid, text) to allfit_assistant;
grant execute on function intelligence.inbox_health() to allfit_assistant;
