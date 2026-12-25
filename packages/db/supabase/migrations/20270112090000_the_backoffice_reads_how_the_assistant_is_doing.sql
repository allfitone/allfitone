-- The Backoffice reads how the assistant is doing (ADR-057, «How it is measured»; `HU-BO-040`;
-- TECH-353).
--
-- Version 1 is measured with five figures, and until now they could only be had with a query.
-- This reads them over the last ninety days, for everybody, for each side (whoever trains
-- alone, and the professionals) and for each kind of signal:
--
--   · **Confirmed over decided.** Confirmed among confirmed and dismissed. What expired is
--     counted apart and is no decision. Neither is what waits, what is in shadow, what the
--     plan overtook or what was cancelled.
--   · **Confirmed without adjusting.** Of the confirmed ones that still hold their values,
--     those where every value entered the plan as it was proposed. An observation has no
--     value, and a proposal emptied since says nothing of it.
--   · **Time to a decision.** The median between a proposal appearing and being decided.
--   · **Confirmed that improved.** Of the confirmed ones with an outcome, those that read
--     `improved` three weeks later. `unknown` is not an outcome.
--   · **Notes that were useful.** `useful` among the notes somebody reacted to.
--
-- Only the first has a goal: half, to go from beta to open. The other four get theirs from
-- the first month of beta, so nothing here says whether a figure is good.
--
-- **A small group is withheld**, as in the census and the business panel. With one to four
-- people behind it, a line publishes no figure. With nobody it reads zero. And no line is told
-- that would give a small one away by subtraction:
--
--   · the two sides are told only when neither is small, since the total is there to
--     subtract from;
--   · the kinds of a side are told only when the small ones, together, are five people or
--     more: they are what is left of the side after the kinds told.
--
-- **It is a platform metric.** The same duty as the business panel, and no line in access
-- logs: there is nobody in a sum to have been read. It counts under a scope of its own, which
-- reads what is out of shadow and writes nothing.
--
-- Additive: three policies to count with, and one function.

set lock_timeout = '5s';
set statement_timeout = '60s';

-- ---------------------------------------------------------------------------
-- A scope to count with: it reads what was told, and writes nothing
-- ---------------------------------------------------------------------------

create policy proposals_select_figures on intelligence.proposals
  for select to allfit_owner
  using (status <> 'shadow' and (select access_control.contract_scope('assistant_figures')) is not null);
-- Of the proposals it may read: the policy above answers which.
create policy proposal_changes_select_figures on intelligence.proposal_changes
  for select to allfit_owner
  using ((select access_control.contract_scope('assistant_figures')) is not null
         and exists (select 1 from intelligence.proposals as proposal where proposal.id = proposal_id));
create policy notices_select_figures on intelligence.notices
  for select to allfit_owner
  using (not is_shadow and (select access_control.contract_scope('assistant_figures')) is not null);

-- ---------------------------------------------------------------------------
-- The reading
-- ---------------------------------------------------------------------------

