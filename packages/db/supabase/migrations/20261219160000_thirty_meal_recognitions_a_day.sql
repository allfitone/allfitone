-- TECH-405 — an account recognises at most thirty meals in any 24 hours.
--
-- Recognising a meal sends its photo to a model that is paid per call, and only the plan
-- bounded it (`require_recognition`): once a person had the feature, nothing counted. One
-- account with a script could run up the bill and hold the connections everybody shares.
--
-- Thirty in any 24 hours covers every meal of a day with room for retakes. The window
-- rolls rather than resetting at midnight, so there is no hour at which sixty become
-- possible. `claim_recognition` is called after the photo is cleaned and before it goes
-- to the model: it claims one and answers 0, or claims nothing and answers how many
-- seconds until the oldest recognition leaves the window, which the API sends back as a
-- 429 with `Retry-After`.
--
-- The table keeps one window per account and nothing about the meal: no photo, no
-- result. Rows older than 24 hours are dropped by the next claim of the same person.

set lock_timeout = '5s';
set statement_timeout = '60s';

begin;

create table nutrition.meal_recognitions (
  id uuid not null default extensions.uuid_generate_v7(),
  person_id uuid not null,
  recognized_at timestamptz not null default clock_timestamp(),
  constraint pk_meal_recognitions primary key (id),
  constraint fk_meal_recognitions_person foreign key (person_id) references identity.people(id) on delete restrict
);

create index idx_meal_recognitions_person on nutrition.meal_recognitions (person_id, recognized_at);

alter table nutrition.meal_recognitions owner to allfit_owner;
alter table nutrition.meal_recognitions enable row level security;
alter table nutrition.meal_recognitions force row level security;
revoke all on nutrition.meal_recognitions from public, allfit_api;

-- Reached only through `claim_recognition`, which runs as the owner for the person asking.
create policy meal_recognitions_all_self on nutrition.meal_recognitions
  for all to allfit_owner
  using (person_id = access_control.person())
  with check (person_id = access_control.person());

create function nutrition.claim_recognition(p_person_id uuid)
returns integer
language plpgsql
security definer
set search_path = pg_catalog
as $function$
declare
  allowed constant integer := 30;
  used integer;
  oldest timestamptz;
begin
  if access_control.actor_kind() <> 'person' or access_control.person() <> p_person_id then
    raise exception 'recognition person does not match the authenticated actor' using errcode = '42501';
  end if;

  -- One claim at a time per person: two photos sent together must not both take the last.
  perform pg_advisory_xact_lock(hashtextextended('nutrition.meal_recognitions:' || p_person_id::text, 0));

  delete from nutrition.meal_recognitions
  where person_id = p_person_id
    and recognized_at <= clock_timestamp() - interval '24 hours';

  select count(*)::integer, min(recognized_at)
  into used, oldest
  from nutrition.meal_recognitions
  where person_id = p_person_id;

  if used >= allowed then
    return greatest(ceil(extract(epoch from oldest + interval '24 hours' - clock_timestamp()))::integer, 1);
  end if;

  insert into nutrition.meal_recognitions (person_id) values (p_person_id);
  return 0;
end
$function$;

alter function nutrition.claim_recognition(uuid) owner to allfit_owner;
revoke all on function nutrition.claim_recognition(uuid) from public;
grant execute on function nutrition.claim_recognition(uuid) to allfit_api;

commit;
