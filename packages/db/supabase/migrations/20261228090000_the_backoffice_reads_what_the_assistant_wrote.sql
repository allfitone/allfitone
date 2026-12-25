-- The Backoffice reads what the assistant did and wrote in shadow (ADR-057, decisions 5 and
-- 13; `HU-BO-039`; TECH-351).
--
-- In shadow nobody is told, so the team is the only reader of what the assistant writes. This
-- reads the last fourteen days of its runs and answers what the phase asks of them, and it
-- shows the last texts kept in shadow so that somebody can say none would do harm.
--
--   · **Three limits.** No broken run, fewer than one in five written without a model, and
--     fewer than 15 % of the drafts refused by the check.
--   · **A text travels without its person.** Neither who it is about nor who would receive it
--     leaves the database, and a movement that somebody named is not named here either.
--   · **Reading a text is reading about somebody.** Each person behind a page gets a line in
--     the access log, with the member of the team who read.
--   · **Only what is in shadow.** What reaches a person is hers and her professional's.
--
-- Additive: five policies to read with, and one function.

set lock_timeout = '5s';
set statement_timeout = '60s';

-- ---------------------------------------------------------------------------
-- A scope to review with: it reads and writes nothing
-- ---------------------------------------------------------------------------

create policy runs_select_review on intelligence.runs
  for select to allfit_owner
  using (capability = 'signal-response'
         and (select access_control.contract_scope('assistant_review')) is not null);
create policy run_steps_select_review on intelligence.run_steps
  for select to allfit_owner
  using ((select access_control.contract_scope('assistant_review')) is not null);
create policy notices_select_review on intelligence.notices
  for select to allfit_owner
  using (is_shadow and (select access_control.contract_scope('assistant_review')) is not null);
create policy proposals_select_review on intelligence.proposals
  for select to allfit_owner
  using (status = 'shadow' and (select access_control.contract_scope('assistant_review')) is not null);
-- Of the proposals it may read: the policy above answers which.
create policy proposal_changes_select_review on intelligence.proposal_changes
  for select to allfit_owner
  using ((select access_control.contract_scope('assistant_review')) is not null
         and exists (select 1 from intelligence.proposals as proposal where proposal.id = proposal_id));

-- ---------------------------------------------------------------------------
-- The reading
-- ---------------------------------------------------------------------------

