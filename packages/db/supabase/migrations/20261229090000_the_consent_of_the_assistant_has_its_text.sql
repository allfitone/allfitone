-- The consent of the assistant has its text (`OP-ITL-001`; HU-SP-124; ADR-053, decision 4;
-- ADR-057, question 3).
--
-- **A consent version is a text a person read.** This one, `2026-12-23`, is the first of
-- the single consent of the assistant. It says what the assistant reads on its own, that
-- what each task needs goes to Claude, a model of Anthropic that runs on Amazon Web
-- Services in the United States, what is never sent, what a professional is told, how long
-- things are kept and how to take the consent back. The owner approved its words on
-- 23 December 2026; they are kept in `allfitone-docs`, with the stories of Space.
--
-- **Publishing it is what lets a consent be given.** Until now `intelligence.give_consent`
-- refused every version, because none existed. The API accepts only the text it holds in
-- force, and that constant moves to this version in the same change.
--
-- **Nobody holds a consent because of this.** It writes no row of `intelligence.consents`:
-- each person decides, once a screen shows her the text. The photo of a meal keeps the
-- consent of its own until it becomes part of this one.
--
-- Additive.

set lock_timeout = '5s';
set statement_timeout = '60s';

insert into intelligence.consent_versions (version) values ('2026-12-23');
