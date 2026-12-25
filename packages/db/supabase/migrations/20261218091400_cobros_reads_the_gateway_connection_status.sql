/*
 * OP-PAY-001, HU-STUDIO-073: Cobros reads whether the gym's Mercado Pago account is connected.
 *
 * Studio shows the connected state and warns before publishing an in-person price when nobody
 * could pay it. Both need the fact, and only the fact.
 *
 * - Read by `manage_billing` (owner and admin). A coach, staff or another gym is refused (42501),
 *   and nobody reads under another person's name.
 * - The answer is `none`, `connected` or `revoked`, with `connected_at` only while connected.
 *   Never the gateway account, never the sealed tokens: `gateway_credentials` is not touched.
 * - `revoked` means the last connection was revoked (by the owner or on the gateway's word) and
 *   none is live, so Studio can ask the owner to connect again.
 */

set lock_timeout = '5s';
set statement_timeout = '60s';

create function payments.gateway_connection_status(
  p_actor_person_id uuid,
  p_organization_id uuid
)
returns table (status text, connected_at timestamptz)
language plpgsql
security definer
set search_path = pg_catalog
as $function$
#variable_conflict use_column
declare
  live_at timestamptz;
begin
  if access_control.actor_kind() is distinct from 'person'
     or access_control.person() is distinct from p_actor_person_id then
    raise exception 'person actor mismatch' using errcode = '42501';
  end if;

  perform set_config('app.actor_org_id', p_organization_id::text, true);

  if not access_control.has_capability(p_organization_id, 'manage_billing') then
    raise exception 'only billing managers read the connection' using errcode = '42501';
  end if;

  select connection.connected_at
    into live_at
  from payments.gateway_connections as connection
  where connection.organization_id = p_organization_id
    and connection.status = 'active';

  if live_at is not null then
    return query select 'connected'::text, live_at;
    return;
  end if;

  if exists (
    select 1 from payments.gateway_connections as connection
    where connection.organization_id = p_organization_id
      and connection.status = 'revoked'
  ) then
    return query select 'revoked'::text, null::timestamptz;
    return;
  end if;

  return query select 'none'::text, null::timestamptz;
end
$function$;

alter function payments.gateway_connection_status(uuid, uuid) owner to allfit_owner;
revoke all on function payments.gateway_connection_status(uuid, uuid) from public;
grant execute on function payments.gateway_connection_status(uuid, uuid) to allfit_api;
