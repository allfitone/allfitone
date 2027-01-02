-- Two more things the assistant says while she trains (`OP-ITL-031`, `OP-ITL-032`; HU-SP-136,
-- HU-STUDIO-096): `aim`, as an exercise begins, at one repetition more than last time, and
-- `improved`, after a set that went over last time's.
--
-- Neither moves a load nor takes an answer, which `ck_session_tips_suggested` and
-- `ck_session_tips_answer` already hold for any kind they do not name. `record` is no longer
-- said, and the sessions that had it keep it.
set lock_timeout = '5s';
set statement_timeout = '60s';

alter table intelligence.session_tips
  drop constraint ck_session_tips_kind,
  add constraint ck_session_tips_kind check (
    kind in ('start', 'raise', 'hold', 'lower', 'rest', 'record', 'aim', 'improved'));
