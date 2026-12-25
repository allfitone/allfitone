-- TECH-405 — the API asks whether a body photo may be kept before it processes one.
--
-- `record_body_photo` refuses a person without `body_photos`, but only after the API had
-- decoded, resized and stored the photo: an account without the feature could send photos
-- in a loop and have every one of them processed before the refusal. This is the same
-- answer, asked first, as `require_recognition` is for meal photos.

set lock_timeout = '5s';
set statement_timeout = '60s';

begin;

create function identity.require_body_photos(p_person_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = pg_catalog
as $function$
begin
  if access_control.actor_kind() <> 'person' or access_control.person() <> p_person_id then
    raise exception 'body photo person does not match the authenticated actor' using errcode = '42501';
  end if;
  perform payments.require_feature(p_person_id, 'body_photos');
end
$function$;

alter function identity.require_body_photos(uuid) owner to allfit_owner;
revoke all on function identity.require_body_photos(uuid) from public;
grant execute on function identity.require_body_photos(uuid) to allfit_api;

commit;
