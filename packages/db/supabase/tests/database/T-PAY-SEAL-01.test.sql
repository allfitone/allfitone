-- T-PAY-SEAL-01 — ADR-056: a gym's gateway tokens live sealed in the database.
--
-- Decided on 9 December 2026, replacing ADR-048 decision 6: the tokens are stored encrypted
-- with AES-256-GCM under a key the database never holds. The row carries the sealed envelope
-- (`v1.nonce.ciphertext.tag`), never a pointer to another store and never a plain token, so a
-- leaked dump or backup still cannot charge anybody.

begin;

select plan(7);

select has_column(
  'payments', 'gateway_credentials', 'sealed_tokens',
  'the credentials row holds the sealed tokens'
);

select hasnt_column(
  'payments', 'gateway_credentials', 'credential_secret_ref',
  'and no pointer to an external secret store'
);

select col_not_null(
  'payments', 'gateway_credentials', 'sealed_tokens',
  'a connection without tokens is not a connection'
);

insert into organizations.organizations (id, type_code, display_name, responsible_party)
values
  ('019c9a00-0000-7000-8000-000000000101', 'gym', 'Gimnasio Uno',
   '{"party_kind":"legal_entity","party_name":"Uno SAS","purpose":"studio_operations"}'),
  ('019c9a00-0000-7000-8000-000000000102', 'gym', 'Gimnasio Dos',
   '{"party_kind":"legal_entity","party_name":"Dos SAS","purpose":"studio_operations"}');

insert into payments.gateway_connections (id, organization_id, provider, status)
values
  ('019c9a00-0000-7000-8000-000000000301', '019c9a00-0000-7000-8000-000000000101',
   'mercado_pago', 'active'),
  ('019c9a00-0000-7000-8000-000000000302', '019c9a00-0000-7000-8000-000000000102',
   'mercado_pago', 'active');

select throws_ok(
  $$insert into payments.gateway_credentials
      (connection_id, organization_id, external_account_ref, sealed_tokens)
    values ('019c9a00-0000-7000-8000-000000000301', '019c9a00-0000-7000-8000-000000000101',
            'mp-account-uno', 'APP_USR-1234-plain-access-token')$$,
  '23514',
  null,
  'a plain token is refused: only a sealed envelope fits'
);

select throws_ok(
  $$insert into payments.gateway_credentials
      (connection_id, organization_id, external_account_ref, sealed_tokens)
    values ('019c9a00-0000-7000-8000-000000000301', '019c9a00-0000-7000-8000-000000000101',
            'mp-account-uno', 'vault://gateway/uno')$$,
  '23514',
  null,
  'and so is a pointer to a secret store'
);

select lives_ok(
  $$insert into payments.gateway_credentials
      (connection_id, organization_id, external_account_ref, sealed_tokens)
    values ('019c9a00-0000-7000-8000-000000000302', '019c9a00-0000-7000-8000-000000000102',
            'mp-account-dos', 'v1.bm9uY2Utbm9uY2U.Y2lwaGVydGV4dA.dGFnLXRhZy10YWc')$$,
  'a sealed envelope is stored'
);

select has_function(
  'payments', 'record_gateway_tokens_refreshed', array['uuid', 'text', 'timestamp with time zone'],
  'the worker records the renewed sealed tokens together with their expiry'
);

select * from finish();

rollback;
