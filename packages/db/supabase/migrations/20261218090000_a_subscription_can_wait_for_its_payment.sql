/*
 * ADR-056: a subscription waits for its payment, and one never paid expires.
 *
 * Only the two enum values live here. PostgreSQL refuses to use a value added to an enum
 * inside the transaction that added it, and every migration runs in its own transaction,
 * so the functions that write `pending` and `expired` come in the next migration.
 *
 * - `pending`: created by `OP-PAY-012`, live, waiting for Mercado Pago to authorize it.
 * - `expired`: a pending subscription nobody paid within 24 hours. Written only by the
 *   worker, never live, and never `ended`: nothing automatic ends a subscription.
 */

set lock_timeout = '5s';
set statement_timeout = '60s';

alter type payments.subscription_status add value if not exists 'pending' before 'active';
alter type payments.subscription_status add value if not exists 'expired' after 'suspended';
