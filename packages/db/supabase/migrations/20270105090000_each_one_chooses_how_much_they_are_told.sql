-- HU-SP-132 and HU-STUDIO-091 — each one chooses how much the assistant tells them, and what
-- it keeps quiet about (ADR-057, decision 4; OP-ITL-013, 014, 015, 018 and 020).
--
-- The gate has read a level and the mutes since it was written, and nobody could set them:
-- the tables had no door. These are the doors. A person sets her level and mutes a kind of
-- signal in Space. A professional sets theirs in each gym they work at and mutes a kind
-- about one client. The owner of a gym sets the most its team may have.
--
-- **Three levels, and no row means the highest.** `off`, `flags` and `proposes`, in that
-- order. Whoever never chose has `proposes`, which is what the gate has always assumed.
--
-- **The maximum is not copied onto anybody.** A professional keeps the level they chose and
-- gets the lower of it and the maximum, which is what the gate takes. So a gym that lowers
-- its maximum and raises it again gives each one back what they had, and a professional who
-- asks for more than the gym allows is refused instead of quietly capped. Two requests at
-- the same instant can leave a level above a maximum just lowered; the lower still counts.
--
-- **Whoever is of the gym has a level in it,** whatever their role, because a signal goes
-- to whoever attends the person and an assignment asks for no role. Only its owner sets the
-- maximum, through a capability of its own that no other role holds.
--
-- **A mute is of who set it.** Hers has no membership; a professional's has theirs and names
-- one client. Each door reads only its own, so she does not see what her coach muted about
-- her, the coach does not see hers, and a colleague covering for them does not see theirs.
-- The policy that lets an erasure take every mute about her stays as wide as it was.
--
-- **Turning it off is not taking the consent back.** A level changes nothing but the level:
-- her consent stands, and what was waiting for her still waits. Her level and her mutes are
-- her preferences: they survive a withdrawal and go with her account (decision 12).

set lock_timeout = '5s';
set statement_timeout = '60s';

-- ---------------------------------------------------------------------------
-- Who may set the maximum of a gym
-- ---------------------------------------------------------------------------

insert into organizations.organization_capabilities (code, name)
values ('set_assistant_maximum', 'Fijar hasta dónde llega el asistente')
on conflict (code) do update set name = excluded.name;

insert into organizations.role_capabilities (role_code, capability_code)
values ('owner', 'set_assistant_maximum')
on conflict do nothing;

-- Until now a maximum was a row only the gate could read, and nobody could write.
create policy settings_select_member on intelligence.settings
  for select to allfit_owner
  using (organization_id is not null and access_control.has_membership(organization_id));
create policy settings_all_maximum on intelligence.settings
  for all to allfit_owner
  using (organization_id is not null
         and access_control.has_capability(organization_id, 'set_assistant_maximum'));

-- ---------------------------------------------------------------------------
-- What is asked of every command
-- ---------------------------------------------------------------------------

create function intelligence.require_person(p_person_id uuid)
returns void
language plpgsql
stable
set search_path = pg_catalog
as $function$
begin
  if access_control.actor_kind() is distinct from 'person'
     or access_control.person() is distinct from p_person_id then
    raise exception 'person actor mismatch' using errcode = '42501';
  end if;
end
$function$;

-- Their membership in a gym that is open, which the policies then read as the actor's.
create function intelligence.require_member(p_person_id uuid, p_organization_id uuid)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  actor_membership_id uuid;
begin
  perform intelligence.require_person(p_person_id);

  select membership.id into actor_membership_id
  from organizations.organization_memberships as membership
  join organizations.organizations as organization on organization.id = membership.organization_id
  where membership.organization_id = p_organization_id
    and membership.person_id = p_person_id
    and membership.status = 'active'
    and organization.status = 'active';
  if actor_membership_id is null then
    raise exception 'a live membership is required' using errcode = '42501';
  end if;

  perform set_config('app.actor_org_id', p_organization_id::text, true);
  perform set_config('app.actor_membership_id', actor_membership_id::text, true);
  return actor_membership_id;
end
$function$;

create function intelligence.require_level(p_level text)
returns void
language plpgsql
immutable
set search_path = pg_catalog
as $function$
begin
  if p_level is null or p_level not in ('off', 'flags', 'proposes') then
    raise exception 'a level is off, flags or proposes' using errcode = '22023', detail = '["level"]';
  end if;
end
$function$;

-- A kind is one the gate has an answer for: its matrix is the list, and there is no other.
create function intelligence.require_mute(p_signal_kind text, p_muted boolean)
returns void
language plpgsql
stable
security definer
set search_path = pg_catalog
as $function$
begin
  if p_signal_kind is null or not exists (
    select 1 from intelligence.gate_outcomes as cell where cell.signal_kind = p_signal_kind
  ) then
    raise exception 'a mute names a kind of signal' using errcode = '22023', detail = '["signal_kind"]';
  end if;
  if p_muted is null then
    raise exception 'a mute is set or lifted' using errcode = '22023', detail = '["muted"]';
  end if;
