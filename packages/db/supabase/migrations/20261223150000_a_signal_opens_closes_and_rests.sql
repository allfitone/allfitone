-- Signals of a person open, close and rest (ADR-057, decision 3; TECH-346, TECH-343).
--
-- The rules said what holds for somebody at an instant and the census counted it. This keeps
-- it for who consented, and only while the assistant is let out:
--
--   · **It opens once.** The key is person, kind and subject. While it is open the numbers
--     follow what is measured, and once it was told they stay as they were told.
--   · **It closes by itself** when the rule stops holding, and rests fourteen days after it
--     was told before the same thing opens again.
--   · **Two ways in.** Ten minutes after her last event, by the claim of her inbox; and when
--     her local day ends, because what stops happening writes no event.
--   · **One at a time.** Both ways take her lock, so two copies of the service never measure
--     her at once, and then the lock of her consent, so what opens while she withdraws it
--     waits and finds none. Withdrawing it or closing her account deletes her signals.
--   · **One failure is one person.** Somebody whose data cannot be read is left for her next
--     day, or for the retries of the inbox, and the rest go on. The census learns the same:
--     a single time zone that does not exist would have stopped it for everybody.
--
-- What is told, to whom and why not, arrives with the gate. Nobody reads `signals` yet.

set lock_timeout = '5s';
set statement_timeout = '60s';

create table intelligence.signals (
  id uuid not null default extensions.uuid_generate_v7(),
  subject_person_id uuid not null,
  kind text not null,
  -- What it is about: her training, her nutrition, or one movement or assignment.
  subject_kind text not null,
  subject_id uuid,
  -- The version of the rule that opened it.
  rule_version smallint not null,
  -- The numbers that justify it, in kilograms.
  evidence jsonb not null,
  opened_at timestamptz not null default clock_timestamp(),
  measured_at timestamptz not null default clock_timestamp(),
  delivered_at timestamptz,
  closed_at timestamptz,
  constraint pk_signals primary key (id),
  constraint fk_signals_subject foreign key (subject_person_id) references identity.people (id) on delete cascade,
  constraint ck_signals_kind check (kind in (
    'missed-sessions', 'stalled-progress', 'performance-drop', 'progress', 'nutrition-gap', 'plan-ending')),
  constraint ck_signals_subject check (
    subject_kind in ('training', 'nutrition', 'movement', 'assignment')
    and (subject_id is null) = (subject_kind in ('training', 'nutrition'))),
  constraint ck_signals_rule_version check (rule_version > 0),
  constraint ck_signals_evidence check (jsonb_typeof(evidence) = 'object'),
  constraint ck_signals_order check (
    measured_at >= opened_at and closed_at >= opened_at and delivered_at >= opened_at)
);

create unique index uidx_signals_open on intelligence.signals (subject_person_id, kind, subject_kind, subject_id)
  nulls not distinct where closed_at is null;
create index idx_signals_subject on intelligence.signals (subject_person_id);
create index idx_signals_closed on intelligence.signals (closed_at) where closed_at is not null;

comment on table intelligence.signals is
  'What a rule found about a person who consented. Open while it holds; kept twelve months after.';

-- The last of her local days that was looked at.
alter table intelligence.subject_state add column swept_on date;

alter table intelligence.signals owner to allfit_owner;
alter table intelligence.signals enable row level security;
alter table intelligence.signals force row level security;
revoke all on intelligence.signals from public, allfit_api;

create policy signals_all_contract on intelligence.signals
  for all to allfit_owner
  using (subject_person_id = (select access_control.contract_scope('assistant_signals')::uuid)
         or subject_person_id = (select access_control.contract_scope('assistant_inbox')::uuid)
         or (select access_control.contract_scope('assistant_queue')) is not null)
  with check (subject_person_id = (select access_control.contract_scope('assistant_signals')::uuid));

