-- TECH-394 — «mis rutinas» picks every routine's cover in one pass over the catalogue.
--
-- `read_my_content` asked `pick_routine_cover` once per routine, and each call crossed
-- the whole catalogue again: the regions of every programme, then the photograph of
-- every programme for whoever asks. With eight routines that was eight passes and two
-- hundred photographs per read, 86 % of its time, and the read Hoy waits on.
--
-- The claim is physical, so it is counted rather than timed: a time depends on the
-- machine, a number of passes does not. `track_functions` makes PostgreSQL count the
-- calls of this transaction, and the regions are the pass that has to happen once.
--
-- The count was written first and seen to fail with one pass per routine.

begin;

select plan(3);

-- Counted in this transaction only, and only for this test.
set local track_functions = 'all';

insert into identity.people (id, given_name, family_name, biological_sex)
values ('019f9400-0000-7000-8000-000000000001', 'Quien', 'Cuenta', 'female');

-- One movement for the legs and one for the chest, so a routine's region can differ.
insert into catalog.movements (id, discipline_code, name, normalized_name, content_scope, status)
values
  ('019f9400-0000-7000-8000-0000000000f1', 'test_strength', 'Sentadilla de prueba',
   'sentadilla de prueba', 'global', 'published'),
  ('019f9400-0000-7000-8000-0000000000f2', 'test_strength', 'Press de prueba',
   'press de prueba', 'global', 'published');

insert into catalog.muscles (id, code, name, region, body_slug, status, display_order)
values
  ('019f9400-0000-7000-8000-0000000000a1', 'test_phy_quads', 'Cuádriceps de prueba',
   'lower', 'quadriceps', 'published', 1),
  ('019f9400-0000-7000-8000-0000000000a2', 'test_phy_chest', 'Pecho de prueba',
   'upper', 'chest', 'published', 2);

insert into catalog.movement_muscles (movement_id, muscle_id, is_primary)
values
  ('019f9400-0000-7000-8000-0000000000f1', '019f9400-0000-7000-8000-0000000000a1', true),
  ('019f9400-0000-7000-8000-0000000000f2', '019f9400-0000-7000-8000-0000000000a2', true);

-- Two catalogue programmes to lend a face: c1 works the legs and c2 the chest. Built as
-- `postgres`, because a global programme belongs to nobody.
insert into planning.session_templates (id, content_scope, discipline_code, status)
values
  ('019f9400-0000-7000-8000-0000000000b1', 'global', 'test_strength', 'published'),
  ('019f9400-0000-7000-8000-0000000000b2', 'global', 'test_strength', 'published');
insert into planning.programs (id, content_scope, status)
values
  ('019f9400-0000-7000-8000-0000000000c1', 'global', 'published'),
  ('019f9400-0000-7000-8000-0000000000c2', 'global', 'published');

select set_config('app.planning_publication', 'true', true);
insert into planning.session_template_versions (
  id, template_id, version_number, discipline_code, activity_type_id, title, content_hash
) values
  ('019f9400-0000-7000-8000-0000000000d1', '019f9400-0000-7000-8000-0000000000b1', 1,
   'test_strength', '019c0000-0000-7000-8000-000000000011', 'Pierna', decode(repeat('d1', 32), 'hex')),
  ('019f9400-0000-7000-8000-0000000000d2', '019f9400-0000-7000-8000-0000000000b2', 1,
   'test_strength', '019c0000-0000-7000-8000-000000000011', 'Pecho', decode(repeat('d2', 32), 'hex'));
insert into planning.planned_steps (id, template_version_id, position, movement_id)
values
  ('019f9400-0000-7000-8000-0000000000e1', '019f9400-0000-7000-8000-0000000000d1', 1,
   '019f9400-0000-7000-8000-0000000000f1'),
  ('019f9400-0000-7000-8000-0000000000e2', '019f9400-0000-7000-8000-0000000000d2', 1,
   '019f9400-0000-7000-8000-0000000000f2');
insert into planning.program_versions (id, program_id, version_number, title, content_hash)
values
  ('019f9400-0000-7000-8000-000000000061', '019f9400-0000-7000-8000-0000000000c1', 1,
   'Piernas', decode(repeat('61', 32), 'hex')),
  ('019f9400-0000-7000-8000-000000000062', '019f9400-0000-7000-8000-0000000000c2', 1,
   'Pecho', decode(repeat('62', 32), 'hex'));
insert into planning.program_version_sessions (program_version_id, template_version_id, position, week, day)
values
  ('019f9400-0000-7000-8000-000000000061', '019f9400-0000-7000-8000-0000000000d1', 1, 1, 1),
  ('019f9400-0000-7000-8000-000000000062', '019f9400-0000-7000-8000-0000000000d2', 1, 1, 1);
