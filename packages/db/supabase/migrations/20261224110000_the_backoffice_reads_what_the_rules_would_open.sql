-- The Backoffice reads what the assistant's rules would open (ADR-057, decision 3; `HU-BO-038`;
-- TECH-346).
--
-- The census has counted since it shipped and nobody could see it without a query. This reads
-- the last fourteen days of it and answers the question they are kept for: may the phase end?
--
--   · **Two limits.** Three signals or fewer per person and week on average, and no rule that
--     in one week opens for more than one person in four.
--   · **A day counts with the thresholds in force.** Changing one starts the two weeks again:
--     an average over two sets of thresholds describes neither.
--   · **A small group is withheld.** With one to four people behind it, a day publishes no
--     figure and does not count, as in the business panel. With nobody it reads zero.
--   · **It is a platform metric.** The same duty as the business panel, and no line in access
--     logs: there is nobody in a sum to have been read.
--
-- Additive: one function.

set lock_timeout = '5s';
set statement_timeout = '60s';

create function support.read_signal_census(p_actor_person_id uuid, p_actor_session_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog
as $function$
declare
  minimum constant integer := 5;
  days_needed constant integer := 14;
  signals_most constant numeric := 3;
  share_most constant numeric := 0.25;
  answer jsonb;
begin
  perform support.require_platform_metrics_reader(p_actor_person_id, p_actor_session_id);

  with in_force as (
    select rule.kind, rule.version, jsonb_object_agg(rule.parameter, rule.value) as thresholds
    from intelligence.signal_rules as rule
    where rule.version = (select max(newest.version) from intelligence.signal_rules as newest
                          where newest.kind = rule.kind)
    group by rule.kind, rule.version
  ),
  days as (
    select census.*,
           census.people_evaluated between 1 and minimum - 1 as withheld,
           census.people_evaluated >= minimum and not exists (
             select 1 from intelligence.signal_census as ruled
             join in_force on in_force.kind = ruled.kind
             where ruled.census_on = census.census_on and ruled.rule_version <> in_force.version) as counts
    from intelligence.signal_census as census
    where census.kind = 'any'
    order by census.census_on desc
    limit days_needed
  ),
  measured as (
    select count(*)::integer as days_counted,
           sum(days.signals_opened) * 7.0 / sum(days.people_evaluated) as per_person
    from days where days.counts
  ),
  ruled as (
    select in_force.kind, in_force.version, in_force.thresholds,
           sum(census.signals_opened) * 7.0 / sum(census.people_evaluated) as per_person,
           max(census.people_opened_week::numeric / census.people_evaluated) as share,
           (array_agg(census.people_open order by census.census_on desc)
             filter (where census.census_on is not null))[1] as people_open
    from in_force
    left join (
      select counted.* from intelligence.signal_census as counted
      join days on days.census_on = counted.census_on and days.counts
    ) as census on census.kind = in_force.kind
    group by in_force.kind, in_force.version, in_force.thresholds
  )
  select jsonb_build_object(
    'generated_at', statement_timestamp(),
    'minimum_aggregate', minimum,
    'days_needed', days_needed,
    'signals_per_person_week_limit', signals_most,
    'people_share_limit', share_most,
    'summary', (
      select jsonb_build_object(
        'days_counted', measured.days_counted,
        'signals_per_person_week', round(measured.per_person, 2),
        'verdict', case
          when measured.days_counted < days_needed then 'waiting'
          when measured.per_person > signals_most
            or exists (select 1 from ruled where ruled.share > share_most) then 'exceeded'
          else 'met' end)
      from measured),
    'rules', (
      select jsonb_agg(jsonb_build_object(
        'kind', ruled.kind,
        'rule_version', ruled.version,
        'thresholds', ruled.thresholds,
        'people_open', ruled.people_open,
        'signals_per_person_week', round(ruled.per_person, 2),
        'people_share_most', round(ruled.share, 3),
        'verdict', case
          when measured.days_counted < days_needed then 'waiting'
          when ruled.share > share_most then 'exceeded'
          else 'met' end)
        order by array_position(array['missed-sessions', 'stalled-progress', 'performance-drop',
          'progress', 'nutrition-gap', 'plan-ending'], ruled.kind))
      from ruled cross join measured),
    'days', coalesce((
      select jsonb_agg(jsonb_build_object(
        'census_on', days.census_on,
        'availability', case when days.withheld then 'below_threshold' else 'available' end,
        'counts', days.counts,
        'people_evaluated', case when not days.withheld then days.people_evaluated end,
        'people_active', case when not days.withheld then days.people_active end,
        'people_open', case when not days.withheld then days.people_open end,
        'signals_opened', case when not days.withheld then days.signals_opened end,
        'people_unread', days.people_unread)
        order by days.census_on desc)
      from days), '[]'::jsonb))
  into answer;
  return answer;
end
$function$;

comment on function support.read_signal_census(uuid, uuid) is
  'The last fourteen days of the census and whether they let the phase end. Sums only.';

alter function support.read_signal_census(uuid, uuid) owner to allfit_owner;
revoke all on function support.read_signal_census(uuid, uuid) from public;
grant execute on function support.read_signal_census(uuid, uuid) to allfit_api;
