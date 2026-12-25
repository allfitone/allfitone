/*
 * ADR-056 (9 December 2026, replacing ADR-048 decision 6): a gym's gateway tokens live sealed
 * in the database.
 *
 * ADR-048 kept each gym's tokens in its own Secrets Manager secret and only a pointer here. The
 * owner chose instead to keep them in this row, encrypted by the API and the worker with
 * AES-256-GCM under `GATEWAY_CREDENTIALS_KEY`, a key the database never holds. The promise of
 * the original column stands: nothing in this database alone can charge anybody, because a
 * dump or a backup carries only ciphertext.
 *
 * - `credential_secret_ref` becomes `sealed_tokens`, the envelope `v1.nonce.ciphertext.tag` in
 *   base64url. The check refuses a plain token or a pointer, so a mistake fails loudly.
 * - The envelope's authenticated data binds it to its connection and gym, so an envelope
 *   copied to another row does not open.
 * - Connecting no longer writes to a second store: the API exchanges the code, then records
 *   the connection and its sealed tokens in one transaction (AGENTS.md section 8 holds).
 *
 * No environment has a Mercado Pago application yet (TECH-307). Should a row still hold a
 * pointer, the check stops this migration instead of keeping it.
 */

set lock_timeout = '5s';
set statement_timeout = '60s';

alter table payments.gateway_credentials
  rename column credential_secret_ref to sealed_tokens;

alter table payments.gateway_credentials
  drop constraint ck_gateway_credentials_secret_ref;

alter table payments.gateway_credentials
  add constraint ck_gateway_credentials_sealed_tokens check (sealed_tokens ~ '^v1(\.[A-Za-z0-9_-]+){3}$');
