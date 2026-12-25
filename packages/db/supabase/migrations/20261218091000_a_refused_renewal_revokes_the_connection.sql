/*
 * ADR-048 choice 1: a renewal Mercado Pago refuses revokes the gym's connection.
 *
 * When the gateway refuses to renew a gym's tokens (revoked or invalid), those tokens will
 * never work again. The connection becomes `revoked`: no subscription can start through it,
 * the worker stops renewing it, and Studio asks the owner to connect again.
 *
 * - Only the worker calls `revoke_gateway_connection_from_gateway`, and only on the gateway's
 *   definite answer. An unreachable gateway never revokes anything.
 * - It only moves `active` to `revoked`. A second call converges and answers false.
 * - The row and its credentials stay: the charges it reported are still the gym's history.
 */

set lock_timeout = '5s';
set statement_timeout = '60s';

-- The worker may only turn an active connection into a revoked one, never back.
create policy gateway_connections_update_worker on payments.gateway_connections
  for update to allfit_owner
  using (access_control.actor_kind() = 'worker' and status = 'active')
  with check (access_control.actor_kind() = 'worker' and status = 'revoked');

-- True when it revoked; false when it was already revoked.
create function payments.revoke_gateway_connection_from_gateway(p_connection_id uuid)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
  if access_control.actor_kind() is distinct from 'worker' then
    raise exception 'only the worker revokes a connection on the gateway''s word'
      using errcode = '42501';
  end if;

  if not exists (
    select 1 from payments.gateway_connections as connection
    where connection.id = p_connection_id
  ) then
    raise exception 'connection not found' using errcode = 'P0002';
  end if;

  -- The status filter makes the change atomic: two runs cannot both revoke it.
  update payments.gateway_connections
  set status = 'revoked', revoked_at = clock_timestamp()
  where id = p_connection_id
    and status = 'active';

  return found;
end
$function$;

alter function payments.revoke_gateway_connection_from_gateway(uuid) owner to allfit_owner;
revoke all on function payments.revoke_gateway_connection_from_gateway(uuid) from public;
grant execute on function payments.revoke_gateway_connection_from_gateway(uuid) to allfit_api;