create function support.read_assistant_runs(p_actor_person_id uuid, p_actor_session_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = pg_catalog
as $function$
declare
  days_needed constant integer := 14;
  texts_most constant integer := 50;
  without_model_most constant numeric := 0.20;
  refused_most constant numeric := 0.15;
  proposals_needed constant integer := 30;
  today constant date := (clock_timestamp() at time zone 'America/Bogota')::date;
  since constant timestamptz := (today - (days_needed - 1))::timestamp at time zone 'America/Bogota';
  previous_purpose text := current_setting('app.contract_scope_purpose', true);
  previous_id text := current_setting('app.contract_scope_id', true);
  previous_token text := current_setting('app.contract_scope_token', true);
  days jsonb;
  reasons jsonb;
  texts jsonb;
  read_about jsonb;
  summary jsonb;
begin
  perform support.require_platform_metrics_reader(p_actor_person_id, p_actor_session_id);
  perform access_control.open_contract_scope('assistant_review', p_actor_person_id);

  with ended as (
    select (run.finished_at at time zone 'America/Bogota')::date as day, run.outcome
    from intelligence.runs as run
    where run.capability = 'signal-response' and run.finished_at >= since
  ),
  asked as (
    select (step.finished_at at time zone 'America/Bogota')::date as day,
           count(*) filter (where step.outcome = 'final') as accepted,
           count(*) filter (where step.outcome = 'refused') as refused,
           sum(step.cost_micro_usd) as cost
    from intelligence.run_steps as step
    where step.kind = 'request' and step.finished_at >= since
    group by 1
  ),
  per_day as (
    select day.on_day,
           count(ended.outcome) as runs,
           count(*) filter (where ended.outcome = 'answered') as by_model,
           count(*) filter (where ended.outcome = 'fallback') as by_rule,
           count(*) filter (where ended.outcome = 'cancelled') as cancelled,
           count(*) filter (where ended.outcome = 'failed') as broken
    from (select (today - back) as on_day from generate_series(0, days_needed - 1) as back) as day
    left join ended on ended.day = day.on_day
    group by day.on_day
  ),
  joined as (
    select per_day.*, coalesce(asked.accepted, 0) as accepted, coalesce(asked.refused, 0) as refused,
           coalesce(asked.cost, 0) as cost
    from per_day left join asked on asked.day = per_day.on_day
  ),
  total as (
    select sum(joined.runs) as runs, sum(joined.by_model) as by_model, sum(joined.by_rule) as by_rule,
           sum(joined.cancelled) as cancelled, sum(joined.broken) as broken,
           sum(joined.accepted) as accepted, sum(joined.refused) as refused, sum(joined.cost) as cost,
           -- `least` skips a null, and before the first run there is no day to count.
           (select least(days_needed, coalesce(today - min((run.started_at at time zone 'America/Bogota')::date) + 1, 0))
            from intelligence.runs as run where run.capability = 'signal-response') as days_counted,
           (select count(*) from intelligence.proposals as proposal where proposal.status = 'shadow') as proposals
    from joined
  ),
  shares as (
    select total.*,
           round(total.by_rule / nullif(total.by_model + total.by_rule, 0), 3) as without_model,
           round(total.refused / nullif(total.accepted + total.refused, 0), 3) as refused_share
    from total
  )
  select
    (select jsonb_agg(jsonb_build_object(
       'day', joined.on_day, 'runs', joined.runs, 'by_model', joined.by_model, 'by_rule', joined.by_rule,
       'cancelled', joined.cancelled, 'broken', joined.broken,
       'cost_usd', round(joined.cost / 1000000.0, 4)) order by joined.on_day desc) from joined),
    jsonb_build_object(
      'days_counted', shares.days_counted,
      'runs', shares.runs,
      'by_model', shares.by_model,
      'by_rule', shares.by_rule,
      'cancelled', shares.cancelled,
      'broken', shares.broken,
      'without_model_share', shares.without_model,
      'drafts', shares.accepted + shares.refused,
      'refused_share', shares.refused_share,
      'proposals_in_shadow', shares.proposals,
      'cost_usd', round(shares.cost / 1000000.0, 4),
      'verdict', case
        when shares.broken > 0 or shares.without_model >= without_model_most
          or shares.refused_share >= refused_most then 'exceeded'
        when shares.days_counted < days_needed or shares.proposals < proposals_needed then 'waiting'
        else 'met' end)
    into days, summary
  from shares;

  select coalesce(jsonb_agg(jsonb_build_object('reason', said.outcome_reason, 'runs', said.runs)
           order by said.runs desc, said.outcome_reason), '[]'::jsonb)
    into reasons
  from (
    select run.outcome_reason, count(*) as runs
    from intelligence.runs as run
    where run.capability = 'signal-response' and run.finished_at >= since and run.outcome_reason is not null
    group by run.outcome_reason
  ) as said;

  with shown as materialized (
    select written.id, written.kind, written.created_at, written.subject_person_id, jsonb_build_object(
      'id', written.id,
      'kind', written.kind,
      'written_by', written.written_by,
      'written_on', (written.created_at at time zone 'America/Bogota')::date,
      'signal_kind', written.signal_kind,
      'recipient', case when written.attended then 'professional' else 'self' end,
      'language', written.language,
      'message', written.message,
      'for_person', written.for_person,
      'figures', written.figures,
      -- A movement somebody named is hers: it is told that there is one, and not which.
      'movement', case when written.movement_id is not null then jsonb_build_object('name', (
        select known.name from catalog.movements as known
        where known.id = written.movement_id and known.content_scope = 'global')) end,
      'changes', coalesce((
        select jsonb_agg(jsonb_build_object('kind', change.kind, 'from', change.from_value,
                 'to', change.to_value, 'unit', change.unit) order by change.kind)
        from intelligence.proposal_changes as change
        where written.kind = 'proposal' and change.proposal_id = written.id), '[]'::jsonb)) as document
    from (
      select proposal.id, 'proposal' as kind,
             case when run.outcome = 'answered' then 'model' else 'rule' end as written_by,
             proposal.created_at, proposal.subject_person_id, proposal.signal_kind,
             proposal.relationship_id is not null as attended, proposal.language, proposal.message,
             proposal.for_person, proposal.figures, proposal.movement_id
      from intelligence.proposals as proposal
      join intelligence.runs as run on run.id = proposal.run_id
      where proposal.status = 'shadow'
      union all
      select notice.id, 'notice', notice.written_by, notice.created_at, notice.subject_person_id,
             notice.signal_kind, notice.relationship_id is not null, notice.language, notice.message,
             null, notice.figures, notice.movement_id
      from intelligence.notices as notice
      where notice.is_shadow
    ) as written
    order by written.created_at desc, written.id desc
    limit texts_most
  )
  select coalesce(jsonb_agg(shown.document order by shown.created_at desc, shown.id desc), '[]'::jsonb),
         coalesce(jsonb_agg(distinct jsonb_build_object('person', shown.subject_person_id, 'kind', shown.kind)),
                  '[]'::jsonb)
    into texts, read_about
  from shown;

  -- Before anything is answered: if this line cannot be written, nothing is read.
  insert into privacy.access_events (
    actor_person_id, subject_person_id, resource, purpose, result, request_id, access_mode)
  select p_actor_person_id, (named ->> 'person')::uuid,
         case named ->> 'kind' when 'proposal' then 'intelligence.proposals' else 'intelligence.notices' end,
         'assistant_shadow_review', 'allowed',
         coalesce(nullif(current_setting('app.request_id', true), '')::uuid, extensions.uuid_generate_v7()),
         'support_metadata'::privacy.access_mode
  from jsonb_array_elements(read_about) as named;

  perform planning.resume_contract_scope(previous_purpose, previous_id, previous_token);

  return jsonb_build_object(
    'generated_at', statement_timestamp(),
    'days_needed', days_needed,
    'without_model_limit', without_model_most,
    'refused_limit', refused_most,
    'proposals_needed', proposals_needed,
    'summary', summary,
    'days', days,
    'reasons', reasons,
    'texts', texts);
end
$function$;

comment on function support.read_assistant_runs(uuid, uuid) is
  'Fourteen days of the runs of the assistant and the last texts it kept in shadow, without their person.';

alter function support.read_assistant_runs(uuid, uuid) owner to allfit_owner;
revoke all on function support.read_assistant_runs(uuid, uuid) from public;
grant execute on function support.read_assistant_runs(uuid, uuid) to allfit_api;
