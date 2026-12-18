-- TECH-394 — a row rule reads who is asking inline, without a function call per row.
--
-- `access_control.person()`, `account()`, `actor_kind()` and `is_self()` are what the
-- row rules ask of every row they look at. They carried `set search_path`, and
-- PostgreSQL never inlines a function with a `SET`, so every row paid a full call.
-- One page of a hundred movements made about ten thousand calls to `person()` alone:
-- the rules of the link tables check the movement and the muscle again for every row.
--
-- Without the `SET` the planner copies their body into the query, and the rule reads
-- `current_setting` directly. Locally, a page of movements went from ~170 ms to ~145 ms
-- and «mis rutinas» from ~180 ms to ~140 ms, with no call left to count.
--
-- **Nothing they answer changes.** The bodies are the same expressions. The fixed
-- `search_path` stays the rule for `SECURITY DEFINER` functions, and these four are not:
-- they run with whoever calls them. Every function and type the bodies name is written
-- with its schema (`pg_catalog.current_setting`, `pg_catalog.uuid`,
-- `operator(pg_catalog.=)`), so a caller's search path cannot redirect them either.
-- `nullif` and `coalesce` are part of the language, not functions, and resolve nowhere.
-- Owner, grants and `parallel safe` stay as `20260806120000` set them.

set lock_timeout = '5s';
set statement_timeout = '60s';

begin;

create or replace function access_control.actor_kind()
returns identity.actor_kind
language sql
stable
parallel safe
as $function$
  select coalesce(nullif(pg_catalog.current_setting('app.actor_kind', true), ''), 'anonymous')::identity.actor_kind
$function$;

create or replace function access_control.account()
returns uuid
language sql
stable
parallel safe
as $function$
  select nullif(pg_catalog.current_setting('app.actor_account_id', true), '')::pg_catalog.uuid
$function$;

create or replace function access_control.person()
returns uuid
language sql
stable
parallel safe
as $function$
  select nullif(pg_catalog.current_setting('app.actor_person_id', true), '')::pg_catalog.uuid
$function$;

create or replace function access_control.is_self(target_person_id uuid)
returns boolean
language sql
stable
parallel safe
as $function$
  select target_person_id is not null
     and target_person_id operator(pg_catalog.=) access_control.person()
$function$;

commit;
