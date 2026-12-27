-- The consents are said in plain words (`OP-NUT-017`, `OP-ITL-001`; HU-SP-113, HU-SP-124).
--
-- **A consent version is a text a person read.** Both told her the name of the model, of
-- the company behind it, of the cloud it runs on and of the country. On 26 December 2026
-- the owner had them say instead what matters to whoever reads them: an external
-- artificial intelligence, which neither stores what it is sent nor trains on it. Who that
-- is and where stays in the privacy policy, which both now open.
--
-- **The earlier texts stay.** What a person accepted under them is the record of what she
-- was told then. The API holds these versions in force in the same change.
--
-- **Nobody holds a consent because of this.** It writes no row of either consent.
--
-- Additive.

set lock_timeout = '5s';
set statement_timeout = '60s';

insert into nutrition.recognition_consent_versions (version) values ('2026-12-26');
insert into intelligence.consent_versions (version) values ('2026-12-26');
