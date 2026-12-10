/*
 * OP-PAY-001, HU-STUDIO-073, ADR-048 choice 1: the owner connects the gym's Mercado Pago
 * account.
 *
 * The API exchanges the OAuth code, which reads from Mercado Pago and writes nothing there, and
 * seals the tokens with a key the database never holds (ADR-056). Then `connect_gateway_account`
 * writes the connection and its credentials row in one transaction: the gateway account id,
 * the sealed tokens and their expiry. Never a plain token.
 *
 * - Only the owner of that gym (`connect_billing_account`) connects; an admin does not, though
 *   she manages billing.
 * - The same account again converges on the live connection and keeps the newest tokens, since
 *   the API has just obtained fresher ones. The tokens are sealed for one connection, so a
 *   converging call must carry the live connection's id; another id is refused (40001) and the
 *   API seals again for the live one.
 * - Another account while one is active is a conflict (P0004). Two concurrent connections are
 *   stopped by `uidx_gateway_connections_active` (23505).
 * - After a revocation the owner connects again; the revoked row stays as history.
 * - A new connection is announced with `payments.gateway_connected.v1`, without the tokens.
 */

set lock_timeout = '5s';
set statement_timeout = '60s';

create function payments.connect_gateway_account(
  p_actor_person_id uuid,
  p_organization_id uuid,
  p_connection_id uuid,
  p_account_ref text,
  p_sealed_tokens text,
  p_expires_at timestamptz
)
returns table (connection_id uuid, created boolean)
language plpgsql
security definer
set search_path = pg_catalog
as $function$
#variable_conflict use_column
declare
  live record;
  clean_account text := btrim(p_account_ref);
  clean_sealed text := btrim(p_sealed_tokens);
begin
  if access_control.actor_kind() is distinct from 'person'
     or access_control.person() is distinct from p_actor_person_id then
    raise exception 'person actor mismatch' using errcode = '42501';
  end if;

  perform set_config('app.actor_org_id', p_organization_id::text, true);

  if not access_control.has_capability(p_organization_id, 'connect_billing_account') then
    raise exception 'only the owner connects the account' using errcode = '42501';
  end if;

  if p_connection_id is null or coalesce(clean_account, '') = ''
     or coalesce(clean_sealed, '') = '' then
    raise exception 'a connection needs its id, account and sealed tokens'
      using errcode = '22023';
  end if;
  if p_expires_at is null or p_expires_at <= clock_timestamp() then
    raise exception 'connected tokens expire in the future' using errcode = '22023';
  end if;

  select connection.id, credential.external_account_ref
    into live
  from payments.gateway_connections as connection
  join payments.gateway_credentials as credential
    on credential.connection_id = connection.id
   and credential.organization_id = connection.organization_id
  where connection.organization_id = p_organization_id
    and connection.status = 'active'
  for update of connection;

  if live.id is not null then
    if live.external_account_ref is distinct from clean_account then
      raise exception 'the gym already has another active account' using errcode = 'P0004';
    end if;
    -- The envelope opens only for the connection it was sealed for; the API seals again.
    if live.id is distinct from p_connection_id then
      raise exception 'the tokens were sealed for another connection' using errcode = '40001';
    end if;
    -- Same account: keep the tokens the API just obtained.
    update payments.gateway_credentials as credential
    set sealed_tokens = clean_sealed,
        tokens_expire_at = p_expires_at
    where credential.connection_id = live.id;
    return query select live.id, false;
    return;
  end if;

  insert into payments.gateway_connections (id, organization_id, provider, status)
  values (p_connection_id, p_organization_id, 'mercado_pago', 'active');

  insert into payments.gateway_credentials
    (connection_id, organization_id, external_account_ref, sealed_tokens, tokens_expire_at)
  values (p_connection_id, p_organization_id, clean_account, clean_sealed, p_expires_at);

  perform system.enqueue_outbox_event(
    'gateway_connection',
    p_connection_id,
    'payments.gateway_connected.v1',
    jsonb_build_object(
      'connection_id', p_connection_id,
      'organization_id', p_organization_id,
      'provider', 'mercado_pago',
      'connected_by_person_id', p_actor_person_id
    )
  );

  return query select p_connection_id, true;
end
$function$;

alter function payments.connect_gateway_account(uuid, uuid, uuid, text, text, timestamptz)
  owner to allfit_owner;
revoke all on function payments.connect_gateway_account(uuid, uuid, uuid, text, text, timestamptz)
  from public;
grant execute on function payments.connect_gateway_account(uuid, uuid, uuid, text, text, timestamptz)
  to allfit_api;
