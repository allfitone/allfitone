/*
 * OP-PAY-001, ADR-056: before sending the owner to Mercado Pago, the API asks which connection
 * the tokens will be sealed for.
 *
 * The tokens are sealed for one connection id, and reconnecting the same account converges on
 * the live connection (`connect_gateway_account`). So the API seals for the live id when there
 * is one, and for a fresh id when there is none.
 *
 * - Only the owner of that gym (`connect_billing_account`) asks; an admin does not, though she
 *   manages billing, and nobody asks under another person's name.
 * - The answer is only an id: never the gateway account, never a token.
 */

set lock_timeout = '5s';
set statement_timeout = '60s';

create function payments.live_gateway_connection_for_owner(
  p_actor_person_id uuid,
  p_organization_id uuid
)
returns uuid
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
    raise exception 'only the owner connects the account' using errcode = '42501';
  end if;

  select connection.id
    into live_id
  from payments.gateway_connections as connection
  where connection.organization_id = p_organization_id
    and connection.status = 'active';

  return live_id;
end
$function$;

alter function payments.live_gateway_connection_for_owner(uuid, uuid) owner to allfit_owner;
revoke all on function payments.live_gateway_connection_for_owner(uuid, uuid) from public;
grant execute on function payments.live_gateway_connection_for_owner(uuid, uuid) to allfit_api;