-- Whose day ended is asked of everybody who consented.
create policy consents_select_queue on intelligence.consents
  for select to allfit_owner
  using ((select access_control.contract_scope('assistant_queue')) is not null);

-- ---------------------------------------------------------------------------
-- Measuring her
-- ---------------------------------------------------------------------------

-- Her day where she is. A zone that does not exist reads as UTC.
create function intelligence.local_day(p_timezone text, p_now timestamptz)
returns date
language plpgsql
stable
set search_path = pg_catalog
as $function$
begin
  return (p_now at time zone coalesce(p_timezone, 'UTC'))::date;
exception when invalid_parameter_value then
  return (p_now at time zone 'UTC')::date;
end
$function$;

/*
 * Holds her until the transaction ends, and says whether her consent is in force. The order
 * is the one of whoever feeds her inbox: her row, then her consent.
 */
create function intelligence.hold_subject(p_person_id uuid)
returns boolean
language plpgsql
volatile
set search_path = pg_catalog
as $function$
declare
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
  consented boolean;
begin
  perform from identity.people as person
  where person.id = p_person_id and person.status <> 'closed'
  for key share;
  if not found or exists (
    select 1 from privacy.account_erasures as erasure where erasure.person_id = p_person_id
  ) then
    return false;
  end if;
  perform pg_advisory_xact_lock_shared(hashtextextended('intelligence.consents:' || p_person_id::text, 0));
  perform access_control.open_contract_scope('assistant_inbox', p_person_id);
  consented := exists (
    select 1 from intelligence.consents as consent
    where consent.person_id = p_person_id and consent.ended_at is null);
  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
  return consented;
end
$function$;

/*
 * Leaves her signals as the rules say at that instant. The caller holds her lock and knows
 * she consented.
 */
create function intelligence.refresh_signals(p_person_id uuid, p_now timestamptz, out opened integer, out closed integer)
language plpgsql
volatile
set search_path = pg_catalog
as $function$
declare
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
begin
  perform access_control.open_contract_scope('assistant_signals', p_person_id);

  with holding as materialized (
    select found.kind, found.subject_kind, found.subject_id, found.evidence
    from intelligence.signals_of(p_person_id, p_now) as found
  ),
  ended as (
    update intelligence.signals as signal
    set closed_at = greatest(p_now, signal.opened_at)
    where signal.subject_person_id = p_person_id and signal.closed_at is null
      and not exists (
        select 1 from holding
        where holding.kind = signal.kind and holding.subject_kind = signal.subject_kind
          and holding.subject_id is not distinct from signal.subject_id)
    returning 1
  ),
  followed as (
    update intelligence.signals as signal
    set evidence = holding.evidence, measured_at = greatest(p_now, signal.opened_at)
    from holding
    where signal.subject_person_id = p_person_id and signal.closed_at is null and signal.delivered_at is null
      and holding.kind = signal.kind and holding.subject_kind = signal.subject_kind
      and holding.subject_id is not distinct from signal.subject_id
  ),
  begun as (
    insert into intelligence.signals (
      subject_person_id, kind, subject_kind, subject_id, rule_version, evidence, opened_at, measured_at)
    select p_person_id, holding.kind, holding.subject_kind, holding.subject_id,
           (select max(rule.version) from intelligence.signal_rules as rule where rule.kind = holding.kind),
           holding.evidence, p_now, p_now
    from holding
    where not exists (
      select 1 from intelligence.signals as known
      where known.subject_person_id = p_person_id
        and known.kind = holding.kind and known.subject_kind = holding.subject_kind
        and known.subject_id is not distinct from holding.subject_id
        and (known.closed_at is null or known.delivered_at > p_now - interval '14 days'))
    returning 1
  )
  select (select count(*) from begun), (select count(*) from ended) into opened, closed;

  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
end
$function$;

-- ---------------------------------------------------------------------------
-- What the service asks for
-- ---------------------------------------------------------------------------

