-- The assistant is one more kind of actor (ADR-057, decision 1; TECH-412).
--
-- Alone in its file: a value added by `alter type … add value` cannot be used inside the
-- transaction that added it, and the next migration compares against it.

set lock_timeout = '5s';
set statement_timeout = '60s';

alter type identity.actor_kind add value if not exists 'assistant';
