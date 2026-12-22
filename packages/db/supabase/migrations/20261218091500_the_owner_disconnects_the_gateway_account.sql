/*
 * OP-PAY-001, HU-STUDIO-073: the owner disconnects the gym's Mercado Pago account.
 *
 * - Only the owner of that gym (`connect_billing_account`, the capability that connects) does
 *   it; an admin does not, though she manages billing. Nobody acts under another person's name.
 * - It turns the live connection into `revoked`, with its date. True when it revoked; false
 *   when nothing was live, so a repeated request converges and changes nothing.
 * - The row and its sealed tokens stay as history: the charges reported through it are still
 *   the gym's. The worker reads tokens only of a live connection, so they are never used again.
 * - A revocation is announced once with `payments.gateway_disconnected.v1`, without the
 *   account or the tokens.
 */

set lock_timeout = '5s';
set statement_timeout = '60s';

create function payments.disconnect_gateway_account(
  p_actor_person_id uuid,
  p_organization_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  live_id uuid;
begin
  if access_control.actor_kind() is distinct from 'person'
     or access_control.person() is distinct from p_actor_person_id then
    raise exception 'person actor mismatch' using errcode = '42501';
  end if;

  perform set_config('app.actor_org_id', p_organization_id::text, true);

  if not access_control.has_capability(p_organization_id, 'connect_billing_account') then
    raise exception 'only the owner disconnects the account' using errcode = '42501';
  end if;

  -- The status filter makes the change atomic: two requests cannot both revoke it.
  update payments.gateway_connections
  set status = 'revoked', revoked_at = clock_timestamp()
  where organization_id = p_organization_id
    and status = 'active'
  returning id into live_id;

  if live_id is null then
    return false;
  end if;

  perform system.enqueue_outbox_event(
    'gateway_connection',
    live_id,
    'payments.gateway_disconnected.v1',
    jsonb_build_object(
      'connection_id', live_id,
      'organization_id', p_organization_id,
      'provider', 'mercado_pago',
      'disconnected_by_person_id', p_actor_person_id
    )
  );

  return true;
end
$function$;

alter function payments.disconnect_gateway_account(uuid, uuid) owner to allfit_owner;
revoke all on function payments.disconnect_gateway_account(uuid, uuid) from public;
grant execute on function payments.disconnect_gateway_account(uuid, uuid) to allfit_api;