/*
 * Measures the person of a claim. No row means the claim is no longer held: somebody else
 * may have her, and there is nothing to settle.
 */
create function intelligence.evaluate_claim(p_claim_id uuid)
returns table (opened integer, closed integer)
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
  subject uuid;
  measured record;
begin
  perform intelligence.open_queue();
  select state.person_id into subject from intelligence.subject_state as state where state.claim_id = p_claim_id;
  if subject is not null then
    perform pg_advisory_xact_lock(hashtextextended('intelligence.signals:' || subject::text, 0));
    -- Her row last: withdrawing takes her consent and then her row.
    if intelligence.hold_subject(subject) and intelligence.claimed_subject(p_claim_id) is not null then
      select * into measured from intelligence.refresh_signals(subject, clock_timestamp());
      return query select measured.opened, measured.closed;
    end if;
  end if;
  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
end
$function$;

/*
 * Measures one person whose local day ended since she was last looked at. No row means
 * nobody is left. With `failed`, it answers why she could not be measured.
 */
create function intelligence.sweep_next()
returns table (opened integer, closed integer, failed text)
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
    failed := null;
    zone := null;
    begin
      perform access_control.open_contract_scope('assistant_signals', subject);
      zone := intelligence.person_timezone(subject, right_now);
      select * into measured from intelligence.refresh_signals(subject, right_now);
      opened := measured.opened;
      closed := measured.closed;
    exception when others then
      -- She waits for her next day. Trying again now would stop everybody after her.
      failed := sqlstate;
    end;

    perform intelligence.open_queue();
    insert into intelligence.subject_state as state (person_id, timezone, swept_on)
    values (subject, zone, intelligence.local_day(zone, right_now))
    on conflict (person_id) do update
    set timezone = coalesce(state.timezone, excluded.timezone),
        swept_on = intelligence.local_day(coalesce(state.timezone, excluded.timezone), right_now);
    return next;
    exit;
  end loop;

  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
end
$function$;

-- What was settled a month ago and what closed a year ago. Answers how many rows went.
create function intelligence.purge()
returns integer
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $function$
declare
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
  heard integer;
  told integer;
begin
  perform intelligence.open_queue();
  delete from intelligence.inbox where settled_at < clock_timestamp() - interval '30 days';
  get diagnostics heard = row_count;
  delete from intelligence.signals where closed_at < clock_timestamp() - interval '12 months';
  get diagnostics told = row_count;
  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
  return heard + told;
end
$function$;

-- As it was, and her signals. Her row goes first, which is what a claim takes first.
create or replace function intelligence.forget_subject(p_person_id uuid)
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
  delete from intelligence.subject_state where person_id = p_person_id;
  delete from intelligence.inbox where subject_person_id = p_person_id;
  delete from intelligence.signals where subject_person_id = p_person_id;
  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
end
$function$;

-- ---------------------------------------------------------------------------
-- The census goes on without who cannot be read
-- ---------------------------------------------------------------------------

alter table intelligence.signal_census add column people_unread integer not null default 0
  constraint ck_signal_census_people_unread check (people_unread >= 0);
comment on column intelligence.signal_census.people_unread is
  'People whose data could not be read, and who are in none of the other figures.';

