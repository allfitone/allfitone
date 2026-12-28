-- A visitor writes to Allfit One from the contact page of www.allfit.one (`OP-CT-001`).
--
-- **The message only passes through.** It is written here so it cannot be lost between the
-- API that takes it and the worker that emails it to the team, and it is deleted once the
-- email is out: from then on it lives in the team's inbox and nowhere else. One whose email
-- never went out stays, so it can still be read and answered.
--
-- **A visitor is not a person.** There is no account and no actor a row policy could admit,
-- so the runtime role holds no privilege on the tables and reaches them only through the
-- functions below, exactly as the waitlist does.
--
-- **The connection is kept as a keyed hash**, computed by the API with a key the database
-- never sees. It limits repeated messages, for an hour, and is not stored with the message.

set lock_timeout = '5s';
set statement_timeout = '60s';

create schema if not exists contact authorization allfit_owner;

revoke all on schema contact from public;
grant usage on schema contact to allfit_api;

create table contact.messages (
  id uuid not null default extensions.uuid_generate_v7(),
  name text not null,
  email text not null,
  body text not null,
  language text not null,
  consent_accepted_at timestamptz not null default clock_timestamp(),
  constraint pk_messages primary key (id),
  constraint ck_messages_name check (
    name = btrim(name) and char_length(name) between 1 and 80 and name !~ '[[:cntrl:]]'
  ),
  constraint ck_messages_email check (
    char_length(email) between 3 and 254 and email ~ '^[^@[:space:]]+@[^@[:space:]]+$'
  ),
  constraint ck_messages_body check (char_length(body) between 1 and 4000 and body ~ '[^[:space:]]'),
  constraint ck_messages_language check (language in ('es', 'en'))
);

create table contact.rate_windows (
  connection_hash bytea not null,
  attempt_count integer not null,
  expires_at timestamptz not null,
  constraint pk_rate_windows primary key (connection_hash),
  constraint ck_rate_windows_hash check (octet_length(connection_hash) = 32),
  constraint ck_rate_windows_count check (attempt_count > 0)
);

create index idx_rate_windows_expiry
  on contact.rate_windows (expires_at);

alter table contact.messages owner to allfit_owner;
alter table contact.rate_windows owner to allfit_owner;

alter table contact.messages enable row level security;
alter table contact.messages force row level security;
alter table contact.rate_windows enable row level security;
alter table contact.rate_windows force row level security;

create policy messages_all_owner on contact.messages
  for all to allfit_owner using (true) with check (true);
create policy rate_windows_all_owner on contact.rate_windows
  for all to allfit_owner using (true) with check (true);

revoke all on contact.messages from public, allfit_api;
revoke all on contact.rate_windows from public, allfit_api;

-- ---------------------------------------------------------------------------
-- OP-CT-001 — write to the team
-- ---------------------------------------------------------------------------

-- Five messages an hour from one connection. It answers instead of raising when there are
-- more, so the attempt stays counted.
create or replace function contact.submit_message(
  p_name text,
  p_email text,
  p_body text,
  p_language text,
  p_consent boolean,
  p_connection_hash bytea
)
returns text
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  observed_at timestamptz := clock_timestamp();
  attempts integer;
  created_id uuid;
begin
  -- No authorization, no data (Law 1581): this is checked before anything is written.
  if p_consent is not true then
    raise exception 'a contact message needs the data authorization' using errcode = '22023';
  end if;
  if p_name is null
     or p_email is null
     or p_body is null
     or p_language is null
     or octet_length(p_connection_hash) is distinct from 32 then
    raise exception 'invalid contact message' using errcode = '22023';
  end if;

  delete from contact.rate_windows as stale
  where stale.expires_at <= observed_at;

  insert into contact.rate_windows as rate_window (connection_hash, attempt_count, expires_at)
  values (p_connection_hash, 1, observed_at + interval '1 hour')
  on conflict (connection_hash) do update
  set attempt_count = rate_window.attempt_count + 1
  returning rate_window.attempt_count into attempts;
  if attempts > 5 then
    return 'rate_limited';
  end if;

  insert into contact.messages (name, email, body, language)
  values (btrim(p_name), btrim(p_email), p_body, p_language)
  returning id into created_id;

  perform system.enqueue_outbox_event(
    'contact_message', created_id, 'contact.message_received.v1', '{}'::jsonb
  );
  return 'accepted';
end
$function$;

-- ---------------------------------------------------------------------------
-- Delivery — what the worker needs to email a message, and the end of it
-- ---------------------------------------------------------------------------

create or replace function contact.prepare_message_delivery(p_event_id uuid)
returns table (
  delivery_state text,
  sender_name text,
  sender_email text,
  body text,
  language text
)
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
  if access_control.actor_kind() <> 'worker' then
    raise exception 'worker actor required' using errcode = '42501';
  end if;

  return query
  select 'ready'::text, message.name, message.email, message.body, message.language
  from system.outbox_events as outbox
  join contact.messages as message on message.id = outbox.aggregate_id
  where outbox.id = p_event_id
    and outbox.event_type = 'contact.message_received.v1';

  -- Already emailed and deleted: an earlier delivery whose acknowledgement was lost.
  if not found then
    return query select 'skipped'::text, null::text, null::text, null::text, null::text;
  end if;
end
$function$;

create or replace function contact.forget_delivered_message(p_event_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
  if access_control.actor_kind() <> 'worker' then
    raise exception 'worker actor required' using errcode = '42501';
  end if;

  delete from contact.messages as message
  using system.outbox_events as outbox
  where outbox.id = p_event_id
    and outbox.event_type = 'contact.message_received.v1'
    and message.id = outbox.aggregate_id;
end
$function$;

alter function contact.submit_message(text, text, text, text, boolean, bytea) owner to allfit_owner;
alter function contact.prepare_message_delivery(uuid) owner to allfit_owner;
alter function contact.forget_delivered_message(uuid) owner to allfit_owner;

revoke all on function contact.submit_message(text, text, text, text, boolean, bytea) from public;
revoke all on function contact.prepare_message_delivery(uuid) from public;
revoke all on function contact.forget_delivered_message(uuid) from public;

grant execute on function contact.submit_message(text, text, text, text, boolean, bytea) to allfit_api;
grant execute on function contact.prepare_message_delivery(uuid) to allfit_api;
grant execute on function contact.forget_delivered_message(uuid) to allfit_api;
