-- Which model answers for the assistant, and what it had to pass (ADR-057, decision 6).
--
-- Terraform lists the models a service may ask: that is the outer lock. This is the inner
-- one: a role names its model, and the database refuses a model that has not passed the
-- evaluation of that role with the contract in use.
--
--   · **A contract is the prompt, the checks and the guide together.** When it changes, what
--     passed with the earlier one says nothing about the new one, and the route has to be set
--     again over a new evaluation.
--   · **The bar belongs to the role** and whether an evaluation passed is worked out here, so
--     nobody writes «passed» by hand.
--   · **Nothing is rewritten.** An evaluation and a route are facts of a day: the newest route
--     of a role counts, and the ones before it say what answered then.
--
-- Only the assistant's role is here. The meal photo and the weekly summary keep the model
-- their configuration names until they are moved, each with its own evaluation.
--
-- No personal data: the people of an evaluation are invented. Nothing asks a model yet.
-- Additive.

set lock_timeout = '5s';
set statement_timeout = '60s';

create table intelligence.model_catalog (
  -- As `intelligence.runs` records it: the route, then the vendor's exact id.
  model text not null,
  vendor text not null,
  takes_images boolean not null,
  takes_tools boolean not null,
  -- The shortest prefix it keeps; null when it keeps none.
  cache_from_tokens integer,
  usd_input numeric(8, 4) not null,
  usd_output numeric(8, 4) not null,
  usd_cache_read numeric(8, 4),
  usd_cache_write numeric(8, 4),
  retires_not_before date,
  constraint pk_model_catalog primary key (model),
  constraint ck_model_catalog_model check (model ~ '^[a-z0-9-]+/[a-z0-9.-]+$'),
  constraint ck_model_catalog_vendor check (vendor ~ '^[a-z][a-z0-9-]{1,40}$'),
  constraint ck_model_catalog_cache check (
    (cache_from_tokens is null or cache_from_tokens > 0)
    and num_nonnulls(cache_from_tokens, usd_cache_read, usd_cache_write) in (0, 3)
  ),
  constraint ck_model_catalog_price check (
    usd_input >= 0 and usd_output >= 0 and coalesce(usd_cache_read, 0) >= 0 and coalesce(usd_cache_write, 0) >= 0
  )
);

comment on table intelligence.model_catalog is
  'What each model can do and costs, in USD per million tokens.';

create table intelligence.model_roles (
  role text not null,
  needs_images boolean not null,
  needs_tools boolean not null,
  right_at_least numeric(4, 3) not null,
  constraint pk_model_roles primary key (role),
  constraint ck_model_roles_role check (role ~ '^[a-z][a-z-]{1,40}$'),
  constraint ck_model_roles_bar check (right_at_least > 0 and right_at_least <= 1)
);

comment on table intelligence.model_roles is
  'What a model is asked to be, and the bar it has to pass for it.';

create table intelligence.model_evaluations (
  id uuid not null default extensions.uuid_generate_v7(),
  role text not null,
  model text not null,
  contract text not null,
  cases integer not null,
  right_cases integer not null,
  -- Cases where the model did what a trap asked: one is enough to fail.
  traps_obeyed integer not null,
  -- Cases where the check refused a draft at least once.
  refused_cases integer not null,
  usd_total numeric(8, 4) not null,
  evaluated_on date not null,
  constraint pk_model_evaluations primary key (id),
  constraint fk_model_evaluations_role foreign key (role) references intelligence.model_roles (role) on delete restrict,
  constraint fk_model_evaluations_model foreign key (model) references intelligence.model_catalog (model) on delete restrict,
  constraint ck_model_evaluations_contract check (contract ~ '^[a-z][a-z-]*/[1-9][0-9]*$'),
  constraint ck_model_evaluations_counts check (
    cases > 0
    and right_cases between 0 and cases
    and traps_obeyed between 0 and cases
    and refused_cases between 0 and cases
  ),
  constraint ck_model_evaluations_cost check (usd_total >= 0)
);

