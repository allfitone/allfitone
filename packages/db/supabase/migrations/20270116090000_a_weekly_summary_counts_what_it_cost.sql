-- A weekly summary counts what it cost (ADR-053, decisions 10 and 11; ADR-057, decisions 5
-- and 6; TECH-353).
--
-- The run of a weekly summary kept its model and its tokens and no cost, and the spend of a
-- day counted only what the assistant's own service asked. The first summary written in
-- production, on 25 December 2026, cost USD 0.0079 that nothing recorded.
--
--   · **The cost is worked out here, from the catalogue,** like a step of the assistant: the
--     tokens of the run at the price of its exact model. A model the catalogue does not
--     price, or one that gave no usage, leaves the cost unknown rather than zero.
--   · **The day counts it under its own role,** `weekly-summary`, so `spend_days` says what
--     each of the two spent. A run that asked a model is one request, also when its answer
--     was refused or never came. A week with nothing logged asks nobody and adds nothing.
--   · **The role is declared for that, with the bar of its evaluation:** nine answers in ten
--     shown. Its model is still the one the configuration names; no route is set here.
--   · **Nothing stops a summary at the ceiling of a day yet.** What bounds it is the ceiling
--     of a week her plan gives each person. `usd_a_day` is asked of the assistant's role alone.
--   · **A person's request writes the summary's line and no other.** It reads, adds and adds
--     up that one; the assistant's lines stay the assistant's, and no line is deleted.
--
-- `finish_weekly_summary` is the one of `20261222120000` with the cost added. Additive.

set lock_timeout = '5s';
set statement_timeout = '60s';

insert into intelligence.model_roles (role, needs_images, needs_tools, right_at_least)
values ('weekly-summary', false, false, 0.9);

-- The request that closes a summary is a person's, and this line is nobody's in particular.
create policy spend_days_select_summary on intelligence.spend_days
  for select to allfit_owner
  using (role = 'weekly-summary' and (select access_control.actor_kind() = 'person'));
create policy spend_days_insert_summary on intelligence.spend_days
  for insert to allfit_owner
  with check (role = 'weekly-summary' and (select access_control.actor_kind() = 'person'));
create policy spend_days_update_summary on intelligence.spend_days
  for update to allfit_owner
  using (role = 'weekly-summary' and (select access_control.actor_kind() = 'person'))
  with check (role = 'weekly-summary' and (select access_control.actor_kind() = 'person'));

create or replace function intelligence.finish_weekly_summary(
  p_person_id uuid,
  p_run_id uuid,
  p_outcome text,
  p_model text,
  p_input_tokens integer,
  p_output_tokens integer,
  p_summary jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  run intelligence.runs%rowtype;
  kept intelligence.weekly_summaries%rowtype;
  account_open boolean;
  cost bigint;
begin
  if access_control.actor_kind() is distinct from 'person'
     or access_control.person() is distinct from p_person_id then
    raise exception 'a weekly summary is closed only by its own person' using errcode = '42501';
  end if;
  if p_outcome is null
     or p_outcome not in ('answered', 'unavailable', 'refused', 'nothing-logged')
     or (p_outcome = 'answered') <> (p_summary is not null) then
    raise exception 'a run ends answered with its summary, or without one' using errcode = '22023';
  end if;

  select * into run from intelligence.runs
  where id = p_run_id and actor_person_id = p_person_id and capability = 'weekly-summary'
  for update;
  if not found then
    raise exception 'run not found' using errcode = 'P0002';
  end if;

  -- An erasure holds this row, so an answer lands before it, or after it and is dropped.
  select person.status = 'active' into account_open
  from identity.people as person where person.id = p_person_id for key share;

  -- Closing twice changes nothing: the run says what it became the first time.
  if run.outcome is null then
    -- Dollars a million tokens are millionths of a dollar a token. Unknown stays unknown.
    select ceil(p_input_tokens * price.usd_input + p_output_tokens * price.usd_output)::bigint
    into cost from intelligence.model_catalog as price where price.model = p_model;

    update intelligence.runs
    set outcome = p_outcome, finished_at = clock_timestamp(), model = p_model,
        input_tokens = p_input_tokens, output_tokens = p_output_tokens, cost_micro_usd = cost
    where id = p_run_id;

    -- A model was asked: the day counts the request, and what it cost when that is known.
    insert into intelligence.spend_days as spent (day, role, model, requests, cost_micro_usd)
    select (clock_timestamp() at time zone 'UTC')::date, 'weekly-summary', price.model, 1, coalesce(cost, 0)
    from intelligence.model_catalog as price where price.model = p_model
    on conflict (day, role, model) do update
    set requests = spent.requests + 1, cost_micro_usd = spent.cost_micro_usd + excluded.cost_micro_usd;

    if p_outcome = 'answered' and account_open then
      insert into intelligence.weekly_summaries (
        person_id, week_starts_on, run_id, overview, training, nutrition, changes, sources, model
      ) values (
        p_person_id, run.week_starts_on, p_run_id,
        p_summary->>'overview', p_summary->>'training', p_summary->>'nutrition', p_summary->>'changes',
        array(select jsonb_array_elements_text(p_summary->'sources')), p_model
      )
      -- Asking again replaces it: the week keeps one summary.
      on conflict (person_id, week_starts_on) do update
      set run_id = excluded.run_id, overview = excluded.overview, training = excluded.training,
          nutrition = excluded.nutrition, changes = excluded.changes, sources = excluded.sources,
          model = excluded.model, generated_at = clock_timestamp();
    end if;
  end if;

  select * into kept from intelligence.weekly_summaries
  where person_id = p_person_id and run_id = p_run_id;
  return case when found then intelligence.weekly_summary_json(kept) end;
end
$function$;
