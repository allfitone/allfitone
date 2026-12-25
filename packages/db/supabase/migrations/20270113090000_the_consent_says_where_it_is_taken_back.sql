-- The consent says where it is taken back (`OP-ITL-001`; HU-SP-124 and HU-SP-125; ADR-053,
-- decision 4).
--
-- **A consent version is a text a person read.** The first, `2026-12-23`, sends her to
-- «Mis datos» to take the consent back. Her profile in Space calls that group «Privacidad»,
-- and the owner kept that name on 25 December 2026, so the text named a place she would
-- not find. This one, `2026-12-25`, differs from the first in that name and in nothing
-- else. Its words are kept in `allfitone-docs`, with the stories of Space.
--
-- **The first text stays.** What a person accepted under it is the record of what she was
-- told then. The API holds this version in force in the same change, so whoever holds the
-- first is shown this one and asked again.
--
-- **Nobody holds a consent because of this.** It writes no row of `intelligence.consents`.
--
-- Additive.

set lock_timeout = '5s';
set statement_timeout = '60s';

insert into intelligence.consent_versions (version) values ('2026-12-25');