select set_config('app.planning_publication', '', true);

insert into planning.program_cover_photos (program_id, audience, object_key)
select program.id, audience.code::identity.biological_sex,
       'programs/' || program.id || '/' || audience.code || '/prueba.webp'
from (values ('019f9400-0000-7000-8000-0000000000c1'::uuid),
             ('019f9400-0000-7000-8000-0000000000c2'::uuid)) as program(id)
cross join (values ('male'), ('female')) as audience(code);

-- A published routine of her own that works one movement.
create function pg_temp.published_routine(title text, movement uuid, seed integer) returns uuid
language plpgsql as $$
declare
  template jsonb;
  draft jsonb;
begin
  template := (planning.create_my_session_template(
    '019f9400-0000-7000-8000-000000000001', 'test_strength', title,
    ('94000000-0000-4000-8000-' || lpad((seed * 3 + 1)::text, 12, '0'))::uuid,
    extensions.uuid_generate_v7(), decode(repeat(lpad(to_hex(seed * 3 + 1), 2, '0'), 32), 'hex'))).template;
  draft := (planning.replace_my_session_template_draft(
    '019f9400-0000-7000-8000-000000000001', (template->>'id')::uuid,
    template->'draft'->>'etag',
    jsonb_build_object(
      'title', title,
      'activity_type_id', '019c0000-0000-7000-8000-000000000011',
      'steps', jsonb_build_array(jsonb_build_object(
        'position', 1,
        'movement_id', movement,
        'target', jsonb_build_object('family', 'strength', 'target_sets', 3, 'target_reps', 10)))),
    ('94000000-0000-4000-8000-' || lpad((seed * 3 + 2)::text, 12, '0'))::uuid,
    extensions.uuid_generate_v7(), decode(repeat(lpad(to_hex(seed * 3 + 2), 2, '0'), 32), 'hex'))).draft;
  perform planning.publish_my_session_template(
    '019f9400-0000-7000-8000-000000000001', (template->>'id')::uuid, draft->>'etag',
    ('94000000-0000-4000-8000-' || lpad((seed * 3 + 3)::text, 12, '0'))::uuid,
    extensions.uuid_generate_v7(), decode(repeat(lpad(to_hex(seed * 3 + 3), 2, '0'), 32), 'hex'));
  return (template->>'id')::uuid;
end
$$;

set local role allfit_owner;
select set_config('app.actor_kind', 'person', true);
select set_config('app.actor_person_id', '019f9400-0000-7000-8000-000000000001', true);

-- Two for the legs and one for the chest. Created in this order, their identifiers sort
-- the same way, which puts the odd one at an end of the arrays the pass is given.
select pg_temp.published_routine('Pierna A', '019f9400-0000-7000-8000-0000000000f1', 1) as routine_a,
       pg_temp.published_routine('Pierna B', '019f9400-0000-7000-8000-0000000000f1', 2) as routine_b,
       pg_temp.published_routine('Pecho C', '019f9400-0000-7000-8000-0000000000f2', 3) as routine_c \gset

select coalesce(pg_stat_get_xact_function_calls('planning.program_regions(uuid[])'::regprocedure), 0)
  as passes_before \gset

select planning.read_my_content('019f9400-0000-7000-8000-000000000001') as read_back \gset

select is(
  coalesce(pg_stat_get_xact_function_calls('planning.program_regions(uuid[])'::regprocedure), 0)
    - :passes_before,
  1::bigint,
  'T-PLN-PHY-01 reading three routines crosses the catalogue once, not once per routine');

select is(
  (select count(*)::integer from jsonb_array_elements(:'read_back'::jsonb) as mine(item)
   where item->>'cover_object_key' is not null),
  3,
  'T-PLN-PHY-02 and every one of them still gets a photograph');

-- One pass must not change the answer: each routine still wears a photograph of its own
-- region, from her set. A region paired with the wrong routine fails here.
select is(
  (select jsonb_object_agg(item->>'title', item->>'cover_object_key')
   from jsonb_array_elements(:'read_back'::jsonb) as mine(item)),
  jsonb_build_object(
    'Pierna A', 'programs/019f9400-0000-7000-8000-0000000000c1/female/prueba.webp',
    'Pierna B', 'programs/019f9400-0000-7000-8000-0000000000c1/female/prueba.webp',
    'Pecho C', 'programs/019f9400-0000-7000-8000-0000000000c2/female/prueba.webp'),
  'T-PLN-PHY-03 and each wears a photograph of the region it works');

select * from finish();

rollback;