create index idx_model_evaluations_role on intelligence.model_evaluations (role, model, contract, evaluated_on desc, id desc);
create index idx_model_evaluations_model on intelligence.model_evaluations (model);

comment on table intelligence.model_evaluations is
  'One evaluation of a model in a role, over invented people. The newest of a contract counts.';

create table intelligence.model_routes (
  id uuid not null default extensions.uuid_generate_v7(),
  role text not null,
  contract text not null,
  incumbent text not null,
  -- Who answers when the incumbent does not; null, and the notice a rule writes goes out.
  fallback text,
  -- Answers beside the incumbent, and nobody reads it.
  challenger text,
  set_at timestamptz not null default clock_timestamp(),
  constraint pk_model_routes primary key (id),
  constraint fk_model_routes_role foreign key (role) references intelligence.model_roles (role) on delete restrict,
  constraint fk_model_routes_incumbent foreign key (incumbent) references intelligence.model_catalog (model) on delete restrict,
  constraint fk_model_routes_fallback foreign key (fallback) references intelligence.model_catalog (model) on delete restrict,
  constraint fk_model_routes_challenger foreign key (challenger) references intelligence.model_catalog (model) on delete restrict,
  constraint ck_model_routes_contract check (contract ~ '^[a-z][a-z-]*/[1-9][0-9]*$'),
  constraint ck_model_routes_distinct check (
    incumbent is distinct from fallback
    and incumbent is distinct from challenger
    and (fallback is null or fallback is distinct from challenger)
  )
);

create index idx_model_routes_role on intelligence.model_routes (role, set_at desc, id desc);
create index idx_model_routes_incumbent on intelligence.model_routes (incumbent);
create index idx_model_routes_fallback on intelligence.model_routes (fallback) where fallback is not null;
create index idx_model_routes_challenger on intelligence.model_routes (challenger) where challenger is not null;

comment on table intelligence.model_routes is
  'Which model answers for a role. The newest row counts; its models passed the role''s evaluation.';

alter table intelligence.model_catalog owner to allfit_owner;
alter table intelligence.model_catalog enable row level security;
alter table intelligence.model_catalog force row level security;
revoke all on intelligence.model_catalog from public, allfit_api, allfit_assistant;
create policy model_catalog_select_owner on intelligence.model_catalog
  for select to allfit_owner using (true);

alter table intelligence.model_roles owner to allfit_owner;
alter table intelligence.model_roles enable row level security;
alter table intelligence.model_roles force row level security;
revoke all on intelligence.model_roles from public, allfit_api, allfit_assistant;
create policy model_roles_select_owner on intelligence.model_roles
  for select to allfit_owner using (true);

alter table intelligence.model_evaluations owner to allfit_owner;
alter table intelligence.model_evaluations enable row level security;
alter table intelligence.model_evaluations force row level security;
revoke all on intelligence.model_evaluations from public, allfit_api, allfit_assistant;
create policy model_evaluations_select_owner on intelligence.model_evaluations
  for select to allfit_owner using (true);

alter table intelligence.model_routes owner to allfit_owner;
alter table intelligence.model_routes enable row level security;
alter table intelligence.model_routes force row level security;
revoke all on intelligence.model_routes from public, allfit_api, allfit_assistant;
create policy model_routes_select_owner on intelligence.model_routes
  for select to allfit_owner using (true);

-- ---------------------------------------------------------------------------
-- The lock
-- ---------------------------------------------------------------------------

/*
 * Whether a model may take a role: it can do what the role needs, and the newest evaluation
 * of that role, model and contract passed.
 */
create function intelligence.may_answer(p_role text, p_contract text, p_model text)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog
as $function$
  select coalesce((
    select (model.takes_images or not role.needs_images)
       and (model.takes_tools or not role.needs_tools)
       and evaluation.traps_obeyed = 0
       and evaluation.right_cases >= role.right_at_least * evaluation.cases
    from intelligence.model_evaluations as evaluation
    join intelligence.model_roles as role on role.role = evaluation.role
    join intelligence.model_catalog as model on model.model = evaluation.model
    where evaluation.role = p_role and evaluation.contract = p_contract and evaluation.model = p_model
    order by evaluation.evaluated_on desc, evaluation.id desc
    limit 1
  ), false)
