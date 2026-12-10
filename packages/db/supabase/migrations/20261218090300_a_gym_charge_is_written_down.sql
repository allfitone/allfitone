/*
 * ADR-056 and data dictionary §13.5: what a gym's gateway reports it charged.
 *
 * Allfit never charges anybody. Mercado Pago charges the person on the gym's own account
 * and the worker, after re-reading the payment from the gateway, writes down what it
 * reported. So:
 *
 * - **Only the worker inserts**, through `payments.record_plan_charge_from_gateway`. The
 *   person and the gym are taken from the subscription, never from the notification.
 * - **The same payment reported twice is one row.** `UNIQUE (organization_id,
 *   external_payment_ref)` makes the webhook idempotent by construction; payment ids are
 *   only unique inside one gym's account.
 * - **A charge is never edited or erased.** The guard is statement-level on purpose: with
 *   forced RLS and no update policy a row-level trigger would never fire, and the
 *   statement would silently touch nothing instead of failing.
 * - **It reads like the subscription**: the person her own charges, the owner and admin of
 *   the gym (`manage_billing`) the gym's, the worker all of them to reconcile.
 * - No card data, ever: only the gateway's opaque payment reference.
 */

set lock_timeout = '5s';
set statement_timeout = '60s';

create table payments.payment_records (
  id uuid not null default extensions.uuid_generate_v7(),
  subscription_id uuid not null,
  person_id uuid not null,
  organization_id uuid not null,
  amount_minor bigint not null,
  currency_code text not null,
  result text not null,
  failure_code text,
  external_payment_ref text not null,
  occurred_at timestamptz not null,
  recorded_at timestamptz not null default clock_timestamp(),
  constraint pk_payment_records primary key (id),
  constraint uq_payment_records_external_ref unique (organization_id, external_payment_ref),
  constraint fk_payment_records_subscription foreign key (subscription_id, person_id, organization_id) references payments.plan_subscriptions(id, person_id, organization_id) on delete restrict,
  constraint ck_payment_records_external_ref check (char_length(btrim(external_payment_ref)) between 1 and 200),
  constraint ck_payment_records_amount check (amount_minor >= 0),
  constraint ck_payment_records_currency check (currency_code ~ '^[A-Z]{3}$'),
  constraint ck_payment_records_result check (result in ('succeeded', 'failed')),
  constraint ck_payment_records_failure check (result = 'failed' or failure_code is null),
  constraint ck_payment_records_failure_code check (failure_code is null or char_length(failure_code) between 1 and 200)
);

create index idx_payment_records_subscription
  on payments.payment_records (subscription_id, occurred_at desc);
create index idx_payment_records_person
  on payments.payment_records (person_id, occurred_at desc);

create function payments.payment_record_guard_tg()
returns trigger
language plpgsql
set search_path = pg_catalog
as $function$
begin
  raise exception '% is append-only', tg_table_name using errcode = '55000';
end
$function$;

create trigger trg_payment_records_append_only
before update or delete or truncate on payments.payment_records
for each statement execute function payments.payment_record_guard_tg();

alter table payments.payment_records enable row level security;
alter table payments.payment_records force row level security;

create policy payment_records_select_actor on payments.payment_records
  for select
  using (
    person_id = access_control.person()
    or (organization_id = access_control.org()
        and access_control.has_capability(organization_id, 'manage_billing'))
  );

create policy payment_records_select_worker on payments.payment_records
  for select
  using (access_control.actor_kind() = 'worker');

create policy payment_records_insert_worker on payments.payment_records
  for insert
  with check (access_control.actor_kind() = 'worker');

-- ---------------------------------------------------------------------------
-- The worker writes a charge down, once
-- ---------------------------------------------------------------------------

create function payments.record_plan_charge_from_gateway(
  p_subscription_id uuid,
  p_external_payment_ref text,
  p_amount_minor bigint,
  p_currency_code text,
  p_result text,
  p_failure_code text,
  p_occurred_at timestamptz
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  subject record;
  recorded_id uuid;
begin
  if access_control.actor_kind() <> 'worker' then
    raise exception 'only the worker writes down a charge' using errcode = '42501';
  end if;
  if nullif(btrim(p_external_payment_ref), '') is null
     or p_amount_minor is null or p_amount_minor < 0
     or p_currency_code is null or p_currency_code !~ '^[A-Z]{3}$'
     or p_result is null or p_result not in ('succeeded', 'failed')
     or (p_result = 'succeeded' and p_failure_code is not null)
     or p_occurred_at is null then
    raise exception 'a charge names its payment, amount, currency and result' using errcode = '22023';
  end if;

  select subscription.id, subscription.person_id, subscription.organization_id
    into subject
  from payments.plan_subscriptions as subscription
  where subscription.id = p_subscription_id;

  if subject.id is null then
    raise exception 'subscription not found' using errcode = 'P0002';
  end if;

  insert into payments.payment_records (
    subscription_id, person_id, organization_id, amount_minor, currency_code, result,
    failure_code, external_payment_ref, occurred_at
  ) values (
    subject.id, subject.person_id, subject.organization_id, p_amount_minor, p_currency_code,
    p_result, nullif(btrim(p_failure_code), ''), btrim(p_external_payment_ref), p_occurred_at
  )
  on conflict on constraint uq_payment_records_external_ref do nothing
  returning id into recorded_id;

  if recorded_id is null then
    return false;
  end if;

  perform system.enqueue_outbox_event(
    'payment_record',
    recorded_id,
    'payments.payment_recorded.v1',
    jsonb_build_object(
      'payment_record_id', recorded_id,
      'subscription_id', subject.id,
      'person_id', subject.person_id,
      'organization_id', subject.organization_id,
      'amount_minor', p_amount_minor,
      'currency_code', p_currency_code,
      'result', p_result,
      'occurred_at', p_occurred_at
    )
  );

  return true;
end
$function$;

-- ---------------------------------------------------------------------------
-- Ownership and grants
-- ---------------------------------------------------------------------------

alter table payments.payment_records owner to allfit_owner;
alter function payments.payment_record_guard_tg() owner to allfit_owner;
alter function payments.record_plan_charge_from_gateway(uuid, text, bigint, text, text, text, timestamptz)
  owner to allfit_owner;

revoke all on payments.payment_records from public, allfit_api;
revoke all on function payments.payment_record_guard_tg() from public;
revoke all on function payments.record_plan_charge_from_gateway(uuid, text, bigint, text, text, text, timestamptz)
  from public;

grant execute on function payments.record_plan_charge_from_gateway(uuid, text, bigint, text, text, text, timestamptz)
  to allfit_api;
