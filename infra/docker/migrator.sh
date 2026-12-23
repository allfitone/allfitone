#!/bin/sh
#
# Commands for the migrator task. Run one with:
#
#   aws ecs run-task --cluster allfitone-production \
#     --task-definition allfitone-production-migrator \
#     --overrides '{"containerOverrides":[{"name":"migrator","command":["push"]}]}'
#
#   plan   pending migrations and the order a push would apply them in
#   push   plan, apply, set the passwords of the service roles, show the history.
#          The assistant's is optional: without it the role has none and cannot log in
#   test   the pgTAP suite against this database
#   bootstrap  the first two Backoffice administrators, each granted by the other;
#              the role brings every duty (ADR-046). SUBJECT_A, SUBJECT_B: WorkOS
#              user ids; CEREMONY_REFERENCE: the approving ticket, without personal data
#   curate the curated content of packages/db/curation, in the order of its RUN_ORDER.
#          Every script is rerunnable. CURATION_ONLY narrows the run to some numbers,
#          separated by spaces: "001 003"
#
# INCLUDE_ALL=true applies migrations older than the newest one applied. It is
# a decision, not a retry: read `plan` first, as in deploy-database-aws.yml.

set -eu

: "${DB_HOST:?}" "${DB_PORT:?}" "${DB_NAME:?}" "${DB_MASTER_USERNAME:?}" "${DB_MASTER_PASSWORD:?}"

# The master password is generated without punctuation, so it needs no URL encoding.
url="postgresql://${DB_MASTER_USERNAME}:${DB_MASTER_PASSWORD}@${DB_HOST}:${DB_PORT}/${DB_NAME}?sslmode=require"
include_all=""
if [ "${INCLUDE_ALL:-false}" = "true" ]; then include_all="--include-all"; fi

plan() {
  supabase migration list --db-url "$url" --workdir /db
  supabase db push --db-url "$url" --workdir /db --dry-run $include_all
}

case "${1:-plan}" in
  plan)
    plan
    ;;
  push)
    : "${ALLFIT_API_DB_PASSWORD:?}"
    plan
    supabase db push --db-url "$url" --workdir /db --yes $include_all
    psql "$url" --set=ON_ERROR_STOP=1 --set=role_password="$ALLFIT_API_DB_PASSWORD" <<'SQL'
alter role allfit_api password :'role_password';
SQL
    if [ -n "${ALLFIT_ASSISTANT_DB_PASSWORD:-}" ]; then
      psql "$url" --set=ON_ERROR_STOP=1 --set=role_password="$ALLFIT_ASSISTANT_DB_PASSWORD" <<'SQL'
alter role allfit_assistant password :'role_password';
SQL
    fi
    supabase migration list --db-url "$url" --workdir /db
    ;;
  test)
    export PGHOST="$DB_HOST" PGPORT="$DB_PORT" PGDATABASE="$DB_NAME" \
      PGUSER="$DB_MASTER_USERNAME" PGPASSWORD="$DB_MASTER_PASSWORD" PGSSLMODE=require
    # Supabase puts extensions on the search path; RDS does not.
    export PGOPTIONS="-c search_path=public,extensions"
    psql --set=ON_ERROR_STOP=1 -c 'create extension if not exists pgtap with schema extensions'
    pg_prove --ext .sql -r /db/supabase/tests/database
    ;;
  bootstrap)
    : "${SUBJECT_A:?}" "${SUBJECT_B:?}" "${CEREMONY_REFERENCE:?}"
    # Each administrator signed in to Studio once, so the account already has a person.
    psql "$url" --set=ON_ERROR_STOP=1 \
      --set=subject_a="$SUBJECT_A" --set=subject_b="$SUBJECT_B" \
      --set=ceremony="$CEREMONY_REFERENCE" <<'SQL'
begin;
select a.person_id as person_a, b.person_id as person_b, a.issuer
from identity.access_accounts as a
join identity.access_accounts as b on b.provider = a.provider and b.issuer = a.issuer
where a.provider = 'workos' and a.subject = :'subject_a' and b.subject = :'subject_b'
  and a.person_id is not null and b.person_id is not null
\gset
set local role allfit_migrator;
-- The validity argument is ignored since ADR-046: the duties last as long as the role.
select support.bootstrap_backoffice_administrators(
  :'person_a'::uuid, :'subject_a', :'person_b'::uuid, :'subject_b', :'issuer',
  null, :'ceremony'
);
commit;
\echo allfit_admin granted to :person_a and :person_b
SQL
    ;;
  curate)
    curation="${CURATION_DIR:-/db/curation}"
    [ -r "$curation/RUN_ORDER" ] || { echo "missing from the image: RUN_ORDER" >&2; exit 66; }
    order=$(grep -v -e '^#' -e '^[[:space:]]*$' "$curation/RUN_ORDER")
    numbers=" $(printf '%s\n' $order | sed 's/_.*//' | tr '\n' ' ')"

    # Nothing runs until every listed script is here and every number asked for names one.
    for script in $order; do
      [ -r "$curation/$script" ] || { echo "missing from the image: $script" >&2; exit 66; }
    done
    for number in ${CURATION_ONLY:-}; do
      case "$numbers" in
        *" $number "*) ;;
        *) echo "no curation script is numbered $number" >&2; exit 64 ;;
      esac
    done

    for script in $order; do
      number="${script%%_*}"
      case " ${CURATION_ONLY:-$number} " in
        *" $number "*) ;;
        *) echo "skipped $script"; continue ;;
      esac
      echo "running $script"
      # Each script is its own transaction, so one that fails leaves nothing half written.
      psql "$url" --set=ON_ERROR_STOP=1 --quiet --file="$curation/$script"
    done
    echo "curation finished"
    ;;
  *)
    echo "usage: migrate plan|push|test|bootstrap|curate" >&2
    exit 64
    ;;
esac
