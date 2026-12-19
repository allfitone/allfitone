-- TECH-403 — Backoffice sees which organizations wait for Allfit, so it can activate them.
--
-- `20261219170000` made an organization created in Studio wait until an Allfit admin
-- activates it. Nobody can activate what nobody sees, so the three places Backoffice
-- looks at organizations learn it:
--
-- * **The attention panel** counts the gyms waiting, beside the unclaimed ones, and
--   leads to the directory.
-- * **The directory** filters by `awaiting_activation` and says it on each row. The
--   filter is not a lifecycle state — a waiting gym is `active` — and the column is how
--   the list tells the two apart. Adding a column changes the return type, so the
--   function is dropped and created again with the same grants.
-- * **The gym's file** carries `activation`, and its Pro says no with
--   `organization_awaiting_activation`: by `resolve_pro`'s own rule it gives none while
--   it has no clients.
--
-- Each body is the definition in force with those lines added; nothing else changed:
-- `read_backoffice_organization` from `20261105100700`, `list_backoffice_organizations`
-- from `20261104100000`, `read_attention_panel` from `20261013190000`.

set lock_timeout = '5s';
set statement_timeout = '60s';

-- ---------------------------------------------------------------------------
-- The gym's file
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION organizations.read_backoffice_organization(p_actor_person_id uuid, p_actor_session_id uuid, p_organization_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare
  target organizations.organizations%rowtype;
  type_label text;
  natural_person boolean;
  owner_entry jsonb;
  team_entries jsonb := '[]'::jsonb;
  site_entries jsonb;
  active_count integer;
  served_active integer;
  plan_entries jsonb;
  payment_method jsonb;
  connection payments.gateway_connections%rowtype;
  pro_published boolean;
  served_terminated integer;
  terminated_count integer;
  member record;
  awaiting boolean := organizations.organization_awaits_activation(p_organization_id);
  trace uuid := coalesce(
    nullif(current_setting('app.request_id', true), '')::uuid,
    extensions.uuid_generate_v7()
  );
begin
  perform organizations.require_organization_directory_reader(p_actor_person_id, p_actor_session_id);

  select organization.* into target
  from organizations.organizations as organization
  where organization.id = p_organization_id;
  if target.id is null then
    raise exception 'organization not found' using errcode = 'P0002';
  end if;

  select organization_type.name into type_label
  from organizations.organization_types as organization_type
  where organization_type.code = target.type_code;
  natural_person := target.responsible_party->>'party_kind' = 'natural_person';

  select count(*) filter (where membership.status = 'active'),
         count(*) filter (where membership.status = 'terminated')
  into active_count, terminated_count
  from organizations.organization_memberships as membership
  where membership.organization_id = p_organization_id;

  -- The people it serves, counted the way the team is. A relationship that ended is
  -- kept apart rather than dropped: criterion 3 asks for the state as well.
  select count(*) filter (where relationship.status = 'active'),
         count(*) filter (where relationship.status = 'terminated')
  into served_active, served_terminated
  from relationships.service_relationships as relationship
  where relationship.organization_id = p_organization_id;

  select jsonb_build_object(
           'person_id', membership.person_id,
           'membership_id', membership.id,
           'since', membership_role.valid_from
         )
  into owner_entry
  from organizations.organization_memberships as membership
  join organizations.membership_roles as membership_role
    on membership_role.membership_id = membership.id
   and membership_role.role_code = 'owner'
   and membership_role.valid_to is null
  where membership.organization_id = p_organization_id
    and membership.status = 'active'
  order by membership_role.valid_from desc
  limit 1;

  -- The owner is listed first, so a truncated team never leaves out the one member
  -- the file already named.
  for member in
    select listed.*
    from (
      select membership.id as membership_id,
             membership.person_id,
             membership.joined_at,
             coalesce((
               select array_agg(
                 membership_role.role_code
                 order by case membership_role.role_code
                   when 'owner' then 1
                   when 'admin' then 2
                   when 'coach' then 3
                   else 4
                 end
               )
               from organizations.membership_roles as membership_role
               where membership_role.membership_id = membership.id
                 and membership_role.valid_from <= statement_timestamp()
                 and membership_role.valid_to is null
             ), array[]::text[]) as roles
      from organizations.organization_memberships as membership
      where membership.organization_id = p_organization_id
        and membership.status = 'active'
    ) as listed
    order by ('owner' = any(listed.roles)) desc, listed.joined_at, listed.membership_id
    limit 200
  loop
    insert into privacy.access_events (
      actor_person_id, subject_person_id, resource, resource_id, purpose, result,
      request_id, access_mode
    ) values (
      p_actor_person_id, member.person_id, 'organizations.organization_memberships',
      member.membership_id, 'support_diagnosis', 'allowed', trace,
      'support_metadata'::privacy.access_mode
    );
    team_entries := team_entries || jsonb_build_array(jsonb_build_object(
      'membership_id', member.membership_id,
      'person_id', member.person_id,
      'roles', to_jsonb(member.roles),
      'joined_at', member.joined_at
    ));
  end loop;

  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'site_id', site.id,
               'name', site.name,
               'address', case when natural_person then null else site.address end,
               'address_withheld', natural_person and site.address is not null,
               'status', site.status
             )
             order by site.created_at, site.id
           ),
           '[]'::jsonb
         )
  into site_entries
  from organizations.organization_sites as site
  where site.organization_id = p_organization_id;

  /*
   * Criterion 4: the published plans and their subscribers. A draft is not an offer
   * and does not appear; the price shown is the live version, which is the one a new
   * subscriber would agree to, and a plan whose version was deprecated keeps the
   * subscribers it already has.
   */
  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'plan_id', offer.plan_id,
               'name', offer.name,
               'version_id', offer.version_id,
               'version_number', offer.version_number,
               'amount_minor', offer.amount_minor,
               'currency_code', offer.currency_code,
               'billing_period', offer.billing_period,
               'subscribers', offer.subscribers
             )
             order by offer.name, offer.plan_id
           ),
           '[]'::jsonb
         )
  into plan_entries
  from (
    select plan.id as plan_id,
           plan.name,
           version.id as version_id,
           version.version_number,
           version.amount_minor,
           version.currency_code,
           version.billing_period,
           (
             select count(*)::integer
             from payments.plan_subscriptions as subscription
             where subscription.plan_version_id = version.id
               and subscription.status = 'active'
           ) as subscribers
    from payments.organization_plans as plan
    join payments.plan_versions as version
      on version.plan_id = plan.id
     and version.organization_id = plan.organization_id
    where plan.organization_id = p_organization_id
      and plan.status = 'published'
      and version.status = 'published'
      and version.deprecated_at is null
  ) as offer;

  /*
   * Criterion 5: whether it can be paid, and nothing else. The account reference and
   * the vault key are in `payments.gateway_credentials`, which has no policy for this
   * reader at all — the criterion is «sin ver ninguna credencial», and the way to
   * honour it is to be unable to read them rather than to remember not to select them.
   */
  -- No row leaves every field null, which is the whole answer: not connected.
  select * into connection
  from payments.gateway_connections as live
  where live.organization_id = p_organization_id
    and live.status = 'active';

  payment_method := jsonb_build_object(
    'connected', connection.id is not null,
    'provider', connection.provider,
    'connected_at', connection.connected_at
  );

  -- Criterion 6. By `ADR-043` there is no per-gym switch: every active gym gives Pro
  -- to the people it serves, as long as a paid Pro version is published at all. So the
  -- honest answer is derived, not stored, and it is the same condition
  -- `payments.resolve_pro` resolves by.
  select exists (
    select 1
    from payments.platform_plan_versions as version
    join payments.platform_plans as plan on plan.id = version.platform_plan_id
    where plan.code = 'pro'
      and plan.plan_kind = 'paid'
      and version.status = 'published'
  )
  into pro_published;

  return jsonb_build_object(
    'organization', jsonb_build_object(
      'organization_id', target.id,
      'display_name', target.display_name,
      'type_code', target.type_code,
      'type_name', type_label,
      'status', target.status,
      'party_kind', target.responsible_party->>'party_kind',
      'legal_name', case when natural_person then null else target.legal_name end,
      'created_at', target.created_at,
      'claimed_at', target.claimed_at,
      'cancelled_at', target.cancelled_at
    ),
    'owner', owner_entry,
    'team', team_entries,
    'team_counts', jsonb_build_object('active', active_count, 'terminated', terminated_count),
    'team_truncated', active_count > 200,
    'sites', site_entries,
    'people_served', served_active,
    'relationship_counts',
      jsonb_build_object('active', served_active, 'terminated', served_terminated),
    'plans', plan_entries,
    'payment_method', payment_method,
    'guest_quota', organizations.guest_quota_projection(p_organization_id),
    'suspension', organizations.organization_suspension_projection(p_organization_id),
    'activation', organizations.organization_activation_projection(p_organization_id),
    'premium', jsonb_build_object(
      'gives_pro', target.status = 'active' and pro_published and not awaiting,
      'reason', case
        when not pro_published then 'no_published_pro_version'
        when target.status <> 'active' then 'organization_not_active'
        when awaiting then 'organization_awaiting_activation'
        else null
      end
    )
  );
