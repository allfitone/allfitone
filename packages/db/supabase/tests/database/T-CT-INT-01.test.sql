-- T-CT-INT-01 — a visitor writes to the team (`OP-CT-001`): the message waits for the
-- worker, its event names nobody, it is deleted once it was emailed, and one connection
-- writes five times an hour. The tables are reachable only through the functions.

begin;

select plan(20);

create function pg_temp.h(n integer) returns bytea language sql immutable as $$
  select decode(lpad(to_hex(n), 64, '0'), 'hex')
$$;
create function pg_temp.writes(p_connection integer, p_body text default 'Hola') returns text
language sql as $$
  select contact.submit_message(
    ' Ana Ruiz ', 'ana@example.com', p_body, 'es', true, pg_temp.h(p_connection)
  )
$$;
create function pg_temp.events() returns bigint language sql as $$
  select count(*) from system.outbox_events where event_type = 'contact.message_received.v1'
$$;

select is(pg_temp.writes(1, E'Hola\nTengo un gimnasio.'), 'accepted', 'a message is accepted');
select is(
  (select concat_ws('|', name, email, body, language) from contact.messages),
  E'Ana Ruiz|ana@example.com|Hola\nTengo un gimnasio.|es',
  'and kept as it was written, with the name trimmed'
);
select is(pg_temp.events(), 1::bigint, 'one event waits for the worker');
select is(
  (select payload from system.outbox_events where event_type = 'contact.message_received.v1'),
  '{}'::jsonb,
  'and it says nothing about who wrote'
);

select throws_ok(
  $$ select contact.submit_message('Ana', 'ana@example.com', 'Hola', 'es', false, pg_temp.h(2)) $$,
  '22023', 'a contact message needs the data authorization',
  'nothing is stored without the authorization'
);
select throws_ok(
  $$ select contact.submit_message('Ana', 'ana@example.com', E' \n ', 'es', true, pg_temp.h(2)) $$,
  '23514', null, 'nor a blank message'
);
select throws_ok(
  $$ select contact.submit_message('Ana', 'ana@example.com', repeat('a', 4001), 'es', true, pg_temp.h(2)) $$,
  '23514', null, 'nor one past the limit'
);
select throws_ok(
  $$ select contact.submit_message('Ana', 'ana@example.com', 'Hola', 'es', true, '\x01'::bytea) $$,
  '22023', 'invalid contact message', 'nor one from a connection that is not a hash'
);

select is(
  (select string_agg(pg_temp.writes(1), ',') from generate_series(1, 5)),
  'accepted,accepted,accepted,accepted,rate_limited',
  'the sixth message of the hour from one connection is refused'
);
select is(pg_temp.writes(3), 'accepted', 'another connection still writes');
select is(pg_temp.events(), 6::bigint, 'and a refused message tells the worker nothing');

update contact.rate_windows set expires_at = clock_timestamp() - interval '1 second'
where connection_hash = pg_temp.h(1);
select is(pg_temp.writes(1), 'accepted', 'an hour later the first connection writes again');

create temporary table first_event on commit drop as
select outbox.id
from system.outbox_events as outbox
join contact.messages as message on message.id = outbox.aggregate_id
where message.body like '%gimnasio%';

select ok(
  not has_table_privilege('allfit_api', 'contact.messages', 'SELECT')
    and not has_table_privilege('allfit_api', 'contact.messages', 'INSERT')
    and not has_table_privilege('allfit_api', 'contact.messages', 'DELETE')
    and not has_table_privilege('allfit_api', 'contact.rate_windows', 'SELECT'),
  'the runtime role holds no privilege on the tables'
);
select ok(
  (select bool_and(relrowsecurity and relforcerowsecurity)
   from pg_class where relnamespace = 'contact'::regnamespace and relkind = 'r'),
  'and both have row security enabled and forced'
);

grant select on first_event to allfit_api;
set local role allfit_api;

select throws_ok(
  $$ select * from contact.prepare_message_delivery((select id from first_event)) $$,
  '42501', 'worker actor required', 'only the worker reads a message'
);
select throws_ok(
  $$ select contact.forget_delivered_message((select id from first_event)) $$,
  '42501', 'worker actor required', 'and only the worker deletes one'
);

select set_config('app.actor_kind', 'worker', true);
select is(
  (select concat_ws('|', delivery_state, sender_name, sender_email, body, language)
   from contact.prepare_message_delivery((select id from first_event))),
  E'ready|Ana Ruiz|ana@example.com|Hola\nTengo un gimnasio.|es',
  'the worker reads what the email carries'
);
select contact.forget_delivered_message((select id from first_event));
select is(
  (select delivery_state from contact.prepare_message_delivery((select id from first_event))),
  'skipped', 'once emailed it is gone, so a repeated event sends nothing'
);
select is(
  (select delivery_state from contact.prepare_message_delivery('019d1000-0000-7000-8000-000000000009')),
  'skipped', 'and neither does an event that does not exist'
);

reset role;
select is((select count(*) from contact.messages), 6::bigint, 'the messages still to be emailed stay');

select * from finish();
rollback;