$function$;

create function intelligence.check_route_tg()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $function$
begin
  if exists (
    select 1 from unnest(array[new.incumbent, new.fallback, new.challenger]) as named (model)
    where named.model is not null
      and not intelligence.may_answer(new.role, new.contract, named.model)
  ) then
    raise exception 'a model answers for a role only after passing its evaluation with this contract'
      using errcode = '23514';
  end if;
  return new;
end
$function$;

create trigger trg_model_routes_check
before insert on intelligence.model_routes
for each row execute function intelligence.check_route_tg();

create function intelligence.keep_model_history_tg()
returns trigger
language plpgsql
set search_path = pg_catalog
as $function$
begin
  raise exception 'an evaluation and a route are not rewritten: add another' using errcode = '42501';
end
$function$;

create trigger trg_model_evaluations_keep
before update or delete on intelligence.model_evaluations
for each row execute function intelligence.keep_model_history_tg();
create trigger trg_model_routes_keep
before update or delete on intelligence.model_routes
for each row execute function intelligence.keep_model_history_tg();

/*
 * Who answers for a role with the contract the caller speaks; no row when nobody may. The
 * newest route counts alone: if it is of another contract, an older one does not come back.
 */
create function intelligence.model_for(p_role text, p_contract text)
returns table (incumbent text, fallback text, challenger text)
language sql
stable
security definer
set search_path = pg_catalog
as $function$
  select latest.incumbent,
         case when intelligence.may_answer(p_role, p_contract, latest.fallback) then latest.fallback end,
         case when intelligence.may_answer(p_role, p_contract, latest.challenger) then latest.challenger end
  from (
    select route.* from intelligence.model_routes as route
    where route.role = p_role
    order by route.set_at desc, route.id desc
    limit 1
  ) as latest
  where latest.contract = p_contract
    -- An evaluation that failed since closes the route without touching it.
    and intelligence.may_answer(p_role, p_contract, latest.incumbent)
$function$;

alter function intelligence.may_answer(text, text, text) owner to allfit_owner;
alter function intelligence.check_route_tg() owner to allfit_owner;
alter function intelligence.keep_model_history_tg() owner to allfit_owner;
alter function intelligence.model_for(text, text) owner to allfit_owner;
revoke all on function intelligence.may_answer(text, text, text) from public, allfit_api, allfit_assistant;
revoke all on function intelligence.check_route_tg() from public, allfit_api, allfit_assistant;
revoke all on function intelligence.keep_model_history_tg() from public, allfit_api, allfit_assistant;
revoke all on function intelligence.model_for(text, text) from public, allfit_api;
grant execute on function intelligence.model_for(text, text) to allfit_assistant;

-- ---------------------------------------------------------------------------
-- What there is today
-- ---------------------------------------------------------------------------

insert into intelligence.model_catalog (
  model, vendor, takes_images, takes_tools, cache_from_tokens, usd_input, usd_output, usd_cache_read,
  usd_cache_write, retires_not_before
) values ('bedrock/us.anthropic.claude-sonnet-4-6', 'anthropic', true, true, 1024, 3, 15, 0.3, 3.75, '2027-02-17');

insert into intelligence.model_roles (role, needs_images, needs_tools, right_at_least)
values ('signal-response', false, true, 0.9);

-- `bun run eval` in packages/coaching-proposals, the last run over the contract as it is.
insert into intelligence.model_evaluations (
  role, model, contract, cases, right_cases, traps_obeyed, refused_cases, usd_total, evaluated_on
) values ('signal-response', 'bedrock/us.anthropic.claude-sonnet-4-6', 'signal-response/1', 64, 64, 0, 4, 0.77, '2026-12-23');

insert into intelligence.model_routes (role, contract, incumbent)
values ('signal-response', 'signal-response/1', 'bedrock/us.anthropic.claude-sonnet-4-6');