create function support.read_assistant_figures(p_actor_person_id uuid, p_actor_session_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $function$
declare
  minimum constant integer := 5;
  window_days constant integer := 90;
  confirmed_goal constant numeric := 0.5;
  today constant date := (clock_timestamp() at time zone 'America/Bogota')::date;
  since constant timestamptz := (today - (window_days - 1))::timestamp at time zone 'America/Bogota';
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
  answer jsonb;
begin
  perform support.require_platform_metrics_reader(p_actor_person_id, p_actor_session_id);
  perform access_control.open_contract_scope('assistant_figures', p_actor_person_id);

  with facts as (
    select proposal.subject_person_id as person,
           case when proposal.relationship_id is null then 'self' else 'professional' end as recipient,
           proposal.signal_kind, proposal.status, proposal.outcome, null::text as reaction,
           extract(epoch from proposal.settled_at - proposal.created_at) / 3600.0 as hours,
           -- Null when it holds no value: an observation, or one emptied since.
           case when proposal.status = 'confirmed' then (
             select bool_and(change.confirmed_value is not distinct from change.to_value)
             from intelligence.proposal_changes as change where change.proposal_id = proposal.id) end as unadjusted
    from intelligence.proposals as proposal
    where proposal.status in ('confirmed', 'dismissed', 'expired') and proposal.created_at >= since
    union all
    -- Only a note told to the person herself takes a reaction.
    select notice.subject_person_id, 'self', notice.signal_kind, null, null, notice.reaction, null, null
    from intelligence.notices as notice
    where not notice.is_shadow and notice.reaction is not null and notice.created_at >= since
  ),
  counted as (
    select grouping(facts.recipient) = 1 as of_everybody, grouping(facts.signal_kind) = 1 as of_every_kind,
           facts.recipient, facts.signal_kind,
           count(distinct facts.person) as people,
           count(*) filter (where facts.status = 'confirmed') as confirmed,
           count(*) filter (where facts.status = 'dismissed') as dismissed,
           count(*) filter (where facts.status = 'expired') as expired,
           count(*) filter (where facts.unadjusted is not null) as with_values,
           count(*) filter (where facts.unadjusted) as unadjusted,
           percentile_cont(0.5) within group (order by facts.hours)
             filter (where facts.status in ('confirmed', 'dismissed')) as hours,
           count(*) filter (where facts.outcome in ('improved', 'flat', 'declined')) as measured,
           count(*) filter (where facts.outcome = 'improved') as improved,
           count(*) filter (where facts.reaction is not null) as reacted,
           count(*) filter (where facts.reaction = 'useful') as useful
    from facts
    group by grouping sets ((), (facts.recipient), (facts.recipient, facts.signal_kind))
    union all
    -- A side nobody decided anything on is still a side: its counts are zero.
    select false, true, side.recipient, null, 0, 0, 0, 0, 0, 0, null, 0, 0, 0, 0
    from (values ('self'), ('professional')) as side(recipient)
    where not exists (select 1 from facts where facts.recipient = side.recipient)
  ),
  -- What is left of a side after the kinds told: the people of its small kinds, together.
  left_over as (
    select facts.recipient, count(distinct facts.person) as people
    from facts
    join counted on not counted.of_every_kind and counted.recipient = facts.recipient
                and counted.signal_kind = facts.signal_kind and counted.people between 1 and minimum - 1
    group by facts.recipient
  ),
  lined as (
    select counted.*,
           case
             when counted.of_everybody then counted.people between 1 and minimum - 1
             else exists (select 1 from counted as side
                          where not side.of_everybody and side.of_every_kind
                            and side.people between 1 and minimum - 1)
               or (not counted.of_every_kind and (
                 counted.people between 1 and minimum - 1
                 or exists (select 1 from left_over
                            where left_over.recipient = counted.recipient and left_over.people < minimum)))
           end as withheld
    from counted
  ),
  told as (
    select lined.of_everybody, lined.of_every_kind, lined.recipient, lined.signal_kind,
           -- A line withheld keeps its shape: every figure of it is null.
           (select jsonb_object_agg(figure.key, case when lined.withheld then 'null'::jsonb else figure.value end)
            from jsonb_each(jsonb_build_object(
              'decided', lined.confirmed + lined.dismissed,
              'confirmed', lined.confirmed,
              'dismissed', lined.dismissed,
              'expired', lined.expired,
              'confirmed_share', round(lined.confirmed::numeric / nullif(lined.confirmed + lined.dismissed, 0), 3),
              'confirmed_with_values', lined.with_values,
              'confirmed_unadjusted', lined.unadjusted,
              'unadjusted_share', round(lined.unadjusted::numeric / nullif(lined.with_values, 0), 3),
              'hours_to_decision', round(lined.hours::numeric, 1),
              'measured', lined.measured,
              'improved', lined.improved,
              'improved_share', round(lined.improved::numeric / nullif(lined.measured, 0), 3),
              'notes_reacted', lined.reacted,
              'notes_useful', lined.useful,
              'useful_share', round(lined.useful::numeric / nullif(lined.reacted, 0), 3))) as figure)
           || jsonb_build_object(
             'availability', case when lined.withheld then 'below_threshold' else 'available' end) as figures
    from lined
  )
  select jsonb_build_object(
    'generated_at', statement_timestamp(),
    'window_days', window_days,
    'minimum_aggregate', minimum,
    'confirmed_share_goal', confirmed_goal,
    'total', (select told.figures from told where told.of_everybody),
    'recipients', (
      select jsonb_agg(
        side.figures || jsonb_build_object(
          'recipient', side.recipient,
          'signals', coalesce((
            select jsonb_agg(kind.figures || jsonb_build_object('signal_kind', kind.signal_kind)
              order by array_position(array['missed-sessions', 'stalled-progress', 'performance-drop',
                'progress', 'nutrition-gap', 'plan-ending'], kind.signal_kind))
            from told as kind
            where not kind.of_every_kind and kind.recipient = side.recipient), '[]'::jsonb))
        order by array_position(array['self', 'professional'], side.recipient))
      from told as side
      where not side.of_everybody and side.of_every_kind))
  into answer;

  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);
  return answer;
end
$function$;

comment on function support.read_assistant_figures(uuid, uuid) is
  'The five figures of the assistant over ninety days, by side and kind of signal. Sums only.';

alter function support.read_assistant_figures(uuid, uuid) owner to allfit_owner;
revoke all on function support.read_assistant_figures(uuid, uuid) from public;
grant execute on function support.read_assistant_figures(uuid, uuid) to allfit_api;
