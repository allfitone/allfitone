/*
 * ADR-048 choice 7 and OP-PAY-016: the inbox of gateway notifications.
 *
 * A Mercado Pago notification is a hint, never a fact. The webhook verifies its signature
 * and only writes it down here; the worker later reads the resource back from Mercado Pago
 * with that gym's token and records what it read. So the inbox keeps the notification's id,
 * topic, the resource it points at, the account it came from and the hash of its body, and
 * never the body itself.
 *
 * - **Once per notification.** `UNIQUE (provider, notification_id)`; a repeat with a
 *   different body is refused, because one id never carries two contents.
 * - **The gym comes from an active connection**, matched by the account the notification
 *   names. An unknown or disconnected account is kept as `ignored`, with no gym, and goes
 *   nowhere.
 * - **Handed to the worker through the outbox**, which already brings retries, `SKIP
 *   LOCKED` and dead letters. Each new notification enqueues one event; a repeat none.
 * - **Settled once.** `received` moves to `processed` or `unconfirmed` and stays there.
 * - **Only the worker reads or writes it**, and nothing erases it. The delete guard is
 *   statement-level: with forced RLS and no delete policy a row trigger would never fire.
 */

set lock_timeout = '5s';
set statement_timeout = '60s';

create table payments.gateway_notifications (
  id uuid not null default extensions.uuid_generate_v7(),
  provider text not null,
  notification_id text not null,
  topic text not null,
  resource_ref text not null,
  external_account_ref text not null,
  organization_id uuid,
  payload_hash bytea not null,
  status text not null,
  outcome_code text,
  received_at timestamptz not null default clock_timestamp(),
  settled_at timestamptz,
  constraint pk_gateway_notifications primary key (id),
  constraint uq_gateway_notifications_notification unique (provider, notification_id),
  constraint fk_gateway_notifications_organization foreign key (organization_id) references organizations.organizations(id) on delete restrict,
  constraint ck_gateway_notifications_provider check (provider in ('mercado_pago')),
  constraint ck_gateway_notifications_notification check (char_length(btrim(notification_id)) between 1 and 200),
  constraint ck_gateway_notifications_topic check (topic in ('subscription_preapproval', 'subscription_authorized_payment', 'payment', 'mp-connect')),
  constraint ck_gateway_notifications_resource check (char_length(btrim(resource_ref)) between 1 and 200),
  constraint ck_gateway_notifications_account check (char_length(btrim(external_account_ref)) between 1 and 200),
  constraint ck_gateway_notifications_hash check (octet_length(payload_hash) = 32),
  constraint ck_gateway_notifications_status check (status in ('received', 'ignored', 'processed', 'unconfirmed')),
  constraint ck_gateway_notifications_gym check ((organization_id is null) = (status = 'ignored')),
  constraint ck_gateway_notifications_settled check ((settled_at is null) = (status = 'received')),
  constraint ck_gateway_notifications_outcome check (outcome_code is null or (status = 'unconfirmed' and char_length(outcome_code) between 1 and 200))
);

create index idx_gateway_notifications_resource
  on payments.gateway_notifications (organization_id, resource_ref);
create index idx_gateway_notifications_pending
  on payments.gateway_notifications (received_at) where status = 'received';

create function payments.gateway_notification_erase_guard_tg()
returns trigger
language plpgsql
set search_path = pg_catalog
as $function$
begin
  raise exception '% is never erased', tg_table_name using errcode = '55000';
end
$function$;

create trigger trg_gateway_notifications_never_erased
before delete or truncate on payments.gateway_notifications
for each statement execute function payments.gateway_notification_erase_guard_tg();

-- Only the settlement moves: what arrived, and from where, never changes.
create function payments.gateway_notification_settle_guard_tg()
returns trigger
language plpgsql
set search_path = pg_catalog
as $function$
begin
  if old.status <> 'received'
     or (new.id, new.provider, new.notification_id, new.topic, new.resource_ref,
         new.external_account_ref, new.organization_id, new.payload_hash, new.received_at)
        is distinct from
        (old.id, old.provider, old.notification_id, old.topic, old.resource_ref,
         old.external_account_ref, old.organization_id, old.payload_hash, old.received_at) then
    raise exception 'a gateway notification is settled once and otherwise never changes'
      using errcode = '55000';
  end if;
  return new;
end
$function$;

create trigger trg_gateway_notifications_settle_once
before update on payments.gateway_notifications
for each row execute function payments.gateway_notification_settle_guard_tg();

alter table payments.gateway_notifications enable row level security;
alter table payments.gateway_notifications force row level security;

create policy gateway_notifications_select_worker on payments.gateway_notifications
  for select
  using (access_control.actor_kind() = 'worker');

create policy gateway_notifications_insert_worker on payments.gateway_notifications
  for insert
  with check (access_control.actor_kind() = 'worker');

create policy gateway_notifications_update_worker on payments.gateway_notifications
  for update
  using (access_control.actor_kind() = 'worker')
  with check (access_control.actor_kind() = 'worker');