end
$function$;

-- ---------------------------------------------------------------------------
-- A level, of whichever of the three it is
-- ---------------------------------------------------------------------------

create function intelligence.level_of(p_person_id uuid, p_membership_id uuid, p_organization_id uuid)
returns text
language sql
stable
security definer
set search_path = pg_catalog
as $function$
  select coalesce((
    select setting.level
    from intelligence.settings as setting
    where setting.person_id = p_person_id
       or setting.membership_id = p_membership_id
       or setting.organization_id = p_organization_id
  ), 'proposes')
$function$;

-- Says whether it changed anything. Each scope has its own index, so each its own statement.
create function intelligence.write_level(
  p_person_id uuid, p_membership_id uuid, p_organization_id uuid, p_level text
)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  written integer;
begin
  if p_person_id is not null then
    insert into intelligence.settings as setting (person_id, level) values (p_person_id, p_level)
    on conflict (person_id) where person_id is not null
    do update set level = excluded.level, updated_at = now()
    where setting.level is distinct from excluded.level;
  elsif p_membership_id is not null then
    insert into intelligence.settings as setting (membership_id, level) values (p_membership_id, p_level)
    on conflict (membership_id) where membership_id is not null
    do update set level = excluded.level, updated_at = now()
    where setting.level is distinct from excluded.level;
  else
    insert into intelligence.settings as setting (organization_id, level) values (p_organization_id, p_level)
    on conflict (organization_id) where organization_id is not null
    do update set level = excluded.level, updated_at = now()
    where setting.level is distinct from excluded.level;
  end if;
  get diagnostics written = row_count;
  return written > 0;
end
$function$;