end
$function$;

-- ---------------------------------------------------------------------------
-- The directory
-- ---------------------------------------------------------------------------

drop function organizations.list_backoffice_organizations(uuid, uuid, text, text, integer, text, uuid);

CREATE FUNCTION organizations.list_backoffice_organizations(p_actor_person_id uuid, p_actor_session_id uuid, p_query text, p_status text, p_limit integer, p_after_name text, p_after_id uuid)
 RETURNS TABLE(organization_id uuid, display_name text, type_code text, type_name text, status text, created_at timestamp with time zone, claimed_at timestamp with time zone, cancelled_at timestamp with time zone, active_member_count integer, site_count integer, people_served integer, awaiting_activation boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
#variable_conflict use_column
declare
  needle text;
begin
  perform organizations.require_organization_directory_reader(p_actor_person_id, p_actor_session_id);

  if p_query is not null then
    needle := lower(btrim(p_query));
    -- Two characters at least, so a search is a question rather than a way to page
    -- through everything under another name.
    if char_length(needle) < 2 then
      raise exception 'an organization search needs at least two characters' using errcode = '22023';
    end if;
    -- `%` and `_` in a name are characters to find, not a pattern to expand.
    needle := replace(replace(replace(needle, '\', '\\'), '%', '\%'), '_', '\_');
  end if;

  if p_status is not null
    and p_status not in ('unclaimed', 'active', 'suspended', 'closed', 'cancelled', 'awaiting_activation') then
    raise exception 'unknown organization lifecycle state' using errcode = '22023';
  end if;

  if (p_after_name is null) <> (p_after_id is null) then
    raise exception 'a page cursor names both the last name and the last identifier'
      using errcode = '22023';
  end if;

  return query
  select
    organization.id,
    organization.display_name,
    organization.type_code,
    organization_type.name,
    organization.status::text,
    organization.created_at,
    organization.claimed_at,
    organization.cancelled_at,
    (
      select count(*)::integer
      from organizations.organization_memberships as membership
      where membership.organization_id = organization.id
        and membership.status = 'active'
    ),
    (
      select count(*)::integer
      from organizations.organization_sites as site
      where site.organization_id = organization.id
        and site.status = 'active'
    ),
    (
      select count(*)::integer
      from relationships.service_relationships as relationship
      where relationship.organization_id = organization.id
        and relationship.status = 'active'
    ),
    waiting.organization_id is not null
  from organizations.organizations as organization
  join organizations.organization_types as organization_type
    on organization_type.code = organization.type_code
  left join organizations.organization_activations as waiting
    on waiting.organization_id = organization.id
   and waiting.activated_at is null
  where (needle is null or lower(organization.display_name) like '%' || needle || '%' escape '\')
    and (
      p_status is null
      or organization.status::text = p_status
      or (p_status = 'awaiting_activation' and waiting.organization_id is not null)
    )
    and (
      p_after_name is null
      or (lower(organization.display_name), organization.id) > (lower(p_after_name), p_after_id)
    )
  order by lower(organization.display_name), organization.id
  -- One more than the largest page the API serves, so it can tell whether another
  -- page exists without a second query.
  limit least(greatest(coalesce(p_limit, 50), 1), 101);
end
$function$;

alter function organizations.list_backoffice_organizations(uuid, uuid, text, text, integer, text, uuid)
  owner to allfit_owner;
revoke all on function organizations.list_backoffice_organizations(uuid, uuid, text, text, integer, text, uuid)
  from public;
grant execute on function organizations.list_backoffice_organizations(uuid, uuid, text, text, integer, text, uuid)
  to allfit_api;

-- ---------------------------------------------------------------------------
-- The attention panel
-- ---------------------------------------------------------------------------

create or replace function support.read_attention_panel(
  p_actor_person_id uuid,
  p_actor_session_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog
as $function$
declare
  now_at timestamptz := clock_timestamp();
  can_verify boolean;
  can_diagnose boolean;
  can_read_organizations boolean;
  can_bill boolean;
  billing_notice jsonb;
  verification_notice jsonb;
  organization_notice jsonb;
  activation_notice jsonb;
  failure_notice jsonb;
begin
  if not access_control.has_platform_role(p_actor_person_id, p_actor_session_id, 'allfit_admin') then
    raise exception 'the attention panel requires the platform administrator role'
      using errcode = '42501';
  end if;

  can_verify := access_control.has_platform_duty(
    p_actor_person_id, p_actor_session_id, 'verify_professional_credentials'
  );
  can_diagnose := access_control.has_platform_duty(
    p_actor_person_id, p_actor_session_id, 'diagnose_support_metadata'
  );
  -- The same pair `require_organization_directory_reader` accepts, because that
  -- directory is where the notice leads.
  can_read_organizations := can_diagnose or access_control.has_platform_duty(
    p_actor_person_id, p_actor_session_id, 'manage_organization_lifecycle'
  );
  can_bill := access_control.has_platform_duty(
    p_actor_person_id, p_actor_session_id, 'view_billing_metadata'
  );

  if not (can_verify or can_read_organizations or can_bill) then
    raise exception 'the attention panel requires a duty that resolves one of its notices'
      using errcode = '42501';
  end if;

  -- The billing notice counts under the policies of the transaction's actor, not of
  -- this parameter, and a disagreement would count zero of everything.
  if not access_control.acting_person_is(p_actor_person_id) then
    raise exception 'the attention panel is read by the actor of this transaction, not for them'
      using errcode = '42501';
  end if;

  /*
   * Criterion 1, which answered `not_modelled` until payments had tables. Two states
   * and one window, because that is what the platform can actually see:
   *
   * A Pro renewal the store could not collect leaves the subscription in `grace` —
   * the person keeps Pro until `grace_until` and somebody should look before it runs
   * out — and then in `suspended`. Those are the states. The window is for the
   * charges the store reported as failed, 24 hours like the rest of this panel.
   *
   * A gym charge that fails is only visible as a suspension: the gateway worker that
   * records what a provider reports is `OP-PAY-016` and is not built, so the count of
   * failed gym charges is `not_modelled` rather than zero. Zero would say the gyms
   * are collecting everything.
   */
  if can_bill then
    select jsonb_build_object(
      'availability', 'available',
      'window_hours', 24,
      'failed_platform_charges', (
        select count(*)::integer
        from payments.platform_payment_records as record
        where record.result = 'failed'
          and record.occurred_at >= now_at - interval '24 hours'
      ),
      'platform_subscriptions_in_grace', (
        select count(*)::integer
        from payments.platform_subscriptions as subscription
        where subscription.status = 'grace'
      ),
      'platform_subscriptions_suspended', (
        select count(*)::integer
        from payments.platform_subscriptions as subscription
        where subscription.status = 'suspended'
      ),
      'organization_subscriptions_suspended', (
        select count(*)::integer
        from payments.plan_subscriptions as subscription
        where subscription.status = 'suspended'
      ),
      'failed_organization_charges_availability', 'not_modelled'
    )
    into billing_notice;
  else
    billing_notice := jsonb_build_object(
      'availability', 'withheld',
      'window_hours', 24,
      'failed_platform_charges', null,
      'platform_subscriptions_in_grace', null,
      'platform_subscriptions_suspended', null,
      'organization_subscriptions_suspended', null,
      'failed_organization_charges_availability', null
    );
  end if;

  if can_verify then
    select jsonb_build_object(
      'availability', 'available',
      'pending_count', count(*)::integer,
      'oldest_requested_at', min(request.created_at),
      -- The predicate of `identity.list_due_credential_renewals`, counted rather than
      -- listed so nobody's credential is read to produce a number.
      'renewals_due_count', (
        select count(*)::integer
        from identity.professional_credentials as credential
        join lateral (
          select verification.result, verification.valid_to
          from identity.professional_credential_verifications as verification
          where verification.professional_credential_id = credential.id
          order by verification.decided_at desc, verification.id desc
          limit 1
        ) as latest on true
        where credential.status = 'active'
          and latest.result = 'verified'
          and latest.valid_to < now_at + interval '30 days'
          and not exists (
            select 1
            from identity.credential_verification_requests as open_request
            where open_request.professional_credential_id = credential.id
              and open_request.status = 'pending'
          )
      )
    )
    into verification_notice
    from identity.credential_verification_requests as request
    where request.status = 'pending';
  else
    verification_notice := jsonb_build_object(
      'availability', 'withheld',
      'pending_count', null,
      'oldest_requested_at', null,
      'renewals_due_count', null
    );
  end if;

  if can_read_organizations then
    -- Follow-up is needed once the latest ownership invitation is no longer waiting:
    -- it lapsed, was declined, or never existed.
    select jsonb_build_object(
      'availability', 'available',
      'count', count(*)::integer,
      'oldest_created_at', min(organization.created_at),
      'needs_follow_up_count', (count(*) filter (where not coalesce(latest.waiting, false)))::integer
    )
    into organization_notice
    from organizations.organizations as organization
    left join lateral (
      select invitation.status = 'pending'
        and intent.status = 'pending'
        and invitation.expires_at > now_at as waiting
      from identity.invitations as invitation
      join identity.invitation_intents as intent
        on intent.invitation_id = invitation.id
       and intent.kind = 'ownership'
      where invitation.organization_id = organization.id
      order by invitation.created_at desc, invitation.id desc
      limit 1
    ) as latest on true
    where organization.status = 'unclaimed';
  else
    organization_notice := jsonb_build_object(
      'availability', 'withheld',
      'count', null,
      'oldest_created_at', null,
      'needs_follow_up_count', null
    );
  end if;

  -- Only an operating gym is waiting for somebody: one its owner closed is not.
  if can_read_organizations then
    select jsonb_build_object(
      'availability', 'available',
      'count', count(*)::integer,
      'oldest_requested_at', min(activation.requested_at)
    )
    into activation_notice
    from organizations.organization_activations as activation
    join organizations.organizations as organization
      on organization.id = activation.organization_id
    where activation.activated_at is null
      and organization.status = 'active';
  else
    activation_notice := jsonb_build_object(
      'availability', 'withheld',
      'count', null,
      'oldest_requested_at', null
    );
  end if;

  if can_diagnose then
    with failing as (
      select
        'notification'::text as source,
        event.event_type as label,
        event.attempt_count as failed_attempts,
        coalesce(event.dead_lettered_at, event.occurred_at) as happened_at,
        event.last_error_code as error_code
      from system.outbox_events as event
      where event.published_at is null
        and event.attempt_count > 0
        and (event.dead_lettered_at is null or event.dead_lettered_at >= now_at - interval '24 hours')

      union all

      select
        'command'::text,
        receipt.operation_code,
        1,
        receipt.created_at,
        receipt.outcome_code
      from system.idempotency_keys as receipt
      where receipt.status = 'processing'
        and receipt.created_at >= now_at - interval '24 hours'
        and support.command_state(receipt.status, receipt.created_at) = 'stalled'
    ),
    grouped as (
      select
        failing.source,
        failing.label,
        count(*)::integer as affected,
        sum(failing.failed_attempts)::integer as failures,
        max(failing.happened_at) as latest_occurred_at,
        (array_agg(failing.error_code order by failing.happened_at desc))[1] as last_error_code
      from failing
      group by failing.source, failing.label
      having sum(failing.failed_attempts) >= 2
    )
    select jsonb_build_object(
      'availability', 'available',
      'window_hours', 24,
      'groups', coalesce(
        (
          select jsonb_agg(to_jsonb(top) order by top.failures desc, top.label)
          from (
            select grouped.source, grouped.label, grouped.affected, grouped.failures,
                   grouped.latest_occurred_at, grouped.last_error_code
            from grouped
            order by grouped.failures desc, grouped.label
            limit 20
          ) as top
        ),
        '[]'::jsonb
      ),
      'groups_truncated', (select count(*) > 20 from grouped),
      'open_circuits', coalesce(
        (
          select jsonb_agg(
            jsonb_build_object(
              'event_type', circuit.event_type,
              'state', circuit.state,
              'failure_count', circuit.failure_count,
              'opened_until', circuit.opened_until
            )
            order by circuit.failure_count desc, circuit.event_type
          )
          from system.outbox_delivery_circuits as circuit
          where circuit.state in ('open', 'half_open')
        ),
        '[]'::jsonb
      )
    )
    into failure_notice;
  else
    failure_notice := jsonb_build_object(
      'availability', 'withheld',
      'window_hours', 24,
      'groups', null,
      'groups_truncated', null,
      'open_circuits', null
    );
  end if;

  return jsonb_build_object(
    'generated_at', now_at,
    'billing', billing_notice,
    'credential_verifications', verification_notice,
    'unclaimed_organizations', organization_notice,
    'awaiting_activation', activation_notice,
    'repeated_failures', failure_notice
  );
end
$function$;