create or replace function intelligence.take_census()
returns integer
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $function$
declare
  today date := (clock_timestamp() at time zone 'America/Bogota')::date;
  days date[];
  subject uuid;
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
begin
  if access_control.actor_kind() is distinct from 'assistant' then
    raise exception 'only the assistant takes its census' using errcode = '42501';
  end if;
  if not pg_try_advisory_xact_lock(hashtextextended('intelligence.signal_census', 0)) then
    return 0;
  end if;

  select array_agg(today - back order by back desc) into days
  from generate_series(1, 14) as back
  where not exists (select 1 from intelligence.signal_census as taken where taken.census_on = today - back);
  if days is null then
    return 0;
  end if;

  insert into intelligence.signal_census (census_on, kind, rule_version)
  select counted.day, rule.kind, rule.version
  from unnest(days) as counted(day)
  cross join (
    select published.kind, max(published.version) as version
    from intelligence.signal_rules as published group by published.kind
    union all select 'any', 0
  ) as rule;

  for subject in
    select person.id from identity.people as person where person.status = 'active' order by person.id
  loop
    begin
      perform access_control.open_contract_scope('assistant_signals', subject);
      continue when payments.resolve_pro(subject) ->> 'effective_source' = 'free';

      -- A week before the first day, so that each knows what already held.
      with instant as (
        select day.moment::date as day,
               (day.moment::date + 1)::timestamp at time zone 'America/Bogota' as ends_at
        from generate_series(days[1] - 7, days[array_upper(days, 1)], interval '1 day') as day(moment)
      ),
      holding as materialized (
        select instant.day, signal.kind, signal.subject_kind, signal.subject_id
        from instant cross join lateral intelligence.signals_of(subject, instant.ends_at) as signal
      ),
      opened as (
        select holding.day, holding.kind
        from holding
        where holding.day > days[1] - 7
          and not exists (
            select 1 from holding as before
            where before.day = holding.day - 1 and before.kind = holding.kind
              and before.subject_kind = holding.subject_kind
              and before.subject_id is not distinct from holding.subject_id)
      ),
      counted as (
        select census.census_on, census.kind,
               exists (select 1 from holding
                       where holding.day = census.census_on and census.kind in (holding.kind, 'any')) as is_open,
               (select count(*) from opened
                where opened.day = census.census_on and census.kind in (opened.kind, 'any'))::integer as day_count,
               (select count(*) from opened
                where opened.day between census.census_on - 6 and census.census_on
                  and census.kind in (opened.kind, 'any'))::integer as week_count,
               exists (select 1 from execution.executed_sessions as session
                       where session.person_id = subject
                         and session.started_at >= (census.census_on - 27)::timestamp at time zone 'America/Bogota'
                         and session.started_at < (census.census_on + 1)::timestamp at time zone 'America/Bogota')
                 or exists (select 1 from nutrition.meals as meal
                            where meal.person_id = subject
                              and meal.local_date between census.census_on - 27 and census.census_on) as is_active
        from intelligence.signal_census as census
        where census.census_on = any (days)
      )
      update intelligence.signal_census as census
      set people_evaluated = census.people_evaluated + 1,
          people_active = census.people_active + counted.is_active::integer,
          people_open = census.people_open + counted.is_open::integer,
          signals_opened = census.signals_opened + counted.day_count,
          signals_opened_week = census.signals_opened_week + counted.week_count,
          people_opened_week = census.people_opened_week + (counted.week_count > 0)::integer,
          most_opened_week = greatest(census.most_opened_week, counted.week_count)
      from counted
      where census.census_on = counted.census_on and census.kind = counted.kind;
    exception when others then
      -- Something of hers cannot be read, as a time zone that does not exist. The rest go on.
      update intelligence.signal_census as census
      set people_unread = census.people_unread + 1
      where census.census_on = any (days);
    end;
  end loop;

  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
  return cardinality(days);
end
$function$;

do $owners$
declare
  routine text;
begin
  foreach routine in array array[
    'local_day(text, timestamptz)', 'hold_subject(uuid)', 'refresh_signals(uuid, timestamptz)',
    'evaluate_claim(uuid)', 'sweep_next()', 'purge()'
  ] loop
    execute format('alter function intelligence.%s owner to allfit_owner', routine);
    execute format('revoke all on function intelligence.%s from public, allfit_api', routine);
  end loop;
end
$owners$;

grant execute on function intelligence.evaluate_claim(uuid) to allfit_assistant;
grant execute on function intelligence.sweep_next() to allfit_assistant;
grant execute on function intelligence.purge() to allfit_assistant;