-- What a professional chose, what the gym allows, and the lower of the two, which counts.
create function intelligence.professional_level(p_membership_id uuid, p_organization_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = pg_catalog
as $function$
  select jsonb_build_object(
    'level', said.own,
    'maximum_level', said.most,
    'effective_level', case
      when array_position(said.levels, said.own) <= array_position(said.levels, said.most) then said.own
      else said.most end)
  from (
    select array['off', 'flags', 'proposes'] as levels,
           intelligence.level_of(null, p_membership_id, null) as own,
           intelligence.level_of(null, null, p_organization_id) as most
  ) as said
$function$;

-- ---------------------------------------------------------------------------
-- A mute, hers or a professional's about her
-- ---------------------------------------------------------------------------

create function intelligence.mutes_of(p_membership_id uuid, p_subject_person_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = pg_catalog
as $function$
  select jsonb_build_object('mutes', coalesce(jsonb_agg(
    jsonb_build_object('signal_kind', mute.signal_kind, 'muted_at', mute.created_at)
    order by mute.created_at, mute.signal_kind), '[]'::jsonb))
  from intelligence.mutes as mute
  where mute.membership_id is not distinct from p_membership_id
    and mute.subject_person_id = p_subject_person_id
$function$;

-- Answers the outcome its receipt keeps. Setting what is set, or lifting what is not, is none.
create function intelligence.write_mute(
  p_membership_id uuid, p_subject_person_id uuid, p_signal_kind text, p_muted boolean
)
returns text
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  written integer;
begin
  if p_muted then
    insert into intelligence.mutes (membership_id, subject_person_id, signal_kind)
    values (p_membership_id, p_subject_person_id, p_signal_kind)
    on conflict (membership_id, subject_person_id, signal_kind) do nothing;
  else
    delete from intelligence.mutes as mute
    where mute.membership_id is not distinct from p_membership_id
      and mute.subject_person_id = p_subject_person_id
      and mute.signal_kind = p_signal_kind;
  end if;
  get diagnostics written = row_count;
  return case when written = 0 then 'assistant-mute-unchanged'
              when p_muted then 'assistant-signal-muted'
              else 'assistant-signal-unmuted' end;
end
$function$;

-- ---------------------------------------------------------------------------
-- Space: her level (OP-ITL-020) and her mutes (OP-ITL-018)
-- ---------------------------------------------------------------------------

create function intelligence.read_my_level(p_person_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
  perform intelligence.require_person(p_person_id);
  return jsonb_build_object('level', intelligence.level_of(p_person_id, null, null));
end
$function$;

create function intelligence.set_my_level(
  p_person_id uuid, p_level text, p_idempotency_key uuid, p_command_id uuid, p_request_hash bytea
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  receipt record;
begin
  perform intelligence.require_person(p_person_id);
  perform intelligence.require_level(p_level);

  select * into receipt from system.begin_idempotency(
    p_person_id, 'space'::system.command_surface, 'space',
    'OP-ITL-020', p_idempotency_key, p_command_id, p_request_hash
  );
  if receipt.claimed then
    perform system.finish_idempotency(
      receipt.receipt_id, 200::smallint,
      case when intelligence.write_level(p_person_id, null, null, p_level)
           then 'assistant-level-kept' else 'assistant-level-unchanged' end,
      'person', p_person_id);
  end if;
  return jsonb_build_object(
    'level', intelligence.level_of(p_person_id, null, null), 'replayed', not receipt.claimed);
end
$function$;

create function intelligence.list_my_mutes(p_person_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
  perform intelligence.require_person(p_person_id);
  return intelligence.mutes_of(null, p_person_id);
end
$function$;

create function intelligence.set_my_mute(
  p_person_id uuid, p_signal_kind text, p_muted boolean,
  p_idempotency_key uuid, p_command_id uuid, p_request_hash bytea
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  receipt record;
begin
  perform intelligence.require_person(p_person_id);
  perform intelligence.require_mute(p_signal_kind, p_muted);

  select * into receipt from system.begin_idempotency(
    p_person_id, 'space'::system.command_surface, 'space',
    'OP-ITL-018', p_idempotency_key, p_command_id, p_request_hash
  );
  if receipt.claimed then
    perform system.finish_idempotency(
      receipt.receipt_id, 200::smallint,
      intelligence.write_mute(null, p_person_id, p_signal_kind, p_muted), 'person', p_person_id);
  end if;
  return intelligence.mutes_of(null, p_person_id) || jsonb_build_object('replayed', not receipt.claimed);
end
$function$;

-- ---------------------------------------------------------------------------
-- Studio: a professional's level in a gym (OP-ITL-014)
-- ---------------------------------------------------------------------------

create function intelligence.read_professional_level(p_person_id uuid, p_organization_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
  return intelligence.professional_level(
    intelligence.require_member(p_person_id, p_organization_id), p_organization_id);
end
$function$;

create function intelligence.set_professional_level(
  p_person_id uuid, p_organization_id uuid, p_level text,
  p_idempotency_key uuid, p_command_id uuid, p_request_hash bytea
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  actor_membership_id uuid;
  receipt record;
  levels constant text[] := array['off', 'flags', 'proposes'];
begin
  actor_membership_id := intelligence.require_member(p_person_id, p_organization_id);
  perform intelligence.require_level(p_level);

  select * into receipt from system.begin_idempotency(
    p_person_id, 'OP-ITL-014', p_idempotency_key, p_command_id, p_request_hash
  );
  if receipt.claimed then
    -- Asked of a new command only: what was answered once is answered the same again.
    if array_position(levels, p_level)
       > array_position(levels, intelligence.level_of(null, null, p_organization_id)) then
      raise exception 'a professional never goes above the maximum of the organization'
        using errcode = '55000', detail = 'above_maximum';
    end if;
    perform system.finish_idempotency(
      receipt.receipt_id, 200::smallint,
      case when intelligence.write_level(null, actor_membership_id, null, p_level)
           then 'assistant-level-kept' else 'assistant-level-unchanged' end,
      'organization_membership', actor_membership_id);
  end if;
  return intelligence.professional_level(actor_membership_id, p_organization_id)
         || jsonb_build_object('replayed', not receipt.claimed);
end
$function$;

-- ---------------------------------------------------------------------------
-- Studio: the maximum of a gym (OP-ITL-015)
-- ---------------------------------------------------------------------------

create function intelligence.require_maximum_setter(p_person_id uuid, p_organization_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
  perform intelligence.require_member(p_person_id, p_organization_id);
  if not access_control.has_capability(p_organization_id, 'set_assistant_maximum') then
    raise exception 'this action requires set_assistant_maximum' using errcode = '42501';
  end if;
end
$function$;

create function intelligence.read_organization_level(p_person_id uuid, p_organization_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
  perform intelligence.require_maximum_setter(p_person_id, p_organization_id);
  return jsonb_build_object('level', intelligence.level_of(null, null, p_organization_id));
end
$function$;

create function intelligence.set_organization_level(
  p_person_id uuid, p_organization_id uuid, p_level text,
  p_idempotency_key uuid, p_command_id uuid, p_request_hash bytea
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  receipt record;
begin
  perform intelligence.require_maximum_setter(p_person_id, p_organization_id);
  perform intelligence.require_level(p_level);

  select * into receipt from system.begin_idempotency(
    p_person_id, 'OP-ITL-015', p_idempotency_key, p_command_id, p_request_hash
  );
  if receipt.claimed then
    perform system.finish_idempotency(
      receipt.receipt_id, 200::smallint,
      case when intelligence.write_level(null, null, p_organization_id, p_level)
           then 'assistant-maximum-kept' else 'assistant-maximum-unchanged' end,
      'organization', p_organization_id);
  end if;
  return jsonb_build_object(
    'level', intelligence.level_of(null, null, p_organization_id), 'replayed', not receipt.claimed);
end
$function$;

-- ---------------------------------------------------------------------------
-- Studio: what a professional mutes about one client (OP-ITL-013)
-- ---------------------------------------------------------------------------

create function intelligence.list_client_mutes(
  p_person_id uuid, p_organization_id uuid, p_subject_person_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  attending record;
begin
  select * into attending
  from execution.require_attending_coach(p_person_id, p_organization_id, p_subject_person_id);
  return intelligence.mutes_of(attending.membership_id, p_subject_person_id);
end
$function$;

create function intelligence.set_client_mute(
  p_person_id uuid, p_organization_id uuid, p_subject_person_id uuid, p_signal_kind text, p_muted boolean,
  p_idempotency_key uuid, p_command_id uuid, p_request_hash bytea
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  attending record;
  receipt record;
begin
  select * into attending
  from execution.require_attending_coach(p_person_id, p_organization_id, p_subject_person_id);
  perform intelligence.require_mute(p_signal_kind, p_muted);

  select * into receipt from system.begin_idempotency(
    p_person_id, 'OP-ITL-013', p_idempotency_key, p_command_id, p_request_hash
  );
  if receipt.claimed then
    perform system.finish_idempotency(
      receipt.receipt_id, 200::smallint,
      intelligence.write_mute(attending.membership_id, p_subject_person_id, p_signal_kind, p_muted),
      'organization_membership', attending.membership_id);
  end if;
  return intelligence.mutes_of(attending.membership_id, p_subject_person_id)
         || jsonb_build_object('replayed', not receipt.claimed);
end
$function$;

-- ---------------------------------------------------------------------------
-- Ownership and privileges
-- ---------------------------------------------------------------------------

do $owners$
declare
  routine regprocedure;
begin
  foreach routine in array array[
    'intelligence.require_person(uuid)', 'intelligence.require_member(uuid, uuid)',
    'intelligence.require_level(text)', 'intelligence.require_mute(text, boolean)',
    'intelligence.level_of(uuid, uuid, uuid)', 'intelligence.write_level(uuid, uuid, uuid, text)',
    'intelligence.professional_level(uuid, uuid)', 'intelligence.mutes_of(uuid, uuid)',
    'intelligence.write_mute(uuid, uuid, text, boolean)',
    'intelligence.require_maximum_setter(uuid, uuid)',
    'intelligence.read_my_level(uuid)', 'intelligence.set_my_level(uuid, text, uuid, uuid, bytea)',
    'intelligence.list_my_mutes(uuid)', 'intelligence.set_my_mute(uuid, text, boolean, uuid, uuid, bytea)',
    'intelligence.read_professional_level(uuid, uuid)',
    'intelligence.set_professional_level(uuid, uuid, text, uuid, uuid, bytea)',
    'intelligence.read_organization_level(uuid, uuid)',
    'intelligence.set_organization_level(uuid, uuid, text, uuid, uuid, bytea)',
    'intelligence.list_client_mutes(uuid, uuid, uuid)',
    'intelligence.set_client_mute(uuid, uuid, uuid, text, boolean, uuid, uuid, bytea)'
  ]::regprocedure[] loop
    execute format('alter function %s owner to allfit_owner', routine);
    execute format('revoke all on function %s from public, allfit_api', routine);
  end loop;
end
$owners$;

grant execute on function intelligence.read_my_level(uuid) to allfit_api;
grant execute on function intelligence.set_my_level(uuid, text, uuid, uuid, bytea) to allfit_api;
grant execute on function intelligence.list_my_mutes(uuid) to allfit_api;
grant execute on function intelligence.set_my_mute(uuid, text, boolean, uuid, uuid, bytea) to allfit_api;
grant execute on function intelligence.read_professional_level(uuid, uuid) to allfit_api;
grant execute on function intelligence.set_professional_level(uuid, uuid, text, uuid, uuid, bytea) to allfit_api;
grant execute on function intelligence.read_organization_level(uuid, uuid) to allfit_api;
grant execute on function intelligence.set_organization_level(uuid, uuid, text, uuid, uuid, bytea) to allfit_api;
grant execute on function intelligence.list_client_mutes(uuid, uuid, uuid) to allfit_api;
grant execute on function intelligence.set_client_mute(uuid, uuid, uuid, text, boolean, uuid, uuid, bytea) to allfit_api;