-- ---------------------------------------------------------------------------
-- The webhook writes a verified notification down
-- ---------------------------------------------------------------------------

create function payments.receive_gateway_notification(
  p_provider text,
  p_notification_id text,
  p_topic text,
  p_resource_ref text,
  p_external_account_ref text,
  p_payload_hash bytea
)
returns text
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  gym uuid;
  received_id uuid;
  earlier_hash bytea;
begin
  if access_control.actor_kind() <> 'worker' then
    raise exception 'only the gateway webhook writes a notification down' using errcode = '42501';
  end if;
  if p_provider is distinct from 'mercado_pago'
     or nullif(btrim(p_notification_id), '') is null
     or p_topic is null
     or p_topic not in ('subscription_preapproval', 'subscription_authorized_payment', 'payment', 'mp-connect')
     or nullif(btrim(p_resource_ref), '') is null
     or nullif(btrim(p_external_account_ref), '') is null
     or octet_length(p_payload_hash) is distinct from 32 then
    raise exception 'a notification names its provider, id, topic, resource, account and hash'
      using errcode = '22023';
  end if;

  select connection.organization_id
    into gym
  from payments.gateway_credentials as credential
  join payments.gateway_connections as connection
    on connection.id = credential.connection_id
   and connection.organization_id = credential.organization_id
  where credential.external_account_ref = btrim(p_external_account_ref)
    and connection.provider = p_provider
    and connection.status = 'active';

  insert into payments.gateway_notifications (
    provider, notification_id, topic, resource_ref, external_account_ref, organization_id,
    payload_hash, status, settled_at
  ) values (
    p_provider, btrim(p_notification_id), p_topic, btrim(p_resource_ref),
    btrim(p_external_account_ref), gym, p_payload_hash,
    case when gym is null then 'ignored' else 'received' end,
    case when gym is null then clock_timestamp() end
  )
  on conflict on constraint uq_gateway_notifications_notification do nothing
  returning id into received_id;

  if received_id is null then
    select notification.payload_hash into earlier_hash
    from payments.gateway_notifications as notification
    where notification.provider = p_provider
      and notification.notification_id = btrim(p_notification_id);
    if earlier_hash <> p_payload_hash then
      raise exception 'one notification id never carries two contents' using errcode = '23505';
    end if;
    return 'replayed';
  end if;

  if gym is null then
    return 'ignored';
  end if;

  perform system.enqueue_outbox_event(
    'gateway_notification',
    received_id,
    'payments.gateway_notification_received.v1',
    jsonb_build_object(
      'gateway_notification_id', received_id,
      'provider', p_provider,
      'organization_id', gym,
      'topic', p_topic,
      'resource_ref', btrim(p_resource_ref)
    )
  );

  return 'received';
end
$function$;

-- ---------------------------------------------------------------------------
-- The worker settles what it did with it
-- ---------------------------------------------------------------------------

create function payments.settle_gateway_notification(
  p_notification_id uuid,
  p_outcome text,
  p_outcome_code text
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  current_status text;
begin
  if access_control.actor_kind() <> 'worker' then
    raise exception 'only the worker settles a notification' using errcode = '42501';
  end if;
  if p_outcome is null or p_outcome not in ('processed', 'unconfirmed')
     or (p_outcome = 'processed' and p_outcome_code is not null) then
    raise exception 'a notification is processed or unconfirmed' using errcode = '22023';
  end if;

  select notification.status into current_status
  from payments.gateway_notifications as notification
  where notification.id = p_notification_id
  for update;

  if current_status is null then
    raise exception 'notification not found' using errcode = 'P0002';
  end if;
  if current_status = p_outcome then
    return false;
  end if;
  if current_status <> 'received' then
    raise exception 'a notification is settled once' using errcode = 'P0004';
  end if;

  update payments.gateway_notifications
  set status = p_outcome,
      outcome_code = nullif(btrim(p_outcome_code), ''),
      settled_at = clock_timestamp()
  where id = p_notification_id;

  return true;
end
$function$;

-- ---------------------------------------------------------------------------
-- Ownership and grants
-- ---------------------------------------------------------------------------

alter table payments.gateway_notifications owner to allfit_owner;
alter function payments.gateway_notification_erase_guard_tg() owner to allfit_owner;
alter function payments.gateway_notification_settle_guard_tg() owner to allfit_owner;
alter function payments.receive_gateway_notification(text, text, text, text, text, bytea)
  owner to allfit_owner;
alter function payments.settle_gateway_notification(uuid, text, text) owner to allfit_owner;

revoke all on payments.gateway_notifications from public, allfit_api;
revoke all on function payments.gateway_notification_erase_guard_tg() from public;
revoke all on function payments.gateway_notification_settle_guard_tg() from public;
revoke all on function payments.receive_gateway_notification(text, text, text, text, text, bytea)
  from public;
revoke all on function payments.settle_gateway_notification(uuid, text, text) from public;

grant execute on function payments.receive_gateway_notification(text, text, text, text, text, bytea)
  to allfit_api;
grant execute on function payments.settle_gateway_notification(uuid, text, text) to allfit_api;
