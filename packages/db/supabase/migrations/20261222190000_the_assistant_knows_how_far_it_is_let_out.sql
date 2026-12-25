-- The assistant knows how far it is let out (ADR-057, decision 13; TECH-351).
--
-- Its service starts with phase 0 and has to say whether it is `off`, which it does by
-- executing a function: it reads no table. The level says nothing about anybody. Additive.

set lock_timeout = '5s';
set statement_timeout = '60s';

grant execute on function intelligence.exposure_level() to allfit_assistant;
